"""Add FY2023 government support, debt balances and macro series from the older documents.

Source: sources/verified/reports_and_market.json (CMU Annual Report FY2024, debt reviews, SBP,
New York Fed), where every value carries its document and page or cell.
"""

from __future__ import annotations

import json
from pathlib import Path

from etl.extract_cmu_onepagers import BANK_IDS

SOURCE = Path(__file__).resolve().parents[2] / "sources" / "verified" / "reports_and_market.json"
REPORT_ID = "CMU-AAR-FY24"
YEAR = 2023
# PIA Holding did not exist in FY2023; the sheet for that year is the airline corporation.
SKIP = {"piahcla"}
FLOW_KEYS = {
    "subsidies_pkr_m": "subsidies",
    "grants_pkr_m": "grants",
    "equity_injection_pkr_m": "equity_injection",
    "govt_loans_pkr_m": "loans_in_year",
    "dividends_paid_pkr_m": "dividend",
    "taxes_paid_pkr_m": "tax_revenue",
    "other_tax_contribution_pkr_m": "other_tax",
    "markup_accrued_pkr_m": "markup_accrued",
}
COMMODITY_EXCLUDED = {2023, 2024}
GUARANTEE_FIELDS = ("total_guarantee_stock_pkr_b", "total_new_guarantees_flow_pkr_b")
COMMODITY_NOTE = (
    "(Excludes commodity-operation guarantees, Rs 1,461bn outstanding at June 2024 "
    "(DMO-ADR-FY24 p.26); FY2025 onwards include them, so the totals are not comparable.)"
)
COMMODITY_INCLUDED_NOTE = "(Includes commodity-operation guarantees.)"
RESTATED_NOTE = (
    "FY2023 government figures are as restated in the CMU FY2024 report; the FY2023 report "
    "printed different amounts for several enterprises. Lines the FY2025 report restated are left blank."
)


# The year the FY2024 report is the own-year report for.
FY2024 = 2024


def load() -> dict:
    return json.loads(SOURCE.read_text(encoding="utf-8"))


def printed(government: dict, key: str) -> float | None:
    """A printed dash is a reported nil; a blank cell is not reported."""
    values = government.get(key, {})
    if str(YEAR) not in values:
        return None
    return values[str(YEAR)] or 0.0


def comparable(older: dict, latest: dict) -> dict:
    """Drop FY2023 lines whose FY2024 amount the FY2025 report changed."""
    restated = {
        key for key, values in older.items()
        if "2024" in values and "2024" in latest.get(key, {})
        and abs((values["2024"] or 0.0) - (latest[key]["2024"] or 0.0))
        > max(2.0, 0.005 * abs(latest[key]["2024"] or 0.0))
    }
    if restated & set(FLOW_KEYS):
        restated.add("net_flows")
    return {key: values for key, values in older.items() if key not in restated}


def flow_record(sid: str, page: dict, period_type: str, latest: dict) -> dict | None:
    government = comparable(page["government"], latest)
    if not any(government.get(key, {}).get(str(YEAR)) for key in FLOW_KEYS.values()):
        return None
    net_flows = printed(government, "net_flows")
    return {
        "soe_id": sid, "fiscal_year": YEAR, "period_type": period_type,
        **{field: printed(government, key) for field, key in FLOW_KEYS.items()},
        "guarantee_called_pkr_m": None,
        "cdl_principal_repaid_pkr_m": None,
        "cdl_markup_paid_pkr_m": None,
        "guarantee_fee_paid_pkr_m": None,
        "net_fiscal_support_pkr_m": None if net_flows is None else 0.0 - net_flows,
        "data_status": "verified_public",
        "source_doc_id": REPORT_ID,
        "source_page": page["pdf_page"],
    }


def balances(sid: str, page: dict, latest: dict) -> dict:
    """Debt, pension and interest balances at the end of FY2023, where printed."""
    government = comparable(page["government"], latest)
    parts = [printed(government, k) for k in ("loans_outstanding", "bank_loan", "other_loan")]
    known = [p for p in parts if p is not None]
    debt = sum(known) if len(known) == len(parts) and any(known) else None
    values = {
        "total_debt_pkr_m": debt if sid not in BANK_IDS else None,
        "unfunded_pension_pkr_m": printed(government, "pension") or None,
        "accrued_interest_pkr_m": printed(government, "accrued_interest") or None,
    }
    return {field: value for field, value in values.items() if value is not None}


def with_balances(record: dict, pages: dict, latest: dict) -> dict:
    sid = record["soe_id"]
    if record["fiscal_year"] != YEAR or sid in SKIP or sid not in pages:
        return record
    values = balances(sid, pages[sid], latest.get(sid, {}).get("government", {}))
    if not values:
        return record
    where = f"{REPORT_ID} p.{pages[sid]['pdf_page']}"
    return {
        **record,
        **values,
        "field_sources": {**record["field_sources"], **dict.fromkeys(values, where)},
        "source_note": f"{record['source_note']} {RESTATED_NOTE}",
    }


def merge_macro(rows: list[dict]) -> list[dict]:
    """Overlay every value the older documents supply, with its own citation."""
    extra = load()["macro"]
    merged = []
    for row in rows:
        found = {
            field: item
            for field, item in extra.get(str(row["fiscal_year"]), {}).items()
            if field in row and item.get("value") is not None
        }
        citations = {
            field: " ".join(filter(None, [
                item["doc_id"],
                f"p.{item['page']}" if item.get("page") else item.get("cell"),
                f"({item['note']})"
                if item.get("note") and not item["note"].startswith("Excludes commodity") else None,
            ]))
            for field, item in found.items()
        }
        cited = {**row["field_sources"], **citations}
        if row["fiscal_year"] in COMMODITY_EXCLUDED:
            cited = {
                field: f"{ref} {COMMODITY_NOTE}" if field in GUARANTEE_FIELDS else ref
                for field, ref in cited.items()
            }
        elif "total_guarantee_stock_pkr_b" in cited:
            stock = cited["total_guarantee_stock_pkr_b"]
            cited = {**cited, "total_guarantee_stock_pkr_b": f"{stock} {COMMODITY_INCLUDED_NOTE}"}
        merged.append({
            **row,
            **{field: item["value"] for field, item in found.items()},
            "field_sources": cited,
        })
    return merged
