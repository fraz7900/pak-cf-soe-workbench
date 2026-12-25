import { computeFinancialRatios, type FinancialRatios, type SectorPeerBenchmarks } from './ratios.js';
import type { FinancialAnnual, FiscalFlow, SoeMaster } from './schema.js';
import { isReported, periodLabel } from './values.js';

const THRESHOLD_DSCR_CRITICAL = 1.0;
const THRESHOLD_INTEREST_COVERAGE_WARNING = 1.5;
const THRESHOLD_CURRENT_RATIO_WARNING = 1.0;
const THRESHOLD_UNFUNDED_PENSION_PCT = 25.0;
const THRESHOLD_FISCAL_SUPPORT_PCT = 50.0;
/** The levels above come from no law or published document, so every flag that uses one says so. */
export const TOOL_LEVEL_NOTE = 'This screening level is set by this tool; it is not a legal or official limit.';

export type AnomalySeverity = 'critical' | 'warning' | 'info';

export interface AnomalyFlag {
  readonly severity: AnomalySeverity;
  readonly code: string;
  readonly title: string;
  readonly detail: string;
  readonly metricValue: number | null;
  readonly thresholdValue: number | null;
}

interface AnomalyContext {
  readonly soe: SoeMaster;
  readonly financial: FinancialAnnual;
  readonly flow: FiscalFlow | null;
  readonly ratios: FinancialRatios;
  readonly peers: SectorPeerBenchmarks | null;
  readonly period: string;
}

function flag(
  severity: AnomalySeverity,
  code: string,
  title: string,
  detail: string,
  metricValue: number | null = null,
  thresholdValue: number | null = null,
): AnomalyFlag {
  return { severity, code, title, detail, metricValue, thresholdValue };
}

function negativeEquityFlag({ soe, financial, period }: AnomalyContext): AnomalyFlag | null {
  const equity = financial.total_equity_pkr_m;
  if (!isReported(equity) || equity >= 0) return null;
  return flag(
    'critical',
    'NEG_EQUITY',
    'Negative Shareholders’ Equity',
    `${soe.short_name} reported negative equity of PKR ${equity.toLocaleString('en-US')}M in ${period}.`,
    equity,
    0,
  );
}

function coverageFlags({ ratios }: AnomalyContext): readonly AnomalyFlag[] {
  const flags: AnomalyFlag[] = [];
  if (ratios.dscr !== null && ratios.dscr < THRESHOLD_DSCR_CRITICAL) {
    flags.push(
      flag('critical', 'LOW_DSCR', 'Debt Service Coverage Below 1.0x',
        `DSCR is ${ratios.dscr.toFixed(2)}x (${ratios.dscrFormula}), below the 1.00x level. ${TOOL_LEVEL_NOTE}`,
        ratios.dscr, THRESHOLD_DSCR_CRITICAL),
    );
  }
  if (ratios.interestCoverage !== null && ratios.interestCoverage < THRESHOLD_INTEREST_COVERAGE_WARNING) {
    flags.push(
      flag('warning', 'LOW_INTEREST_COVERAGE', 'Weak Interest Coverage (< 1.5x)',
        `EBIT-to-finance-cost ratio is ${ratios.interestCoverage.toFixed(2)}x, below the 1.50x level. ${TOOL_LEVEL_NOTE}`,
        ratios.interestCoverage, THRESHOLD_INTEREST_COVERAGE_WARNING),
    );
  }
  if (ratios.currentRatio !== null && ratios.currentRatio < THRESHOLD_CURRENT_RATIO_WARNING) {
    flags.push(
      flag('warning', 'LOW_CURRENT_RATIO', 'Short-Term Liquidity Deficit (Current Ratio < 1.0x)',
        `Current ratio stands at ${ratios.currentRatio.toFixed(2)}x, indicating current liabilities exceed current assets. ${TOOL_LEVEL_NOTE}`,
        ratios.currentRatio, THRESHOLD_CURRENT_RATIO_WARNING),
    );
  }
  return flags;
}

/** A percentile of fewer companies than this is not a sector threshold. */
export const MIN_PAYROLL_PEERS = 3;

/** Peer P75 comparison only applies to full-year statements. */
function payrollFlag({ soe, financial, ratios, peers }: AnomalyContext): AnomalyFlag | null {
  const p75 = peers?.payrollToRevenuePct.p75 ?? null;
  const value = ratios.payrollToRevenuePct;
  const count = peers?.payrollToRevenuePct.count ?? 0;
  if (financial.period_type !== 'FY' || value === null || p75 === null || count < MIN_PAYROLL_PEERS || value <= p75) return null;
  return flag(
    'warning',
    'HIGH_PAYROLL_RATIO',
    'Payroll-to-Revenue Above P75 of Companies Held',
    `Payroll consumes ${value.toFixed(1)}% of revenue, exceeding the P75 of the companies held in ${peers?.sector ?? soe.sector}, ${p75.toFixed(1)}% (n=${peers?.payrollToRevenuePct.count ?? 0}).`,
    value,
    p75,
  );
}

