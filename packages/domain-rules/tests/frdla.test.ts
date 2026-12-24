import { describe, expect, it } from 'vitest';
import { evaluateFrdlaHeadroom, selectDefaultFrdlaMacro } from '../src/frdla.js';
import { simulateMacroStress } from '../src/stress.js';
import type { DebtGuaranteeRecord, MacroFrdlaParams, SoeMaster } from '../src/schema.js';

const macro: MacroFrdlaParams = {
  fiscal_year: 2025,
  nominal_gdp_pkr_b: 100000,
  usd_pkr_avg: 280,
  usd_pkr_eop: 285,
  sbp_policy_rate_pct: 11,
  kibor_6m_pct: 11.5,
  sofr_6m_pct: 4.2,
  frdla_annual_flow_cap_pct: 2.0, // cap = 2,000B
  frdla_stock_cap_pct: 10.0, // cap = 10,000B
  public_debt_to_gdp_pct: 69.0,
  total_new_guarantees_flow_pkr_b: 1200, // 60% utilized
  total_risk_weighted_guarantee_stock_pkr_b: 5000, // 50% utilized
  ppp_contingent_exposure_pkr_b: 400,
  source_doc_id: 'TEST-MACRO',
  total_public_debt_pkr_b: null,
  total_guarantee_stock_pkr_b: 4000,
  field_sources: {},
};

describe('evaluateFrdlaHeadroom', () => {
  it('returns PASS when both flow and stock utilization <= 85%', () => {
    const res = evaluateFrdlaHeadroom(macro, { amountPkrB: 400, riskWeightPct: 100 });
    expect(res.flow.postProposalPctOfGdp).toBeCloseTo(1.6, 4);
    expect(res.flow.headroomRemainingPkrB).toBeCloseTo(400, 2);
    expect(res.stock.postProposalPctOfGdp).toBeCloseTo(5.4, 4);
    expect(res.status).toBe('PASS');
    expect(res.warnings).toHaveLength(0);
  });

  it('returns WARNING when utilization exceeds 85% but stays <= 100%', () => {
    const res = evaluateFrdlaHeadroom(macro, { amountPkrB: 600, riskWeightPct: 100 });
    // 1800 / 2000 = 90%
    expect(res.flow.postProposalUtilizationPct).toBeCloseTo(90, 2);
    expect(res.flow.status).toBe('WARNING');
    expect(res.stock.status).toBe('PASS');
    expect(res.status).toBe('WARNING');
    expect(res.warnings.length).toBeGreaterThan(0);
  });

  it('returns BREACH when annual flow exceeds 2.0% cap', () => {
    const res = evaluateFrdlaHeadroom(macro, { amountPkrB: 900, riskWeightPct: 100 });
    expect(res.flow.postProposalPctOfGdp).toBeCloseTo(2.1, 4);
    expect(res.flow.headroomRemainingPkrB).toBeCloseTo(-100, 2);
    expect(res.flow.status).toBe('BREACH');
    expect(res.status).toBe('BREACH');
  });

  it('returns BREACH when risk-weighted stock exceeds 10.0% cap', () => {
    const nearCapMacro: MacroFrdlaParams = {
      ...macro,
      total_risk_weighted_guarantee_stock_pkr_b: 9800,
    };
    const res = evaluateFrdlaHeadroom(nearCapMacro, { amountPkrB: 500, riskWeightPct: 80 });
    // stock addition = 400 -> 10,200B vs 10,000B cap
    expect(res.stock.postProposalPkrB).toBeCloseTo(10200, 2);
    expect(res.stock.status).toBe('BREACH');
    expect(res.status).toBe('BREACH');
  });
});

