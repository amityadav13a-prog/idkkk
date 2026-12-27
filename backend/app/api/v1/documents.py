"""Secure document upload, extraction, duplicate detection, GPS consent, and descriptions."""

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from app.core.auth import CurrentUser, SettingsDep
from app.core.db import db_session, from_json, new_id, now_iso, row_to_dict, to_json
from app.integrations.document_parser import (
    DocumentValidationError,
    classify_document_deterministic,
    extract_document_content,
    save_private_document,
)
from app.intelligence.engine import (
    calculate_policy_deadline,
    compute_readiness_score,
    detect_contradictions,
    detect_evidence_gaps,
    evaluate_eligibility,
)
from app.intelligence.policy_parser import parse_policy_metadata_from_text
from app.services.lifecycle import log_audit_event

router = APIRouter(prefix="/documents", tags=["Documents"])

DOC_SELECT = (
    "id, claim_id, policy_id, original_filename, mime_type, file_size_bytes, "
    "sha256_checksum, document_type, extraction_status, extraction_method, "
    "extraction_confidence, description, gps_latitude, gps_longitude, "
    "gps_accuracy_m, gps_consent, is_duplicate, created_at"
)


class DocumentUpdateRequest(BaseModel):
    description: str | None = Field(default=None, max_length=600)
    document_type: str | None = Field(default=None, max_length=60)


@router.get("")
def list_documents(user: CurrentUser, settings: SettingsDep, claim_id: str | None = None) -> list[dict]:
    with db_session(settings.db_path) as conn:
        if claim_id:
            rows = conn.execute(
                f"SELECT {DOC_SELECT} FROM documents WHERE farmer_id = ? AND claim_id = ? ORDER BY created_at DESC",
                (user["id"], claim_id),
            ).fetchall()
        else:
            rows = conn.execute(
                f"SELECT {DOC_SELECT} FROM documents WHERE farmer_id = ? ORDER BY created_at DESC",
                (user["id"],),
            ).fetchall()
    return [dict(r) for r in rows]


