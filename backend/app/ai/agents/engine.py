"""ClaimSaathi Multi-Agent Orchestrator Engine.

Executes the controlled loop:
OBSERVE -> UNDERSTAND -> PLAN -> SELECT AGENT -> SELECT TOOL -> EXECUTE -> VALIDATE
-> UPDATE STATE -> REASSESS -> COMPLETE

Uses Gemini (via AIProviderFactory) for goal understanding, policy explanation,
and synthesis, backed by deterministic Python tools for factual verification.
"""

import sqlite3
from datetime import date, timedelta
from typing import Any

from app.ai.providers.base import AIProviderError
from app.ai.providers.factory import AIProviderFactory
from app.ai.tools.registry import ToolContext, ToolExecutionError, execute_tool
from app.core.config import Settings
from app.core.db import from_json, new_id, now_iso, row_to_dict, to_json
from app.integrations.document_parser import fence_untrusted_document_text


def _understand_intent(objective: str, claim_status: str) -> dict[str, Any]:
    text = objective.lower()
    is_hindi = any("\u0900" <= ch <= "\u097f" for ch in objective) or any(
        w in text
        for w in [
            "fasal", "barish", "baarish", "kheti", "bima", "muavza", "nuksan",
            "kharab", "barbad", "tabah", "ole", "sukha", "gehu", "gehun", "dhan", "chawal", "dava",
        ]
    )
    if claim_status == "REJECTED" or any(w in text for w in ["reject", "appeal", "grievance", "repudiat", "अस्वीकृत", "अपील"]):
        intent = "REJECTION_APPEAL"
    elif any(
        w in text
        for w in [
            "prepare", "draft", "evidence", "verify", "analyze my policy",
            "claim draft", "दावा", "ड्राफ्ट", "दस्तावेज़", "जांच", "तैयार",
        ]
    ):
        intent = "PREPARE_CLAIM"
    elif any(w in text for w in ["deadline", "remind", "track", "status", "समय", "तारीख", "मॉनिटर"]):
        intent = "MONITORING"
    elif any(w in text for w in ["policy", "clause", "cover", "exclusion", "पॉलिसी", "शर्त"]):
        intent = "POLICY_ANALYSIS"
    else:
        intent = "PREPARE_CLAIM"
    return {"intent": intent, "language": "hi" if is_hindi else "en", "objective": objective}


def _build_dynamic_plan(intent: str, claim: dict[str, Any], docs: list[dict[str, Any]]) -> list[dict[str, str]]:
    """Build a dynamic task plan tailored to current claim state and user objective."""
    plan: list[dict[str, str]] = [
        {"agent": "orchestrator", "title": "Retrieve farmer profile & claim context", "tool": "get_claim_details"},
    ]
    if intent == "REJECTION_APPEAL":
        plan.extend([
            {"agent": "rejection", "title": "Review rejection letter & compare against claim facts", "tool": "compare_claim_facts"},
            {"agent": "evidence", "title": "Check missing or contradicted supporting evidence", "tool": "detect_contradictions"},
            {"agent": "monitoring", "title": "Check applicable grievance/appeal reminders", "tool": "calculate_deadline"},
        ])
        return plan

    if intent == "MONITORING":
        plan.extend([
            {"agent": "monitoring", "title": "Calculate policy notification deadline", "tool": "calculate_deadline"},
            {"agent": "orchestrator", "title": "Detect outstanding missing evidence tasks", "tool": "detect_missing_evidence"},
        ])
        return plan

    if claim.get("policy_id"):
        plan.append({"agent": "policy", "title": "Analyze linked insurance policy clauses & deadlines", "tool": "analyze_policy"})
    if docs:
        plan.append({"agent": "evidence", "title": "Extract atomic evidence facts from uploaded files", "tool": "extract_evidence"})
    plan.extend([
        {"agent": "evidence", "title": "Detect missing required evidence", "tool": "detect_missing_evidence"},
        {"agent": "evidence", "title": "Check claim facts for contradictions", "tool": "detect_contradictions"},
        {"agent": "eligibility", "title": "Verify eligibility conditions & compute readiness", "tool": "verify_claim_requirements"},
        {"agent": "monitoring", "title": "Calculate policy deadline & schedule reminder", "tool": "calculate_deadline"},
        {"agent": "claim", "title": "Prepare structured claim application draft", "tool": "generate_claim_draft"},
    ])
    return plan


