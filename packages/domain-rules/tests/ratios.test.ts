import { describe, expect, it } from 'vitest';
import { detectFinancialAnomalies, listUncheckedDiagnostics } from '../src/anomalies.js';
import { computeFinancialRatios, computeSectorPeerBenchmarks } from '../src/ratios.js';
import type { FinancialAnnual, FiscalFlow, SoeMaster } from '../src/schema.js';

const sampleSoe: SoeMaster = {
  soe_id: 'sample-soe',
  name: 'Sample Energy Corporation',
  short_name: 'SEC',
  sector: 'Power',
  administrative_ministry: 'Ministry of Energy',
  cf_desk: 'CF-I',
  legal_form: 'CompaniesAct2017',
  ifrs_regime: 'SECP_IFRS',
  soe_category: 'Essential',
  is_psx_listed: false,
  psx_symbol: null,
  in_pswf_schedule_i: false,
  federal_ownership_pct: 100,
  cmu_triage_tier: 'Red',
  incorporation: null,
  source_doc_id: 'TEST-1',
  source_page: 1,
};

const baseFinancial: FinancialAnnual = {
  soe_id: 'sample-soe',
  fiscal_year: 2025,
  period_type: 'FY',
  revenue_pkr_m: 1000,
  operating_expenses_pkr_m: 900,
  payroll_expense_pkr_m: 300,
  ebitda_pkr_m: 120,
  ebit_pkr_m: 80,
  cost_of_sales_pkr_m: null,
  operating_profit_pkr_m: null,
  other_expenses_pkr_m: null,
  other_income_pkr_m: null,
  profit_before_tax_pkr_m: -20,
  tax_expense_pkr_m: 0,
  accrued_interest_pkr_m: null,
  source_page: 1,
  finance_cost_pkr_m: 100,
  net_profit_pkr_m: -20,
  total_assets_pkr_m: 2000,
  current_assets_pkr_m: 400,
  cash_equiv_pkr_m: 50,
  total_liabilities_pkr_m: 2200,
  current_liabilities_pkr_m: 500,
  total_debt_pkr_m: 1500,
  total_equity_pkr_m: -200,
  accumulated_profit_pkr_m: -500,
  unfunded_pension_pkr_m: 300,
  audit_opinion: 'Qualified',
  data_status: 'verified_public',
  source_doc_id: 'TEST-1',
  source_note: '',
};

const baseFiscalFlow: FiscalFlow = {
  soe_id: 'sample-soe',
  fiscal_year: 2025,
      period_type: 'FY',
  subsidies_pkr_m: 450,
  grants_pkr_m: 100,
  equity_injection_pkr_m: 0,
  govt_loans_pkr_m: 0,
  guarantee_called_pkr_m: null,
  dividends_paid_pkr_m: 0,
  taxes_paid_pkr_m: 20,
  other_tax_contribution_pkr_m: 0,
  markup_accrued_pkr_m: 0,
  cdl_principal_repaid_pkr_m: null,
  cdl_markup_paid_pkr_m: null,
  guarantee_fee_paid_pkr_m: null,
  net_fiscal_support_pkr_m: 530,
  data_status: 'verified_public',
  source_doc_id: 'TEST-1',
  source_page: 1,
};

