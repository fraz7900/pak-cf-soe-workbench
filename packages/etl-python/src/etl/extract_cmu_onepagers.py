"""Extract per-SOE statements from the CMU Annual Aggregate Report on SOEs, FY2025.

Values are read by word position, so a blank cell cannot shift a figure into another year.

Usage:
    CF_SOE_DOCS_DIR=/path/to/pdfs uv run --with pdfplumber python -m etl.extract_cmu_onepagers
"""

from __future__ import annotations

import json
import os
import re
from pathlib import Path

REPORT_FILE = "fed_soes_ann_agg_report_2025.pdf"
OUTPUT = Path(__file__).resolve().parents[2] / "sources" / "cmu_fy2025_onepagers.json"

# 1-based PDF page of each enterprise one-pager (printed page = PDF page + 42).
PAGES = {
    "qesco": 817, "pesco": 810, "sepco": 824, "hesco": 766, "lesco": 770, "iesco": 768,
    "wapda": 828, "phl": 814, "ogdcl": 783, "ppl": 800, "pso": 805, "sngpl": 822,
    "ssgc": 823, "nha": 776, "pak-railways": 802, "piahcla": 811, "pnsc": 799,
    "tcp": 825, "passco": 792, "usc": 827, "psm": 806, "pak-post": 801, "nbp": 772,
    "ztbl": 829,
    "cppa": 753, "exim": 754, "fesco": 755, "fwbl": 756, "gpa": 757, "ghcl": 758, "jpcl":
    759, "cpgcl": 760, "npgcl": 761, "ghpl": 762, "gepco": 763, "hazeco": 764, "hbfc": 765,
    "irada": 767, "kpt": 769, "mepco": 771, "ncl": 773, "nespak": 774, "nfc": 775, "nicl":
    777, "nppmcl": 778, "nspc": 779, "ntc": 780, "ntdc": 781, "njhpc": 782, "oecl": 784,
    "parco": 785, "pbic": 786, "pcic": 787, "pair": 788, "pkic": 789, "plhc": 790, "poic":
    791, "pbc": 793, "pec": 794, "pidc": 795, "pidcl": 796, "pia": 797, "pmdc": 798, "prcl":
    803, "pral": 804, "ptcl": 807, "ptvc": 808, "ptdc": 809, "pqa": 812, "plicl": 813,
    "ppmc": 815, "ppib": 816, "redamco": 818, "sml": 819, "spiaicl": 820, "slic": 821,
    "tesco": 826,
}

SECTORS = (
    "Power", "Oil & Gas", "Infrastructure, Transport & ITC", "Manufacturing, Mining & Engineering",
    "Financial", "Industrial Estate Development", "Trading & Marketing", "Miscellaneous",
)

NUMBER = re.compile(r"^\(?-?\d[\d,]*(\.\d+)?\)?%?$|^-$")
STATEMENT_COLUMNS = {"2025": 231.5, "2024": 281.5, "2023": 328.5}
GOVERNMENT_COLUMNS = {"2025": 506.0, "2024": 564.0}
COLUMN_TOLERANCE = 12
ROW_TOLERANCE = 5
SPLIT_X = 340

