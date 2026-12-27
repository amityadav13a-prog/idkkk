"""Farmer profile, farms, policies, claims, tasks, reminders, and dashboard endpoints."""

from datetime import date
from typing import Any

from fastapi import APIRouter, HTTPException, status
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app.core.auth import CurrentUser, SettingsDep
from app.core.db import db_session, from_json, new_id, now_iso, row_to_dict, to_json
from app.intelligence.engine import (
    calculate_policy_deadline,
    compute_readiness_score,
    detect_contradictions,
    detect_evidence_gaps,
    evaluate_eligibility,
)
from app.intelligence.reconciliation import build_reconciliation_report
from app.intelligence.schemes import generate_intimation_letter, identify_scheme_guide, infer_loss_category
from app.services.lifecycle import InvalidTransitionError, log_audit_event, transition_claim_status
from app.services.pdf_report import build_claim_readiness_pdf

router = APIRouter(tags=["Farmer & Claims"])


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    preferred_language: str | None = Field(default=None, pattern="^(en|hi)$")
    phone_number: str | None = None
    state: str | None = None
    district: str | None = None
    village: str | None = None
    onboarding_completed: bool | None = None
    notification_consent: bool | None = None


class FarmCreate(BaseModel):
    farm_name: str = Field(min_length=2, max_length=150)
    survey_or_khasra_number: str | None = None
    state: str = Field(min_length=2, max_length=80)
    district: str = Field(min_length=2, max_length=80)
    tehsil_or_block: str | None = None
    village: str | None = None
    area_hectares: float = Field(gt=0, le=10000)
    irrigation_type: str | None = None


class PolicyCreate(BaseModel):
    policy_number: str | None = None
    scheme_name: str = Field(min_length=2, max_length=180)
    insurer_name: str | None = None
    season: str | None = None
    crop_name: str | None = None
    state: str | None = None
    district: str | None = None
    coverage_start_date: str | None = None
    coverage_end_date: str | None = None
    sum_insured_inr: float | None = Field(default=None, ge=0)
    intimation_window_hours: int | None = Field(default=None, ge=1, le=720)


class ClaimCreate(BaseModel):
    farm_id: str | None = None
    policy_id: str | None = None
    crop_name: str = Field(min_length=2, max_length=80)
    damage_cause: str = Field(min_length=2, max_length=120)
    damage_date: str | None = None
    incident_time: str | None = None
    crop_season: str | None = None
    cultivation_details: str | None = None
    loss_category: str | None = None
    description: str | None = None
    affected_area_hectares: float | None = Field(default=None, gt=0)


class ClaimUpdate(BaseModel):
    damage_date: str | None = None
    incident_time: str | None = None
    crop_season: str | None = None
    cultivation_details: str | None = None
    loss_category: str | None = None
    affected_area_hectares: float | None = Field(default=None, gt=0)
    description: str | None = None
    official_submission_date: str | None = None
    follow_up_notes: str | None = None


class TransitionRequest(BaseModel):
    target_status: str
    confirmation_ref: str | None = None
    reason: str = ""


class TaskUpdate(BaseModel):
    status: str = Field(pattern="^(OPEN|IN_PROGRESS|DONE|DISMISSED)$")


class TaskCreate(BaseModel):
    claim_id: str
    title: str = Field(min_length=2, max_length=200)
    description: str = ""
    priority: str = Field(default="MEDIUM", pattern="^(LOW|MEDIUM|HIGH|CRITICAL)$")
    due_date: str | None = None


class ReminderCreate(BaseModel):
    claim_id: str
    title: str = Field(min_length=2, max_length=200)
    message: str = ""
    remind_at: str
    source_clause: str | None = None


class ReminderUpdate(BaseModel):
    is_acknowledged: bool


# --- Dashboard ---

