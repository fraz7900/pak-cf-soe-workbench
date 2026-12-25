"""Carries each year's own report label (unaudited, qualified, nine months) onto its row."""

from __future__ import annotations

OPINIONS = {"Un-Audited": "Unaudited", "Qualified": "Qualified"}
NINE_MONTHS = "Nine Months"
AUDITED = "Audited"
NOT_PROVIDED = "Not Provided"

# (field on the row, key in the report statement, plain name)
COMPARED = (
    ("revenue_pkr_m", "revenue", "revenue"),
    ("net_profit_pkr_m", "net_profit", "net profit"),
    ("total_assets_pkr_m", "total_assets", "total assets"),
    ("total_equity_pkr_m", "total_equity", "equity"),
)
# Further statement lines an "Audited" label also depends on, wherever both sources give them.
OTHER_LINES = (
    ("cost_of_sales_pkr_m", "cost_of_sales"), ("operating_expenses_pkr_m", "operating_expenses"),
    ("operating_profit_pkr_m", "operating_profit"), ("other_expenses_pkr_m", "other_expenses"),
    ("other_income_pkr_m", "other_income"), ("finance_cost_pkr_m", "finance_cost"),
    ("profit_before_tax_pkr_m", "profit_before_tax"), ("tax_expense_pkr_m", "tax"),
    ("current_assets_pkr_m", "current_assets"), ("current_liabilities_pkr_m", "current_liabilities"),
    ("total_liabilities_pkr_m", "total_liabilities"), ("accumulated_profit_pkr_m", "accumulated"),
)


def _unrevised(record: dict, printed: dict) -> bool:
    """All four headline figures match, and no other line both sources give has moved."""
    same, differs = _compare(record, printed)
    return not differs and len(same) == len(COMPARED) and all(
        record[field] == printed[key] for field, key in OTHER_LINES
        if record.get(field) is not None and printed.get(key) is not None
    )


def _compare(record: dict, printed: dict) -> tuple[list[str], list[str]]:
    """Names of the figures that match the print, and of those that do not."""
    pairs = [
        (name, record[field] == printed[key]) for field, key, name in COMPARED
        if record.get(field) is not None and printed.get(key) is not None
    ]
    return [n for n, same in pairs if same], [n for n, same in pairs if not same]


def _listed(names: list[str]) -> str:
    return names[0] if len(names) == 1 else f"{', '.join(names[:-1])} and {names[-1]}"


def _noted(record: dict, sentences: str, opinion: str | None) -> dict:
    return {
        **record,
        "audit_opinion": record.get("audit_opinion") or opinion,
        "source_note": f"{record['source_note']} {sentences}",
    }


def labelled(record: dict, label: str, page: int, printed: dict) -> dict:
    """Add the label an earlier report gave this year, and say which figures still match it."""
    year = record["fiscal_year"]
    if label == NOT_PROVIDED:
        return _noted(record, (
            f'The FY{year} report (PDF page {page}) shows no accounts for this company ("Not Provided"); '
            "these figures come from later reports, and their audit status is not stated."
        ), None)
    if label == AUDITED:
        # A positive label is carried only if nothing compared has been revised since that print.
        if not _unrevised(record, printed):
            return record
        noted = _noted(record, (
            f"The FY{year} report (PDF page {page}) labelled these accounts Audited. "
            "Revenue, net profit, total assets, equity and the other statement lines both sources give "
            "are the same here."
        ), None)
        return {**noted, "audit_status": AUDITED}
    if label not in OPINIONS and label != NINE_MONTHS:
        return record
    if label == NINE_MONTHS:
        head = f"The FY{year} report (PDF page {page}) said its figures covered nine months."
        unknown = "the period they cover"
    else:
        head = f"The FY{year} report (PDF page {page}) labelled these accounts {label}."
        unknown = "their audit status"
    same, differs = _compare(record, printed)
    if not differs:
        return _noted(record, f"{head} The figures here are the same as that print.", OPINIONS.get(label))
    if not same:
        tail = f"The figures here differ from that print in {_listed(differs)}, and {unknown} is not stated."
        return _noted(record, f"{head} {tail}", None)
    tail = (
        f"Here {_listed(same)} {'are' if len(same) > 1 else 'is'} the same as in that print; "
        f"{_listed(differs)} {'differ' if len(differs) > 1 else 'differs'}, and for "
        f"{'those' if len(differs) > 1 else 'that'} {unknown} is not stated."
    )
    return _noted(record, f"{head} {tail}", OPINIONS.get(label))
