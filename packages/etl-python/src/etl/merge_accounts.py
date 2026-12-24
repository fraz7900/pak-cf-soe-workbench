"""Fill blanks from company accounts, only where they are on the same basis as the dataset.

Source: sources/verified/company_accounts.json. CMU figures for some enterprises are group
figures, so accounts are used only when profit, assets and equity tie to the CMU record.
"""

from __future__ import annotations

import json
from pathlib import Path

SOURCE = Path(__file__).resolve().parents[2] / "sources" / "verified" / "company_accounts.json"
TIE_TOLERANCE_PKR_M = 2.0
# A line is shown from the accounts only if both sources agree on it this closely in a shared year.
SAME_DEFINITION = 0.005
TIE_FIELDS = (
    ("net_profit", "net_profit_pkr_m"),
    ("total_assets", "total_assets_pkr_m"),
    ("total_equity", "total_equity_pkr_m"),
)
# Calendar-year companies: the opinion is reported in a note, never against the July-June row.
CALENDAR = {"nbp", "piahcla"}
# The CMU figures for these years are nine months or differ from the audited full year.
REPLACED = {("ssgc", 2025), ("ssgc", 2024)}
# Basis of the CMU series, which new years must follow.
GROUP_BASIS = {"ppl", "pso", "pnsc"}
NEW_YEAR = 2026
STATEMENT_FIELDS = {
    "revenue_pkr_m": "revenue",
    "cost_of_sales_pkr_m": "cost_of_sales",
    "operating_expenses_pkr_m": "operating_expenses",
    "operating_profit_pkr_m": "operating_profit",
    "other_expenses_pkr_m": "other_expenses",
    "other_income_pkr_m": "other_income",
    "finance_cost_pkr_m": "finance_cost",
    "profit_before_tax_pkr_m": "profit_before_tax",
    "tax_expense_pkr_m": "tax_expense",
    "net_profit_pkr_m": "net_profit",
    "total_assets_pkr_m": "total_assets",
    "current_assets_pkr_m": "current_assets",
    "total_liabilities_pkr_m": "total_liabilities",
    "current_liabilities_pkr_m": "current_liabilities",
    "total_equity_pkr_m": "total_equity",
    "accumulated_profit_pkr_m": "accumulated_profit",
    "total_debt_pkr_m": "interest_bearing_debt",
}
DEFINITION_FIELDS = {
    "operating_expenses_pkr_m", "operating_profit_pkr_m", "other_expenses_pkr_m",
    "other_income_pkr_m", "accumulated_profit_pkr_m", "total_debt_pkr_m",
}


def load() -> list[dict]:
    return json.loads(SOURCE.read_text(encoding="utf-8"))


def value(account: dict, key: str) -> float | None:
    cell = account.get(key)
    return None if cell is None else cell["value"]


def cite(account: dict, key: str) -> str:
    figure = account[key]
    pages = sorted({figure["page"], *(part["page"] for part in figure.get("components", []))})
    label = f"p.{pages[0]}" if len(pages) == 1 else f"pp.{', '.join(map(str, pages))}"
    return f"{figure['doc']} {label}"


def ties(account: dict, record: dict) -> bool:
    """True when at least two headline figures are comparable and all of those agree."""
    pairs = [
        (value(account, key), record[field])
        for key, field in TIE_FIELDS
        if value(account, key) is not None and record[field] is not None
    ]
    return len(pairs) >= 2 and all(abs(a - b) <= TIE_TOLERANCE_PKR_M for a, b in pairs)


def supplements(account: dict, ebit: float | None) -> tuple[dict, dict]:
    """Values the CMU report lacks, with a citation for each."""
    values: dict = {}
    sources: dict = {}
    for field, key in (("cash_equiv_pkr_m", "cash_and_bank"), ("payroll_expense_pkr_m", "payroll")):
        if value(account, key) is not None:
            values[field], sources[field] = value(account, key), cite(account, key)
    depreciation = value(account, "depreciation_amortisation")
    if depreciation is not None and ebit is not None:
        values["ebitda_pkr_m"] = round(ebit + depreciation, 3)
        sources["ebitda_pkr_m"] = f"EBIT plus depreciation and amortisation, {cite(account, 'depreciation_amortisation')}"
    if account.get("audit_opinion"):
        where = account.get("audit_opinion_source") or {}
        values["audit_opinion"] = account["audit_opinion"]
        sources["audit_opinion"] = f"{where.get('doc', account['source_doc'])} p.{where.get('page')}"
    return values, sources


