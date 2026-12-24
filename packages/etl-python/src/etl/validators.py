"""Accounting identity, arithmetic reconciliation, and referential integrity validators."""

from __future__ import annotations

from collections.abc import Sequence

from etl.models import (
    DebtGuaranteeRecord,
    FinancialAnnual,
    FiscalFlow,
    GovernanceCompliance,
    SoeMaster,
)

BALANCE_SHEET_TOLERANCE_RATIO = 0.01
FISCAL_FLOW_TOLERANCE_PKR_M = 0.5


def compute_net_fiscal_support_pkr_m(flow: FiscalFlow) -> float:
    """Compute net exchequer support: outflows minus inflows (PKR millions)."""
    outflows = (
        flow.subsidy_tds_pkr_m
        + flow.subsidy_commodity_pkr_m
        + flow.subsidy_other_pkr_m
        + flow.grants_pkr_m
        + flow.equity_injection_pkr_m
        + flow.cdl_disbursed_pkr_m
        + flow.guarantee_called_pkr_m
    )
    inflows = (
        flow.dividends_paid_pkr_m
        + flow.taxes_paid_pkr_m
        + flow.cdl_principal_repaid_pkr_m
        + flow.cdl_markup_paid_pkr_m
        + flow.guarantee_fee_paid_pkr_m
    )
    return round(outflows - inflows, 2)


def validate_balance_sheet_identity(record: FinancialAnnual) -> list[str]:
    """Check |Assets - (Liabilities + Equity)| / max(Assets, 1) <= 0.01."""
    lhs = record.total_assets_pkr_m
    rhs = record.total_liabilities_pkr_m + record.total_equity_pkr_m
    denom = max(abs(lhs), 1.0)
    rel_diff = abs(lhs - rhs) / denom
    if rel_diff > BALANCE_SHEET_TOLERANCE_RATIO:
        return [
            f"Balance sheet identity failed for {record.soe_id} FY{record.fiscal_year}: "
            f"assets={lhs:.2f}, liabilities+equity={rhs:.2f}, rel_diff={rel_diff:.4%}"
        ]
    return []


def validate_fiscal_flow_reconciliation(flow: FiscalFlow) -> list[str]:
    """Check stored net_fiscal_support_pkr_m matches computed outflows - inflows."""
    expected = compute_net_fiscal_support_pkr_m(flow)
    diff = abs(flow.net_fiscal_support_pkr_m - expected)
    if diff > FISCAL_FLOW_TOLERANCE_PKR_M:
        return [
            f"Fiscal flow reconciliation failed for {flow.soe_id} FY{flow.fiscal_year}: "
            f"stored={flow.net_fiscal_support_pkr_m:.2f}, expected={expected:.2f}, diff={diff:.2f}"
        ]
    return []


def validate_unique_soes(soes: Sequence[SoeMaster]) -> list[str]:
    """Ensure soe_id primary keys are unique."""
    seen: set[str] = set()
    errors: list[str] = []
    for soe in soes:
        if soe.soe_id in seen:
            errors.append(f"Duplicate soe_id in soes_master: {soe.soe_id}")
        seen.add(soe.soe_id)
    return errors


def validate_referential_integrity(
    soes: Sequence[SoeMaster],
    financials: Sequence[FinancialAnnual],
    fiscal_flows: Sequence[FiscalFlow],
    debt_records: Sequence[DebtGuaranteeRecord],
    governance: Sequence[GovernanceCompliance],
) -> list[str]:
    """Ensure all child tables reference valid soe_id entries and have unique keys."""
    valid_ids = {s.soe_id for s in soes}
    errors: list[str] = []

    fin_keys: set[tuple[str, int, str]] = set()
    for row in financials:
        if row.soe_id not in valid_ids:
            errors.append(f"Unknown soe_id in financials_annual: {row.soe_id}")
        key = (row.soe_id, row.fiscal_year, str(row.period_type))
        if key in fin_keys:
            errors.append(f"Duplicate financial record key: {key}")
        fin_keys.add(key)

    flow_keys: set[tuple[str, int]] = set()
    for row in fiscal_flows:
        if row.soe_id not in valid_ids:
            errors.append(f"Unknown soe_id in fiscal_flows: {row.soe_id}")
        key = (row.soe_id, row.fiscal_year)
        if key in flow_keys:
            errors.append(f"Duplicate fiscal_flow key: {key}")
        flow_keys.add(key)

    fac_ids: set[str] = set()
    for row in debt_records:
        if row.soe_id not in valid_ids:
            errors.append(f"Unknown soe_id in debt_and_guarantees: {row.soe_id}")
        if row.facility_id in fac_ids:
            errors.append(f"Duplicate facility_id in debt_and_guarantees: {row.facility_id}")
        fac_ids.add(row.facility_id)

    gov_keys: set[tuple[str, int]] = set()
    for row in governance:
        if row.soe_id not in valid_ids:
            errors.append(f"Unknown soe_id in governance_compliance: {row.soe_id}")
        key = (row.soe_id, row.fiscal_year)
        if key in gov_keys:
            errors.append(f"Duplicate governance_compliance key: {key}")
        gov_keys.add(key)

    return errors


def validate_all_records(
    soes: Sequence[SoeMaster],
    financials: Sequence[FinancialAnnual],
    fiscal_flows: Sequence[FiscalFlow],
    debt_records: Sequence[DebtGuaranteeRecord],
    governance: Sequence[GovernanceCompliance],
) -> list[str]:
    """Run all accounting, arithmetic, uniqueness, and referential integrity checks."""
    errors: list[str] = []
    errors.extend(validate_unique_soes(soes))
    errors.extend(
        validate_referential_integrity(soes, financials, fiscal_flows, debt_records, governance)
    )
    for fin in financials:
        errors.extend(validate_balance_sheet_identity(fin))
    for flow in fiscal_flows:
        errors.extend(validate_fiscal_flow_reconciliation(flow))
    return errors