@router.post("/upload", status_code=status.HTTP_201_CREATED)
async def upload_document(
    user: CurrentUser,
    settings: SettingsDep,
    file: UploadFile = File(...),  # noqa: B008
    claim_id: str | None = Form(default=None),
    document_type_override: str | None = Form(default=None),
    description: str | None = Form(default=None),
    gps_latitude: float | None = Form(default=None),
    gps_longitude: float | None = Form(default=None),
    gps_accuracy_m: float | None = Form(default=None),
    gps_consent: bool = Form(default=False),
) -> dict:
    content = await file.read()
    try:
        saved = save_private_document(
            content,
            file.filename or "document",
            file.content_type,
            storage_root=settings.upload_path,
            farmer_id=user["id"],
            max_size_mb=settings.max_upload_size_mb,
        )
    except DocumentValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    extracted = extract_document_content(saved["full_path"], saved["mime_type"])
    auto_type, auto_conf = classify_document_deterministic(saved["original_filename"], extracted["text"])
    doc_type = (document_type_override or "").strip().upper() or auto_type

    # Only store GPS coordinates when farmer gave explicit consent
    stored_lat = gps_latitude if gps_consent else None
    stored_lon = gps_longitude if gps_consent else None
    stored_acc = gps_accuracy_m if gps_consent else None

    doc_id = new_id()
    now = now_iso()
    warnings: list[str] = []
    is_duplicate = 0

    with db_session(settings.db_path) as conn:
        if claim_id:
            if not conn.execute("SELECT id FROM claims WHERE id = ? AND farmer_id = ?", (claim_id, user["id"])).fetchone():
                raise HTTPException(status_code=404, detail="Claim not found or unauthorized.")
            dup = conn.execute(
                "SELECT original_filename FROM documents WHERE claim_id = ? AND sha256_checksum = ?",
                (claim_id, saved["sha256_checksum"]),
            ).fetchone()
            if dup:
                is_duplicate = 1
                warnings.append(f"Duplicate file detected — matches previously uploaded '{dup['original_filename']}'.")

        if extracted["confidence"] < 0.4 and saved["mime_type"] == "application/pdf":
            warnings.append("Low readable text detected (possibly scanned or blurry PDF). Please upload a clearer copy if needed.")

        conn.execute(
            """
            INSERT INTO documents (
              id, farmer_id, claim_id, storage_path, original_filename, mime_type,
              file_size_bytes, sha256_checksum, document_type, extraction_status,
              extraction_method, extraction_confidence, extracted_text, pages_json,
              description, gps_latitude, gps_longitude, gps_accuracy_m, gps_consent, is_duplicate,
              created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                doc_id, user["id"], claim_id, saved["storage_path"], saved["original_filename"],
                saved["mime_type"], saved["file_size_bytes"], saved["sha256_checksum"],
                doc_type, extracted["status"], extracted["method"],
                max(extracted["confidence"], auto_conf) if extracted["status"] == "COMPLETED" else 0.0,
                extracted["text"], to_json(extracted["pages"]),
                (description or "").strip() or None,
                stored_lat, stored_lon, stored_acc, 1 if gps_consent else 0, is_duplicate,
                now, now,
            ),
        )
        if claim_id:
            conn.execute(
                """
                INSERT INTO evidence_items (
                  id, claim_id, document_id, fact_key, fact_value, source_page,
                  extraction_method, confidence, verification_status, notes, extracted_at
                ) VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?)
                """,
                (
                    new_id(), claim_id, doc_id, doc_type.lower(),
                    f"Uploaded {saved['original_filename']}" + (f" — {description.strip()}" if description else ""),
                    extracted["method"], extracted["confidence"],
                    "UNVERIFIED" if is_duplicate or extracted["confidence"] < 0.4 else "CORROBORATED",
                    "; ".join(warnings) if warnings else extracted["note"],
                    now,
                ),
            )
            if doc_type == "LAND_RECORD":
                conn.execute(
                    "DELETE FROM evidence_items WHERE claim_id = ? AND fact_key = 'land_record_khasra' AND verification_status = 'MISSING'",
                    (claim_id,),
                )

            # Auto-create & link policy record when farmer uploads a POLICY_DOCUMENT
            claim_row = row_to_dict(conn.execute("SELECT * FROM claims WHERE id = ? AND farmer_id = ?", (claim_id, user["id"])).fetchone())
            if claim_row and doc_type == "POLICY_DOCUMENT" and not claim_row.get("policy_id"):
                meta = parse_policy_metadata_from_text(extracted["text"], fallback_crop=claim_row.get("crop_name"))
                new_pol_id = new_id()
                conn.execute(
                    """
                    INSERT INTO policies (
                      id, farmer_id, policy_number, scheme_name, crop_name,
                      coverage_start_date, coverage_end_date, sum_insured_inr,
                      extracted_conditions, created_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        new_pol_id, user["id"], meta["policy_number"], meta["scheme_name"], meta["crop_name"],
                        meta["coverage_start_date"], meta["coverage_end_date"], meta["sum_insured_inr"],
                        to_json(meta["extracted_conditions"]), now, now,
                    ),
                )
                conn.execute("UPDATE claims SET policy_id = ?, updated_at = ? WHERE id = ?", (new_pol_id, now, claim_id))
                conn.execute("UPDATE documents SET policy_id = ? WHERE id = ?", (new_pol_id, doc_id))
                claim_row["policy_id"] = new_pol_id
                warnings.append(f"Policy auto-linked from uploaded PDF: {meta['scheme_name']}.")

            # Recompute readiness score & eligibility right away on every upload!
            if claim_row:
                farm = row_to_dict(conn.execute("SELECT * FROM farms WHERE id = ?", (claim_row["farm_id"],)).fetchone()) if claim_row.get("farm_id") else None
                policy = row_to_dict(conn.execute("SELECT * FROM policies WHERE id = ?", (claim_row["policy_id"],)).fetchone()) if claim_row.get("policy_id") else None
                if policy:
                    policy["extracted_conditions"] = from_json(policy.get("extracted_conditions"), {})
                c_docs = [dict(r) for r in conn.execute("SELECT * FROM documents WHERE claim_id = ?", (claim_id,)).fetchall()]
                c_ev = [dict(r) for r in conn.execute("SELECT * FROM evidence_items WHERE claim_id = ?", (claim_id,)).fetchall()]
                gaps = detect_evidence_gaps(c_docs, c_ev, claim_row, policy)
                contras = detect_contradictions(claim_row, farm, policy, c_ev)
                deadline = calculate_policy_deadline(claim_row, policy)
                elig = evaluate_eligibility(claim_row, policy, gaps, contras, deadline)
                readiness = compute_readiness_score(gaps, contras, c_ev)
                conn.execute(
                    "UPDATE claims SET eligibility_status = ?, readiness_score = ?, updated_at = ? WHERE id = ?",
                    (elig["outcome"], readiness["readiness_score"], now, claim_id),
                )

            log_audit_event(
                conn, claim_id, "DOCUMENT_UPLOADED", actor_id=user["id"], actor_type="FARMER",
                detail=f"Uploaded {saved['original_filename']} ({doc_type})." + (" [DUPLICATE]" if is_duplicate else ""),
            )
        row = row_to_dict(conn.execute(f"SELECT {DOC_SELECT}, extracted_text FROM documents WHERE id = ?", (doc_id,)).fetchone())
    return {"document": row, "extraction_note": extracted["note"], "warnings": warnings}