@router.get("/dashboard/summary")
def get_dashboard_summary(user: CurrentUser, settings: SettingsDep) -> dict[str, Any]:
    fid = user["id"]
    with db_session(settings.db_path) as conn:
        claims = [dict(r) for r in conn.execute("SELECT * FROM claims WHERE farmer_id = ? ORDER BY updated_at DESC", (fid,)).fetchall()]
        farms_count = conn.execute("SELECT COUNT(*) FROM farms WHERE farmer_id = ?", (fid,)).fetchone()[0]
        docs_count = conn.execute("SELECT COUNT(*) FROM documents WHERE farmer_id = ?", (fid,)).fetchone()[0]
        open_tasks = [
            dict(r)
            for r in conn.execute(
                """
                SELECT t.*, c.claim_reference, c.crop_name FROM claim_tasks t
                JOIN claims c ON c.id = t.claim_id
                WHERE c.farmer_id = ? AND t.status IN ('OPEN','IN_PROGRESS')
                ORDER BY t.created_at DESC LIMIT 8
                """,
                (fid,),
            ).fetchall()
        ]
        reminders = [
            dict(r)
            for r in conn.execute(
                """
                SELECT r.*, c.claim_reference FROM reminders r
                JOIN claims c ON c.id = r.claim_id
                WHERE c.farmer_id = ? AND r.is_acknowledged = 0
                ORDER BY r.remind_at ASC LIMIT 6
                """,
                (fid,),
            ).fetchall()
        ]
        recent_runs = [
            dict(r)
            for r in conn.execute(
                """
                SELECT ar.id, ar.claim_id, c.claim_reference, ar.agent_name, ar.input_summary,
                       ar.selected_tool, ar.execution_status, ar.created_at
                FROM agent_runs ar
                JOIN claims c ON c.id = ar.claim_id
                WHERE c.farmer_id = ?
                ORDER BY ar.created_at DESC LIMIT 8
                """,
                (fid,),
            ).fetchall()
        ]
        missing_docs_total = 0
        for c in claims:
            c_docs = [dict(r) for r in conn.execute("SELECT document_type FROM documents WHERE claim_id = ?", (c["id"],)).fetchall()]
            c_pol = row_to_dict(conn.execute("SELECT * FROM policies WHERE id = ?", (c["policy_id"],)).fetchone()) if c["policy_id"] else None
            gaps = detect_evidence_gaps(c_docs, [], c, c_pol)
            missing_docs_total += gaps["missing_count"]

    scores = [c["readiness_score"] for c in claims if c.get("readiness_score") is not None]
    avg_readiness = round(sum(scores) / len(scores), 1) if scores else 0.0

    return {
        "total_claims": len(claims),
        "action_required_count": sum(1 for c in claims if c["status"] in {"ACTION_REQUIRED", "COLLECTING_EVIDENCE"}),
        "ready_for_review_count": sum(1 for c in claims if c["status"] == "READY_FOR_REVIEW"),
        "rejected_count": sum(1 for c in claims if c["status"] == "REJECTED"),
        "farms_count": farms_count,
        "documents_count": docs_count,
        "missing_documents_count": missing_docs_total,
        "avg_readiness_score": avg_readiness,
        "open_tasks": open_tasks,
        "upcoming_reminders": reminders,
        "recent_claims": claims[:5],
        "recent_agent_activity": recent_runs,
        "is_demo_account": user["is_demo"],
    }


# --- Profile ---

@router.get("/profile")
def get_profile(user: CurrentUser) -> dict:
    return user["profile"] or {}


@router.put("/profile")
def update_profile(payload: ProfileUpdate, user: CurrentUser, settings: SettingsDep) -> dict:
    updates = {k: v for k, v in payload.model_dump(exclude_none=True).items()}
    if not updates:
        return user["profile"] or {}
    if "onboarding_completed" in updates:
        updates["onboarding_completed"] = 1 if updates["onboarding_completed"] else 0
    if "notification_consent" in updates:
        updates["notification_consent"] = 1 if updates["notification_consent"] else 0
    updates["updated_at"] = now_iso()
    cols = ", ".join(f"{k} = ?" for k in updates)
    vals = list(updates.values()) + [user["id"]]
    with db_session(settings.db_path) as conn:
        conn.execute(f"UPDATE profiles SET {cols} WHERE id = ?", vals)
        row = row_to_dict(conn.execute("SELECT * FROM profiles WHERE id = ?", (user["id"],)).fetchone())
    return row or {}