def run_orchestrator_workflow(
    conn: sqlite3.Connection,
    *,
    farmer_id: str,
    claim_id: str,
    objective: str,
    settings: Settings,
) -> dict[str, Any]:
    """Run a full bounded Orchestrator execution cycle and persist state + logs."""
    claim = row_to_dict(
        conn.execute("SELECT * FROM claims WHERE id = ? AND farmer_id = ?", (claim_id, farmer_id)).fetchone()
    )
    if not claim:
        raise LookupError("Claim not found or access denied.")

    docs = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM documents WHERE claim_id = ? AND farmer_id = ?", (claim_id, farmer_id)
        ).fetchall()
    ]
    ai_factory = AIProviderFactory(settings)
    understanding = _understand_intent(objective, claim["status"])
    plan = _build_dynamic_plan(understanding["intent"], claim, docs)

    wf_id = new_id()
    now = now_iso()
    conn.execute(
        """
        INSERT INTO workflow_states (
          id, claim_id, objective, current_phase, status, step_count, max_steps,
          shared_context, plan, created_at, updated_at
        ) VALUES (?, ?, ?, 'PLAN', 'ACTIVE', 0, ?, ?, ?, ?, ?)
        """,
        (wf_id, claim_id, objective, settings.agent_max_steps, to_json({"understanding": understanding}), to_json(plan), now, now),
    )

    task_ids: list[str] = []
    prev_tid: str | None = None
    for step in plan:
        tid = new_id()
        conn.execute(
            """
            INSERT INTO agent_tasks (
              id, workflow_state_id, claim_id, agent_name, title, description,
              depends_on_task_id, status, retry_count, max_retries, output_payload, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, 'PENDING', 0, ?, '{}', ?, ?)
            """,
            (tid, wf_id, claim_id, step["agent"], step["title"], f"Planned tool: {step['tool']}", prev_tid, settings.agent_max_retries, now, now),
        )
        task_ids.append(tid)
        prev_tid = tid

    shared_results: dict[str, Any] = {"understanding": understanding}
    step_count = 0
    final_status = "COMPLETED"
    missing_items: list[dict[str, Any]] = []

    for tid, step in zip(task_ids, plan):
        if step_count >= settings.agent_max_steps:
            final_status = "FAILED"
            conn.execute(
                "UPDATE workflow_states SET status = 'FAILED', last_error = ?, updated_at = ? WHERE id = ?",
                ("Maximum agent step limit reached safely.", now_iso(), wf_id),
            )
            break

        step_count += 1
        agent_name = step["agent"]
        tool_name = step["tool"]
        conn.execute("UPDATE agent_tasks SET status = 'RUNNING', updated_at = ? WHERE id = ?", (now_iso(), tid))
        conn.execute(
            "UPDATE workflow_states SET current_phase = ?, step_count = ?, updated_at = ? WHERE id = ?",
            (f"EXECUTE:{agent_name.upper()}", step_count, now_iso(), wf_id),
        )

        ctx = ToolContext(
            conn=conn,
            farmer_id=farmer_id,
            claim_id=claim_id,
            workflow_state_id=wf_id,
            agent_task_id=tid,
            agent_name=agent_name,
            settings=settings,
            ai_factory=ai_factory,
            # Avoid holding SQLite write locks during redundant mid-loop LLM calls;
            # final Hindi/English synthesis runs once after committing all DB writes.
            use_llm=False,
        )

        try:
            result = execute_tool(ctx, tool_name, {}, input_summary=step["title"])
            shared_results[f"{agent_name}.{tool_name}"] = result
            conn.execute(
                "UPDATE agent_tasks SET status = 'COMPLETED', output_payload = ?, updated_at = ? WHERE id = ?",
                (to_json(result), now_iso(), tid),
            )

            # Adaptive observation: create concrete farmer tasks when evidence is missing
            if tool_name == "detect_missing_evidence":
                missing_items = result.get("missing_items", [])
                for gap in missing_items[:4]:
                    execute_tool(
                        ctx,
                        "create_claim_task",
                        {
                            "title": f"Provide {gap['label']}",
                            "description": gap["reason"],
                            "priority": gap.get("priority", "HIGH"),
                        },
                        input_summary=f"Auto-created task from missing evidence: {gap['requirement']}",
                    )

            # Adaptive reminder creation when deadline is known
            if tool_name == "calculate_deadline" and result.get("deadline_date"):
                mon_ctx = ToolContext(
                    conn=conn, farmer_id=farmer_id, claim_id=claim_id,
                    workflow_state_id=wf_id, agent_task_id=tid, agent_name="monitoring",
                    settings=settings, ai_factory=ai_factory,
                )
                execute_tool(
                    mon_ctx,
                    "create_reminder",
                    {
                        "title": f"Policy deadline check ({result['deadline_date']})",
                        "message": result["summary"],
                        "remind_at": f"{result['deadline_date']}T09:00:00+00:00",
                        "source_clause": result.get("source_clause"),
                    },
                    input_summary="Schedule deadline reminder based on policy window.",
                )

            # Adaptive claim lifecycle recommendation (backend-enforced!)
            if tool_name == "verify_claim_requirements":
                orch_ctx = ToolContext(
                    conn=conn, farmer_id=farmer_id, claim_id=claim_id,
                    workflow_state_id=wf_id, agent_task_id=tid, agent_name="orchestrator",
                    settings=settings, ai_factory=ai_factory,
                )
                target = "ACTION_REQUIRED" if missing_items else "READY_FOR_REVIEW"
                execute_tool(
                    orch_ctx,
                    "update_claim_status",
                    {
                        "target_status": target,
                        "reason": f"Orchestrator reassessment: {len(missing_items)} missing item(s).",
                    },
                    input_summary=f"Request backend-validated transition to {target}.",
                )

        except ToolExecutionError as exc:
            conn.execute(
                "UPDATE agent_tasks SET status = 'FAILED', error_message = ?, updated_at = ? WHERE id = ?",
                (str(exc), now_iso(), tid),
            )
            shared_results[f"{agent_name}.{tool_name}.error"] = str(exc)

    if missing_items and understanding["intent"] == "PREPARE_CLAIM":
        final_status = "WAITING_FOR_USER"
    elif understanding["intent"] == "PREPARE_CLAIM" and not missing_items:
        final_status = "WAITING_FOR_APPROVAL"

    # Persist all DB updates and release SQLite write lock BEFORE calling Gemini over network!
    conn.execute(
        """
        UPDATE workflow_states
        SET current_phase = 'SYNTHESIZE', status = ?, step_count = ?, shared_context = ?, updated_at = ?
        WHERE id = ?
        """,
        (final_status, step_count, to_json(shared_results), now_iso(), wf_id),
    )
    conn.commit()

    # Synthesize final farmer-friendly summary via Gemini when available (no open DB lock!)
    summary_text = _synthesize_summary(ai_factory, objective, understanding, shared_results, missing_items)
    shared_results["final_summary"] = summary_text

    conn.execute(
        """
        UPDATE workflow_states
        SET current_phase = 'COMPLETE', status = ?, step_count = ?, shared_context = ?, updated_at = ?
        WHERE id = ?
        """,
        (final_status, step_count, to_json(shared_results), now_iso(), wf_id),
    )
    conn.commit()

    return {
        "workflow_state_id": wf_id,
        "status": final_status,
        "intent": understanding["intent"],
        "language": understanding["language"],
        "steps_executed": step_count,
        "plan": plan,
        "missing_count": len(missing_items),
        "summary": summary_text,
    }