def enrich(record: dict, accounts: list[dict]) -> dict:
    sid, year = record["soe_id"], record["fiscal_year"]
    matches = [a for a in accounts if a["soe_id"] == sid and a["fiscal_year"] == year]
    if sid in CALENDAR:
        opinions = [a for a in matches if a.get("audit_opinion")]
        if not opinions:
            return record
        note = (
            f"The company's calendar-year {year} accounts, a different period from this row, "
            f"carry this auditor's opinion: {opinions[0]['audit_opinion']}."
        )
        return {**record, "source_note": f"{record['source_note']} {note}"}
    if record["period_type"] != "FY":
        return record
    account = next((a for a in matches if ties(a, record)), None)
    if account is None:
        return record
    # A multi-year summary may not show all depreciation, so no EBITDA is built from one.
    summary = str(account.get("audit_status", "")).startswith("summary")
    values, sources = supplements(account, None if summary else record["ebit_pkr_m"])
    revenue = value(account, "revenue")
    if revenue is not None and record["revenue_pkr_m"] is not None and differs(revenue, record["revenue_pkr_m"]):
        note = f"The company's own accounts show revenue of PKR {revenue:,.0f}m for this year."
        record = {**record, "source_note": f"{record['source_note']} {note}"}
    return {**record, **values, "field_sources": {**record["field_sources"], **sources}}


def differs(a: float, b: float) -> bool:
    return abs(a - b) > max(TIE_TOLERANCE_PKR_M, SAME_DEFINITION * max(abs(a), abs(b)))


def unlike_lines(account: dict, accounts: list[dict], cmu: list[dict]) -> set[str]:
    """Lines the accounts define differently from CMU, judged in the latest year both cover."""
    for record in sorted(cmu, key=lambda r: r["fiscal_year"], reverse=True):
        if record["soe_id"] != account["soe_id"] or record["period_type"] != "FY":
            continue
        shared = next((
            a for a in accounts
            if (a["soe_id"], a["fiscal_year"], a["basis"])
            == (account["soe_id"], record["fiscal_year"], account["basis"])
        ), None)
        if shared is not None:
            return {
                field for field, key in STATEMENT_FIELDS.items() if field in DEFINITION_FIELDS
                if value(shared, key) is not None and record[field] is not None
                and differs(value(shared, key), record[field])
            }
    return set()


def from_accounts(account: dict, unlike: set[str]) -> dict:
    """A statement record taken wholly from a company's accounts."""
    values = {
        field: None if field in unlike else value(account, key)
        for field, key in STATEMENT_FIELDS.items()
    }
    # Operating profit is a presentation choice; CMU's definition is not the companies'.
    values["operating_profit_pkr_m"] = None
    levies = value(account, "profit_before_levies")
    if levies is not None:
        values["profit_before_tax_pkr_m"] = levies
        values["tax_expense_pkr_m"] = round(levies - values["net_profit_pkr_m"], 3)
    pbt, finance = values["profit_before_tax_pkr_m"], values["finance_cost_pkr_m"]
    ebit = None if pbt is None or finance is None else round(pbt + finance, 3)
    extra, sources = supplements(account, ebit)
    note = f"From the company's {account['basis']} accounts."
    if levies is not None:
        note += (
            " Profit before tax is stated before the minimum tax differential and final taxes, as in "
            "the CMU years; tax includes them."
        )
    if unlike or account.get("operating_profit"):
        note += " Lines the company defines differently from the CMU report are left blank."
    if values["total_debt_pkr_m"] is not None:
        note += " Total debt is borrowings and lease liabilities."
    # every figure carries the page it was read from
    printed = {
        field: cite(account, key)
        for field, key in STATEMENT_FIELDS.items() if values.get(field) is not None
    }
    if levies is not None:
        printed["profit_before_tax_pkr_m"] = cite(account, "profit_before_levies")
        printed["tax_expense_pkr_m"] = (
            f"Derived, includes levy: profit before levies ({cite(account, 'profit_before_levies')}) "
            f"less profit for the year ({cite(account, 'net_profit')})"
        )
    if ebit is not None:
        before = "profit_before_levies" if levies is not None else "profit_before_tax"
        printed["ebit_pkr_m"] = (
            f"Derived: profit before tax ({cite(account, before)}) plus finance cost ({cite(account, 'finance_cost')})"
        )
    sources = {**printed, **sources}
    return {
        "soe_id": account["soe_id"], "fiscal_year": account["fiscal_year"], "period_type": "FY",
        **values,
        "payroll_expense_pkr_m": None, "ebitda_pkr_m": None, "cash_equiv_pkr_m": None,
        "ebit_pkr_m": ebit,
        "unfunded_pension_pkr_m": None, "accrued_interest_pkr_m": None,
        "audit_opinion": None,
        **extra,
        "data_status": "verified_public",
        "source_doc_id": account["source_doc"],
        "source_page": account["total_assets"]["page"],
        "source_note": note,
        "field_sources": sources,
    }


