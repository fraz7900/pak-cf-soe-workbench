import type { FinancialAnnual, SoeMaster } from '@cf-workbench/domain-rules';

/** Held on a statement until the officer says whose accounts it is. Never a registered id. */
export const NO_COMPANY = 'company-not-chosen';

/** An empty statement for manual entry. Nothing is carried over from the public dataset. */
export function blankStatement(soeId: string, fiscalYear: number, filename: string): FinancialAnnual {
  return {
    soe_id: soeId,
    fiscal_year: fiscalYear,
    period_type: 'FY',
    revenue_pkr_m: null,
    cost_of_sales_pkr_m: null,
    operating_expenses_pkr_m: null,
    payroll_expense_pkr_m: null,
    operating_profit_pkr_m: null,
    other_expenses_pkr_m: null,
    other_income_pkr_m: null,
    ebitda_pkr_m: null,
    ebit_pkr_m: null,
    finance_cost_pkr_m: null,
    profit_before_tax_pkr_m: null,
    tax_expense_pkr_m: null,
    net_profit_pkr_m: null,
    total_assets_pkr_m: null,
    current_assets_pkr_m: null,
    cash_equiv_pkr_m: null,
    total_liabilities_pkr_m: null,
    current_liabilities_pkr_m: null,
    total_debt_pkr_m: null,
    total_equity_pkr_m: null,
    accumulated_profit_pkr_m: null,
    unfunded_pension_pkr_m: null,
    accrued_interest_pkr_m: null,
    audit_opinion: null,
    data_status: 'internal_overlay',
    source_doc_id: filename,
    source_page: null,
    source_note: `Figures entered manually from ${filename}`,
  };
}

/** Stand-in for an uploaded entity that is not in the register. It matches no peers. */
export function unregisteredEntity(soeId: string): SoeMaster {
  return {
    soe_id: soeId,
    name: `Unregistered entity (${soeId})`,
    short_name: soeId,
    sector: 'Unregistered',
    administrative_ministry: null,
    cf_desk: null,
    incorporation: null,
    legal_form: null,
    ifrs_regime: null,
    soe_category: null,
    is_psx_listed: null,
    psx_symbol: null,
    in_pswf_schedule_i: null,
    federal_ownership_pct: null,
    cmu_triage_tier: null,
    source_doc_id: null,
    source_page: null,
  };
}
