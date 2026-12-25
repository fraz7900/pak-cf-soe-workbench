"""Build the public dataset from primary documents only.

Rules:
- Every figure carries a source document and PDF page.
- A figure the documents do not give is None. Nothing is estimated or back-filled.
- Sums and sign changes are the only derivations, and each is named in the record note.

Run: uv run python -m etl.build_verified_data
(after `etl.extract_cmu_onepagers` has refreshed sources/cmu_fy2025_onepagers.json)
"""

from __future__ import annotations

import json
from pathlib import Path

from etl import merge_accounts, merge_reports
from etl.audit_labels import labelled
from etl.extract_cmu_onepagers import BANK_IDS as BANKS
from etl import verified_reference as ref
from etl.statute_texts import statute_texts

ROOT = Path(__file__).resolve().parents[2]
ONEPAGERS = ROOT / "sources" / "cmu_fy2025_onepagers.json"
LEGAL = ROOT / "sources" / "verified" / "legal_clauses.json"
REVIEW_DIFFERENCES = ROOT / "sources" / "verified" / "review_differences.json"
DATA_DIR = ROOT.parents[1] / "apps" / "web" / "public" / "data"

AAR = "CMU-AAR-FY25"
VERIFIED = "verified_public"
YEARS = (2025, 2024, 2023)
SUPPORT_YEARS = (2025, 2024)
BALANCE_DATE = "2025-06-30"
TOTALS_TOLERANCE_PKR_M = 2.0
# The lines that are money moving in a year; the rest of the government column is balances.
FLOW_LINES = (
    "subsidies", "grants", "equity_injection", "loans_in_year",
    "other_tax", "tax_revenue", "dividend", "markup_accrued",
)
# Enterprises whose debt balances are struck at a date other than 30 June 2025.
BALANCE_DATE_OVERRIDES = {
    "passco": "2025-03-31", "piahcla": "2024-12-31", "ssgc": "2025-03-31", "usc": "2024-12-31",
}


def cell(block: dict, key: str, year: int) -> float | None:
    return block.get(key, {}).get(str(year))


def block_reported(government: dict, year: int) -> bool:
    """A column made only of dashes means the report gives nothing for that year."""
    return any(values.get(str(year)) for values in government.values())


def nil_as_unknown(value: float | None) -> float | None:
    """For balances such as pensions, a dash is 'not given' rather than a true zero."""
    return value if value else None


def master_record(sid: str, page: dict | None) -> dict:
    name, short_name = ref.NAMES[sid]
    record = {
        "soe_id": sid, "name": name, "short_name": short_name, "sector": "Not reported",
        "administrative_ministry": None, "cf_desk": None, "incorporation": None,
        "legal_form": None, "ifrs_regime": None, "soe_category": None,
        "cmu_company_type": None, "is_psx_listed": None,
        "psx_symbol": None, "in_pswf_schedule_i": None if sid == "pswf" else sid in ref.PSWF_SCHEDULE_I,
        "federal_ownership_pct": None, "cmu_triage_tier": None,
        "source_doc_id": None, "source_page": None,
    }
    if page is None:
        return record
    header = page["header"]
    incorporation = header["incorporation"]
    ministry_note = ref.MINISTRY_NOTES.get(sid)
    return {
        **record,
        "sector": header["sector"],
        "administrative_ministry": (
            f"{header['ministry']} ({ministry_note})" if ministry_note else header["ministry"]
        ),
        "incorporation": incorporation,
        "legal_form": None if sid in ref.LEGAL_FORM_UNKNOWN else ref.LEGAL_FORMS.get(incorporation),
        "is_psx_listed": incorporation.startswith("Listed") if incorporation else None,
        "federal_ownership_pct": header["government_share_pct"],
        "cmu_company_type": header["company_type"],
        "source_doc_id": AAR,
        "source_page": page["pdf_page"],
    }


def period_for(sid: str, year: int) -> str:
    return ref.PERIODS.get((sid, year), "FY")