# --- Farms ---

@router.get("/farms")
def list_farms(user: CurrentUser, settings: SettingsDep) -> list[dict]:
    with db_session(settings.db_path) as conn:
        rows = conn.execute("SELECT * FROM farms WHERE farmer_id = ? ORDER BY created_at DESC", (user["id"],)).fetchall()
    return [dict(r) for r in rows]


@router.post("/farms", status_code=status.HTTP_201_CREATED)
def create_farm(payload: FarmCreate, user: CurrentUser, settings: SettingsDep) -> dict:
    fid = new_id()
    now = now_iso()
    with db_session(settings.db_path) as conn:
        conn.execute(
            """
            INSERT INTO farms (
              id, farmer_id, farm_name, survey_or_khasra_number, state, district,
              tehsil_or_block, village, area_hectares, irrigation_type, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                fid, user["id"], payload.farm_name, payload.survey_or_khasra_number,
                payload.state, payload.district, payload.tehsil_or_block, payload.village,
                payload.area_hectares, payload.irrigation_type, now, now,
            ),
        )
        row = row_to_dict(conn.execute("SELECT * FROM farms WHERE id = ?", (fid,)).fetchone())
    return row or {}


@router.delete("/farms/{farm_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_farm(farm_id: str, user: CurrentUser, settings: SettingsDep) -> None:
    with db_session(settings.db_path) as conn:
        res = conn.execute("DELETE FROM farms WHERE id = ? AND farmer_id = ?", (farm_id, user["id"]))
        if res.rowcount == 0:
            raise HTTPException(status_code=404, detail="Farm not found.")


# --- Policies ---

@router.get("/policies")
def list_policies(user: CurrentUser, settings: SettingsDep) -> list[dict]:
    with db_session(settings.db_path) as conn:
        rows = conn.execute("SELECT * FROM policies WHERE farmer_id = ? ORDER BY created_at DESC", (user["id"],)).fetchall()
    result = []
    for r in rows:
        item = dict(r)
        item["extracted_conditions"] = from_json(item.get("extracted_conditions"), {})
        result.append(item)
    return result


@router.post("/policies", status_code=status.HTTP_201_CREATED)
def create_policy(payload: PolicyCreate, user: CurrentUser, settings: SettingsDep) -> dict:
    pid = new_id()
    now = now_iso()
    cond: dict[str, Any] = {}
    if payload.intimation_window_hours:
        cond["intimation_window_hours"] = payload.intimation_window_hours
        cond["deadline_clause_ref"] = "Farmer-entered policy term"
    with db_session(settings.db_path) as conn:
        conn.execute(
            """
            INSERT INTO policies (
              id, farmer_id, policy_number, scheme_name, insurer_name, season, crop_name,
              state, district, coverage_start_date, coverage_end_date, sum_insured_inr,
              extracted_conditions, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                pid, user["id"], payload.policy_number, payload.scheme_name, payload.insurer_name,
                payload.season, payload.crop_name, payload.state, payload.district,
                payload.coverage_start_date, payload.coverage_end_date, payload.sum_insured_inr,
                to_json(cond), now, now,
            ),
        )
        row = row_to_dict(conn.execute("SELECT * FROM policies WHERE id = ?", (pid,)).fetchone())
    if row:
        row["extracted_conditions"] = from_json(row.get("extracted_conditions"), {})
    return row or {}


# --- Claims ---

