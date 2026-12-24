import type { FinancialAnnual, FiscalFlow, SoeMaster } from './schema.js';

const DSCR_PRINCIPAL_PROXY_RATE = 0.1;
const STATUTORY_CORP_TAX_PROXY = 0.29;

const THRESHOLD_DSCR_CRITICAL = 1.0;
const THRESHOLD_INTEREST_COVERAGE_WARNING = 1.5;
const THRESHOLD_CURRENT_RATIO_WARNING = 1.0;
const THRESHOLD_UNFUNDED_PENSION_PCT = 25.0;
const THRESHOLD_FISCAL_SUPPORT_PCT = 50.0;

export interface FinancialRatios {
  readonly soe_id: string;
  readonly fiscal_year: number;
  readonly period_type: FinancialAnnual['period_type'];
  readonly dscr: number | null;
  readonly interestCoverage: number | null;
  readonly currentRatio: number | null;
  readonly debtToEquity: number | null;
  readonly roePct: number | null;
  readonly roicPct: number | null;
  readonly payrollToRevenuePct: number | null;
  readonly subsidyDependencePct: number | null;
  readonly netMarginPct: number | null;
  readonly unfundedPensionToRevenuePct: number | null;
  readonly netFiscalSupportToRevenuePct: number | null;
  readonly dscrFormula: string;
  readonly notes: readonly string[];
}

export interface PeerMetricStats {
  readonly count: number;
  readonly median: number | null;
  readonly p75: number | null;
}

export interface SectorPeerBenchmarks {
  readonly sector: string;
  readonly fiscalYear: number;
  readonly peerCount: number;
  readonly dscr: PeerMetricStats;
  readonly interestCoverage: PeerMetricStats;
  readonly currentRatio: PeerMetricStats;
  readonly debtToEquity: PeerMetricStats;
  readonly roePct: PeerMetricStats;
  readonly roicPct: PeerMetricStats;
  readonly payrollToRevenuePct: PeerMetricStats;
  readonly subsidyDependencePct: PeerMetricStats;
  readonly netMarginPct: PeerMetricStats;
}

export type AnomalySeverity = 'critical' | 'warning' | 'info';

export interface AnomalyFlag {
  readonly severity: AnomalySeverity;
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly metricValue: number | null;
  readonly thresholdValue: number | null;
}

function safeDivide(numerator: number, denominator: number): number | null {
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) {
    return null;
  }
  const value = numerator / denominator;
  return Number.isFinite(value) ? value : null;
}

function roundTo(value: number | null, decimals = 4): number | null {
  if (value === null || !Number.isFinite(value)) {
    return null;
  }
  const factor = 10 ** decimals;
  const rounded = Math.round(value * factor) / factor;
  return Number.isFinite(rounded) ? rounded : null;
}

function computePercentile(values: readonly number[], p: number): number | null {
  const clean = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  if (clean.length === 0) {
    return null;
  }
  if (clean.length === 1) {
    return roundTo(clean[0] ?? null);
  }
  const index = (p / 100) * (clean.length - 1);
  const lower = Math.floor(index);
  const upper = Math.ceil(index);
  const lowVal = clean[lower] ?? 0;
  const highVal = clean[upper] ?? lowVal;
  if (lower === upper) {
    return roundTo(lowVal);
  }
  return roundTo(lowVal + (highVal - lowVal) * (index - lower));
}

function summarizeMetric(values: readonly (number | null)[]): PeerMetricStats {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  return {
    count: valid.length,
    median: computePercentile(valid, 50),
    p75: computePercentile(valid, 75),
  };
}

/**
 * Computes deterministic financial ratios for a single SOE period.
 * Returns `null` instead of `NaN` or `Infinity` whenever a denominator is zero or equity is non-positive.
 */
