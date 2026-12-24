import { describe, expect, it } from 'vitest';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  detectFinancialAnomalies,
} from '../src/ratios.js';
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
  finance_cost_pkr_m: 100,
  net_profit_pkr_m: -20,
  total_assets_pkr_m: 2000,
  current_assets_pkr_m: 400,
  cash_equiv_pkr_m: 50,
  total_liabilities_pkr_m: 2200,
  current_liabilities_pkr_m: 500,
  total_debt_pkr_m: 1500,
  total_equity_pkr_m: -200,
  accumulated_losses_pkr_m: -500,
  unfunded_pension_pkr_m: 300,
  audit_opinion: 'Qualified',
  data_status: 'verified_public',
  source_doc_id: 'TEST-1',
  source_note: '',
};

const baseFiscalFlow: FiscalFlow = {
  soe_id: 'sample-soe',
  fiscal_year: 2025,
  subsidy_tds_pkr_m: 400,
  subsidy_commodity_pkr_m: 0,
  subsidy_other_pkr_m: 50,
  grants_pkr_m: 100,
  equity_injection_pkr_m: 0,
  cdl_disbursed_pkr_m: 0,
  guarantee_called_pkr_m: 0,
  dividends_paid_pkr_m: 0,
  taxes_paid_pkr_m: 20,
  cdl_principal_repaid_pkr_m: 0,
  cdl_markup_paid_pkr_m: 0,
  guarantee_fee_paid_pkr_m: 0,
  net_fiscal_support_pkr_m: 530,
  data_status: 'verified_public',
  source_doc_id: 'TEST-1',
};

describe('computeFinancialRatios', () => {
  it('suppresses debtToEquity and ROE when equity is negative and never emits NaN/Infinity', () => {
    const ratios = computeFinancialRatios(baseFinancial, baseFiscalFlow);
    expect(ratios.debtToEquity).toBeNull();
    expect(ratios.roePct).toBeNull();
    expect(ratios.notes.some((n) => n.toLowerCase().includes('negative equity'))).toBe(true);

    // EBITDA 120 / (finance_cost 100 + 10% * debt 1500) = 120 / 250 = 0.48
    expect(ratios.dscr).toBeCloseTo(0.48, 4);
    expect(ratios.interestCoverage).toBeCloseTo(1.2, 4);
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
    expect(ratios.dscr).toBeCloseTo(0.6, 4);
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

    const anomalies = detectFinancialAnomalies(sampleSoe, baseFinancial, baseFiscalFlow, benchmarks);
    const codes = new Set(anomalies.map((a) => a.code));

    expect(codes.has('NEG_EQUITY')).toBe(true);
    expect(codes.has('LOW_DSCR')).toBe(true);
    expect(codes.has('LOW_INTEREST_COVERAGE')).toBe(true);
    expect(codes.has('LOW_CURRENT_RATIO')).toBe(true);
    expect(codes.has('HIGH_PAYROLL_RATIO')).toBe(true);
    expect(codes.has('AUDIT_OPINION_RISK')).toBe(true);
    expect(codes.has('HIGH_UNFUNDED_PENSION')).toBe(true);
    expect(codes.has('HIGH_FISCAL_DEPENDENCE')).toBe(true);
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
      subsidy_tds_pkr_m: 0,
      subsidy_other_pkr_m: 0,
      grants_pkr_m: 0,
      net_fiscal_support_pkr_m: -50,
    };
    const anomalies = detectFinancialAnomalies(sampleSoe, healthy, healthyFlow, null);
    expect(anomalies).toEqual([]);
  });
});
