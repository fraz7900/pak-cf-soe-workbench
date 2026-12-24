import type { FinancialAnnual, FiscalFlow, SoeMaster } from './schema.js';
import { isReported, roundTo, type MaybeNumber } from './values.js';

export const DSCR_FORMULA = 'EBITDA / Scheduled Debt Service';
export const INTEREST_COVERAGE_FORMULA = 'EBIT / Finance Cost';
export const ROIC_FORMULA = 'EBIT x (1 - effective tax rate) / (Debt + Equity - Cash)';

export type RatioKey =
  | 'dscr'
  | 'interestCoverage'
  | 'currentRatio'
  | 'debtToEquity'
  | 'roePct'
  | 'roicPct'
  | 'payrollToRevenuePct'
  | 'subsidyDependencePct'
  | 'netMarginPct'
  | 'unfundedPensionToRevenuePct'
  | 'netFiscalSupportToRevenuePct';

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
  /** Why each null ratio could not be computed. */
  readonly unavailable: Readonly<Partial<Record<RatioKey, string>>>;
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
  /** Full-year statements in the sector for the year. Part-year rows are excluded. */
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

interface RatioOutcome {
  readonly value: number | null;
  readonly reason: string | null;
}

const RATIO_LABELS: Readonly<Record<RatioKey, string>> = {
  dscr: 'DSCR',
  interestCoverage: 'Interest coverage',
  currentRatio: 'Current ratio',
  debtToEquity: 'Debt-to-equity',
  roePct: 'ROE',
  roicPct: 'ROIC',
  payrollToRevenuePct: 'Payroll / revenue',
  subsidyDependencePct: 'Subsidy dependence',
  netMarginPct: 'Net margin',
  unfundedPensionToRevenuePct: 'Unfunded pension / revenue',
  netFiscalSupportToRevenuePct: 'Net fiscal support / revenue',
};

function unavailableBecause(reason: string): RatioOutcome {
  return { value: null, reason };
}

/**
 * Divides only when every named input is reported and the denominator is positive.
 * The input names are used verbatim in the "missing" note.
 */
function divide<K extends string>(
  inputs: Readonly<Record<K, MaybeNumber>>,
  denominatorName: string,
  build: (v: Readonly<Record<K, number>>) => readonly [number, number],
): RatioOutcome {
  const missing = Object.keys(inputs).filter((key) => !isReported(inputs[key as K]));
  if (missing.length > 0) {
    return unavailableBecause(`${missing.join(', ')} not reported`);
  }
  const [numerator, denominator] = build(inputs as Readonly<Record<K, number>>);
  if (denominator <= 0) {
    return unavailableBecause(`${denominator < 0 ? 'negative' : 'zero'} ${denominatorName}`);
  }
  const value = numerator / denominator;
  return Number.isFinite(value)
    ? { value: roundTo(value), reason: null }
    : unavailableBecause('result is not a finite number');
}

function computeDscr(financial: FinancialAnnual, debtService: MaybeNumber): RatioOutcome {
  return divide(
    { EBITDA: financial.ebitda_pkr_m, 'scheduled debt service': debtService },
    'scheduled debt service',
    (v) => [v.EBITDA, v['scheduled debt service']],
  );
}

function computeRoic(financial: FinancialAnnual): RatioOutcome {
  const inputs = {
    EBIT: financial.ebit_pkr_m,
    'tax expense': financial.tax_expense_pkr_m,
    'profit before tax': financial.profit_before_tax_pkr_m,
    'total debt': financial.total_debt_pkr_m,
    'total equity': financial.total_equity_pkr_m,
    cash: financial.cash_equiv_pkr_m,
  };
  const pbt = financial.profit_before_tax_pkr_m;
  const tax = financial.tax_expense_pkr_m;
  if (isReported(pbt) && isReported(tax) && (pbt <= 0 || tax < 0 || tax > pbt)) {
    return unavailableBecause('no effective tax rate can be derived from the statement');
  }
  return divide(inputs, 'invested capital', (v) => [
    v.EBIT * (1 - v['tax expense'] / v['profit before tax']) * 100,
    v['total debt'] + v['total equity'] - v.cash,
  ]);
}