def replace_with_accounts(record: dict, accounts: list[dict], cmu: list[dict]) -> dict:
    sid, year = record["soe_id"], record["fiscal_year"]
    if (sid, year) not in REPLACED:
        return record
    account = next(a for a in accounts if a["soe_id"] == sid and a["fiscal_year"] == year)
    audited = from_accounts(account, unlike_lines(account, accounts, cmu))
    nine = " (nine months)" if record["period_type"] == "9M" else ""
    note = (
        f"{audited['source_note']} The CMU report shows revenue PKR {record['revenue_pkr_m']:,.0f}m and "
        f"net profit PKR {record['net_profit_pkr_m']:,.0f}m{nine} instead."
    )
    # Balances from a part-year column do not belong on a full-year row.
    government = {}
    if record["period_type"] == "FY":
        # The audited debt figure wins; the CMU balance only fills a gap.
        balances = ["unfunded_pension_pkr_m", "accrued_interest_pkr_m"]
        if audited["total_debt_pkr_m"] is None:
            balances.append("total_debt_pkr_m")
        government = {field: record[field] for field in balances}
        named = "Debt, pension and interest" if "total_debt_pkr_m" in balances else "Pension and interest"
        note += f" {named} balances are from the CMU report."
        sources = {
            field: f"{record['source_doc_id']} p.{record['source_page']}"
            for field, amount in government.items() if amount is not None
        }
        audited = {**audited, "field_sources": {**audited["field_sources"], **sources}}
    return {**audited, **government, "source_note": note}


def new_years(accounts: list[dict], cmu: list[dict]) -> list[dict]:
    """FY2026 statements, on the same basis (group or standalone) as the earlier years."""
    chosen = [
        a for a in accounts
        if a["fiscal_year"] == NEW_YEAR and a["soe_id"] not in CALENDAR
        and value(a, "total_assets") is not None and value(a, "net_profit") is not None
        and a["basis"] == ("consolidated" if a["soe_id"] in GROUP_BASIS else "unconsolidated")
    ]
    return [from_accounts(a, unlike_lines(a, accounts, cmu)) for a in chosen]


def merge_financials(records: list[dict]) -> list[dict]:
    accounts = load()
    updated = [enrich(replace_with_accounts(r, accounts, records), accounts) for r in records]
    return with_unplaced_opinions(updated, accounts) + new_years(accounts, records)


def with_unplaced_opinions(records: list[dict], accounts: list[dict]) -> list[dict]:
    """Calendar-year opinions with no row of their year are noted on the company's latest row."""
    result = list(records)
    for sid in CALENDAR:
        own = [i for i, r in enumerate(result) if r["soe_id"] == sid]
        if not own:
            continue
        years = {result[i]["fiscal_year"] for i in own}
        latest = max(own, key=lambda i: result[i]["fiscal_year"])
        notes = [
            f"The company's calendar-year {a['fiscal_year']} accounts carry this "
            f"auditor's opinion: {a['audit_opinion']}."
            for a in accounts
            if a["soe_id"] == sid and a.get("audit_opinion") and a["fiscal_year"] not in years
        ]
        if notes:
            record = result[latest]
            result[latest] = {**record, "source_note": " ".join([record["source_note"], *notes])}
    return result
