"""Extract per-SOE sheets from the Finance Division SOE annual reports for FY2024 and FY2023.

Figures are assembled character by character inside each column, because the text layer splits some
numbers ("8" + "2,233"). A printed dash is null (it may mean "not broken out"); a blank cell has no
key; a printed 0 is 0.0.

Also writes the debt-review and market values, the sum checks and every difference from the FY2025
file, to sources/verified/reports_and_market.json.

Usage (the folder holding Downloaded_Official):
    CF_SOE_DOCS_DIR=/path uv run --with pdfplumber --with xlrd python -m etl.extract_fy2024_report
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

from etl import verified_reference as ref
from etl.extract_cmu_onepagers import (
    BANK_IDS,
    BANK_LABELS,
    NUMBER,
    STATEMENT_LABELS,
    group_rows,
    header_field,
    to_number,
)
from etl.extract_cmu_onepagers import OUTPUT as FY2025_ONEPAGERS

# 1-based PDF page of each enterprise sheet.
PAGES_FY2024 = {
    "qesco": 385, "pesco": 387, "sepco": 392, "hesco": 384, "lesco": 388, "iesco": 389,
    "wapda": 399, "phl": 403, "ogdcl": 374, "ppl": 375, "pso": 377, "sngpl": 378,
    "ssgc": 376, "nha": 418, "pak-railways": 413, "piahcla": 416, "pnsc": 417,
    "tcp": 447, "passco": 449, "usc": 448, "psm": 428, "pak-post": 411, "nbp": 354,
    "ztbl": 353,
    "cppa": 402, "exim": 367, "fesco": 383, "fwbl": 355, "gpa": 420, "ghcl": 404, "jpcl":
    393, "cpgcl": 394, "npgcl": 395, "ghpl": 373, "gepco": 390, "hbfc": 356, "kpt": 412,
    "mepco": 391, "ncl": 439, "nespak": 431, "nfc": 446, "nicl": 365, "nppmcl": 400, "nspc":
    432, "ntc": 410, "ntdc": 397, "njhpc": 401, "oecl": 454, "parco": 379, "pbic": 362,
    "pcic": 357, "pair": 358, "pkic": 361, "plhc": 359, "poic": 360, "pbc": 453, "pec": 442,
    "pidc": 440, "pidcl": 422, "pmdc": 434, "prcl": 366, "pral": 456, "ptcl": 409, "ptvc":
    455, "ptdc": 457, "pqa": 419, "plicl": 368, "ppmc": 398, "ppib": 405, "redamco": 421,
    "sml": 429, "spiaicl": 363, "slic": 364, "tesco": 386,
}
PAGES_FY2023 = {
    "qesco": 161, "pesco": 163, "sepco": 168, "hesco": 160, "lesco": 164, "iesco": 165,
    "wapda": 174, "phl": 178, "ogdcl": 153, "ppl": 154, "pso": 156, "sngpl": 158,
    "ssgc": 155, "nha": 132, "pak-railways": 130, "piahcla": 134, "pnsc": 127,
    "tcp": 184, "passco": 186, "usc": 185, "psm": 143, "pak-post": 136, "nbp": 111,
    "ztbl": 108,
    "cppa": 176, "exim": 121, "fesco": 159, "fwbl": 112, "gpa": 129, "ghcl": 195, "jpcl":
    169, "cpgcl": 170, "npgcl": 171, "ghpl": 151, "gepco": 166, "hbfc": 113, "kpt": 126,
    "mepco": 167, "ncl": 181, "nespak": 147, "nfc": 187, "nicl": 124, "nppmcl": 173, "nspc":
    149, "ntc": 135, "ntdc": 175, "oecl": 190, "parco": 157, "pbic": 119, "pcic": 114,
    "pair": 115, "pkic": 118, "plhc": 116, "poic": 117, "pbc": 188, "pec": 182, "pidc": 179,
    "pidcl": 133, "pia": 134, "pmdc": 145, "prcl": 125, "pral": 191, "ptcl": 137, "ptvc":
    189, "ptdc": 193, "pqa": 128, "ppib": 194, "sml": 144, "spiaicl": 120, "slic": 123,
    "tesco": 162,
}

# Gap between a year header's right edge and its column's right-aligned figures.
FY2024_DELTA = {"statement": 11.0, "government": 9.0}
FY2023_DELTA = {"statement": 4.5, "government": 6.5}
EDGE_TOLERANCE = 2.6
WORD_GAP = 1.0
NUMERIC_CHARS = set("0123456789,.()-%")

GOVERNMENT_LABELS_FY2024 = {
    "subsidies": r"^Subsidies", "grants": r"^Grants", "equity_injection": r"^Equity Injection",
    "loans_in_year": r"^Loans in", "total_outflow": r"^Total Outflow",
    "loans_outstanding": r"^(GoP |Total )?Loans? Outstanding",
    "guarantees_outstanding": r"^(GoP )?Guarantees?", "other_tax": r"^Other Tax",
    "tax_revenue": r"^Tax Revenue", "dividend": r"^Dividend", "markup_accrued": r"^Mark ?up",
    "total_inflow": r"^Total Inflow", "net_flows": r"^(Net )?Flows",
    "cdl": r"^Cash Development", "foreign_relent": r"^Foreign Relent",
    "bank_loan": r"^Bank Loan", "accrued_interest": r"^Accrued Interest",
    "other_loan": r"^Other Loan", "pension": r"^Pension",
}
GOVERNMENT_LABELS_FY2023 = {
    "other_tax": r"^Other Tax", "subsidies": r"^Subsidies", "grants": r"^Grants",
    "equity_injection": r"^Equity Injection", "loans_outstanding": r"^Loans? Outstanding",
    "loans_in_year": r"^Loans in", "guarantees_outstanding": r"^Guarantees",
}
# Lines that are printed but have no field in the dataset; used only for the sum checks.
EXTRA_LABELS = {
    "total_expense": r"^Total Expense", "investments": r"^Investments",
    "other_assets": r"^All Other Assets", "equity_and_liabilities": r"^Total Equity (\+ )?Liabilities",
}

Row = tuple[str, dict[str, "float | None"]]


def words_of(page) -> list[dict]:
    """Words built from the visible characters.

    Stray space characters split figures, and one sheet flags its text as not upright, which
    would make it read as vertical text.
    """
    from pdfplumber.utils import extract_words  # optional "extract" dependency
    visible = [{**c, "upright": True} for c in page.chars if c["text"].strip()]
    return extract_words(visible, x_tolerance=WORD_GAP)


def year_headers(words: list[dict], keep) -> list[list[dict]]:
    heads = [w for w in words if re.match(r"^FY20\d\d\*?$", w["text"]) and keep(w)]
    return [row for row in group_rows(heads) if len(row) >= 2]


def read_table(page, header: list[dict], delta: float, label_from: float, bottom: float,
               problems: list[str], where: str) -> list[Row]:
    """Rows under a year header as (label, {year: value}); dashes are None."""
    top = header[0]["bottom"]
    years = [w["text"][2:6] for w in header]
    edges = [w["x1"] + delta for w in header]
    pitch = edges[1] - edges[0]
    bounds = [edges[0] - pitch + EDGE_TOLERANCE, *(edge + EDGE_TOLERANCE for edge in edges)]

    def centre(item: dict) -> float:
        return (item["x0"] + item["x1"]) / 2

    words = words_of(page)
    labels = [
        {**w, "kind": "label"} for w in words
        if label_from <= w["x0"] < edges[0] - 40 and top < w["top"] < bottom
        and re.search(r"[A-Za-z]", w["text"])
    ]
    digits = [
        {**c, "kind": "digit"} for c in page.chars
        if c["text"] in NUMERIC_CHARS and top < c["top"] < bottom
        and bounds[0] < centre(c) <= bounds[-1]
    ]
    table = []
    for row in group_rows([*labels, *digits]):
        label = " ".join(i["text"] for i in row if i["kind"] == "label").lstrip("- ")
        values: dict[str, float | None] = {}
        for year, low, high in zip(years, bounds, bounds[1:]):
            token = "".join(
                i["text"] for i in row if i["kind"] == "digit" and low < centre(i) <= high
            )
            if not token:
                continue
            if token == "-":
                values[year] = None
            elif NUMBER.match(token):
                values[year] = to_number(token)
            else:
                problems.append(f"{where}: unreadable cell '{token}' on row '{label}'")
        table.append((label, values))
    return table


def match_rows(table: list[Row], patterns: dict[str, str]) -> dict[str, list[dict]]:
    return {
        key: [values for label, values in table if re.match(pattern, label)]
        for key, pattern in patterns.items()
    }


def check_unclaimed(table: list[Row], patterns: list[str], problems: list[str], where: str) -> None:
    for label, values in table:
        # The balance-sheet block repeats the year headings as a row of "figures".
        figures = [v for year, v in values.items() if v is not None and v != float(year)]
        if figures and not any(re.match(p, label) for p in patterns):
            problems.append(f"{where}: figures {values} on unmatched row '{label}'")


def read_statement(sid: str, table: list[Row], problems: list[str], where: str) -> tuple[dict, dict]:
    bank = sid in BANK_IDS
    labels = BANK_LABELS if bank else {**STATEMENT_LABELS, "profit_before_tax": r"^(Profit )?before"}
    found = match_rows(table, {**labels, "operating_profit": r"^Operating Profit"})
    statement = {key: (rows or [{}])[0] for key, rows in found.items()}
    if bank:
        rows = found["operating_profit"]
        # One "Operating Profit" line means it is the pre-tax figure (net income less total expense).
        statement["operating_profit"] = rows[0] if len(rows) == 2 else {}
        statement["profit_before_tax"] = rows[-1] if rows else {}
    extra = {key: (rows or [{}])[0] for key, rows in match_rows(table, EXTRA_LABELS).items()}
    check_unclaimed(
        table, [*labels.values(), *EXTRA_LABELS.values(), r"^Operating Profit"], problems, where
    )
    return statement, extra


def read_government(table: list[Row], labels: dict, problems: list[str], where: str) -> dict:
    found = match_rows(table, labels)
    for key, rows in found.items():
        if len(rows) > 1:
            problems.append(f"{where}: '{key}' appears {len(rows)} times")
    check_unclaimed(table, list(labels.values()), problems, where)
    return {key: (rows or [{}])[0] for key, rows in found.items()}


def read_header(page, words: list[dict], bottom: float) -> dict:
    left = [w for w in words if w["x0"] < 270 and 120 < w["top"] < bottom - 5]
    joined = "\n".join(" ".join(w["text"] for w in row) for row in group_rows(left))
    share = None
    gop = next((w for w in words if w["text"] == "GoP" and w["top"] < 220 and w["x0"] > 270), None)
    if gop:
        middle = (gop["x0"] + gop["x1"]) / 2
        under = [
            w["text"] for w in words
            if gop["top"] < w["top"] < gop["top"] + 45 and w["text"].endswith("%")
            and abs((w["x0"] + w["x1"]) / 2 - middle) < 25
        ]
        share = float(under[0].rstrip("%")) if under else None
    return {
        "sector": header_field(joined, "Sector"),
        "ministry": header_field(joined, "Ministry"),
        "accounts": header_field(joined, "Accounts are:"),
        "reporting_period_end": header_field(joined, "Reporting Period End"),
        "incorporation": header_field(joined, "Incorporation"),
        "company_type": header_field(joined, "Company type"),
        "government_share_pct": share,
    }


def read_sheet_fy2024(sid: str, number: int, page, problems: list[str]) -> tuple[dict, dict]:
    """One FY2024-report sheet: the record, plus the printed lines used only in checks."""
    where = f"{sid} p{number}"
    words = words_of(page)
    left = year_headers(words, lambda w: w["x0"] < 340)
    right = year_headers(words, lambda w: w["x0"] >= 340)
    income_top = left[0][0]["top"]
    indicators_top = left[-1][0]["top"]

    statement_table = read_table(
        page, left[0], FY2024_DELTA["statement"], 0, indicators_top - 3, problems, where
    )
    support = read_table(
        page, right[0], FY2024_DELTA["government"], 338, right[-1][0]["top"] - 3, problems, where
    )
    debt = read_table(
        page, right[-1], FY2024_DELTA["government"], 338, right[-1][0]["top"] + 85, problems, where
    )
    statement, extra = read_statement(sid, statement_table, problems, where)
    government = read_government([*support, *debt], GOVERNMENT_LABELS_FY2024, problems, where)
    record = {
        "pdf_page": number, "header": read_header(page, words, income_top),
        "statement": statement, "government": government,
    }
    return record, extra


def headline_figure(page, words: list[dict], column: str) -> float | None:
    """The large 'Dividend Paid' and 'Taxes Contribution' figures on an FY2023 sheet."""
    def left_of(text: str) -> float:
        return next(w["x0"] for w in words if w["text"] == text and 240 < w["top"] < 320) - 20

    low, high = {
        "dividend": (0, left_of("Taxes")), "taxes": (left_of("Taxes"), left_of("Number")),
    }[column]
    stop = next(w["top"] for w in words if w["text"] == "Shareholding")
    token = "".join(
        c["text"] for c in sorted(page.chars, key=lambda c: c["x0"])
        if c["text"] in NUMERIC_CHARS and stop - 60 < c["top"] < stop and c["size"] > 15
        and low <= c["x0"] < high
    )
    return to_number(token) if token and token != "-" and NUMBER.match(token) else None


def read_sheet_fy2023(sid: str, number: int, page, problems: list[str]) -> tuple[dict, dict]:
    where = f"FY2023 report {sid} p{number}"
    words = words_of(page)
    statement_head = year_headers(words, lambda w: w["x0"] >= 340)[0]
    support_head = year_headers(words, lambda w: w["x0"] < 270 and w["top"] > 480)[0]
    notes_top = next(
        (w["top"] for w in words if w["text"] == "Key" and w["x0"] > 290), statement_head[0]["top"]
    )
    statement_table = read_table(
        page, statement_head, FY2023_DELTA["statement"], 285, notes_top - 3, problems, where
    )
    support = read_table(
        page, support_head, FY2023_DELTA["government"], 30, support_head[0]["top"] + 105,
        problems, where,
    )
    statement, extra = read_statement(sid, statement_table, problems, where)
    government = read_government(support, GOVERNMENT_LABELS_FY2023, problems, where)
    record = {
        "pdf_page": number, "statement": statement, "government": government,
        "dividend_paid": headline_figure(page, words, "dividend"),
        "taxes_contribution": headline_figure(page, words, "taxes"),
    }
    return record, extra


# ---------------------------------------------------------------------------------------------
# Output: checks, differences between documents, macro and market values.

OUTPUT = FY2025_ONEPAGERS.parent / "verified" / "reports_and_market.json"
SUM_TOLERANCE_PKR_M = 2.0
ABSENT = object()

DOCUMENTS = {
    "CMU-AAR-FY24": "2_Government_Reports/SOEs_Annual_Report_FY2024.pdf",
    "CMU-AAR-FY23": "2_Government_Reports/SOEs_Annual_Report_FY2023.pdf",
    "CMU-AAR-FY25": ref.DOCUMENTS["CMU-AAR-FY25"],
    "DMO-ADR-FY24": "2_Government_Reports/Annual_Debt_Review_FY24.pdf",
    "DMO-ADR-FY25": "2_Government_Reports/Annual_Debt_Review_FY25.pdf",
    "DMO-ADR-FY26": ref.DOCUMENTS["DMO-ADR-FY26"],
    "DMO-DB-1HFY26": ref.DOCUMENTS["DMO-DB-1HFY26"],
    "SBP-FX-ARCHIVE": "4_Market_Data/SBP_exchange_rate_archive_IBF.xls",
    "SBP-SIR": "4_Market_Data/SBP_interest_rate_structure_sir.pdf",
    "NYFED-SOFRAI": "https://markets.newyorkfed.org/api/rates/secured/sofrai/search.json",
}

CONVENTIONS = [
    "Amounts are PKR million in fy2024_report and PKR billion in macro, as printed.",
    ("fy2024_report: a printed dash is null (it may mean 'not broken out', not zero); a blank cell "
     "has no year key; a printed 0 is 0.0. The FY2025 file stores dashes as 0.0."),
    ("FY2024-report headers print the governing statute, not the listing form, under "
     "incorporation, and 'Un-Audited' where the FY2025 file says 'Annual Unaudited'."),
    ("FY2024-report bank sheets print one 'Operating Profit' line, which is the pre-tax figure; "
     "it is stored as profit_before_tax. Non-bank sheets print no operating profit line."),
    "page is the 1-based PDF page.",
    ("macro lists values that fill gaps. FY2024-FY2026 GDP, debt, ratio and guarantee stock "
     "already held in verified_reference.MACRO (FY26 review) stay; other vintages are in "
     "restatements."),
]


# What the FY2024-report sheets themselves say about period and basis.
ENTITY_NOTES_FY2024 = {
    "sngpl": "Sheet says accounts are 'Nine Months' (PDF p.378): FY2024 may not be a full year.",
    "pak-post": "Sheet says 'P/L Only' (PDF p.411) and repeats one balance sheet for FY2022-FY2024.",
    "ssgc": "Sheet says accounts are 'UnConsolidated' (PDF p.376).",
    "tcp": "Sheet says accounts are 'Qualified' (PDF p.447).",
    "piahcla": "Unaudited, pro-rata, period end 31-Dec-2023 (PDF p.416). The FY2023 report sheet "
               "(p.134) is Pakistan International Airlines Corporation, before the holding company.",
    "nbp": "Bank accounts pro-rated; period end 31-Dec-2023 (PDF p.354).",
    "ztbl": "Bank accounts pro-rated; period end 31-Dec-2023 (PDF p.353).",
    "passco": "Period end 31-Mar-2024 (PDF p.449).",
}


def check_sums(sid: str, doc: str, record: dict, extra: dict) -> list[dict]:
    """Every printed total against its printed parts; a dash counts as nil only inside a sum."""
    statement, government = record["statement"], record["government"]
    lines = {**statement, **{f"g.{k}": v for k, v in government.items()}, **extra}
    rules = [
        ("outflow", ["g.subsidies", "g.grants", "g.equity_injection", "g.loans_in_year"], [],
         "g.total_outflow"),
        ("inflow", ["g.other_tax", "g.tax_revenue", "g.dividend", "g.markup_accrued"], [],
         "g.total_inflow"),
        ("net flows", ["g.total_inflow"], ["g.total_outflow"], "g.net_flows"),
        ("equity", ["share_capital", "accumulated", "other_equity"], [], "total_equity"),
        ("assets = equity + liabilities", ["total_equity", "total_liabilities"], [], "total_assets"),
        ("profit after tax", ["profit_before_tax"], ["tax"], "net_profit"),
        ("printed equity + liabilities", ["total_assets"], [], "equity_and_liabilities"),
    ]
    if sid in BANK_IDS:
        rules += [
            ("net income", ["net_interest_income", "non_markup_income"], [], "revenue"),
            ("total expense", ["provisions", "operating_expenses"], [], "total_expense"),
            ("pre-tax profit", ["revenue"], ["total_expense"], "profit_before_tax"),
            ("bank assets", ["investments", "other_assets"], [], "total_assets"),
            ("bank liabilities", ["deposits", "other_liabilities"], [], "total_liabilities"),
        ]
    else:
        rules += [
            ("assets", ["current_assets", "non_current_assets"], [], "total_assets"),
            ("liabilities", ["current_liabilities", "non_current_liabilities"], [],
             "total_liabilities"),
            ("gross profit", ["revenue"], ["cost_of_sales"], "gross_profit"),
            ("pre-tax profit", ["gross_profit", "other_income"],
             ["operating_expenses", "other_expenses", "finance_cost"], "profit_before_tax"),
        ]
    failures = []
    for name, plus, minus, total in rules:
        for year, printed in lines.get(total, {}).items():
            cells = [lines.get(k, {}).get(year) for k in [*plus, *minus]]
            if all(v is None for v in cells) and not printed:
                continue
            signs = [1] * len(plus) + [-1] * len(minus)
            parts = sum(s * (v or 0.0) for s, v in zip(signs, cells))
            if abs(parts - (printed or 0.0)) > SUM_TOLERANCE_PKR_M:
                failures.append({
                    "soe_id": sid, "doc_id": doc, "page": record["pdf_page"],
                    "fiscal_year": int(year), "check": name, "sum_of_parts": parts,
                    "printed_total": printed,
                })
    return failures


def classify(fy2024, other) -> str | None:
    """How two cells differ, or None. A blank, a dash and nil are alike against each other."""
    nil = (ABSENT, None, 0.0)
    if fy2024 in nil and other in nil:
        return None
    if fy2024 is ABSENT:
        return "blank_in_fy2024_report"
    if other is ABSENT:
        return "blank_in_other_report"
    if fy2024 is None:
        return "dash_in_fy2024_report"
    if other in (None, 0.0):
        return "dash_or_zero_in_other_report"
    if fy2024 == other:
        return None
    return "rounding" if abs(fy2024 - other) <= 1 else "changed"


def difference(comparison: str, sid: str, block: str, field: str, year: int, fy2024, other,
               pages: tuple[int, int], other_doc: str) -> dict | None:
    kind = classify(fy2024, other)
    if kind is None:
        return None
    return {
        "comparison": comparison, "soe_id": sid, "block": block, "field": field,
        "fiscal_year": year, "kind": kind,
        "fy2024_report_value": None if fy2024 is ABSENT else fy2024,
        "fy2024_report_page": pages[0], "other_doc_id": other_doc,
        "other_value": None if other is ABSENT else other, "other_page": pages[1],
    }


def against_fy2025(sid: str, record: dict, later: dict) -> list[dict]:
    pages = (record["pdf_page"], later["pdf_page"])
    found = []
    for block, years in (("statement", ("2024", "2023")), ("government", ("2024",))):
        for field, old in later[block].items():
            new = record[block].get(field, {})
            if field == "operating_profit" and not new:
                continue
            for year in years:
                found.append(difference(
                    "FY2025_report_vs_FY2024_report", sid, block, field, int(year),
                    new.get(year, ABSENT), old.get(year, ABSENT), pages, "CMU-AAR-FY25",
                ))
    share, later_share = (r["header"]["government_share_pct"] for r in (record, later))
    if share != later_share:
        found.append(difference(
            "FY2025_report_vs_FY2024_report", sid, "header", "government_share_pct", 2024,
            share, later_share, pages, "CMU-AAR-FY25",
        ))
    return [f for f in found if f]


def against_fy2023(sid: str, record: dict, earlier: dict) -> list[dict]:
    pages = (record["pdf_page"], earlier["pdf_page"])
    comparison = "FY2023_report_vs_FY2024_report"
    found = []
    for block in ("statement", "government"):
        for field, old in earlier[block].items():
            new = record[block].get(field, {})
            if field != "operating_profit":
                found.append(difference(
                    comparison, sid, block, field, 2023, new.get("2023", ABSENT),
                    old.get("2023", ABSENT), pages, "CMU-AAR-FY23",
                ))
    government = record["government"]
    paid = earlier["dividend_paid"]
    found.append(difference(
        comparison, sid, "government", "dividend", 2023,
        government["dividend"].get("2023", ABSENT), ABSENT if paid is None else paid, pages,
        "CMU-AAR-FY23",
    ))
    taxes = [government[k].get("2023") for k in ("tax_revenue", "other_tax")]
    contribution = earlier["taxes_contribution"]
    found.append(difference(
        comparison, sid, "government", "tax_revenue_plus_other_tax (derived sum)", 2023,
        sum(v or 0.0 for v in taxes), ABSENT if contribution is None else contribution, pages,
        "CMU-AAR-FY23",
    ))
    return [f for f in found if f]


def cell(value, doc: str | None, page: int | None = None, **extra) -> dict:
    return {"value": value, "doc_id": doc, "page": page, **extra}


# Transcribed from the two debt reviews.
DEBT = {
    2023: {
        "nominal_gdp_pkr_b": cell(83_650.0, "DMO-ADR-FY25", 7, note="FY24 review p.8 gave 84,069."),
        "total_public_debt_pkr_b": cell(62_881.0, "DMO-ADR-FY24", 8),
        "public_debt_to_gdp_pct": cell(
            74.8, "DMO-ADR-FY24", 8, note="Published on GDP of 84,069, before the FY25 revision."),
        "total_guarantee_stock_pkr_b": cell(
            3_519.0, "DMO-ADR-FY25", 18, note="Excludes commodity-operation guarantees."),
        "total_new_guarantees_flow_pkr_b": cell(
            None, None, note="Neither review gives it. CMU-AAR-FY23 p.96 shows 223.5bn issued to "
            "PSC-Commercial SOEs only, which is not the whole-government measure."),
    },
    2024: {"total_new_guarantees_flow_pkr_b": cell(
        274.0, "DMO-ADR-FY24", 25, note="Includes roll-overs; stated as 0.26% of GDP.")},
    2025: {"total_new_guarantees_flow_pkr_b": cell(
        504.0, "DMO-ADR-FY25", 18, note="Fresh and renewed; stated as 0.44% of GDP.")},
    2026: {},
}

# SBP-SIR p.1, "SBP Policy (Target) Rate": value in force on 30 June, with its effective date.
POLICY_RATE = {
    2023: (22.0, "27-Jun-23"), 2024: (20.5, "11-Jun-24"),
    2025: (11.0, "6-May-25"), 2026: (11.5, "28-Apr-26"),
}
# NY Fed SOFR Averages, 180-day compounded, last publication date on or before 30 June.
SOFR_180D = {
    2023: (4.7834, "2023-06-30"), 2024: (5.38728, "2024-06-28"),
    2025: (4.37146, "2025-06-30"), 2026: (3.67232, "2026-06-30"),
}

# (comparison field, fiscal year, FY26-basis doc and page, FY26 value, other value, doc, page, note)
MACRO_DIFFERENCES = [
    ("usd_pkr_eop", 2023, "DMO-DB-1HFY26", 6, 286.4, 286.1379, "SBP-FX-ARCHIVE", None,
     "SBP month-end mid rate; the debt reviews use their own last-day average."),
    ("nominal_gdp_pkr_b", 2024, "DMO-ADR-FY26", 6, 105_290.0, 106_045.0, "DMO-ADR-FY24", 8, None),
    ("nominal_gdp_pkr_b", 2024, "DMO-ADR-FY26", 6, 105_290.0, 105_143.0, "DMO-ADR-FY25", 7, None),
    ("public_debt_to_gdp_pct", 2024, "DMO-ADR-FY26", 7, 67.7, 67.2, "DMO-ADR-FY24", 8, None),
    ("nominal_gdp_pkr_b", 2025, "DMO-ADR-FY26", 6, 114_039.0, 114_692.0, "DMO-ADR-FY25", 7, None),
    ("public_debt_to_gdp_pct", 2025, "DMO-ADR-FY26", 7, 70.6, None, "DMO-ADR-FY25", 8,
     "FY25 review says 'around 70%'; its chart shows 47.5 domestic and 22.8 external."),
    ("total_guarantee_stock_pkr_b", 2025, "DMO-ADR-FY26", 20, 4_256.0, 4_265.0, "DMO-ADR-FY25", 23,
     "Includes 851bn of commodity operations, which the Jun-23 and Jun-24 stocks exclude."),
    ("usd_pkr_eop", 2025, "DMO-DB-1HFY26", 6, 283.7, 283.75, "DMO-ADR-FY25", 8, None),
]


def macro_differences() -> list[dict]:
    keys = ("field", "fiscal_year", "macro_doc_id", "macro_page", "macro_value", "other_value",
            "other_doc_id", "other_page", "note")
    return [
        {"comparison": "other_vintage_vs_MACRO", **dict(zip(keys, row))}
        for row in MACRO_DIFFERENCES
    ]


def exchange_rates(path: Path) -> dict[int, dict]:
    """PKR per USD from the SBP archive: 30 June mid rate and the fiscal-year mean."""
    import xlrd  # only needed to rebuild the file

    book = xlrd.open_workbook(path)
    months = ("July", "August", "September", "October", "November", "December",
              "January", "February", "March", "April", "May", "June")

    def column_values(prefix: str) -> tuple[str, dict]:
        name = next(n for n in book.sheet_names() if n.startswith(prefix) and "in PKR" in n)
        sheet = book.sheet_by_name(name)
        column = next(c for c in range(sheet.ncols) if sheet.cell_value(8, c) == "U.S. Dollar")
        values = {}
        for row in range(sheet.nrows):
            month, year = sheet.cell_value(row, 0), sheet.cell_value(row, 1)
            if month in months and isinstance(year, float):
                reference = f"{name.strip()}!{xlrd.colname(column)}{row + 1}"
                values[(month, int(year))] = (sheet.cell_value(row, column), reference)
        return name, values

    _, average = column_values("Monthly Avg")
    _, month_end = column_values("Month-End")
    result = {}
    for year in POLICY_RATE:
        keys = [(m, year - 1 if i < 6 else year) for i, m in enumerate(months)]
        cells = [average[k] for k in keys]
        value, reference = month_end[("June", year)]
        result[year] = {
            "usd_pkr_avg": cell(
                round(sum(v for v, _ in cells) / len(cells), 4), "SBP-FX-ARCHIVE",
                cell=f"{cells[0][1]}:{cells[-1][1].split('!')[1]}",
                note="Derived: simple mean of SBP's 12 monthly averages, July to June."),
            "usd_pkr_eop": cell(round(value, 4), "SBP-FX-ARCHIVE", cell=reference),
        }
    return result


def macro(market_dir: Path) -> dict:
    rates = exchange_rates(market_dir / "SBP_exchange_rate_archive_IBF.xls")
    result = {}
    for year, debt in DEBT.items():
        policy, effective = POLICY_RATE[year]
        sofr, published = SOFR_180D[year]
        result[str(year)] = {
            **debt, **rates[year],
            "sbp_policy_rate_pct": cell(policy, "SBP-SIR", 1, note=f"In force from {effective}."),
            "kibor_6m_pct": cell(None, None, note="No primary SBP document obtained gives it."),
            "sofr_6m_pct": cell(
                sofr, "NYFED-SOFRAI", effective_date=published,
                note="SOFR 180-day compounded average (backward-looking); not a term SOFR."),
        }
    result["2026"]["kibor_6m_june_monthly_average_pct"] = cell(
        12.27, "SBP-SIR", 2, note="June 2026 monthly average offer rate, not the 30 June rate.")
    return result


def blank_cells(sheets: dict) -> dict[str, list[str]]:
    """FY2024-report government cells the sheet leaves empty (neither a figure nor a dash)."""
    result = {}
    for sid, record in sheets.items():
        blanks = [
            f"{key}.{year}" for key, values in record["government"].items()
            for year in ("2024", "2023") if year not in values
        ]
        if blanks:
            result[sid] = blanks
    return result


def main() -> None:
    docs_dir = os.environ.get("CF_SOE_DOCS_DIR")
    if not docs_dir:
        raise SystemExit("Set CF_SOE_DOCS_DIR to the folder holding Downloaded_Official.")
    # Optional "extract" dependency: only reading the PDFs needs it.
    import pdfplumber

    official = Path(docs_dir) / "Downloaded_Official"
    reports = official / "2_Government_Reports"
    later = json.loads(FY2025_ONEPAGERS.read_text(encoding="utf-8"))
    problems: list[str] = []
    sheets, earlier, failures = {}, {}, []
    with pdfplumber.open(reports / "SOEs_Annual_Report_FY2024.pdf") as pdf:
        for sid, number in PAGES_FY2024.items():
            record, extra = read_sheet_fy2024(sid, number, pdf.pages[number - 1], problems)
            sheets[sid] = record
            failures += check_sums(sid, "CMU-AAR-FY24", record, extra)
    with pdfplumber.open(reports / "SOEs_Annual_Report_FY2023.pdf") as pdf:
        for sid, number in PAGES_FY2023.items():
            earlier[sid], extra = read_sheet_fy2023(sid, number, pdf.pages[number - 1], problems)
            failures += check_sums(sid, "CMU-AAR-FY23", earlier[sid], extra)
    if problems:
        raise ValueError("Unread cells or rows:\n" + "\n".join(problems))

    restatements = [
        *(d for sid, r in sheets.items() for d in against_fy2025(sid, r, later[sid])),
        *macro_differences(),
        *(d for sid, r in sheets.items() if sid in earlier for d in against_fy2023(sid, r, earlier[sid])),
    ]
    payload = {
        "documents": DOCUMENTS,
        "conventions": CONVENTIONS,
        "entity_notes_fy2024_report": ENTITY_NOTES_FY2024,
        "fy2024_report": sheets,
        "macro": macro(official / "4_Market_Data"),
        "restatements": restatements,
        "sum_check_failures": failures,
        "blank_government_cells_fy2024_report": blank_cells(sheets),
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(payload, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Wrote {len(sheets)} enterprises, {len(restatements)} differences, "
          f"{len(failures)} sum-check failures to {OUTPUT}")


if __name__ == "__main__":
    main()