function computeFlowRatios(financial: FinancialAnnual, flow: FiscalFlow | null | undefined) {
  const revenue = financial.revenue_pkr_m;
  const subsidyDependencePct = divide(
    { subsidies: flow?.subsidies_pkr_m, grants: flow?.grants_pkr_m, revenue },
    'revenue',
    (v) => [(v.subsidies + v.grants) * 100, v.revenue],
  );
  const netFiscalSupportToRevenuePct = divide(
    { 'net fiscal support': flow?.net_fiscal_support_pkr_m, revenue },
    'revenue',
    (v) => [v['net fiscal support'] * 100, v.revenue],
  );
  return { subsidyDependencePct, netFiscalSupportToRevenuePct };
}

function computeOutcomes(
  financial: FinancialAnnual,
  flow: FiscalFlow | null | undefined,
  debtService: MaybeNumber,
): Readonly<Record<RatioKey, RatioOutcome>> {
  const revenue = financial.revenue_pkr_m;
  const equity = financial.total_equity_pkr_m;
  return {
    dscr: computeDscr(financial, debtService),
    interestCoverage: divide(
      { EBIT: financial.ebit_pkr_m, 'finance cost': financial.finance_cost_pkr_m },
      'finance cost',
      (v) => [v.EBIT, v['finance cost']],
    ),
    currentRatio: divide(
      { 'current assets': financial.current_assets_pkr_m, 'current liabilities': financial.current_liabilities_pkr_m },
      'current liabilities',
      (v) => [v['current assets'], v['current liabilities']],
    ),
    debtToEquity: divide(
      { 'total debt': financial.total_debt_pkr_m, 'total equity': equity },
      'equity',
      (v) => [v['total debt'], v['total equity']],
    ),
    roePct: divide(
      { 'net profit': financial.net_profit_pkr_m, 'total equity': equity },
      'equity',
      (v) => [v['net profit'] * 100, v['total equity']],
    ),
    roicPct: computeRoic(financial),
    payrollToRevenuePct: divide(
      { payroll: financial.payroll_expense_pkr_m, revenue },
      'revenue',
      (v) => [v.payroll * 100, v.revenue],
    ),
    netMarginPct: divide(
      { 'net profit': financial.net_profit_pkr_m, revenue },
      'revenue',
      (v) => [v['net profit'] * 100, v.revenue],
    ),
    unfundedPensionToRevenuePct: divide(
      { 'unfunded pension': financial.unfunded_pension_pkr_m, revenue },
      'revenue',
      (v) => [v['unfunded pension'] * 100, v.revenue],
    ),
    ...computeFlowRatios(financial, flow),
  };
}

function withPeriodReason(
  outcomes: ReturnType<typeof computeOutcomes>,
  flowPeriod: FiscalFlow['period_type'],
  statementPeriod: FiscalFlow['period_type'],
): ReturnType<typeof computeOutcomes> {
  const blocked: RatioOutcome = {
    value: null,
    reason: `fiscal flow covers ${flowPeriod} but the statement covers ${statementPeriod}`,
  };
  return { ...outcomes, subsidyDependencePct: blocked, netFiscalSupportToRevenuePct: blocked };
}

/**
 * Computes financial ratios for one SOE period. A ratio is null, with a note naming the
 * missing input, whenever the source does not report what it needs. No proxies are used.
 */