@router.get("/claims")
def list_claims(user: CurrentUser, settings: SettingsDep) -> list[dict]:
    with db_session(settings.db_path) as conn:
        rows = conn.execute(
            """
            SELECT c.*, f.farm_name, p.scheme_name, p.policy_number
            FROM claims c
            LEFT JOIN farms f ON f.id = c.farm_id
            LEFT JOIN policies p ON p.id = c.policy_id
            WHERE c.farmer_id = ?
            ORDER BY c.updated_at DESC
            """,
            (user["id"],),
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/claims", status_code=status.HTTP_201_CREATED)
def create_claim(payload: ClaimCreate, user: CurrentUser, settings: SettingsDep) -> dict:
    cid = new_id()
    now = now_iso()
    ref = f"CS-{date.today().year}-{cid[:6].upper()}"
    with db_session(settings.db_path) as conn:
        if payload.farm_id:
            if not conn.execute("SELECT id FROM farms WHERE id = ? AND farmer_id = ?", (payload.farm_id, user["id"])).fetchone():
                raise HTTPException(status_code=404, detail="Selected farm not found.")
        if payload.policy_id:
            if not conn.execute("SELECT id FROM policies WHERE id = ? AND farmer_id = ?", (payload.policy_id, user["id"])).fetchone():
                raise HTTPException(status_code=404, detail="Selected policy not found.")
        loss_cat = payload.loss_category or infer_loss_category(payload.damage_cause, payload.description or "")
        conn.execute(
            """
            INSERT INTO claims (
              id, farmer_id, farm_id, policy_id, claim_reference, crop_name, damage_cause,
              damage_date, incident_time, crop_season, cultivation_details, loss_category,
              reported_date, description, affected_area_hectares,
              status, is_demo_data, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'CREATED', 0, ?, ?)
            """,
            (
                cid, user["id"], payload.farm_id, payload.policy_id, ref, payload.crop_name,
                payload.damage_cause, payload.damage_date, payload.incident_time,
                payload.crop_season, payload.cultivation_details, loss_cat,
                date.today().isoformat(), payload.description, payload.affected_area_hectares, now, now,
            ),
        )
        log_audit_event(conn, cid, "CLAIM_CREATED", actor_id=user["id"], actor_type="FARMER", to_status="CREATED", detail="Claim created by farmer.")
        row = row_to_dict(conn.execute("SELECT * FROM claims WHERE id = ?", (cid,)).fetchone())
    return row or {}


def _build_timeline(
    claim: dict,
    docs: list[dict],
    audit: list[dict],
    runs: list[dict],
    reminders: list[dict],
) -> list[dict]:
    items: list[dict] = []
    if claim.get("damage_date"):
        items.append({
            "timestamp": f"{claim['damage_date']}T{claim.get('incident_time') or '08:00'}:00+00:00",
            "category": "INCIDENT",
            "title": f"Crop damage reported: {claim['damage_cause']}",
            "detail": f"{claim['crop_name']} ({claim.get('affected_area_hectares') or '?'} ha affected)",
        })
    for d in docs:
        gps = f" · GPS {d['gps_latitude']:.3f},{d['gps_longitude']:.3f}" if d.get("gps_consent") and d.get("gps_latitude") is not None else ""
        dup = " · Duplicate flag" if d.get("is_duplicate") else ""
        items.append({
            "timestamp": d["created_at"],
            "category": "EVIDENCE",
            "title": f"Uploaded {d['original_filename']}",
            "detail": f"{d['document_type']}{gps}{dup}",
        })
    for a in audit:
        items.append({
            "timestamp": a["created_at"],
            "category": "AUDIT",
            "title": a["event_type"].replace("_", " ").title(),
            "detail": a.get("detail") or "",
        })
    for r in runs[:12]:
        items.append({
            "timestamp": r["created_at"],
            "category": "AI_AGENT",
            "title": f"{r['agent_name'].title()} Agent → {r.get('selected_tool') or 'step'}",
            "detail": r.get("input_summary") or "",
        })
    for rem in reminders:
        items.append({
            "timestamp": rem["remind_at"],
            "category": "DEADLINE",
            "title": f"Reminder: {rem['title']}",
            "detail": rem.get("source_clause") or "",
        })
    items.sort(key=lambda x: str(x["timestamp"]), reverse=True)
    return items


@router.patch("/claims/{claim_id}")
def update_claim_details(claim_id: str, payload: ClaimUpdate, user: CurrentUser, settings: SettingsDep) -> dict:
    updates = {k: v for k, v in payload.model_dump(exclude_none=True).items()}
    with db_session(settings.db_path) as conn:
        if not conn.execute("SELECT id FROM claims WHERE id = ? AND farmer_id = ?", (claim_id, user["id"])).fetchone():
            raise HTTPException(status_code=404, detail="Claim not found.")
        if updates:
            updates["updated_at"] = now_iso()
            cols = ", ".join(f"{k} = ?" for k in updates)
            conn.execute(f"UPDATE claims SET {cols} WHERE id = ?", list(updates.values()) + [claim_id])
            log_audit_event(conn, claim_id, "CLAIM_UPDATED", actor_id=user["id"], actor_type="FARMER", detail="Farmer updated claim metadata/follow-up notes.")
        return dict(conn.execute("SELECT * FROM claims WHERE id = ?", (claim_id,)).fetchone())


@router.get("/claims/{claim_id}")
def get_claim_detail(claim_id: str, user: CurrentUser, settings: SettingsDep) -> dict:
    with db_session(settings.db_path) as conn:
        claim = row_to_dict(conn.execute("SELECT * FROM claims WHERE id = ? AND farmer_id = ?", (claim_id, user["id"])).fetchone())
        if not claim:
            raise HTTPException(status_code=404, detail="Claim not found.")
        farm = row_to_dict(conn.execute("SELECT * FROM farms WHERE id = ?", (claim["farm_id"],)).fetchone()) if claim["farm_id"] else None
        policy = row_to_dict(conn.execute("SELECT * FROM policies WHERE id = ?", (claim["policy_id"],)).fetchone()) if claim["policy_id"] else None
        if policy:
            policy["extracted_conditions"] = from_json(policy.get("extracted_conditions"), {})
        docs = [dict(r) for r in conn.execute(
            "SELECT id, original_filename, mime_type, file_size_bytes, document_type, extraction_status, extraction_method, extraction_confidence, extracted_text, description, gps_latitude, gps_longitude, gps_consent, is_duplicate, created_at FROM documents WHERE claim_id = ? ORDER BY created_at DESC",
            (claim_id,),
        ).fetchall()]
        evidence = [dict(r) for r in conn.execute("SELECT * FROM evidence_items WHERE claim_id = ? ORDER BY extracted_at DESC", (claim_id,)).fetchall()]
        tasks = [dict(r) for r in conn.execute("SELECT * FROM claim_tasks WHERE claim_id = ? ORDER BY created_at DESC", (claim_id,)).fetchall()]
        reminders = [dict(r) for r in conn.execute("SELECT * FROM reminders WHERE claim_id = ? ORDER BY remind_at ASC", (claim_id,)).fetchall()]
        audit = [dict(r) for r in conn.execute("SELECT * FROM audit_events WHERE claim_id = ? ORDER BY created_at DESC", (claim_id,)).fetchall()]
        runs = [dict(r) for r in conn.execute("SELECT id, agent_name, input_summary, selected_tool, execution_status, created_at FROM agent_runs WHERE claim_id = ? ORDER BY created_at DESC LIMIT 20", (claim_id,)).fetchall()]

        gaps = detect_evidence_gaps(docs, evidence, claim, policy)
        contras = detect_contradictions(claim, farm, policy, evidence)
        deadline = calculate_policy_deadline(claim, policy)
        eligibility = evaluate_eligibility(claim, policy, gaps, contras, deadline)
        readiness = compute_readiness_score(gaps, contras, evidence)
        guide = identify_scheme_guide(policy, claim)
        intimation_letter = generate_intimation_letter(user.get("profile") or {}, farm, policy, claim, guide)
        timeline = _build_timeline(claim, docs, audit, runs, reminders)
        reconciliation = build_reconciliation_report(claim, user.get("profile") or {}, farm, policy, docs)
        # Strip raw extracted_text from response list to keep payload crisp
        safe_docs = [{k: v for k, v in d.items() if k != "extracted_text"} for d in docs]

    return {
        "claim": claim,
        "farm": farm,
        "policy": policy,
        "documents": safe_docs,
        "evidence_items": evidence,
        "tasks": tasks,
        "reminders": reminders,
        "audit_events": audit,
        "timeline": timeline,
        "scheme_guide": guide,
        "intimation_letter": intimation_letter,
        "reconciliation": reconciliation,
        "intelligence": {
            "gaps": gaps,
            "contradictions": contras,
            "deadline": deadline,
            "eligibility": eligibility,
            "readiness": readiness,
        },
    }


@router.get("/claims/{claim_id}/report.pdf")
def download_claim_report_pdf(claim_id: str, user: CurrentUser, settings: SettingsDep) -> Response:
    detail = get_claim_detail(claim_id, user, settings)
    pdf_bytes = build_claim_readiness_pdf(
        profile=user.get("profile") or {},
        farm=detail["farm"],
        policy=detail["policy"],
        claim=detail["claim"],
        documents=detail["documents"],
        evidence_items=detail["evidence_items"],
        intelligence=detail["intelligence"],
        guide=detail["scheme_guide"],
        timeline=detail["timeline"],
        intimation_letter=detail["intimation_letter"],
        reconciliation=detail["reconciliation"],
    )
    filename = f"ClaimSaathi_Report_{detail['claim']['claim_reference']}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/claims/{claim_id}/transition")
