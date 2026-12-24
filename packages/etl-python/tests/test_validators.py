"""Pytest tests for canonical Pydantic models, accounting validators, and public seed data."""

from __future__ import annotations

from pathlib import Path

from etl.models import (
    AuditOpinion,
    CfDesk,
    CmuTriageTier,
    DataStatus,
    FinancialAnnual,
    FiscalFlow,
    IfrsRegime,
    LegalForm,
    PeriodType,
    SoeCategory,
    SoeMaster,
)
from etl.validate_dataset import DEFAULT_DATA_DIR, validate_dataset_dir
from etl.validators import (
    validate_balance_sheet_identity,
    validate_fiscal_flow_reconciliation,
    validate_referential_integrity,
)


def _sample_soe(soe_id: str = "nha") -> SoeMaster:
    return SoeMaster(
        soe_id=soe_id,
        name="National Highway Authority",
        short_name="NHA",
        sector="Infrastructure",
        administrative_ministry="Ministry of Communications",
        cf_desk=CfDesk.CF_II,
        legal_form=LegalForm.STATUTORY_CORPORATION,
        ifrs_regime=IfrsRegime.AGP_STATUTORY,
        soe_category=SoeCategory.STRATEGIC,
        is_psx_listed=False,
        psx_symbol=None,
        in_pswf_schedule_i=False,
        federal_ownership_pct=100.0,
        cmu_triage_tier=CmuTriageTier.RED,
    )


def test_balance_sheet_identity_valid() -> None:
    record = FinancialAnnual(
        soe_id="nha",
        fiscal_year=2025,
        period_type=PeriodType.FY,
        revenue_pkr_m=75000.0,
        operating_expenses_pkr_m=180000.0,
        payroll_expense_pkr_m=15000.0,
        ebitda_pkr_m=-80000.0,
        ebit_pkr_m=-105000.0,
        finance_cost_pkr_m=189900.0,
        net_profit_pkr_m=-294900.0,
        total_assets_pkr_m=1000000.0,
        current_assets_pkr_m=120000.0,
        cash_equiv_pkr_m=25000.0,
        total_liabilities_pkr_m=1300000.0,
        current_liabilities_pkr_m=300000.0,
        total_debt_pkr_m=1100000.0,
        total_equity_pkr_m=-300000.0,
        accumulated_losses_pkr_m=-950000.0,
        unfunded_pension_pkr_m=45000.0,
        audit_opinion=AuditOpinion.QUALIFIED,
        data_status=DataStatus.VERIFIED_PUBLIC,
        source_doc_id="CMU-AR-FY25",
        source_note="Unit test valid balance sheet.",
    )
    assert validate_balance_sheet_identity(record) == []


def test_balance_sheet_identity_rejects_mismatch() -> None:
    record = FinancialAnnual(
        soe_id="nha",
        fiscal_year=2025,
        period_type=PeriodType.FY,
        revenue_pkr_m=75000.0,
        operating_expenses_pkr_m=180000.0,
        payroll_expense_pkr_m=None,
        ebitda_pkr_m=-80000.0,
        ebit_pkr_m=-105000.0,
        finance_cost_pkr_m=189900.0,
        net_profit_pkr_m=-294900.0,
        total_assets_pkr_m=1000000.0,
        current_assets_pkr_m=120000.0,
        cash_equiv_pkr_m=25000.0,
        total_liabilities_pkr_m=900000.0,
        current_liabilities_pkr_m=300000.0,
        total_debt_pkr_m=700000.0,
        total_equity_pkr_m=250000.0,  # off by 150,000 (15%)
        accumulated_losses_pkr_m=-100000.0,
        unfunded_pension_pkr_m=0.0,
        audit_opinion=AuditOpinion.QUALIFIED,
        data_status=DataStatus.INDICATIVE_ESTIMATE,
        source_doc_id="TEST",
        source_note="Deliberately imbalanced test fixture.",
    )
    errors = validate_balance_sheet_identity(record)
    assert len(errors) == 1
    assert "Balance sheet identity failed" in errors[0]


def test_fiscal_flow_reconciliation() -> None:
    valid_flow = FiscalFlow(
        soe_id="qesco",
        fiscal_year=2025,
        subsidy_tds_pkr_m=90000.0,
        subsidy_commodity_pkr_m=0.0,
        subsidy_other_pkr_m=5000.0,
        grants_pkr_m=0.0,
        equity_injection_pkr_m=0.0,
        cdl_disbursed_pkr_m=0.0,
        guarantee_called_pkr_m=0.0,
        dividends_paid_pkr_m=0.0,
        taxes_paid_pkr_m=5000.0,
        cdl_principal_repaid_pkr_m=0.0,
        cdl_markup_paid_pkr_m=0.0,
        guarantee_fee_paid_pkr_m=0.0,
        net_fiscal_support_pkr_m=90000.0,
        data_status=DataStatus.INDICATIVE_ESTIMATE,
        source_doc_id="TEST",
    )
    assert validate_fiscal_flow_reconciliation(valid_flow) == []

    bad_flow = valid_flow.model_copy(update={"net_fiscal_support_pkr_m": 10000.0})
    errors = validate_fiscal_flow_reconciliation(bad_flow)
    assert len(errors) == 1
    assert "Fiscal flow reconciliation failed" in errors[0]


def test_referential_integrity_detects_unknown_soe() -> None:
    soes = [_sample_soe("nha")]
    orphan_flow = FiscalFlow(
        soe_id="ghost-soe",
        fiscal_year=2025,
        subsidy_tds_pkr_m=0.0,
        subsidy_commodity_pkr_m=0.0,
        subsidy_other_pkr_m=0.0,
        grants_pkr_m=0.0,
        equity_injection_pkr_m=0.0,
        cdl_disbursed_pkr_m=0.0,
        guarantee_called_pkr_m=0.0,
        dividends_paid_pkr_m=0.0,
        taxes_paid_pkr_m=0.0,
        cdl_principal_repaid_pkr_m=0.0,
        cdl_markup_paid_pkr_m=0.0,
        guarantee_fee_paid_pkr_m=0.0,
        net_fiscal_support_pkr_m=0.0,
        data_status=DataStatus.INDICATIVE_ESTIMATE,
        source_doc_id="TEST",
    )
    errors = validate_referential_integrity(soes, [], [orphan_flow], [], [])
    assert any("Unknown soe_id in fiscal_flows: ghost-soe" in e for e in errors)


def test_public_seed_dataset_is_valid() -> None:
    data_dir = Path(DEFAULT_DATA_DIR)
    ok, errors, counts = validate_dataset_dir(data_dir)
    assert ok, f"Public seed dataset invalid: {errors}"
    assert counts["soes_master"] == 25
    assert counts["financials_annual"] == 75
    assert counts["fiscal_flows"] == 75
    assert counts["governance_compliance"] == 75
    assert counts["macro_frdla_params"] >= 3
    assert counts["statutory_corpus"] >= 22
