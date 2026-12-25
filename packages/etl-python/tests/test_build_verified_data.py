"""Tests for the rules that turn the report's printed pages into dataset values."""

from __future__ import annotations

import json

import pytest

from etl import audit_labels, verified_reference
from etl.build_verified_data import ONEPAGERS, build, check_totals, total_debt, without_unreliable
from etl.extract_cmu_onepagers import check_rows, to_number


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


@pytest.mark.parametrize("sid", ["pesco", "iesco", "phl", "ogdcl", "ppl", "pso", "sngpl", "nha", "pnsc", "tcp"])
def test_accounts_the_report_calls_audited_are_marked_audited(datasets: dict, sid: str) -> None:
    row = _financial(datasets, sid, 2025)
    assert row["audit_status"] == "Audited"


@pytest.mark.parametrize(
    ("sid", "year"),
    [
        ("qesco", 2025),  # Annual Unaudited
        ("ssgc", 2025),  # report column is nine months; the row is from the company's accounts
        ("nbp", 2025),  # Pro-Rata
        ("usc", 2025),  # Six Months
        ("pso", 2026),  # the FY2025 report says nothing about a later year
        ("pso", 2023),
    ],
)
def test_no_row_is_called_audited_without_the_report_saying_so(datasets: dict, sid: str, year: int) -> None:
    assert _financial(datasets, sid, year).get("audit_status") is None


def test_audited_and_unaudited_are_never_both_claimed(datasets: dict) -> None:
    for row in datasets["financials_annual"]:
        assert not (row.get("audit_status") and row["audit_opinion"] == "Unaudited")


def test_company_type_is_the_reports_own_wording(datasets: dict) -> None:
    masters = {m["soe_id"]: m for m in datasets["soes_master"]}
    assert masters["pso"]["cmu_company_type"] == "PSC - Commercial"
    assert masters["pswf"]["cmu_company_type"] is None
    # The report's label is not the categorisation under the Act or the Policy.
    assert all(m["soe_category"] is None for m in masters.values())


def test_an_audited_label_is_carried_only_onto_unrevised_figures() -> None:
    printed = {"revenue": 10.0, "net_profit": 1.0, "total_assets": 20.0, "total_equity": 5.0}
    row = {
        "fiscal_year": 2024, "audit_opinion": None, "source_note": "Note.",
        "revenue_pkr_m": 10.0, "net_profit_pkr_m": 1.0, "total_assets_pkr_m": 20.0, "total_equity_pkr_m": 5.0,
    }
    assert audit_labels.labelled(row, "Audited", 374, printed)["audit_status"] == "Audited"
    revised = {**row, "net_profit_pkr_m": 2.0}
    assert "audit_status" not in audit_labels.labelled(revised, "Audited", 374, printed)
    other_line_moved = {**row, "finance_cost_pkr_m": 3.0}
    assert "audit_status" not in audit_labels.labelled(other_line_moved, "Audited", 374, {**printed, "finance_cost": 4.0})
    headline_missing = {k: v for k, v in printed.items() if k != "total_equity"}
    assert "audit_status" not in audit_labels.labelled(row, "Audited", 374, headline_missing)
    assert "audit_status" not in audit_labels.labelled(row, "Audited", 374, {})


@pytest.mark.parametrize("sid", ["ogdcl", "ppl", "pso", "pnsc"])
def test_the_fy2024_reports_audited_label_reaches_the_built_rows(datasets: dict, sid: str) -> None:
    assert _financial(datasets, sid, 2024)["audit_status"] == "Audited"


def test_an_opinion_stated_elsewhere_in_the_report_is_shown(datasets: dict) -> None:
    row = _financial(datasets, "sngpl", 2025)
    assert row["audit_opinion"] == "Qualified"
    assert row["field_sources"]["audit_opinion"] == "CMU-AAR-FY25 pp.203, 205"
    assert "IFRS 14" in row["source_note"]