export function computeFinancialRatios(
  financial: FinancialAnnual,
  fiscalFlow?: FiscalFlow | null,
  knownDebtServicePkrM?: number,
): FinancialRatios {
  const notes: string[] = [];

  // Interest coverage: EBITDA / Finance Cost
  let interestCoverage: number | null = null;
  if (financial.finance_cost_pkr_m > 0) {
    interestCoverage = safeDivide(financial.ebitda_pkr_m, financial.finance_cost_pkr_m);
  } else {
    notes.push('Interest coverage unavailable: finance cost is zero or negative.');
  }

  // DSCR: known debt service if provided, otherwise finance cost + 10% total debt principal proxy
  const hasKnownDebtService =
    knownDebtServicePkrM !== undefined && Number.isFinite(knownDebtServicePkrM) && knownDebtServicePkrM > 0;
  const debtServiceDenom = hasKnownDebtService
    ? knownDebtServicePkrM
    : financial.finance_cost_pkr_m + DSCR_PRINCIPAL_PROXY_RATE * financial.total_debt_pkr_m;
  const dscrFormula = hasKnownDebtService
    ? 'EBITDA / Scheduled Debt Service'
    : 'EBITDA / (Finance Cost + 10% Total Debt principal proxy)';

  let dscr: number | null = null;
  if (debtServiceDenom > 0) {
    dscr = safeDivide(financial.ebitda_pkr_m, debtServiceDenom);
  } else {
    notes.push('DSCR unavailable: debt service denominator is zero or negative.');
  }

  // Current ratio
  let currentRatio: number | null = null;
  if (financial.current_liabilities_pkr_m > 0) {
    currentRatio = safeDivide(financial.current_assets_pkr_m, financial.current_liabilities_pkr_m);
  } else {
    notes.push('Current ratio unavailable: current liabilities are zero or negative.');
  }

  // Debt-to-equity & ROE require strictly positive equity
  let debtToEquity: number | null = null;
  let roePct: number | null = null;
  if (financial.total_equity_pkr_m > 0) {
    debtToEquity = safeDivide(financial.total_debt_pkr_m, financial.total_equity_pkr_m);
    roePct = safeDivide(financial.net_profit_pkr_m * 100, financial.total_equity_pkr_m);
  } else if (financial.total_equity_pkr_m < 0) {
    notes.push('Negative equity: Debt-to-Equity and ROE suppressed (null) to avoid distorted ratios.');
  } else {
    notes.push('Zero equity: Debt-to-Equity and ROE unavailable (null).');
  }

  // ROIC using NOPAT proxy (EBIT * (1 - 29%)) / (Total Debt + Total Equity - Cash)
  const investedCapital =
    financial.total_debt_pkr_m + financial.total_equity_pkr_m - financial.cash_equiv_pkr_m;
  let roicPct: number | null = null;
  if (investedCapital > 0) {
    const nopatProxy = financial.ebit_pkr_m * (1 - STATUTORY_CORP_TAX_PROXY);
    roicPct = safeDivide(nopatProxy * 100, investedCapital);
  } else {
    notes.push('ROIC unavailable: invested capital (Debt + Equity - Cash) is zero or negative.');
  }

  // Revenue-based ratios
  const positiveRevenue = financial.revenue_pkr_m > 0;
  if (!positiveRevenue) {
    notes.push('Revenue-scaled ratios unavailable: revenue is zero or negative.');
  }

  const payrollToRevenuePct =
    positiveRevenue && financial.payroll_expense_pkr_m !== null
      ? safeDivide(financial.payroll_expense_pkr_m * 100, financial.revenue_pkr_m)
      : null;

  const netMarginPct = positiveRevenue
    ? safeDivide(financial.net_profit_pkr_m * 100, financial.revenue_pkr_m)
    : null;

  const unfundedPensionToRevenuePct = positiveRevenue
    ? safeDivide(financial.unfunded_pension_pkr_m * 100, financial.revenue_pkr_m)
    : null;

  let subsidyDependencePct: number | null = null;
  let netFiscalSupportToRevenuePct: number | null = null;
  if (fiscalFlow && positiveRevenue) {
    const totalSubsidyAndGrants =
      fiscalFlow.subsidy_tds_pkr_m +
      fiscalFlow.subsidy_commodity_pkr_m +
      fiscalFlow.subsidy_other_pkr_m +
      fiscalFlow.grants_pkr_m;
    subsidyDependencePct = safeDivide(totalSubsidyAndGrants * 100, financial.revenue_pkr_m);
    netFiscalSupportToRevenuePct = safeDivide(
      fiscalFlow.net_fiscal_support_pkr_m * 100,
      financial.revenue_pkr_m,
    );
  }

  return {
    soe_id: financial.soe_id,
    fiscal_year: financial.fiscal_year,
    period_type: financial.period_type,
    dscr: roundTo(dscr),
    interestCoverage: roundTo(interestCoverage),
    currentRatio: roundTo(currentRatio),
    debtToEquity: roundTo(debtToEquity),
    roePct: roundTo(roePct),
    roicPct: roundTo(roicPct),
    payrollToRevenuePct: roundTo(payrollToRevenuePct),
    subsidyDependencePct: roundTo(subsidyDependencePct),
    netMarginPct: roundTo(netMarginPct),
    unfundedPensionToRevenuePct: roundTo(unfundedPensionToRevenuePct),
    netFiscalSupportToRevenuePct: roundTo(netFiscalSupportToRevenuePct),
    dscrFormula,
    notes,
  };
}