def statement_note(sid: str, page: dict, year: int) -> str:
    notes = ["As reported in the CMU Annual Aggregate Report FY2025 (cut-off 31 Oct 2025)."]
    if year == 2025 and page["header"]["accounts"] == "Annual Unaudited":
        notes.append("Accounts unaudited.")
    if sid in ref.ENTITY_NOTES:
        notes.append(ref.ENTITY_NOTES[sid])
    return " ".join(notes)


def total_debt(sid: str, government: dict, year: int) -> float | None:
    if sid in BANKS or year not in SUPPORT_YEARS or not block_reported(government, year):
        return None
    parts = [cell(government, key, year) for key in ("loans_outstanding", "bank_loan", "other_loan")]
    present = [p for p in parts if p is not None]
    # Three dashes may mean repaid or simply not broken out, so the total is not reported.
    if len(present) != len(parts) or not any(present):
        return None
    return sum(present)


def withhold(sid: str, record: dict) -> dict:
    """Blank the fields the report prints misleadingly, and say why on the record."""
    fields, reason = ref.WITHHELD.get((sid, record["fiscal_year"]), ((), ""))
    if not fields:
        return record
    return {**record, **dict.fromkeys(fields), "source_note": f"{record['source_note']} {reason}"}


def with_stated_opinion(record: dict) -> dict:
    stated = ref.STATED_OPINIONS.get((record["soe_id"], record["fiscal_year"]))
    if not stated:
        return record
    opinion, citation, note = stated
    return {
        **record,
        "audit_opinion": opinion,
        "source_note": f"{record['source_note']} {note}",
        "field_sources": {**record["field_sources"], "audit_opinion": citation},
    }


def financial_record(sid: str, page: dict, year: int) -> dict | None:
    statement, government = page["statement"], page["government"]
    total_assets = cell(statement, "total_assets", year)
    if not total_assets:
        return None

    def line(key: str) -> float | None:
        return cell(statement, key, year)

    is_bank = sid in BANKS
    pbt, finance_cost = line("profit_before_tax"), line("finance_cost")
    ebit = None if is_bank or pbt is None or finance_cost is None else pbt + finance_cost
    has_support = year in SUPPORT_YEARS
    unaudited = year == 2025 and page["header"]["accounts"] == "Annual Unaudited"
    audited = year == 2025 and page["header"]["accounts"] == "Annual Audited"
    note = statement_note(sid, page, year)
    if ebit is not None:
        note += " EBIT = profit before tax + finance cost."
    debt = total_debt(sid, government, year)
    if debt is not None:
        note += " Total debt = government loans outstanding + bank loans + other loans."
    record = {
        "soe_id": sid, "fiscal_year": year, "period_type": period_for(sid, year),
        "revenue_pkr_m": nil_as_unknown(line("revenue")),
        "cost_of_sales_pkr_m": line("cost_of_sales"),
        "operating_expenses_pkr_m": line("operating_expenses"),
        "payroll_expense_pkr_m": None,
        # A bank sheet prints two different lines called "Operating Profit", so neither is used.
        "operating_profit_pkr_m": None if is_bank else line("operating_profit"),
        "other_expenses_pkr_m": line("other_expenses"),
        "other_income_pkr_m": line("other_income"),
        "ebitda_pkr_m": None,
        "ebit_pkr_m": ebit,
        "finance_cost_pkr_m": finance_cost,
        "profit_before_tax_pkr_m": pbt,
        "tax_expense_pkr_m": line("tax"),
        "net_profit_pkr_m": line("net_profit"),
        "total_assets_pkr_m": total_assets,
        "current_assets_pkr_m": line("current_assets"),
        "cash_equiv_pkr_m": None,
        "total_liabilities_pkr_m": line("total_liabilities"),
        "current_liabilities_pkr_m": line("current_liabilities"),
        "total_debt_pkr_m": debt,
        "total_equity_pkr_m": line("total_equity"),
        # A dash here means the report folded the balance into "Others".
        "accumulated_profit_pkr_m": nil_as_unknown(line("accumulated")),
        "unfunded_pension_pkr_m": nil_as_unknown(cell(government, "pension", year)) if has_support else None,
        "accrued_interest_pkr_m": nil_as_unknown(cell(government, "accrued_interest", year)) if has_support else None,
        "audit_opinion": "Unaudited" if unaudited else None,
        "audit_status": "Audited" if audited else None,
        "data_status": VERIFIED, "source_doc_id": AAR, "source_page": page["pdf_page"],
        "source_note": note,
        "field_sources": {},
    }
    return withhold(sid, with_stated_opinion(record))