describe('computeFinancialRatios', () => {
  it('suppresses debtToEquity and ROE when equity is negative and never emits NaN/Infinity', () => {
    const ratios = computeFinancialRatios(baseFinancial, baseFiscalFlow);
    expect(ratios.debtToEquity).toBeNull();
    expect(ratios.roePct).toBeNull();
    expect(ratios.notes.some((n) => n.toLowerCase().includes('negative equity'))).toBe(true);

    // No debt service is reported, so DSCR is not estimated.
    expect(ratios.dscr).toBeNull();
    expect(ratios.unavailable.dscr).toContain('scheduled debt service');
    // EBIT 80 / finance cost 100
    expect(ratios.interestCoverage).toBeCloseTo(0.8, 4);
    expect(ratios.currentRatio).toBeCloseTo(0.8, 4);
    expect(ratios.payrollToRevenuePct).toBeCloseTo(30.0, 2);
    expect(ratios.subsidyDependencePct).toBeCloseTo(55.0, 2);
    expect(ratios.netMarginPct).toBeCloseTo(-2.0, 2);
    expect(ratios.unfundedPensionToRevenuePct).toBeCloseTo(30.0, 2);
    expect(ratios.netFiscalSupportToRevenuePct).toBeCloseTo(53.0, 2);

    for (const val of Object.values(ratios)) {
      if (typeof val === 'number') {
        expect(Number.isFinite(val)).toBe(true);
      }
    }
  });

  it('handles zero denominators safely', () => {
    const zeroFin: FinancialAnnual = {
      ...baseFinancial,
      revenue_pkr_m: 0,
      finance_cost_pkr_m: 0,
      total_debt_pkr_m: 0,
      current_liabilities_pkr_m: 0,
      total_equity_pkr_m: 0,
      cash_equiv_pkr_m: 0,
    };
    const ratios = computeFinancialRatios(zeroFin);
    expect(ratios.dscr).toBeNull();
    expect(ratios.interestCoverage).toBeNull();
    expect(ratios.currentRatio).toBeNull();
    expect(ratios.debtToEquity).toBeNull();
    expect(ratios.roePct).toBeNull();
    expect(ratios.roicPct).toBeNull();
    expect(ratios.payrollToRevenuePct).toBeNull();
    expect(ratios.netMarginPct).toBeNull();
  });

  it('supports explicit scheduled debt service override for DSCR', () => {
    const ratios = computeFinancialRatios(baseFinancial, null, 200);
    expect(ratios.dscr).toBeCloseTo(0.6, 4); // 120 / 200
    expect(ratios.dscrFormula).toBe('EBITDA / Scheduled Debt Service');
  });
});

describe('computeSectorPeerBenchmarks & detectFinancialAnomalies', () => {
  it('computes sector medians & P75 and triggers all 8 anomaly checks', () => {
    const peerA: SoeMaster = { ...sampleSoe, soe_id: 'peer-a', short_name: 'PA' };
    const peerB: SoeMaster = { ...sampleSoe, soe_id: 'peer-b', short_name: 'PB' };

    const finA: FinancialAnnual = { ...baseFinancial, soe_id: 'peer-a', payroll_expense_pkr_m: 100 };
    const finB: FinancialAnnual = { ...baseFinancial, soe_id: 'peer-b', payroll_expense_pkr_m: 200 };

    const benchmarks = computeSectorPeerBenchmarks(
      'Power',
      2025,
      [sampleSoe, peerA, peerB],
      [baseFinancial, finA, finB],
      [baseFiscalFlow],
    );

    expect(benchmarks.peerCount).toBe(3);
    expect(benchmarks.payrollToRevenuePct.median).toBeCloseTo(20, 2);
    expect(benchmarks.payrollToRevenuePct.p75).toBeCloseTo(25, 2);

    const anomalies = detectFinancialAnomalies(sampleSoe, baseFinancial, baseFiscalFlow, benchmarks, 200);
    const codes = new Set(anomalies.map((a) => a.code));

    expect(codes.has('NEG_EQUITY')).toBe(true);
    expect(codes.has('LOW_DSCR')).toBe(true);
    expect(codes.has('LOW_INTEREST_COVERAGE')).toBe(true);
    expect(codes.has('LOW_CURRENT_RATIO')).toBe(true);
    expect(codes.has('HIGH_PAYROLL_RATIO')).toBe(true);
    expect(codes.has('AUDIT_OPINION_RISK')).toBe(true);
    expect(codes.has('HIGH_UNFUNDED_PENSION')).toBe(true);
    expect(codes.has('HIGH_FISCAL_DEPENDENCE')).toBe(true);
    // Levels nobody legislated are never presented as if they were official.
    for (const flag of anomalies) {
      const ownLevel = ['LOW_DSCR', 'LOW_INTEREST_COVERAGE', 'LOW_CURRENT_RATIO', 'HIGH_UNFUNDED_PENSION', 'HIGH_FISCAL_DEPENDENCE'];
      expect(flag.detail.includes('not a legal or official limit')).toBe(ownLevel.includes(flag.code));
    }
  });

  it('returns zero anomalies for a healthy unqualified peer', () => {
    const healthy: FinancialAnnual = {
      ...baseFinancial,
      ebitda_pkr_m: 400,
      ebit_pkr_m: 350,
      finance_cost_pkr_m: 40,
      net_profit_pkr_m: 200,
      current_assets_pkr_m: 800,
      current_liabilities_pkr_m: 300,
      total_debt_pkr_m: 200,
      total_equity_pkr_m: 1000,
      total_liabilities_pkr_m: 1000,
      payroll_expense_pkr_m: 80,
      unfunded_pension_pkr_m: 20,
      audit_opinion: 'Unqualified',
    };
    const healthyFlow: FiscalFlow = {
      ...baseFiscalFlow,
      subsidies_pkr_m: 0,
      grants_pkr_m: 0,
      net_fiscal_support_pkr_m: -50,
    };
    const anomalies = detectFinancialAnomalies(sampleSoe, healthy, healthyFlow, null);
    expect(anomalies).toEqual([]);
  });
});