/**
 * Computes sector median and P75 peer benchmarks for a given sector and fiscal year.
 */
export function computeSectorPeerBenchmarks(
  sector: string,
  fiscalYear: number,
  soes: readonly SoeMaster[],
  financials: readonly FinancialAnnual[],
  fiscalFlows: readonly FiscalFlow[],
): SectorPeerBenchmarks {
  const targetSector = sector.trim().toLowerCase();
  const sectorSoeIds = new Set(
    soes.filter((s) => s.sector.trim().toLowerCase() === targetSector).map((s) => s.soe_id),
  );

  const flowBySoe = new Map<string, FiscalFlow>();
  for (const flow of fiscalFlows) {
    if (flow.fiscal_year === fiscalYear && sectorSoeIds.has(flow.soe_id)) {
      flowBySoe.set(flow.soe_id, flow);
    }
  }

  const peerRatios: FinancialRatios[] = [];
  for (const fin of financials) {
    if (fin.fiscal_year === fiscalYear && fin.period_type === 'FY' && sectorSoeIds.has(fin.soe_id)) {
      peerRatios.push(computeFinancialRatios(fin, flowBySoe.get(fin.soe_id)));
    }
  }

  return {
    sector,
    fiscalYear,
    peerCount: peerRatios.length,
    dscr: summarizeMetric(peerRatios.map((r) => r.dscr)),
    interestCoverage: summarizeMetric(peerRatios.map((r) => r.interestCoverage)),
    currentRatio: summarizeMetric(peerRatios.map((r) => r.currentRatio)),
    debtToEquity: summarizeMetric(peerRatios.map((r) => r.debtToEquity)),
    roePct: summarizeMetric(peerRatios.map((r) => r.roePct)),
    roicPct: summarizeMetric(peerRatios.map((r) => r.roicPct)),
    payrollToRevenuePct: summarizeMetric(peerRatios.map((r) => r.payrollToRevenuePct)),
    subsidyDependencePct: summarizeMetric(peerRatios.map((r) => r.subsidyDependencePct)),
    netMarginPct: summarizeMetric(peerRatios.map((r) => r.netMarginPct)),
  };
}

/**
 * Detects deterministic financial, liquidity, audit, pension, and fiscal-support anomalies.
 */