def without_unreliable(record: dict) -> dict:
    """Blank every amount on a pro-rated or contradictory row, keeping the reason and any opinion."""
    reason = ref.UNRELIABLE.get((record["soe_id"], record["fiscal_year"]))
    if not reason:
        return record
    opinions = [s for s in record["source_note"].split(". ") if "opinion" in s]
    caveat = [ref.ENTITY_NOTES[record["soe_id"]]] if record["soe_id"] in ref.KEPT_WHEN_WITHHELD else []
    note = " ".join([reason, *(f"{s.rstrip('.')}." for s in opinions), *caveat])
    amounts = dict.fromkeys(key for key in record if key.endswith(("_pkr_m", "_pkr_b")))
    return {**record, **amounts, "audit_status": None, "field_sources": {}, "source_note": note}


def without_doubted_debt(record: dict) -> dict:
    """Runs after the older reports are merged, which add FY2023 debt of their own."""
    if record["soe_id"] not in ref.DEBT_WITHHELD:
        return record
    cited = {k: v for k, v in record["field_sources"].items() if k != "total_debt_pkr_m"}
    return {**record, "total_debt_pkr_m": None, "field_sources": cited}


def with_review_differences(record: dict, differences: list[dict]) -> dict:
    """Say where the report's written review gives another figure than the table value shown."""
    ours = [
        d for d in differences
        if (d["sid"], d["year"]) == (record["soe_id"], record["fiscal_year"])
        and record.get(d["field"]) is not None and record["source_doc_id"] == AAR
    ]
    if not ours:
        return record
    listed = "; ".join(
        f"{d['field'].removesuffix('_pkr_m').replace('_', ' ')} about PKR {d['review_pkr_m']:,.0f}m "
        f"(PDF page {d['review_pdf_page']})"
        for d in ours
    )
    note = (
        f"{record['source_note']} {ref.DISAGREES}: its own review of this company gives {listed}. "
        "The figures shown are those of the company table; check the company's accounts before relying on them."
    )
    return {**record, "source_note": note}


def reliable(record: dict) -> bool:
    return (record["soe_id"], record["fiscal_year"]) not in ref.UNRELIABLE


def check_totals(sid: str, government: dict, year: int) -> None:
    """Stop the build if the parts do not add up to the totals printed on the page."""
    def total(*keys: str) -> float:
        return sum(cell(government, key, year) or 0.0 for key in keys)

    outflow = total("subsidies", "grants", "equity_injection", "loans_in_year")
    inflow = total("other_tax", "tax_revenue", "dividend", "markup_accrued")
    for name, parts, key in (
        ("outflow", outflow, "total_outflow"),
        ("inflow", inflow, "total_inflow"),
        ("net flows", inflow - outflow, "net_flows"),
    ):
        printed = cell(government, key, year)
        if printed is not None and abs(parts - printed) > TOTALS_TOLERANCE_PKR_M:
            raise ValueError(f"{sid} FY{year} {name}: parts {parts} but page shows {printed}")


def flow_record(sid: str, page: dict, year: int) -> dict | None:
    government = page["government"]
    if not block_reported({k: v for k, v in government.items() if k in FLOW_LINES}, year):
        return None
    check_totals(sid, government, year)

    def line(key: str) -> float | None:
        return cell(government, key, year)

    net_flows = line("net_flows")
    return {
        "soe_id": sid, "fiscal_year": year, "period_type": period_for(sid, year),
        "subsidies_pkr_m": line("subsidies"),
        "grants_pkr_m": line("grants"),
        "equity_injection_pkr_m": line("equity_injection"),
        "govt_loans_pkr_m": line("loans_in_year"),
        "guarantee_called_pkr_m": None,
        "dividends_paid_pkr_m": line("dividend"),
        "taxes_paid_pkr_m": line("tax_revenue"),
        "other_tax_contribution_pkr_m": line("other_tax"),
        "markup_accrued_pkr_m": line("markup_accrued"),
        "cdl_principal_repaid_pkr_m": None,
        "cdl_markup_paid_pkr_m": None,
        "guarantee_fee_paid_pkr_m": None,
        # The report states flows TO government as positive; support is the opposite sign.
        "net_fiscal_support_pkr_m": None if net_flows is None else 0.0 - net_flows,
        "data_status": VERIFIED, "source_doc_id": AAR, "source_page": page["pdf_page"],
    }