def _synthesize_summary(
    ai_factory: AIProviderFactory,
    objective: str,
    understanding: dict[str, Any],
    results: dict[str, Any],
    missing_items: list[dict[str, Any]],
) -> str:
    lang_note = (
        "Respond in simple, clear Hindi (Devanagari) with key English terms where helpful."
        if understanding["language"] == "hi"
        else "Respond in clear, simple English."
    )
    elig = (results.get("eligibility.verify_claim_requirements") or {}).get("eligibility", {})
    readiness = (results.get("eligibility.verify_claim_requirements") or {}).get("readiness", {})
    missing_labels = [m["label"] for m in missing_items]
    deadline_info = results.get("monitoring.calculate_deadline") or {}

    if ai_factory.gemini.is_configured():
        prompt = (
            f"You are ClaimSaathi's Orchestrator Agent summarizing a completed multi-agent run for an Indian farmer. "
            f"{lang_note} Keep it concise (5-6 lines). Never guarantee claim approval.\n\n"
            f"Farmer goal: {objective}\n"
            f"Intent: {understanding['intent']}\n"
            f"Readiness score (completeness only): {readiness.get('readiness_score', 'N/A')}%\n"
            f"Eligibility finding: {elig.get('outcome', 'N/A')}\n"
            f"Missing documents: {', '.join(missing_labels) or 'None'}\n"
            f"Deadline info: {deadline_info.get('summary', 'Unspecified')}\n"
        )
        try:
            resp = ai_factory.generate(prompt, requires_complex_reasoning=True)
            if resp.text:
                return resp.text
        except AIProviderError:
            pass

    if understanding["language"] == "hi":
        miss_txt = ", ".join(missing_labels) if missing_labels else "कोई नहीं"
        return (
            f"मल्टी-एजेंट विश्लेषण पूरा हुआ (लक्ष्य: {understanding['intent']})। "
            f"तैयारी स्कोर: {readiness.get('readiness_score', 'N/A')}% (केवल दस्तावेज़ पूर्णता)। "
            f"लापता दस्तावेज़: {miss_txt}। कृपया आगे बढ़ने से पहले लंबित कार्य पूरे करें और ड्राफ्ट की समीक्षा करें।"
        )
    miss_txt = ", ".join(missing_labels) if missing_labels else "None"
    return (
        f"Multi-agent workflow completed ({understanding['intent']}). "
        f"Readiness score: {readiness.get('readiness_score', 'N/A')}% (evidence completeness only, not approval probability). "
        f"Eligibility: {elig.get('outcome', 'Pending')}. Missing items: {miss_txt}."
    )