@router.patch("/{document_id}")
def update_document_metadata(
    document_id: str, payload: DocumentUpdateRequest, user: CurrentUser, settings: SettingsDep
) -> dict:
    with db_session(settings.db_path) as conn:
        doc = row_to_dict(
            conn.execute("SELECT * FROM documents WHERE id = ? AND farmer_id = ?", (document_id, user["id"])).fetchone()
        )
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found.")
        updates = {}
        if payload.description is not None:
            updates["description"] = payload.description.strip() or None
        if payload.document_type:
            updates["document_type"] = payload.document_type.strip().upper()
        if updates:
            updates["updated_at"] = now_iso()
            cols = ", ".join(f"{k} = ?" for k in updates)
            conn.execute(f"UPDATE documents SET {cols} WHERE id = ?", list(updates.values()) + [document_id])
        return dict(conn.execute(f"SELECT {DOC_SELECT} FROM documents WHERE id = ?", (document_id,)).fetchone())


@router.get("/{document_id}/download")
def download_document(document_id: str, user: CurrentUser, settings: SettingsDep) -> FileResponse:
    with db_session(settings.db_path) as conn:
        doc = row_to_dict(
            conn.execute("SELECT * FROM documents WHERE id = ? AND farmer_id = ?", (document_id, user["id"])).fetchone()
        )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    full_path = settings.upload_path / doc["storage_path"]
    if not full_path.exists():
        raise HTTPException(status_code=404, detail="Stored file not found on disk.")
    return FileResponse(path=str(full_path), filename=doc["original_filename"], media_type=doc["mime_type"])


@router.get("/{document_id}")
def get_document(document_id: str, user: CurrentUser, settings: SettingsDep) -> dict:
    with db_session(settings.db_path) as conn:
        doc = row_to_dict(
            conn.execute("SELECT * FROM documents WHERE id = ? AND farmer_id = ?", (document_id, user["id"])).fetchone()
        )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    doc["pages"] = from_json(doc.get("pages_json"), [])
    return doc