describe('simulateMacroStress', () => {
  const soes: SoeMaster[] = [
    {
      soe_id: 'soe-usd',
      name: 'USD Borrower',
      short_name: 'USDB',
      sector: 'Energy',
      administrative_ministry: 'MoE',
      cf_desk: 'CF-I',
      legal_form: 'CompaniesAct2017',
      ifrs_regime: 'SECP_IFRS',
      soe_category: 'Commercial',
      is_psx_listed: false,
      psx_symbol: null,
      in_pswf_schedule_i: false,
      federal_ownership_pct: 100,
      cmu_triage_tier: 'Amber',
      incorporation: null,
      source_doc_id: 'TEST',
      source_page: 1,
    },
    {
      soe_id: 'soe-cdl',
      name: 'CDL Borrower',
      short_name: 'CDLB',
      sector: 'Transport',
      administrative_ministry: 'MoC',
      cf_desk: 'CF-III',
      legal_form: 'StatutoryCorporation',
      ifrs_regime: 'AGP_Statutory',
      soe_category: 'Essential',
      is_psx_listed: false,
      psx_symbol: null,
      in_pswf_schedule_i: false,
      federal_ownership_pct: 100,
      cmu_triage_tier: 'Red',
      incorporation: null,
      source_doc_id: 'TEST',
      source_page: 1,
    },
  ];

  const facilities: DebtGuaranteeRecord[] = [
    {
      facility_id: 'FAC-USD-1',
      soe_id: 'soe-usd',
      instrument_type: 'Foreign_Relent_Loan',
      currency: 'USD',
      principal_orig_ccy_m: 100,
      principal_pkr_m: 20000, // 20B PKR
      accrued_markup_pkr_m: 0,
      rate_type: 'SOFR_Spread',
      effective_rate_pct: 6.0,
      issue_fy: 2022,
      maturity_year: 2030,
      frdla_risk_weight_pct: 50,
      dmo_credit_band: 'Moderate',
      is_in_arrears: false,
      status: 'Active',
      data_status: 'verified_public',
      source_doc_id: 'TEST',
      as_of_date: '2025-06-30',
      guarantee_limit_pkr_m: null,
      source_page: 1,
      source_note: '',
    },
    {
      facility_id: 'FAC-KIBOR-1',
      soe_id: 'soe-usd',
      instrument_type: 'Sovereign_Guarantee',
      currency: 'PKR',
      principal_orig_ccy_m: 10000,
      principal_pkr_m: 10000, // 10B PKR
      accrued_markup_pkr_m: 0,
      rate_type: 'KIBOR_Spread',
      effective_rate_pct: 13.0,
      issue_fy: 2024,
      maturity_year: 2028,
      frdla_risk_weight_pct: 100,
      dmo_credit_band: 'High',
      is_in_arrears: false,
      status: 'Rolled_Over',
      data_status: 'verified_public',
      source_doc_id: 'TEST',
      as_of_date: '2025-06-30',
      guarantee_limit_pkr_m: null,
      source_page: 1,
      source_note: '',
    },
    {
      facility_id: 'FAC-CDL-1',
      soe_id: 'soe-cdl',
      instrument_type: 'CDL',
      currency: 'PKR',
      principal_orig_ccy_m: 4000,
      principal_pkr_m: 4000,
      accrued_markup_pkr_m: 1000, // total 5B
      rate_type: 'Fixed',
      effective_rate_pct: 10.0,
      issue_fy: 2020,
      maturity_year: 2029,
      frdla_risk_weight_pct: 100,
      dmo_credit_band: 'Critical',
      is_in_arrears: true,
      status: 'Active',
      data_status: 'verified_public',
      source_doc_id: 'TEST',
      as_of_date: '2025-06-30',
      guarantee_limit_pkr_m: null,
      source_page: 1,
      source_note: '',
    },
    {
      facility_id: 'FAC-SETTLED',
      soe_id: 'soe-cdl',
      instrument_type: 'CDL',
      currency: 'USD',
      principal_orig_ccy_m: 500,
      principal_pkr_m: 140000,
      accrued_markup_pkr_m: 0,
      rate_type: 'SOFR_Spread',
      effective_rate_pct: 5.0,
      issue_fy: 2015,
      maturity_year: 2023,
      frdla_risk_weight_pct: 0,
      dmo_credit_band: 'Low',
      is_in_arrears: false,
      status: 'Settled',
      data_status: 'verified_public',
      source_doc_id: 'TEST',
      as_of_date: '2025-06-30',
      guarantee_limit_pkr_m: null,
      source_page: 1,
      source_note: '',
    },
  ];

  const shocks = { fxDepreciationPct: 10, kiborShockBps: 200, sofrShockBps: 100, cdlDefaultRatePct: 20 };

  it('accurately computes FX revaluation, KIBOR/SOFR rate shock, CDL default burden, and ignores settled facilities', () => {
    const res = simulateMacroStress(facilities, soes, macro, {
      fxDepreciationPct: 10, // USD 20B -> +2.0B
      kiborShockBps: 200, // PKR 10B * 2% = +0.2B
      sofrShockBps: 100, // Stressed USD 22B * 1% = +0.22B
      cdlDefaultRatePct: 20, // (4B + 1B) * 20% = +1.0B
    });

    expect(res.activeFacilityCount).toBe(3);
    expect(res.fxRevaluationTotalPkrB).toBeCloseTo(2.0, 4);
    expect(res.interestRateShockTotalPkrB).toBeCloseTo(0.42, 4);
    expect(res.cdlDefaultBurdenTotalPkrB).toBeCloseTo(1.0, 4);
    expect(res.totalIncrementalCostPkrB).toBeCloseTo(3.42, 4);
    expect(res.pctOfGdpImpact).toBeCloseTo(0.0034, 4);
    expect(res.top10Soes[0]?.soe_id).toBe('soe-usd');
    expect(res.top10Soes[0]?.totalIncrementalPkrB).toBeCloseTo(2.42, 4);
    expect(res.byInstrumentType.length).toBe(3);
  });

  it('disables FX and rate tests when no record states currency or rate type', () => {
    const blank = facilities.map((f) => ({ ...f, currency: null, rate_type: null, status: null }));
    const res = simulateMacroStress(blank, soes, { ...macro, kibor_6m_pct: null, sofr_6m_pct: null, usd_pkr_avg: null }, shocks);
    expect(res.availability.fx.available).toBe(false);
    expect(res.availability.fx.reason).toContain('currency');
    expect(res.availability.rate.available).toBe(false);
    expect(res.availability.rate.reason).toContain('KIBOR');
    expect(res.fxRevaluationTotalPkrB).toBeNull();
    expect(res.interestRateShockTotalPkrB).toBeNull();
    // CDL principal and markup are reported, so that test alone runs.
    expect(res.cdlDefaultBurdenTotalPkrB).not.toBeNull();
    expect(res.isPartial).toBe(true);
  });

  it('reports no total at all when no test can run', () => {
    const blank = facilities
      .filter((f) => f.instrument_type !== 'CDL')
      .map((f) => ({ ...f, currency: null, rate_type: null }));
    const res = simulateMacroStress(blank, soes, macro, shocks);
    expect(res.totalIncrementalCostPkrB).toBeNull();
    expect(res.pctOfGdpImpact).toBeNull();
    expect(res.top10Soes).toEqual([]);
  });
});