def run_rejection_analysis(
    conn: sqlite3.Connection,
    *,
    farmer_id: str,
    claim_id: str,
    settings: Settings,
) -> dict[str, Any]:
    """Analyze rejection letter documents and draft grievance + appeal letters."""
    claim = row_to_dict(
        conn.execute("SELECT * FROM claims WHERE id = ? AND farmer_id = ?", (claim_id, farmer_id)).fetchone()
    )
    if not claim:
        raise LookupError("Claim not found or access denied.")

    docs = [
        dict(r)
        for r in conn.execute(
            "SELECT * FROM documents WHERE claim_id = ? AND farmer_id = ?", (claim_id, farmer_id)
        ).fetchall()
    ]
    rej_docs = [d for d in docs if d["document_type"] == "REJECTION_LETTER"]
    rej_doc = rej_docs[0] if rej_docs else None
    rej_text = rej_doc.get("extracted_text", "") if rej_doc else (claim.get("description") or "")

    # Extract factual inconsistencies deterministically
    reasons: list[str] = []
    clauses: list[str] = []
    inconsistencies: list[str] = []
    missing_ev: list[str] = []

    for line in rej_text.splitlines():
        clean = line.strip()
        low = clean.lower()
        if "reason" in low or "repudiat" in low or "delayed" in low:
            reasons.append(clean)
        if "clause" in low:
            clauses.append(clean)
        if "photo" in low or "insufficient" in low:
            missing_ev.append("Upload timestamped field-level damage photographs to address insurer objection.")

    # Check intimation date contradiction vs 72-hour policy window!
    dmg = claim.get("damage_date")
    rep = claim.get("reported_date")
    if dmg and rep and "72" in rej_text:
        try:
            delta_days = (date.fromisoformat(rep[:10]) - date.fromisoformat(dmg[:10])).days
            if delta_days <= 3:
                inconsistencies.append(
                    f"Rejection mentions delay beyond 72 hours, but recorded dates show damage on {dmg[:10]} "
                    f"and intimation on {rep[:10]} ({delta_days * 24} hours approx)."
                )
        except ValueError:
            pass

    if not reasons:
        reasons.append("No formal rejection reason parsed yet — review uploaded rejection notice manually.")

    ai_factory = AIProviderFactory(settings)
    grievance_draft = ""
    appeal_draft = ""

    if ai_factory.gemini.is_configured() and rej_text:
        fenced = fence_untrusted_document_text(rej_doc["original_filename"] if rej_doc else "notes.txt", rej_text)
        prompt = (
            "You are ClaimSaathi Rejection Agent. Draft a respectful, factual Grievance/Appeal letter in simple English "
            "for an Indian farmer challenging potential factual inconsistencies in the insurer's rejection notice. "
            "Do NOT make legal guarantees or invent clauses.\n\n"
            f"Claim Ref: {claim.get('claim_reference')}\nCrop: {claim.get('crop_name')}\n"
            f"Damage Date: {dmg} | Reported Date: {rep}\n"
            f"Detected inconsistencies: {'; '.join(inconsistencies) or 'None detected'}\n\n"
            f"{fenced}"
        )
        try:
            resp = ai_factory.generate(prompt, requires_complex_reasoning=True)
            appeal_draft = resp.text
        except AIProviderError:
            appeal_draft = ""

    if not appeal_draft:
        appeal_draft = (
            f"Subject: Request for Reconsideration / Appeal — Claim {claim.get('claim_reference')}\n\n"
            f"Respected Grievance Redressal Officer,\n\n"
            f"I respectfully request a review of the rejection decision on my {claim.get('crop_name')} insurance claim "
            f"(Ref: {claim.get('claim_reference')}, Date of Loss: {dmg or 'N/A'}, Reported: {rep or 'N/A'}).\n\n"
            f"Points for Review:\n"
            + "\n".join(f"- {inc}" for inc in (inconsistencies or ["Please re-examine attached supporting evidence and docket records."]))
            + "\n\nSupporting evidence to attach:\n"
            + "\n".join(f"- {m}" for m in (missing_ev or ["Original intimation docket and policy schedule."]))
            + "\n\nNote: This draft is prepared for farmer review only and does not guarantee appeal success.\n"
            f"Sincerely,\n[Farmer Name]"
        )

    grievance_draft = (
        f"GRIEVANCE SUMMARY — Claim {claim.get('claim_reference')}\n"
        f"Reasons Cited: {' | '.join(reasons)}\n"
        f"Clauses Referenced: {' | '.join(clauses) or 'Not specified'}\n"
        f"Possible Factual Inconsistencies: {' | '.join(inconsistencies) or 'None automatically detected'}"
    )

    aid = new_id()
    now = now_iso()
    conn.execute(
        """
        INSERT INTO rejection_analyses (
          id, claim_id, rejection_document_id, extracted_reasons, referenced_clauses,
          factual_inconsistencies, missing_evidence, grievance_draft, appeal_draft, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            aid, claim_id, rej_doc["id"] if rej_doc else None,
            to_json(reasons), to_json(clauses), to_json(inconsistencies),
            to_json(missing_ev), grievance_draft, appeal_draft, now, now,
        ),
    )

    # Also record an immutable agent_runs entry!
    conn.execute(
        """
        INSERT INTO agent_runs (
          id, claim_id, agent_name, input_summary, selected_tool,
          tool_arguments, tool_result, execution_status, created_at
        ) VALUES (?, ?, 'rejection', 'Analyzed rejection letter & drafted grievance/appeal', 'compare_claim_facts', '{}', ?, 'SUCCEEDED', ?)
        """,
        (new_id(), claim_id, to_json({"reasons": len(reasons), "inconsistencies": len(inconsistencies)}), now),
    )

    return {
        "id": aid,
        "claim_id": claim_id,
        "extracted_reasons": reasons,
        "referenced_clauses": clauses,
        "factual_inconsistencies": inconsistencies,
        "missing_evidence": missing_ev,
        "grievance_draft": grievance_draft,
        "appeal_draft": appeal_draft,
        "created_at": now,
    }