def test_a_withheld_row_keeps_no_audited_label(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setitem(verified_reference.UNRELIABLE, ("pso", 2025), "Withheld.")
    row = {
        "soe_id": "pso", "fiscal_year": 2025, "source_note": "Note.", "audit_status": "Audited",
        "revenue_pkr_m": 1.0, "field_sources": {},
    }
    assert without_unreliable(row)["audit_status"] is None


def test_notes_show_where_another_primary_source_differs(datasets: dict) -> None:
    assert "finance cost PKR 27,236m" in _financial(datasets, "sngpl", 2023)["source_note"]
    assert "PKR 718,411m" in _financial(datasets, "wapda", 2023)["source_note"]
    assert "PKR 718,411m" not in _financial(datasets, "wapda", 2025)["source_note"]
    assert "non compliant" in _financial(datasets, "pak-railways", 2025)["source_note"]
    piahcl = next(r for r in datasets["soes_master"] if r["soe_id"] == "piahcla")
    assert "Defence Division" in piahcl["administrative_ministry"]


@pytest.mark.parametrize("sid", ["exim", "slic", "ptcl", "plicl"])
def test_pro_rated_companies_show_no_amounts_and_say_why(datasets: dict, sid: str) -> None:
    for year in (2025, 2024, 2023):
        row = _financial(datasets, sid, year)
        assert row["source_note"].startswith("Figures withheld")
        assert all(v is None for k, v in row.items() if k.endswith("_pkr_m"))
    assert not [f for f in datasets["fiscal_flows"] if f["soe_id"] == sid]


def test_airline_keeps_its_six_months_and_drops_the_contradicted_years(datasets: dict) -> None:
    latest = _financial(datasets, "pia", 2025)

    assert latest["period_type"] == "6M" and latest["revenue_pkr_m"] == 111736.0
    assert _financial(datasets, "pia", 2024)["net_profit_pkr_m"] is None


@pytest.mark.parametrize("sid", ["ncl", "pral"])
def test_balance_sheet_that_does_not_balance_is_withheld(datasets: dict, sid: str) -> None:
    row = _financial(datasets, sid, 2025)

    assert row["total_assets_pkr_m"] is None and row["total_equity_pkr_m"] is None
    assert row["net_profit_pkr_m"] is not None


def test_a_banks_sovereign_guarantee_is_still_recorded(datasets: dict) -> None:
    [facility] = [f for f in datasets["debt_and_guarantees"] if f["facility_id"] == "HBFC-GUAR"]

    assert facility["principal_pkr_m"] == 11000.0
    assert facility["guarantee_limit_pkr_m"] == 11000.0


def test_register_lists_every_company_of_the_report_and_the_fund(datasets: dict) -> None:
    register = {r["soe_id"]: r for r in datasets["soes_master"]}

    assert len(register) == 78
    assert {sid for sid, r in register.items() if r["in_pswf_schedule_i"]} == {"ogdcl", "ppl", "nbp", "ghpl", "njhpc"}


@pytest.mark.parametrize(
    ("sid", "words"),
    [("ptcl", "Not an SOE"), ("pair", "Joint Investment Company for reporting purposes only")],
)
def test_withheld_rows_keep_the_caveat_about_what_the_company_is(datasets: dict, sid: str, words: str) -> None:
    row = _financial(datasets, sid, 2025)

    assert row["source_note"].startswith("Figures withheld")
    assert words in row["source_note"]


@pytest.mark.parametrize(("sid", "year"), [("kpt", 2025), ("pidcl", 2025), ("ppib", 2024), ("pak-post", 2025)])
def test_a_column_of_dashed_flows_is_not_reported_as_zero_support(datasets: dict, sid: str, year: int) -> None:
    assert not [f for f in datasets["fiscal_flows"] if (f["soe_id"], f["fiscal_year"]) == (sid, year)]


def test_debt_larger_than_all_liabilities_is_withheld_from_totals(datasets: dict) -> None:
    for year in (2025, 2024, 2023):
        row = _financial(datasets, "pbc", year)
        assert row["total_debt_pkr_m"] is None
        assert "Total debt withheld" in row["source_note"]


def test_a_row_the_reader_cannot_place_stops_the_extraction() -> None:
    complete = [("Revenues", {"2025": 5.0}), ("Current Ratio", {"2025": 1.2})]
    check_rows(complete, {"revenue": r"^Revenue"}, "page 1")

    with pytest.raises(ValueError, match="no row for 'tax'"):
        check_rows(complete, {"revenue": r"^Revenue", "tax": r"^Tax"}, "page 1")
    with pytest.raises(ValueError, match="unclaimed"):
        check_rows([*complete, ("Levy", {"2025": 9.0})], {"revenue": r"^Revenue"}, "page 1")


def test_a_figure_the_reports_own_review_contradicts_is_shown_with_both_values(datasets: dict) -> None:
    row = _financial(datasets, "iesco", 2025)

    assert row["profit_before_tax_pkr_m"] == 4081.0
    assert "Report disagrees with itself" in row["source_note"]
    assert "profit before tax about PKR -4,230m (PDF page 346)" in row["source_note"]


def test_the_note_is_left_off_where_nothing_differs_or_nothing_is_shown(datasets: dict) -> None:
    assert "disagrees" not in _financial(datasets, "fesco", 2023)["source_note"]
    assert "disagrees" not in _financial(datasets, "nbp", 2025)["source_note"]
    assert "disagrees" not in _financial(datasets, "sepco", 2023)["source_note"]


def test_round_placeholder_column_is_withheld(datasets: dict) -> None:
    row = _financial(datasets, "pqa", 2024)

    assert row["source_note"].startswith("Figures withheld") and row["net_profit_pkr_m"] is None
    assert not [f for f in datasets["fiscal_flows"] if (f["soe_id"], f["fiscal_year"]) == ("pqa", 2024)]


def test_pso_pre_tax_profit_says_which_line_it_is_instead_of_alleging_a_contradiction(datasets: dict) -> None:
    note = _financial(datasets, "pso", 2025)["source_note"]

    assert "disagrees" not in note
    assert "before minimum and final taxes" in note and "33,275m" in note
