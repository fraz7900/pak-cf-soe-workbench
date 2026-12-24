"""Carries each year's own report label (unaudited, qualified, nine months) onto its row."""

from __future__ import annotations

OPINIONS = {"Un-Audited": "Unaudited", "Qualified": "Qualified"}
NINE_MONTHS = "Nine Months"
NOT_PROVIDED = "Not Provided"

# (field on the row, key in the report statement, plain name)
COMPARED = (
    ("revenue_pkr_m", "revenue", "revenue"),
    ("net_profit_pkr_m", "net_profit", "net profit"),
    ("total_assets_pkr_m", "total_assets", "total assets"),
    ("total_equity_pkr_m", "total_equity", "equity"),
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