def change_claim_status(claim_id: str, payload: TransitionRequest, user: CurrentUser, settings: SettingsDep) -> dict:
    with db_session(settings.db_path) as conn:
        try:
            return transition_claim_status(
                conn, claim_id, user["id"], payload.target_status,
                actor_type="FARMER", confirmation_ref=payload.confirmation_ref, reason=payload.reason,
            )
        except LookupError as exc:
            raise HTTPException(status_code=404, detail=str(exc)) from exc
        except InvalidTransitionError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/claims/{claim_id}/approve")
def approve_claim_draft(claim_id: str, user: CurrentUser, settings: SettingsDep) -> dict:
    """Explicit human-in-the-loop farmer approval gate."""
    with db_session(settings.db_path) as conn:
        claim = row_to_dict(conn.execute("SELECT * FROM claims WHERE id = ? AND farmer_id = ?", (claim_id, user["id"])).fetchone())
        if not claim:
            raise HTTPException(status_code=404, detail="Claim not found.")
        try:
            # Ensure claim is in READY_FOR_REVIEW before approving (never bypass!)
            if claim["status"] in {"CREATED", "COLLECTING_EVIDENCE", "VERIFYING", "ACTION_REQUIRED"}:
                transition_claim_status(conn, claim_id, user["id"], "READY_FOR_REVIEW", actor_type="FARMER", reason="Farmer marked claim ready for review.")
            return transition_claim_status(
                conn, claim_id, user["id"], "APPROVED_BY_FARMER",
                actor_type="FARMER", reason="Explicit human approval of claim application draft.",
            )
        except InvalidTransitionError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc


