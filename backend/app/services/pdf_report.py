"""Real downloadable Claim Readiness Report PDF generator using PyMuPDF."""

from typing import Any


def build_claim_readiness_pdf(
    *,
    profile: dict[str, Any],
    farm: dict[str, Any] | None,
    policy: dict[str, Any] | None,
    claim: dict[str, Any],
    documents: list[dict[str, Any]],
    evidence_items: list[dict[str, Any]],
    intelligence: dict[str, Any],
    guide: dict[str, Any],
    timeline: list[dict[str, Any]],
    intimation_letter: str,
    reconciliation: dict[str, Any] | None = None,
) -> bytes:
    """Render a clean multi-page Claim Readiness Report PDF in memory."""
    import pymupdf

    doc = pymupdf.open()
    page = doc.new_page(width=595, height=842)  # A4
    margin = 44
    y = 48

    def new_page_if_needed(space: float = 40) -> None:
        nonlocal page, y
        if y + space > 790:
            page = doc.new_page(width=595, height=842)
            y = 48

    def draw_heading(text: str) -> None:
        nonlocal y
        new_page_if_needed(34)
        page.draw_line((margin, y + 4), (551, y + 4), color=(0.06, 0.36, 0.23), width=1.2)
        page.insert_text((margin, y), text, fontsize=12, color=(0.06, 0.36, 0.23))
        y += 20

    def draw_wrapped(text: str, *, fontsize: float = 9.2, color=(0.12, 0.16, 0.22), indent: float = 0) -> None:
        nonlocal y
        max_chars = int((507 - indent) / (fontsize * 0.52))
        for raw_line in (text or "").splitlines() or [""]:
            line = raw_line.strip()
            if not line:
                y += 6
                continue
            while line:
                chunk = line[:max_chars]
                if len(line) > max_chars and " " in chunk:
                    cut = chunk.rfind(" ")
                    chunk = line[:cut]
                    line = line[cut + 1 :]
                else:
                    line = line[max_chars:]
                new_page_if_needed(16)
                page.insert_text((margin + indent, y), chunk, fontsize=fontsize, color=color)
                y += fontsize + 4

    # Banner Header
    page.draw_rect((0, 0, 595, 84), fill=(0.06, 0.36, 0.23))
    page.insert_text((margin, 36), "ClaimSaathi — Claim Readiness Report", fontsize=17, color=(1, 1, 1))
    sub = f"Claim Ref: {claim.get('claim_reference')}  |  Readiness: {intelligence['readiness']['readiness_score']}% (Completeness Only)"
    if claim.get("is_demo_data"):
        sub += "  |  SYNTHETIC DEMO"
    page.insert_text((margin, 58), sub, fontsize=9.5, color=(0.86, 0.96, 0.90))
    y = 104

    draw_wrapped(
        "IMPORTANT NOTICE: This report is a farmer preparation summary prepared by ClaimSaathi. "
        "It is NOT an official insurance filing, NOT proof of claim submission, and does NOT guarantee claim approval.",
        fontsize=8.2,
        color=(0.55, 0.30, 0.05),
    )
    y += 6

    # 1. Farmer, Farm & Policy Summary
    draw_heading("1. Farmer, Farm & Insurance Details")
    draw_wrapped(f"Farmer Name: {profile.get('full_name') or 'N/A'}   |   Phone: {profile.get('phone_number') or 'N/A'}")
    draw_wrapped(f"Location: {(farm or {}).get('village') or profile.get('village') or 'N/A'}, {(farm or {}).get('district') or profile.get('district') or 'N/A'}, {(farm or {}).get('state') or profile.get('state') or 'N/A'}")
    draw_wrapped(f"Farm Parcel: {(farm or {}).get('farm_name') or 'Not linked'}   |   Khasra/Survey: {(farm or {}).get('survey_or_khasra_number') or 'N/A'}   |   Area: {(farm or {}).get('area_hectares') or 'N/A'} ha")
    draw_wrapped(f"Scheme / Official Channel: {guide['name']}   |   Portal: {guide['official_portal']}   |   Helpline: {guide['helpline']}")
    draw_wrapped(f"Policy Number: {(policy or {}).get('policy_number') or 'Not linked'}   |   Window: {(policy or {}).get('coverage_start_date') or '?'} to {(policy or {}).get('coverage_end_date') or '?'}")
    y += 6

    # 2. Incident Details
    draw_heading("2. Reported Crop-Loss Incident")
    draw_wrapped(f"Crop: {claim.get('crop_name')}   |   Season: {claim.get('crop_season') or (policy or {}).get('season') or 'Unspecified'}")
    draw_wrapped(f"Loss Category: {guide['loss_category_info']['label_en']}")
    draw_wrapped(f"Cause: {claim.get('damage_cause')}   |   Date: {claim.get('damage_date') or 'N/A'} {claim.get('incident_time') or ''}   |   Affected Area: {claim.get('affected_area_hectares') or 'N/A'} ha")
    draw_wrapped(f"Description: {claim.get('description') or 'No description entered.'}")
    draw_wrapped(f"Current Status: {claim.get('status')}   |   Submission Ref: {claim.get('submitted_confirmation_ref') or 'Not submitted yet'}")
    y += 6

    # 3. Deadline Guardian & Eligibility
    draw_heading("3. Deadline Guardian & Eligibility Check")
    dl = intelligence["deadline"]
    el = intelligence["eligibility"]
    draw_wrapped(f"Deadline Status: {dl.get('status')}   |   Target Date: {dl.get('deadline_date') or 'Verify policy'}")
    draw_wrapped(dl.get("summary") or "")
    draw_wrapped(f"Eligibility Basis: {el.get('outcome')} — {el.get('summary')}")
    draw_wrapped(f"Readiness Score Breakdown: {intelligence['readiness']['readiness_score']}% (Completeness {intelligence['readiness']['completeness_points']} + Verification {intelligence['readiness']['verification_points']} - Contradiction Penalty {intelligence['readiness']['contradiction_penalty']})")
    y += 6

    # 4. Missing Requirements & Contradictions
    draw_heading(f"4. Missing Requirements ({intelligence['gaps']['missing_count']}) & Contradictions ({intelligence['contradictions']['contradiction_count']})")
    if intelligence["gaps"]["missing_items"]:
        for m in intelligence["gaps"]["missing_items"]:
            draw_wrapped(f"[MISSING - {m['priority']}] {m['label']}: {m['reason']}", indent=8)
    else:
        draw_wrapped("All baseline checklist documents appear present.", indent=8)
    for c in intelligence["contradictions"]["contradictions"]:
        draw_wrapped(f"[CONTRADICTION - {c['severity']}] {c['message']}", color=(0.65, 0.1, 0.1), indent=8)
    y += 6

    # 5. Uploaded Documents Index
    draw_heading(f"5. Uploaded Documents Index ({len(documents)})")
    if documents:
        for idx, d in enumerate(documents, start=1):
            gps_txt = (
                f" | GPS: {d['gps_latitude']:.4f}, {d['gps_longitude']:.4f}"
                if d.get("gps_consent") and d.get("gps_latitude") is not None
                else ""
            )
            dup_txt = " [DUPLICATE WARNING]" if d.get("is_duplicate") else ""
            draw_wrapped(
                f"{idx}. {d['original_filename']} [{d['document_type']}]{dup_txt} | Uploaded: {str(d.get('created_at', ''))[:16]}{gps_txt}",
                indent=6,
            )
            if d.get("description"):
                draw_wrapped(f"   Farmer note: {d['description']}", fontsize=8.4, color=(0.3, 0.35, 0.4), indent=10)
    else:
        draw_wrapped("No documents uploaded yet.", indent=8)
    y += 6

    # 6. Cross-Document Reconciliation Matrix (Reject-Prevention Audit)
    if reconciliation and reconciliation.get("rows"):
        draw_heading(
            f"6. Cross-Document Verification ({reconciliation['match_count']} Match / {reconciliation['mismatch_count']} Mismatch / {reconciliation['warning_count']} Warning)"
        )
        for row in reconciliation["rows"]:
            col = (0.65, 0.1, 0.1) if row["status"] == "MISMATCH" else (0.55, 0.30, 0.05) if row["status"] == "WARNING" else (0.06, 0.36, 0.23) if row["status"] == "MATCH" else (0.3, 0.35, 0.4)
            draw_wrapped(f"[{row['status']}] {row['field']}: {row['note']}", fontsize=8.6, color=col, indent=6)
        y += 6

    # 7. Chronological Evidence Timeline
    draw_heading(f"7. Chronological Timeline ({len(timeline)} events)")
    for ev in timeline[:16]:
        draw_wrapped(f"{str(ev.get('timestamp', ''))[:16]}  |  [{ev.get('category')}] {ev.get('title')} — {ev.get('detail') or ''}", fontsize=8.4, indent=6)
    y += 6

    # 8. Draft Intimation Letter
    draw_heading("8. Draft Crop-Loss Intimation Letter")
    draw_wrapped(intimation_letter, fontsize=8.4, indent=4)

    # Footer on every page
    for i, p in enumerate(doc, start=1):
        p.insert_text(
            (margin, 822),
            f"Generated by ClaimSaathi (Farmer Preparation Assistant)  |  Page {i} of {len(doc)}",
            fontsize=7.5,
            color=(0.45, 0.48, 0.52),
        )

    pdf_bytes = doc.tobytes()
    doc.close()
    return pdf_bytes