/** A null opinion raises nothing: absence of an opinion is not evidence of one. */
function auditFlag({ financial, period }: AnomalyContext): AnomalyFlag | null {
  const opinion = financial.audit_opinion;
  if (!opinion || opinion === 'Unqualified') return null;
  if (opinion === 'Unaudited') {
    return flag('info', 'AUDIT_OPINION_RISK', 'Accounts Unaudited', `${period} accounts are unaudited.`);
  }
  const severity: AnomalySeverity = opinion === 'Qualified' ? 'warning' : 'critical';
  return flag(
    severity,
    'AUDIT_OPINION_RISK',
    `Non-Unqualified Audit Opinion (${opinion})`,
    `${period} financial statements carry a "${opinion}" audit opinion.`,
  );
}

function pensionAndSupportFlags({ financial, flow, ratios, period }: AnomalyContext): readonly AnomalyFlag[] {
  const flags: AnomalyFlag[] = [];
  const pension = ratios.unfundedPensionToRevenuePct;
  if (pension !== null && pension > THRESHOLD_UNFUNDED_PENSION_PCT) {
    flags.push(
      flag('warning', 'HIGH_UNFUNDED_PENSION', 'Elevated Unfunded Pension Liability (> 25% of Revenue)',
        `Unfunded pension obligations represent ${pension.toFixed(1)}% of ${period} revenue (PKR ${financial.unfunded_pension_pkr_m?.toLocaleString('en-US')}M). ${TOOL_LEVEL_NOTE}`,
        pension, THRESHOLD_UNFUNDED_PENSION_PCT),
    );
  }
  const support = ratios.netFiscalSupportToRevenuePct;
  if (support !== null && support > THRESHOLD_FISCAL_SUPPORT_PCT) {
    flags.push(
      flag('critical', 'HIGH_FISCAL_DEPENDENCE', 'Severe Net Fiscal Support Dependence (> 50% of Revenue)',
        `Net federal fiscal support equals ${support.toFixed(1)}% of revenue (PKR ${flow?.net_fiscal_support_pkr_m?.toLocaleString('en-US')}M). ${TOOL_LEVEL_NOTE}`,
        support, THRESHOLD_FISCAL_SUPPORT_PCT),
    );
  }
  return flags;
}

function buildContext(
  soe: SoeMaster,
  financial: FinancialAnnual,
  fiscalFlow: FiscalFlow | null | undefined,
  peers: SectorPeerBenchmarks | null | undefined,
  knownDebtServicePkrM: number | undefined,
): AnomalyContext {
  return {
    soe,
    financial,
    flow: fiscalFlow ?? null,
    ratios: computeFinancialRatios(financial, fiscalFlow, knownDebtServicePkrM),
    peers: peers ?? null,
    period: periodLabel(financial.fiscal_year, financial.period_type),
  };
}

/**
 * Detects financial, liquidity, audit, pension, and fiscal-support anomalies.
 * An empty result does not mean the entity is clean: see `listUncheckedDiagnostics`.
 */
export function detectFinancialAnomalies(
  soe: SoeMaster,
  financial: FinancialAnnual,
  fiscalFlow?: FiscalFlow | null,
  peerBenchmarks?: SectorPeerBenchmarks | null,
  knownDebtServicePkrM?: number,
): readonly AnomalyFlag[] {
  const ctx = buildContext(soe, financial, fiscalFlow, peerBenchmarks, knownDebtServicePkrM);
  return [
    negativeEquityFlag(ctx),
    ...coverageFlags(ctx),
    payrollFlag(ctx),
    auditFlag(ctx),
    ...pensionAndSupportFlags(ctx),
  ].filter((f): f is AnomalyFlag => f !== null);
}

/** Names the anomaly tests that could not be run, and why. */
export function listUncheckedDiagnostics(
  financial: FinancialAnnual,
  fiscalFlow?: FiscalFlow | null,
  peerBenchmarks?: SectorPeerBenchmarks | null,
): readonly string[] {
  const { unavailable, payrollToRevenuePct } = computeFinancialRatios(financial, fiscalFlow);
  const unchecked: (string | null)[] = [
    isReported(financial.total_equity_pkr_m) ? null : 'Negative equity: total equity not reported',
    unavailable.dscr ? `DSCR: ${unavailable.dscr}` : null,
    unavailable.interestCoverage ? `Interest coverage: ${unavailable.interestCoverage}` : null,
    unavailable.currentRatio ? `Current ratio: ${unavailable.currentRatio}` : null,
    unavailable.payrollToRevenuePct ? `Payroll vs peers: ${unavailable.payrollToRevenuePct}` : null,
    payrollToRevenuePct !== null && financial.period_type !== 'FY'
      ? 'Payroll vs peers: part-year statement'
      : null,
    payrollToRevenuePct !== null && (peerBenchmarks?.payrollToRevenuePct.count ?? 0) < MIN_PAYROLL_PEERS
      ? `Payroll vs peers: fewer than ${MIN_PAYROLL_PEERS} other companies in the sector report payroll`
      : null,
    financial.audit_opinion
      ? null
      : financial.audit_status
        ? 'Audit opinion: not reported (the source says only that these accounts are audited)'
        : 'Audit opinion: not reported',
    unavailable.unfundedPensionToRevenuePct
      ? `Unfunded pension: ${unavailable.unfundedPensionToRevenuePct}`
      : null,
    unavailable.netFiscalSupportToRevenuePct
      ? `Fiscal dependence: ${unavailable.netFiscalSupportToRevenuePct}`
      : null,
  ];
  return unchecked.filter((u): u is string => u !== null);
}