# --- Tasks & Reminders ---

@router.get("/tasks")
def list_all_tasks(user: CurrentUser, settings: SettingsDep) -> list[dict]:
    with db_session(settings.db_path) as conn:
        rows = conn.execute(
            """
            SELECT t.*, c.claim_reference, c.crop_name FROM claim_tasks t
            JOIN claims c ON c.id = t.claim_id
            WHERE c.farmer_id = ?
            ORDER BY CASE t.status WHEN 'OPEN' THEN 0 WHEN 'IN_PROGRESS' THEN 1 ELSE 2 END, t.created_at DESC
            """,
            (user["id"],),
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/tasks", status_code=status.HTTP_201_CREATED)
def create_task(payload: TaskCreate, user: CurrentUser, settings: SettingsDep) -> dict:
    with db_session(settings.db_path) as conn:
        if not conn.execute("SELECT id FROM claims WHERE id = ? AND farmer_id = ?", (payload.claim_id, user["id"])).fetchone():
            raise HTTPException(status_code=404, detail="Claim not found.")
        tid = new_id()
        now = now_iso()
        conn.execute(
            "INSERT INTO claim_tasks (id, claim_id, title, description, priority, status, due_date, created_by_agent, created_at, updated_at) VALUES (?, ?, ?, ?, ?, 'OPEN', ?, 'farmer', ?, ?)",
            (tid, payload.claim_id, payload.title, payload.description, payload.priority, payload.due_date, now, now),
        )
        return dict(conn.execute("SELECT * FROM claim_tasks WHERE id = ?", (tid,)).fetchone())


@router.patch("/tasks/{task_id}")
def update_task(task_id: str, payload: TaskUpdate, user: CurrentUser, settings: SettingsDep) -> dict:
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT t.* FROM claim_tasks t JOIN claims c ON c.id = t.claim_id WHERE t.id = ? AND c.farmer_id = ?",
            (task_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Task not found.")
        conn.execute("UPDATE claim_tasks SET status = ?, updated_at = ? WHERE id = ?", (payload.status, now_iso(), task_id))
        return dict(conn.execute("SELECT * FROM claim_tasks WHERE id = ?", (task_id,)).fetchone())


@router.get("/reminders")
def list_all_reminders(user: CurrentUser, settings: SettingsDep) -> list[dict]:
    with db_session(settings.db_path) as conn:
        rows = conn.execute(
            """
            SELECT r.*, c.claim_reference, c.crop_name FROM reminders r
            JOIN claims c ON c.id = r.claim_id
            WHERE c.farmer_id = ?
            ORDER BY r.is_acknowledged ASC, r.remind_at ASC
            """,
            (user["id"],),
        ).fetchall()
    return [dict(r) for r in rows]


@router.post("/reminders", status_code=status.HTTP_201_CREATED)
def create_reminder(payload: ReminderCreate, user: CurrentUser, settings: SettingsDep) -> dict:
    with db_session(settings.db_path) as conn:
        if not conn.execute("SELECT id FROM claims WHERE id = ? AND farmer_id = ?", (payload.claim_id, user["id"])).fetchone():
            raise HTTPException(status_code=404, detail="Claim not found.")
        rid = new_id()
        conn.execute(
            "INSERT INTO reminders (id, claim_id, title, message, remind_at, source_clause, is_acknowledged, created_at) VALUES (?, ?, ?, ?, ?, ?, 0, ?)",
            (rid, payload.claim_id, payload.title, payload.message, payload.remind_at, payload.source_clause, now_iso()),
        )
        return dict(conn.execute("SELECT * FROM reminders WHERE id = ?", (rid,)).fetchone())


@router.patch("/reminders/{reminder_id}")
def update_reminder(reminder_id: str, payload: ReminderUpdate, user: CurrentUser, settings: SettingsDep) -> dict:
    with db_session(settings.db_path) as conn:
        row = conn.execute(
            "SELECT r.* FROM reminders r JOIN claims c ON c.id = r.claim_id WHERE r.id = ? AND c.farmer_id = ?",
            (reminder_id, user["id"]),
        ).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Reminder not found.")
        conn.execute("UPDATE reminders SET is_acknowledged = ? WHERE id = ?", (1 if payload.is_acknowledged else 0, reminder_id))
        return dict(conn.execute("SELECT * FROM reminders WHERE id = ?", (reminder_id,)).fetchone())