@router.post("/{document_id}/analyze-photo")
def analyze_damage_photo(document_id: str, user: CurrentUser, settings: SettingsDep) -> dict:
    """Analyze an uploaded JPG/PNG crop damage photo using Gemini multimodal Vision."""
    from app.ai.providers.base import AIProviderError
    from app.ai.providers.gemini_provider import GeminiProvider

    with db_session(settings.db_path) as conn:
        doc = row_to_dict(
            conn.execute(
                "SELECT * FROM documents WHERE id = ? AND farmer_id = ?",
                (document_id, user["id"]),
            ).fetchone()
        )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    if doc["mime_type"] not in {"image/jpeg", "image/png"}:
        raise HTTPException(status_code=400, detail="Photo AI analysis supports JPG and PNG images only.")

    full_path = settings.upload_path / doc["storage_path"]
    if not full_path.exists():
        raise HTTPException(status_code=404, detail="Image file not found on disk.")

    provider = GeminiProvider(settings)
    if not provider.is_configured():
        raise HTTPException(status_code=503, detail="Gemini API is not configured in backend/.env.")

    prompt = (
        "You are ClaimSaathi Evidence Vision assistant for Indian agricultural insurance. "
        "Inspect this image honestly in 4 short bullet points:\n"
        "1) What is visibly shown (crop, waterlogging, lodging, hail damage, OR if it is an illustrative diagram/chart/non-field image say so clearly!)\n"
        "2) Visual quality & whether it looks sufficient for a surveyor.\n"
        "3) One suggestion for taking stronger field evidence.\n"
        "4) Reminder: AI image analysis is contextual only and NOT definitive proof of insured loss."
    )
    try:
        resp = provider.analyze_image(full_path.read_bytes(), doc["mime_type"], prompt)
    except AIProviderError as exc:
        raise HTTPException(status_code=502, detail=str(exc)) from exc

    now = now_iso()
    if doc.get("claim_id"):
        with db_session(settings.db_path) as conn:
            conn.execute(
                """
                INSERT INTO evidence_items (
                  id, claim_id, document_id, fact_key, fact_value, source_page,
                  extraction_method, confidence, verification_status, notes, extracted_at
                ) VALUES (?, ?, ?, 'ai_photo_observation', ?, 1, ?, 0.65, 'UNVERIFIED', ?, ?)
                """,
                (
                    new_id(), doc["claim_id"], doc["id"],
                    resp.text[:350], f"gemini_vision:{resp.model}",
                    "AI visual observation only — NOT definitive proof of crop damage.", now,
                ),
            )
            conn.execute(
                """
                INSERT INTO agent_runs (
                  id, claim_id, agent_name, input_summary, selected_tool,
                  tool_arguments, tool_result, execution_status, created_at
                ) VALUES (?, ?, 'evidence', ?, 'extract_evidence', ?, ?, 'SUCCEEDED', ?)
                """,
                (
                    new_id(), doc["claim_id"],
                    f"Gemini Vision analyzed photo {doc['original_filename']}",
                    to_json({"document_id": doc["id"]}),
                    to_json({"observation_preview": resp.text[:300], "model": resp.model}),
                    now,
                ),
            )
    return {
        "document_id": doc["id"],
        "filename": doc["original_filename"],
        "model": resp.model,
        "observation": resp.text,
        "disclaimer": "AI visual observation is contextual assistance only — NOT definitive proof of crop damage.",
    }


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(document_id: str, user: CurrentUser, settings: SettingsDep) -> None:
    with db_session(settings.db_path) as conn:
        doc = row_to_dict(
            conn.execute("SELECT * FROM documents WHERE id = ? AND farmer_id = ?", (document_id, user["id"])).fetchone()
        )
        if not doc:
            raise HTTPException(status_code=404, detail="Document not found.")
        conn.execute("DELETE FROM documents WHERE id = ? AND farmer_id = ?", (document_id, user["id"]))
    full_path = settings.upload_path / doc["storage_path"]
    if full_path.exists():
        full_path.unlink(missing_ok=True)