def facility(sid: str, page: dict, code: str, instrument: str, amount: float, note: str) -> dict:
    return {
        "facility_id": f"{sid.upper()}-{code}", "soe_id": sid, "instrument_type": instrument,
        "as_of_date": BALANCE_DATE_OVERRIDES.get(sid, BALANCE_DATE),
        "currency": None, "principal_orig_ccy_m": None, "principal_pkr_m": amount,
        "guarantee_limit_pkr_m": None, "accrued_markup_pkr_m": None, "rate_type": None,
        "effective_rate_pct": None, "issue_fy": None, "maturity_year": None,
        "frdla_risk_weight_pct": None, "dmo_credit_band": None, "is_in_arrears": None,
        "status": None, "data_status": VERIFIED, "source_doc_id": AAR,
        "source_page": page["pdf_page"], "source_note": note,
    }


def debt_records(sid: str, page: dict) -> list[dict]:
    government = page["government"]
    records = []
    for code, instrument, key, note in ref.FACILITY_TYPES:
        # A guarantee is confirmed separately by the DMO pages; other balances come from the column.
        if (sid, 2025) in ref.UNRELIABLE and instrument != "Sovereign_Guarantee":
            continue
        amount = cell(government, key, 2025)
        if not amount or (sid in BANKS and instrument not in ("Other_Loan", "Sovereign_Guarantee")):
            continue
        record = facility(sid, page, code, instrument, amount, note)
        if period_for(sid, 2025) != "FY":
            record = {
                **record,
                "source_note": f"{note} From a part-year column; the report prints no balance date, so the end of that period is shown.",
            }
        if instrument == "Sovereign_Guarantee" and sid in ref.GUARANTEE_LIMITS_PKR_M:
            limit = ref.GUARANTEE_LIMITS_PKR_M[sid]
            record = {
                **record,
                "guarantee_limit_pkr_m": limit,
                "as_of_date": BALANCE_DATE,
                "source_note": f"{note} Limit from PDF pages 559-561.",
            }
        if sid == "piahcla" and instrument == "Sovereign_Guarantee":
            record = {**record, "as_of_date": BALANCE_DATE, "source_note": ref.PIA_GUARANTEE_NOTE}
        records.append(record)
    return records


def legal_corpus() -> dict:
    return json.loads(LEGAL.read_text(encoding="utf-8"))


def provenance(built: dict[str, list[dict]]) -> dict:
    documents = all_documents()
    sources = {}
    for name, records in built.items():
        cutoff, listed, status = ref.DATASET_SOURCES.get(name, ("2026-10-02", [], "verified_with_blanks"))
        sources[name] = (cutoff, sorted({*listed, *source_ids(records)}), status)
    datasets = {
        name: {
            "filename": f"{name}.json",
            "record_count": count,
            "cutoff_date": sources[name][0],
            "sources": [documents[doc] for doc in sources[name][1]],
            "verification_status": sources[name][2],
        }
        for name, count in ((n, len(records)) for n, records in built.items())
    }
    return {
        "schema_version": "0.2.0",
        "generated_at": ref.BUILD_DATE,
        "cutoff_date": "2026-06-30",
        "notes": ref.PROVENANCE_NOTES,
        "datasets": datasets,
    }


