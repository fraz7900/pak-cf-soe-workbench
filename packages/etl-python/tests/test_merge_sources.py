"""Rules for adding values from company accounts and older reports."""

from __future__ import annotations

from etl import merge_accounts, merge_reports

RECORD = {
    "soe_id": "x", "fiscal_year": 2025, "net_profit_pkr_m": 100.0,
    "total_assets_pkr_m": 1000.0, "total_equity_pkr_m": 400.0,
}


def _account(**figures: float) -> dict:
    return {key: {"value": value, "page": 1, "doc": "a.pdf"} for key, value in figures.items()}


def test_accounts_on_another_basis_are_not_used() -> None:
    group = _account(net_profit=100.0, total_assets=1500.0, total_equity=400.0)

    assert not merge_accounts.ties(group, RECORD)


def test_one_matching_figure_is_not_enough_to_tie() -> None:
    assert not merge_accounts.ties(_account(net_profit=100.0), RECORD)


def test_blank_cell_stays_unknown_while_a_printed_dash_is_nil() -> None:
    government = {"grants": {"2023": None}, "dividend": {}}

    assert merge_reports.printed(government, "grants") == 0.0
    assert merge_reports.printed(government, "dividend") is None