STATEMENT_LABELS = {
    "revenue": r"^Revenue", "cost_of_sales": r"^Cost of", "gross_profit": r"^Gross",
    "operating_expenses": r"^Operating Expenses", "operating_profit": r"^Operating Profit",
    "other_expenses": r"^Other Expenses", "other_income": r"^Other Income",
    "finance_cost": r"^Finance Cost", "profit_before_tax": r"^Profit before",
    "tax": r"^Tax( |$)", "net_profit": r"^Net Profit", "current_assets": r"^Current Assets",
    "non_current_assets": r"^Non.?Current Assets", "total_assets": r"^Total Assets",
    "share_capital": r"^Share Capital", "accumulated": r"^Accumulated", "other_equity": r"^Others",
    "total_equity": r"^Total Equity$", "current_liabilities": r"^Current Liabilities",
    "non_current_liabilities": r"^Non.?Current Liabilities",
    "total_liabilities": r"^Total Liabilities$",
}
# Banks use a different layout. "Operating Profit" appears twice: after provisions, then pre-tax.
BANK_LABELS = {
    "net_interest_income": r"^Net Mark", "non_markup_income": r"^Non Markup",
    "revenue": r"^Net Income", "provisions": r"^Provisions",
    "operating_expenses": r"^Non-Markup Interest Expense", "tax": r"^Tax( |$)",
    "net_profit": r"^Net Profit", "total_assets": r"^Total Assets",
    "share_capital": r"^Share Capital", "accumulated": r"^Accumulated",
    "other_equity": r"^Others", "total_equity": r"^Equity",
    "deposits": r"^Deposits", "other_liabilities": r"^Other Liabilities",
    "total_liabilities": r"^Total Liabilities",
}
GOVERNMENT_LABELS = {
    "subsidies": r"^Subsidies", "grants": r"^Grants", "equity_injection": r"^Equity Injection",
    "loans_in_year": r"^Loans in", "total_outflow": r"^Total Outflow",
    "loans_outstanding": r"^Total Loans", "guarantees_outstanding": r"^Guarantees",
    "other_tax": r"^Other Tax", "tax_revenue": r"^Tax Revenue", "dividend": r"^Dividend",
    "markup_accrued": r"^Mark up", "total_inflow": r"^Total Inflow", "net_flows": r"^Net Flows",
    "cdl": r"^Cash Development", "foreign_relent": r"^Foreign Relent", "bank_loan": r"^Bank Loan",
    "accrued_interest": r"^Accrued Interest", "other_loan": r"^Other Loan", "pension": r"^Pension",
}
# Banks, insurers and investment companies, whose sheets use the bank layout.
BANK_IDS = {
    "exim", "fwbl", "hbfc", "nbp", "nicl", "pair", "pbic", "pcic", "pkic", "plhc", "plicl",
    "poic", "prcl", "slic", "spiaicl", "ztbl",
}


def to_number(token: str) -> float:
    if token == "-":
        return 0.0
    negative = token.startswith(("(", "-"))
    value = float(token.strip("()%-").replace(",", ""))
    return -value if negative else value


def group_rows(words: list[dict]) -> list[list[dict]]:
    rows: list[list[dict]] = []
    for word in sorted(words, key=lambda w: w["top"]):
        if rows and word["top"] - rows[-1][0]["top"] <= ROW_TOLERANCE:
            rows[-1] = [*rows[-1], word]
        else:
            rows.append([word])
    return [sorted(row, key=lambda w: w["x0"]) for row in rows]


def parse_block(words: list[dict], columns: dict[str, float]) -> list[tuple[str, dict[str, float]]]:
    parsed = []
    for row in group_rows(words):
        label: list[str] = []
        values: dict[str, float] = {}
        for word in row:
            column = None
            if NUMBER.match(word["text"]):
                column = next(
                    (year for year, x in columns.items() if abs(word["x1"] - x) <= COLUMN_TOLERANCE),
                    None,
                )
            if column:
                values[column] = to_number(word["text"])
            else:
                label.append(word["text"])
        # Stray chart dashes can sit on a label's row; drop them or the label will not match.
        parsed.append((" ".join(label).lstrip("- "), values))
    return parsed


# Printed ratios and subtotals that have no field.
DERIVED_ROWS = (
    r"^(Total Equity \+ Liabilities|Return on|Net Working Capital|Current Ratio|Debt/Equity|LTL to|"
    r"Operation Cost|Interest Cost|Fiscal Efficiency|Total Expense|Investments|All Other Assets)"
)


def check_rows(rows: list, labels: dict[str, str], where: str) -> None:
    """A label that matches nothing would turn into a blank on screen, so stop instead."""
    for key, pattern in labels.items():
        if not any(re.match(pattern, label) for label, _ in rows):
            raise ValueError(f"{where}: no row for '{key}'")
    known = [*labels.values(), DERIVED_ROWS]
    for label, values in rows:
        # A row that only repeats the year headings is not a figure.
        figures = {y: v for y, v in values.items() if v and v != float(y)}
        if figures and not any(re.match(p, label) for p in known):
            raise ValueError(f"{where}: unclaimed row '{label}' {figures}")


def pick(rows: list, pattern: str) -> list[dict[str, float]]:
    return [values for label, values in rows if re.match(pattern, label)]