export function detectFinancialAnomalies(
  soe: SoeMaster,
  financial: FinancialAnnual,
  fiscalFlow?: FiscalFlow | null,
  peerBenchmarks?: SectorPeerBenchmarks | null,
): readonly AnomalyFlag[] {
  const flags: AnomalyFlag[] = [];
  const ratios = computeFinancialRatios(financial, fiscalFlow);

  // 1. Negative equity
  if (financial.total_equity_pkr_m < 0) {
    flags.push({
      severity: 'critical',
      code: 'NEG_EQUITY',
      title: 'Negative Shareholders’ Equity',
      detail: `${soe.short_name} reported negative equity of PKR ${financial.total_equity_pkr_m.toLocaleString('en-US')}M in FY${financial.fiscal_year}, indicating technical insolvency.`,
      metricValue: financial.total_equity_pkr_m,
      thresholdValue: 0,
    });
  }

  // 2. DSCR < 1.0x
  if (ratios.dscr !== null && ratios.dscr < THRESHOLD_DSCR_CRITICAL) {
    flags.push({
      severity: 'critical',
      code: 'LOW_DSCR',
      title: 'Debt Service Coverage Below 1.0x',
      detail: `DSCR is ${ratios.dscr.toFixed(2)}x (${ratios.dscrFormula}), below the 1.00x threshold needed to service debt from operating cash earnings.`,
      metricValue: ratios.dscr,
      thresholdValue: THRESHOLD_DSCR_CRITICAL,
    });
  }

  // 3. Interest coverage < 1.5x
  if (ratios.interestCoverage !== null && ratios.interestCoverage < THRESHOLD_INTEREST_COVERAGE_WARNING) {
    flags.push({
      severity: 'warning',
      code: 'LOW_INTEREST_COVERAGE',
      title: 'Weak Interest Coverage (< 1.5x)',
      detail: `EBITDA-to-finance-cost ratio is ${ratios.interestCoverage.toFixed(2)}x, below the 1.50x warning benchmark.`,
      metricValue: ratios.interestCoverage,
      thresholdValue: THRESHOLD_INTEREST_COVERAGE_WARNING,
    });
  }

  // 4. Current ratio < 1.0x
  if (ratios.currentRatio !== null && ratios.currentRatio < THRESHOLD_CURRENT_RATIO_WARNING) {
    flags.push({
      severity: 'warning',
      code: 'LOW_CURRENT_RATIO',
      title: 'Short-Term Liquidity Deficit (Current Ratio < 1.0x)',
      detail: `Current ratio stands at ${ratios.currentRatio.toFixed(2)}x, indicating current liabilities exceed current assets.`,
      metricValue: ratios.currentRatio,
      thresholdValue: THRESHOLD_CURRENT_RATIO_WARNING,
    });
  }

  // 5. Payroll-to-revenue > peer P75
  const payrollP75 = peerBenchmarks?.payrollToRevenuePct.p75 ?? null;
  if (
    ratios.payrollToRevenuePct !== null &&
    payrollP75 !== null &&
    ratios.payrollToRevenuePct > payrollP75
  ) {
    flags.push({
      severity: 'warning',
      code: 'HIGH_PAYROLL_RATIO',
      title: 'Payroll-to-Revenue Above Sector P75',
      detail: `Payroll consumes ${ratios.payrollToRevenuePct.toFixed(1)}% of revenue, exceeding the ${peerBenchmarks?.sector ?? soe.sector} P75 threshold of ${payrollP75.toFixed(1)}%.`,
      metricValue: ratios.payrollToRevenuePct,
      thresholdValue: payrollP75,
    });
  }

  // 6. Non-unqualified audit opinion
  if (financial.audit_opinion !== 'Unqualified') {
    const severity: AnomalySeverity =
      financial.audit_opinion === 'Adverse' || financial.audit_opinion === 'Disclaimer'
        ? 'critical'
        : financial.audit_opinion === 'Qualified'
          ? 'warning'
          : 'info';
    flags.push({
      severity,
      code: 'AUDIT_OPINION_RISK',
      title: `Non-Unqualified Audit Opinion (${financial.audit_opinion})`,
      detail: `FY${financial.fiscal_year} financial statements carry a "${financial.audit_opinion}" audit opinion.`,
      metricValue: null,
      thresholdValue: null,
    });
  }

  // 7. Unfunded pension > 25% of revenue
  if (
    ratios.unfundedPensionToRevenuePct !== null &&
    ratios.unfundedPensionToRevenuePct > THRESHOLD_UNFUNDED_PENSION_PCT
  ) {
    flags.push({
      severity: 'warning',
      code: 'HIGH_UNFUNDED_PENSION',
      title: 'Elevated Unfunded Pension Liability (> 25% of Revenue)',
      detail: `Unfunded pension obligations represent ${ratios.unfundedPensionToRevenuePct.toFixed(1)}% of FY${financial.fiscal_year} revenue (PKR ${financial.unfunded_pension_pkr_m.toLocaleString('en-US')}M).`,
      metricValue: ratios.unfundedPensionToRevenuePct,
      thresholdValue: THRESHOLD_UNFUNDED_PENSION_PCT,
    });
  }

  // 8. Net fiscal support > 50% of revenue
  if (
    ratios.netFiscalSupportToRevenuePct !== null &&
    ratios.netFiscalSupportToRevenuePct > THRESHOLD_FISCAL_SUPPORT_PCT
  ) {
    flags.push({
      severity: 'critical',
      code: 'HIGH_FISCAL_DEPENDENCE',
      title: 'Severe Net Fiscal Support Dependence (> 50% of Revenue)',
      detail: `Net federal fiscal support equals ${ratios.netFiscalSupportToRevenuePct.toFixed(1)}% of revenue (PKR ${fiscalFlow?.net_fiscal_support_pkr_m.toLocaleString('en-US')}M).`,
      metricValue: ratios.netFiscalSupportToRevenuePct,
      thresholdValue: THRESHOLD_FISCAL_SUPPORT_PCT,
    });
  }

  return flags;
}