def government_history(pages: dict) -> list[dict]:
    """FY2023 support, which only the FY2024 report gives."""
    older = merge_reports.load()["fy2024_report"]
    return [
        record for sid, page in older.items()
        if sid in pages and sid not in merge_reports.SKIP
        and (record := merge_reports.flow_record(
            sid, page, period_for(sid, merge_reports.YEAR), pages[sid]["government"]))
    ]


def year_noted(record: dict) -> dict:
    note = ref.YEAR_NOTES.get((record["soe_id"], record["fiscal_year"]))
    return {**record, "source_note": f"{record['source_note']} {note}"} if note else record


def with_audit_label(record: dict, older: dict) -> dict:
    """Company accounts carry their own opinion; report rows take the label of their year's report."""
    sid, year = record["soe_id"], record["fiscal_year"]
    if record["source_doc_id"] != AAR:
        return record
    if year == merge_reports.FY2024 and sid in older:
        page = older[sid]
        printed = {key: values.get(str(year)) for key, values in page["statement"].items()}
        return labelled(record, page["header"].get("accounts"), page["pdf_page"], printed)
    if year == merge_reports.YEAR and sid in ref.FY2023_LABELS:
        page_number, label, printed = ref.FY2023_LABELS[sid]
        return labelled(record, label, page_number, printed)
    return record


def statements(pages: dict) -> list[dict]:
    cmu = [
        record for sid, page in pages.items() for year in reversed(YEARS)
        if (record := financial_record(sid, page, year))
    ]
    older = merge_reports.load()["fy2024_report"]
    filled = [merge_reports.with_balances(r, older, pages) for r in merge_accounts.merge_financials(cmu)]
    shown = [without_doubted_debt(without_unreliable(year_noted(with_audit_label(r, older)))) for r in filled]
    differences = json.loads(REVIEW_DIFFERENCES.read_text(encoding="utf-8"))["differences"]
    checked = [with_review_differences(r, differences) for r in shown]
    return sorted(checked, key=lambda r: (list(ref.NAMES).index(r["soe_id"]), r["fiscal_year"]))


def build() -> dict[str, list[dict]]:
    pages = json.loads(ONEPAGERS.read_text(encoding="utf-8"))
    flows = [
        record for sid, page in pages.items() for year in reversed(SUPPORT_YEARS)
        if (record := flow_record(sid, page, year))
    ]
    return {
        "soes_master": [master_record(sid, pages.get(sid)) for sid in ref.NAMES],
        "financials_annual": statements(pages),
        "fiscal_flows": sorted(
            filter(reliable, flows + government_history(pages)),
            key=lambda r: (list(ref.NAMES).index(r["soe_id"]), r["fiscal_year"]),
        ),
        "debt_and_guarantees": [r for sid, page in pages.items() for r in debt_records(sid, page)],
        # No primary document supplied so far gives governance data per enterprise.
        "governance_compliance": [],
        "macro_frdla_params": merge_reports.merge_macro(ref.MACRO),
        "statutory_corpus": legal_corpus()["clauses"],
    }


def source_ids(records: list[dict]) -> list[str]:
    """Every document a dataset cites, on the record or on a single value."""
    cited = {r["source_doc_id"] for r in records if r.get("source_doc_id")}
    for record in records:
        for citation in record.get("field_sources", {}).values():
            cited.update(word for word in citation.split() if word in all_documents())
            cited.update(name for name in all_documents() if name.endswith(".pdf") and name in citation)
    return sorted(cited)


def all_documents() -> dict[str, str]:
    accounts = {
        account["source_doc"]: f"Company accounts ({account['source_doc']})"
        for account in merge_accounts.load()
    }
    return {**accounts, **merge_reports.load()["documents"], **legal_corpus()["documents"], **ref.DOCUMENTS}


def write_json(path: Path, payload: object) -> None:
    path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def main() -> None:
    datasets = build()
    for name, records in datasets.items():
        write_json(DATA_DIR / f"{name}.json", records)
    counts = {name: len(records) for name, records in datasets.items()}
    write_json(DATA_DIR / "provenance.json", provenance(datasets))
    write_json(DATA_DIR / "statute_texts.json", statute_texts())
    print(", ".join(f"{name}={count}" for name, count in counts.items()))


if __name__ == "__main__":
    main()
