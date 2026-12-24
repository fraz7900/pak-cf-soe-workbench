"""Tests for the rules that turn the report's printed pages into dataset values."""

from __future__ import annotations

import json

import pytest

from etl.build_verified_data import ONEPAGERS, build, check_totals, total_debt
from etl.extract_cmu_onepagers import to_number


@pytest.fixture(scope="module")
def datasets() -> dict[str, list[dict]]:
    return build()


def _financial(datasets: dict, sid: str, year: int) -> dict:
    return next(
        r for r in datasets["financials_annual"] if r["soe_id"] == sid and r["fiscal_year"] == year
    )


def test_to_number_reads_report_notation() -> None:
    assert to_number("(1,234)") == -1234.0
    assert to_number("-") == 0.0
    assert to_number("67%") == 67.0


@pytest.mark.parametrize(
    ("sid", "year", "period"),
    [("ssgc", 2025, "FY"), ("ssgc", 2024, "FY"), ("usc", 2025, "6M"), ("piahcla", 2025, "6M")],
)
def test_part_year_periods_are_labelled(datasets: dict, sid: str, year: int, period: str) -> None:
    assert _financial(datasets, sid, year)["period_type"] == period


def test_flows_carry_the_same_period_as_statements(datasets: dict) -> None:
    for flow in datasets["fiscal_flows"]:
        if (flow["soe_id"], flow["fiscal_year"]) == ("ssgc", 2025):
            # Support is CMU nine-month data; the statement is the audited full year.
            assert flow["period_type"] == "9M"
            continue
        if flow["fiscal_year"] == 2023:
            continue
        statement = _financial(datasets, flow["soe_id"], flow["fiscal_year"])
        assert flow["period_type"] == statement["period_type"]


def test_balance_folded_into_others_is_blank_not_zero(datasets: dict) -> None:
    assert _financial(datasets, "pso", 2024)["accumulated_profit_pkr_m"] is None


def test_misleading_printed_values_are_withheld(datasets: dict) -> None:
    phl = _financial(datasets, "phl", 2025)
    usc = _financial(datasets, "usc", 2025)

    assert phl["finance_cost_pkr_m"] is None and phl["ebit_pkr_m"] is None
    assert usc["total_assets_pkr_m"] is None and usc["total_equity_pkr_m"] is None
    assert usc["revenue_pkr_m"] is None


def test_pro_rated_bank_figures_are_withheld_with_their_flows(datasets: dict) -> None:
    for sid, year in (("nbp", 2024), ("nbp", 2025), ("ztbl", 2025), ("piahcla", 2025)):
        row = _financial(datasets, sid, year)
        assert row["net_profit_pkr_m"] is None and "withheld" in row["source_note"]
        assert not any((f["soe_id"], f["fiscal_year"]) == (sid, year) for f in datasets["fiscal_flows"])


def test_nine_month_column_is_not_shown_as_a_full_year(datasets: dict) -> None:
    assert _financial(datasets, "sngpl", 2024)["period_type"] == "9M"


def test_debt_made_only_of_dashes_is_not_reported() -> None:
    dashes = {
        key: {"2025": 0.0}
        for key in ("loans_outstanding", "bank_loan", "other_loan")
    }

    assert total_debt("ogdcl", {**dashes, "pension": {"2025": 10.0}}, 2025) is None


def test_build_stops_when_parts_do_not_match_the_printed_total() -> None:
    government = {"subsidies": {"2025": 10.0}, "total_outflow": {"2025": 500.0}}

    with pytest.raises(ValueError, match="outflow"):
        check_totals("pesco", government, 2025)


def test_every_extracted_page_figure_is_attributed(datasets: dict) -> None:
    pages = json.loads(ONEPAGERS.read_text(encoding="utf-8"))
    for row in datasets["financials_annual"] + datasets["fiscal_flows"]:
        if row["source_doc_id"] == "CMU-AAR-FY25":
            assert row["source_page"] == pages[row["soe_id"]]["pdf_page"]
        assert row["source_page"]


@pytest.mark.parametrize(
    ("sid", "year", "opinion", "phrase"),
    [
        ("qesco", 2024, "Unaudited", "FY2024 report (PDF page 385) labelled these accounts Un-Audited"),
        ("tcp", 2024, "Qualified", "labelled these accounts Qualified"),
        ("sepco", 2023, "Unaudited", "FY2023 report (PDF page 168)"),
        ("ogdcl", 2024, None, ""),
    ],
)
def test_audit_labels_of_earlier_years_are_carried(
    datasets: dict, sid: str, year: int, opinion: str | None, phrase: str
) -> None:
    row = _financial(datasets, sid, year)
    assert row["audit_opinion"] == opinion
    assert phrase in row["source_note"]


def test_a_revised_figure_does_not_inherit_the_earlier_label(datasets: dict) -> None:
    row = _financial(datasets, "sngpl", 2023)
    assert row["audit_opinion"] is None
    assert "differ from that print" in row["source_note"]


def test_withholding_reasons_say_only_what_is_known(datasets: dict) -> None:
    assert "pro-rates" not in _financial(datasets, "ztbl", 2023)["source_note"]
    assert "consolidated profit after tax" in _financial(datasets, "nbp", 2025)["source_note"]
    assert _financial(datasets, "nbp", 2023)["operating_profit_pkr_m"] is None
    assert "restricted funds" in _financial(datasets, "sngpl", 2026)["source_note"]


@pytest.mark.parametrize("sid", ["lesco", "pak-railways"])
def test_unchanged_profit_keeps_the_unaudited_label(datasets: dict, sid: str) -> None:
    row = _financial(datasets, sid, 2023)
    assert row["audit_opinion"] == "Unaudited"
    assert "revenue and net profit are the same as in that print" in row["source_note"]
    assert "not stated" in row["source_note"]


def test_partly_revised_nine_month_figures_say_which_are_unchanged(datasets: dict) -> None:
    note = _financial(datasets, "hesco", 2023)["source_note"]
    assert "total assets and equity are the same as in that print" in note
    assert "revenue and net profit differ" in note


def test_accounts_the_report_never_received_are_said_so(datasets: dict) -> None:
    assert "Not Provided" in _financial(datasets, "usc", 2023)["source_note"]