describe('missing values are never treated as zero', () => {
  const blankFinancial: FinancialAnnual = {
    ...baseFinancial,
    revenue_pkr_m: null,
    payroll_expense_pkr_m: null,
    ebitda_pkr_m: null,
    ebit_pkr_m: null,
    finance_cost_pkr_m: null,
    net_profit_pkr_m: null,
    current_assets_pkr_m: null,
    current_liabilities_pkr_m: null,
    total_debt_pkr_m: null,
    total_equity_pkr_m: null,
    unfunded_pension_pkr_m: null,
    audit_opinion: null,
  };

  it('returns null ratios and names the missing input', () => {
    const ratios = computeFinancialRatios(blankFinancial, null, 100);
    for (const value of [
      ratios.dscr,
      ratios.interestCoverage,
      ratios.currentRatio,
      ratios.debtToEquity,
      ratios.roePct,
      ratios.roicPct,
      ratios.payrollToRevenuePct,
      ratios.subsidyDependencePct,
      ratios.netMarginPct,
      ratios.unfundedPensionToRevenuePct,
      ratios.netFiscalSupportToRevenuePct,
    ]) {
      expect(value).toBeNull();
    }
    expect(ratios.unavailable.interestCoverage).toBe('EBIT, finance cost not reported');
    expect(ratios.unavailable.dscr).toBe('EBITDA not reported');
  });

  it('does not treat a missing subsidy as zero', () => {
    const ratios = computeFinancialRatios(baseFinancial, { ...baseFiscalFlow, subsidies_pkr_m: null });
    expect(ratios.subsidyDependencePct).toBeNull();
    expect(ratios.unavailable.subsidyDependencePct).toContain('subsidies');
  });

  it('drops ROIC when cash is not reported instead of assuming zero cash or a tax rate', () => {
    const profitable = { ...baseFinancial, total_equity_pkr_m: 1000, profit_before_tax_pkr_m: 100, tax_expense_pkr_m: 30 };
    expect(computeFinancialRatios({ ...profitable, cash_equiv_pkr_m: null }).roicPct).toBeNull();
    // 80 * 0.7 / (1500 + 1000 - 50)
    expect(computeFinancialRatios(profitable).roicPct).toBeCloseTo((80 * 0.7 * 100) / 2450, 3);
    expect(computeFinancialRatios({ ...profitable, tax_expense_pkr_m: null }).roicPct).toBeNull();
  });

  it('raises no flags from blanks, and lists what was not checked', () => {
    expect(detectFinancialAnomalies(sampleSoe, blankFinancial, null, null)).toEqual([]);
    const unchecked = listUncheckedDiagnostics(blankFinancial, null, null).join(' | ');
    expect(unchecked).toContain('Audit opinion: not reported');
    expect(unchecked).toContain('Negative equity: total equity not reported');
    expect(unchecked).toContain('Fiscal dependence');
  });

  it('flags unaudited accounts as information only', () => {
    const flags = detectFinancialAnomalies(sampleSoe, { ...blankFinancial, audit_opinion: 'Unaudited' });
    expect(flags).toHaveLength(1);
    expect(flags[0]).toMatchObject({ code: 'AUDIT_OPINION_RISK', severity: 'info' });
  });

  it('skips nulls in peer medians, reports the count, and excludes part-year rows', () => {
    const peer: SoeMaster = { ...sampleSoe, soe_id: 'peer-a' };
    const partYear: SoeMaster = { ...sampleSoe, soe_id: 'peer-b' };
    const benchmarks = computeSectorPeerBenchmarks(
      'Power',
      2025,
      [sampleSoe, peer, partYear],
      [
        baseFinancial,
        { ...baseFinancial, soe_id: 'peer-a', payroll_expense_pkr_m: null },
        { ...baseFinancial, soe_id: 'peer-b', period_type: '9M', payroll_expense_pkr_m: 900 },
      ],
      [],
    );
    expect(benchmarks.peerCount).toBe(2);
    expect(benchmarks.payrollToRevenuePct).toEqual({ count: 1, median: 30, p75: 30 });
    expect(benchmarks.subsidyDependencePct).toEqual({ count: 0, median: null, p75: null });
  });
});
