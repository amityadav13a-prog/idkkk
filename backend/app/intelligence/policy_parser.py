"""Lightweight deterministic policy metadata extraction from uploaded policy PDF text."""

import re
from typing import Any


def parse_policy_metadata_from_text(text: str, fallback_crop: str | None = None) -> dict[str, Any]:
    """Extract policy number, scheme, intimation hours, and dates safely (never invents clauses)."""
    raw = text or ""
    low = raw.lower()

    if "rwbcis" in low or "weather based" in low:
        scheme = "RWBCIS (Extracted from uploaded policy)"
    elif "pmfby" in low or "pradhan mantri fasal bima" in low:
        scheme = "PMFBY (Extracted from uploaded policy)"
    else:
        scheme = "Crop Insurance Policy (Uploaded PDF)"

    pol_match = re.search(
        r"policy\s*(?:no\.?|number)\s*[:\-]?\s*([A-Za-z0-9][A-Za-z0-9\-/]{4,40})",
        raw,
        re.IGNORECASE,
    )
    policy_number = pol_match.group(1).strip() if pol_match else None

    hrs_match = re.search(r"(\d{2,3})\s*(?:hours|hrs|hour)\b", raw, re.IGNORECASE)
    intimation_hours = int(hrs_match.group(1)) if hrs_match else None

    iso_dates = re.findall(r"\b(20\d{2}-\d{2}-\d{2})\b", raw)
    coverage_start = iso_dates[0] if len(iso_dates) >= 2 else None
    coverage_end = iso_dates[1] if len(iso_dates) >= 2 else None

    sum_match = re.search(r"sum\s+insured\s*[:\-]?\s*(?:INR|Rs\.?|₹)?\s*([\d,]{4,12})", raw, re.IGNORECASE)
    sum_insured = float(sum_match.group(1).replace(",", "")) if sum_match else None

    conditions: dict[str, Any] = {
        "extracted_from_uploaded_pdf": True,
    }
    if intimation_hours:
        conditions["intimation_window_hours"] = intimation_hours
        conditions["deadline_clause_ref"] = f"Extracted from uploaded policy PDF ({intimation_hours}-hour mention)"

    # Pull up to 3 lines referencing coverage / exclusions
    coverage_lines = [
        ln.strip()[:140]
        for ln in raw.splitlines()
        if any(k in ln.lower() for k in ["covers", "covered", "inundation", "rainfall", "hailstorm", "calamity"])
    ][:3]
    excl_lines = [
        ln.strip()[:140]
        for ln in raw.splitlines()
        if any(k in ln.lower() for k in ["exclude", "exclusion", "not covered", "negligence"])
    ][:3]
    if coverage_lines:
        conditions["coverage_risks"] = coverage_lines
    if excl_lines:
        conditions["exclusions"] = excl_lines

    return {
        "policy_number": policy_number,
        "scheme_name": scheme,
        "crop_name": fallback_crop,
        "coverage_start_date": coverage_start,
        "coverage_end_date": coverage_end,
        "sum_insured_inr": sum_insured,
        "extracted_conditions": conditions,
    }