def header_field(text: str, name: str) -> str | None:
    match = re.search(rf"{name}\s+([^\n]+)", text)
    return " ".join(match.group(1).split()) if match else None


def canonical_sector(text: str) -> str:
    """The PDF text layer breaks sector names apart ("Inf rastructure"), so match without spaces."""
    squeezed = re.sub(r"\s+", "", text)
    for sector in SECTORS:
        if squeezed.startswith(re.sub(r"\s+", "", sector)):
            return sector
    raise ValueError(f"Unknown sector heading: {text!r}")


def ministry_of(lines: list[str]) -> str | None:
    """The ministry box, which wraps onto two or three rows: everything from Sub-sector to Accounts."""
    start = next((i for i, line in enumerate(lines) if line.startswith("Sub-sector")), None)
    end = next((i for i, line in enumerate(lines) if line.startswith("Accounts are")), None)
    if start is None or end is None:
        return None
    text = " ".join(lines[start + 1:end])
    text = text.replace("PKTyRpe", " ")  # overlapping text on the Exim Bank sheet (PDF page 754)
    return " ".join(re.sub(r"(^|\s)Ministry(?=\s|$)", " ", text).split()) or None


def parse_header(page, words: list[dict]) -> dict:
    top = [w for w in words if w["x0"] < SPLIT_X and 60 < w["top"] < 255]
    lines = [" ".join(w["text"] for w in row) for row in group_rows(top)]
    joined = "\n".join(lines)
    gop = [
        w["text"] for w in page.extract_words()
        if 95 < w["top"] < 160 and 328 <= w["x0"] <= 344 and w["text"].endswith("%")
    ]
    sector = next((line for line in lines if line.startswith("Sector")), None)
    if sector:
        sector = canonical_sector(sector.replace("Sector", "", 1))
    return {
        "sector": sector,
        "ministry": ministry_of(lines),
        "accounts": header_field(joined, r"Accounts are:"),
        "reporting_period_end": header_field(joined, "Reporting Period"),
        "incorporation": header_field(joined, "Incorporation"),
        "company_type": header_field(joined, r"Company type"),
        "government_share_pct": float(gop[0].rstrip("%")) if gop else None,
    }


def parse_page(sid: str, page) -> dict:
    words = page.extract_words(x_tolerance=1.5)
    body = [w for w in words if 255 < w["top"] < 660]
    left = parse_block([w for w in body if w["x0"] < SPLIT_X], STATEMENT_COLUMNS)
    right = parse_block([w for w in body if w["x0"] >= SPLIT_X], GOVERNMENT_COLUMNS)

    labels = BANK_LABELS if sid in BANK_IDS else STATEMENT_LABELS
    bank_rows = {"operating_profit": r"^Operating Profit"} if sid in BANK_IDS else {}
    check_rows(left, {**labels, **bank_rows}, f"{sid} statements")
    check_rows(right, GOVERNMENT_LABELS, f"{sid} government column")
    statement = {key: (pick(left, pat) or [{}])[0] for key, pat in labels.items()}
    if sid in BANK_IDS:
        operating = pick(left, r"^Operating Profit")
        statement = {**statement, "operating_profit": operating[0], "profit_before_tax": operating[1]}

    government = {}
    for key, pattern in GOVERNMENT_LABELS.items():
        matches = pick(right, pattern)
        government[key] = matches[0] if matches else {}

    return {"header": parse_header(page, words), "statement": statement, "government": government}


def main() -> None:
    docs_dir = os.environ.get("CF_SOE_DOCS_DIR")
    if not docs_dir:
        raise SystemExit("Set CF_SOE_DOCS_DIR to the folder holding the source PDFs.")
    # Optional "extract" dependency: only reading the PDFs needs it.
    import pdfplumber

    with pdfplumber.open(Path(docs_dir) / REPORT_FILE) as pdf:
        result = {
            sid: {"pdf_page": number, **parse_page(sid, pdf.pages[number - 1])}
            for sid, number in PAGES.items()
        }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(result, indent=1) + "\n", encoding="utf-8")
    print(f"Wrote {len(result)} enterprises to {OUTPUT}")


if __name__ == "__main__":
    main()