export function computeFinancialRatios(
  financial: FinancialAnnual,
  fiscalFlow?: FiscalFlow | null,
  knownDebtServicePkrM?: number,
): FinancialRatios {
  const mismatched = fiscalFlow && fiscalFlow.period_type !== financial.period_type;
  const computed = computeOutcomes(financial, mismatched ? null : fiscalFlow, knownDebtServicePkrM);
  const outcomes = mismatched
    ? withPeriodReason(computed, fiscalFlow.period_type, financial.period_type)
    : computed;
  const keys = Object.keys(outcomes) as RatioKey[];
  const values = Object.fromEntries(keys.map((k) => [k, outcomes[k].value])) as Record<RatioKey, number | null>;
  const unavailable = Object.fromEntries(
    keys.flatMap((k) => (outcomes[k].reason ? [[k, outcomes[k].reason]] : [])),
  ) as Partial<Record<RatioKey, string>>;
  const notes = keys.flatMap((k) =>
    outcomes[k].reason ? [`${RATIO_LABELS[k]} unavailable: ${outcomes[k].reason}.`] : [],
  );
  const partYear =
    financial.period_type === 'FY'
      ? []
      : [`Part-year (${financial.period_type}) figures: not annualised and not compared with full-year peers.`];

  return {
    soe_id: financial.soe_id,
    fiscal_year: financial.fiscal_year,
    period_type: financial.period_type,
    ...values,
    dscrFormula: DSCR_FORMULA,
    unavailable,
    notes: [...partYear, ...notes],
  };
}

function computePercentile(sorted: readonly number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const index = (p / 100) * (sorted.length - 1);
  const low = sorted[Math.floor(index)];
  const high = sorted[Math.ceil(index)];
  if (low === undefined || high === undefined) return null;
  return roundTo(low + (high - low) * (index - Math.floor(index)));
}

function summarizeMetric(values: readonly (number | null)[]): PeerMetricStats {
  const sorted = values.filter(isReported).sort((a, b) => a - b);
  return {
    count: sorted.length,
    median: computePercentile(sorted, 50),
    p75: computePercentile(sorted, 75),
  };
}

/**
 * Computes sector median and P75 peer benchmarks for a given sector and fiscal year.
 * Nulls are skipped; each metric reports how many peers contributed.
 */
export function computeSectorPeerBenchmarks(
  sector: string,
  fiscalYear: number,
  soes: readonly SoeMaster[],
  financials: readonly FinancialAnnual[],
  fiscalFlows: readonly FiscalFlow[],
  /** The company being compared. It is never counted among its own peers. */
  excludeSoeId?: string,
): SectorPeerBenchmarks {
  const targetSector = sector.trim().toLowerCase();
  const sectorSoeIds = new Set(
    soes
      .filter((s) => s.sector.trim().toLowerCase() === targetSector && s.soe_id !== excludeSoeId)
      .map((s) => s.soe_id),
  );

  const flowBySoe = new Map(
    fiscalFlows
      .filter((f) => f.fiscal_year === fiscalYear && f.period_type === 'FY' && sectorSoeIds.has(f.soe_id))
      .map((f) => [f.soe_id, f] as const),
  );

  const peerRatios = financials
    .filter((f) => f.fiscal_year === fiscalYear && f.period_type === 'FY' && sectorSoeIds.has(f.soe_id))
    .map((f) => computeFinancialRatios(f, flowBySoe.get(f.soe_id)));

  const metric = (pick: (r: FinancialRatios) => number | null) => summarizeMetric(peerRatios.map(pick));

  return {
    sector,
    fiscalYear,
    peerCount: peerRatios.length,
    dscr: metric((r) => r.dscr),
    interestCoverage: metric((r) => r.interestCoverage),
    currentRatio: metric((r) => r.currentRatio),
    debtToEquity: metric((r) => r.debtToEquity),
    roePct: metric((r) => r.roePct),
    roicPct: metric((r) => r.roicPct),
    payrollToRevenuePct: metric((r) => r.payrollToRevenuePct),
    subsidyDependencePct: metric((r) => r.subsidyDependencePct),
    netMarginPct: metric((r) => r.netMarginPct),
  };
}