describe('FRDLA headroom with missing figures', () => {
  it('is UNAVAILABLE, not PASS, when GDP is not reported', () => {
    const res = evaluateFrdlaHeadroom({ ...macro, nominal_gdp_pkr_b: null }, { amountPkrB: 10 });
    expect(res.status).toBe('UNAVAILABLE');
    expect(res.flow.capPkrB).toBeNull();
    expect(res.flow.headroomRemainingPkrB).toBeNull();
    expect(res.stock.unavailableReason).toContain('GDP');
  });

  it('checks stock but not flow when the annual flow is not reported', () => {
    const res = evaluateFrdlaHeadroom({ ...macro, total_new_guarantees_flow_pkr_b: null });
    expect(res.flow.status).toBe('UNAVAILABLE');
    expect(res.flow.postProposalPkrB).toBeNull();
    expect(res.stock.status).toBe('PASS');
    expect(res.status).toBe('UNAVAILABLE');
  });

  it('uses the nominal national stock and labels it when no risk-weighted figure exists', () => {
    const res = evaluateFrdlaHeadroom({ ...macro, total_risk_weighted_guarantee_stock_pkr_b: null });
    expect(res.stockBasis).toBe('nominal');
    expect(res.stock.baselinePkrB).toBe(4000);
    expect(res.warnings.join(' ')).toContain('not risk-weighted');
  });

  it('does not substitute a figure when both stock measures are missing', () => {
    const res = evaluateFrdlaHeadroom({
      ...macro,
      total_risk_weighted_guarantee_stock_pkr_b: null,
      total_guarantee_stock_pkr_b: null,
    });
    expect(res.stock.status).toBe('UNAVAILABLE');
    expect(res.stock.baselinePkrB).toBeNull();
  });

  it('defaults to the latest year with GDP, flow and stock', () => {
    const later = { ...macro, fiscal_year: 2027, total_new_guarantees_flow_pkr_b: null };
    expect(selectDefaultFrdlaMacro([later, macro])?.fiscal_year).toBe(2025);
    expect(selectDefaultFrdlaMacro([])).toBeNull();
  });
});
