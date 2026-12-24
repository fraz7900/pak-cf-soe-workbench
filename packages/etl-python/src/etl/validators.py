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

STATEMENT_TOLERANCE_PKR_M = 2.0
FISCAL_FLOW_TOLERANCE_PKR_M = 2.0


def compute_net_fiscal_support_pkr_m(flow: FiscalFlow) -> float | None:
    """Net exchequer support (PKR millions), or None when any input is not reported.

    Outflows (subsidies, grants, equity, government loans) minus inflows
    (other tax contribution, taxes, dividends, markup accrued).
    """
    outflows = (
        flow.subsidies_pkr_m,
        flow.grants_pkr_m,
        flow.equity_injection_pkr_m,
        flow.govt_loans_pkr_m,
    )
    inflows = (
        flow.other_tax_contribution_pkr_m,
        flow.taxes_paid_pkr_m,
        flow.dividends_paid_pkr_m,
        flow.markup_accrued_pkr_m,
    )
    if any(value is None for value in (*outflows, *inflows)):
        return None
    return round(sum(outflows) - sum(inflows), 2)


def _mismatch(record: FinancialAnnual, label: str, shown: float, computed: float) -> list[str]:
    if abs(shown - computed) <= STATEMENT_TOLERANCE_PKR_M:
        return []
    return [
        f"{label} identity failed for {record.soe_id} FY{record.fiscal_year}: "
        f"shown={shown:.2f}, computed={computed:.2f}"
    ]


def validate_balance_sheet_identity(record: FinancialAnnual) -> list[str]:
    """Check assets = liabilities + equity, to within rounding."""
    assets = record.total_assets_pkr_m
    liabilities = record.total_liabilities_pkr_m
    equity = record.total_equity_pkr_m
    if assets is None or liabilities is None or equity is None:
        return []
    return _mismatch(record, "Balance sheet", assets, liabilities + equity)


def validate_income_statement_identity(record: FinancialAnnual) -> list[str]:
    """Check profit before tax - tax = net profit, where all three are reported."""
    pbt, tax = record.profit_before_tax_pkr_m, record.tax_expense_pkr_m
    net = record.net_profit_pkr_m
    if pbt is None or tax is None or net is None:
        return []
    return _mismatch(record, "Net profit", net, pbt - tax)


def validate_fiscal_flow_reconciliation(flow: FiscalFlow) -> list[str]:
    """Check stored net_fiscal_support_pkr_m matches computed outflows - inflows."""
    expected = compute_net_fiscal_support_pkr_m(flow)
    if expected is None or flow.net_fiscal_support_pkr_m is None:
        return []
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
        errors.extend(validate_income_statement_identity(fin))
    for flow in fiscal_flows:
        errors.extend(validate_fiscal_flow_reconciliation(flow))
    return errors
