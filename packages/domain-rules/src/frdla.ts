import type { MacroFrdlaParams } from './schema.js';
import { isReported, roundTo } from './values.js';

const WARNING_UTILIZATION_PCT = 85.0;
const BREACH_UTILIZATION_PCT = 100.0;
const DEFAULT_PROPOSAL_RISK_WEIGHT_PCT = 100.0;

export type FrdlaStatus = 'PASS' | 'WARNING' | 'BREACH' | 'UNAVAILABLE';

/** The Act values guarantees at risk-weighted value; DMO publishes the nominal stock. */
export type FrdlaStockBasis = 'nominal' | 'risk_weighted';

export interface ProposedGuaranteeInput {
  readonly amountPkrB: number;
  readonly riskWeightPct?: number;
  readonly soeId?: string;
  readonly description?: string;
}

export interface FrdlaMetricCheck {
  readonly capPctOfGdp: number;
  readonly capPkrB: number | null;
  readonly baselinePkrB: number | null;
  readonly baselinePctOfGdp: number | null;
  readonly baselineUtilizationPct: number | null;
  readonly proposedAdditionPkrB: number;
  readonly postProposalPkrB: number | null;
  readonly postProposalPctOfGdp: number | null;
  readonly postProposalUtilizationPct: number | null;
  readonly headroomRemainingPkrB: number | null;
  readonly status: FrdlaStatus;
  readonly unavailableReason: string | null;
}

export interface FrdlaHeadroomResult {
  readonly fiscalYear: number;
  readonly nominalGdpPkrB: number | null;
  readonly stockBasis: FrdlaStockBasis;
  readonly flow: FrdlaMetricCheck;
  readonly stock: FrdlaMetricCheck;
  /** UNAVAILABLE when either ceiling could not be checked and neither is breached or near. */
  readonly status: FrdlaStatus;
  /** False when no positive amount was supplied: the figures are the baseline alone. */
  readonly hasProposal: boolean;
  readonly warnings: readonly string[];
}

function classifyStatus(utilizationPct: number): FrdlaStatus {
  if (utilizationPct > BREACH_UTILIZATION_PCT) return 'BREACH';
  if (utilizationPct > WARNING_UTILIZATION_PCT) return 'WARNING';
  return 'PASS';
}

function combineStatus(a: FrdlaStatus, b: FrdlaStatus): FrdlaStatus {
  const order: readonly FrdlaStatus[] = ['BREACH', 'WARNING', 'UNAVAILABLE', 'PASS'];
  return order.find((s) => s === a || s === b) ?? 'PASS';
}

function unavailableMetric(
  capPctOfGdp: number,
  capPkrB: number | null,
  additionPkrB: number,
  reason: string,
): FrdlaMetricCheck {
  return {
    capPctOfGdp,
    capPkrB,
    baselinePkrB: null,
    baselinePctOfGdp: null,
    baselineUtilizationPct: null,
    proposedAdditionPkrB: roundTo(additionPkrB, 2),
    postProposalPkrB: null,
    postProposalPctOfGdp: null,
    postProposalUtilizationPct: null,
    headroomRemainingPkrB: null,
    status: 'UNAVAILABLE',
    unavailableReason: reason,
  };
}

function evaluateMetric(
  nominalGdpPkrB: number | null,
  capPctOfGdp: number,
  baselinePkrB: number | null,
  additionPkrB: number,
  baselineName: string,
): FrdlaMetricCheck {
  if (!isReported(nominalGdpPkrB) || nominalGdpPkrB <= 0) {
    return unavailableMetric(capPctOfGdp, null, additionPkrB, 'nominal GDP not reported');
  }
  const capPkrB = nominalGdpPkrB * (capPctOfGdp / 100);
  if (!isReported(baselinePkrB)) {
    return unavailableMetric(capPctOfGdp, roundTo(capPkrB, 2), additionPkrB, `${baselineName} not reported`);
  }
  const post = baselinePkrB + additionPkrB;
  const postUtilization = (post / capPkrB) * 100;
  return {
    capPctOfGdp,
    capPkrB: roundTo(capPkrB, 2),
    baselinePkrB: roundTo(baselinePkrB, 2),
    baselinePctOfGdp: roundTo((baselinePkrB / nominalGdpPkrB) * 100),
    baselineUtilizationPct: roundTo((baselinePkrB / capPkrB) * 100, 2),
    proposedAdditionPkrB: roundTo(additionPkrB, 2),
    postProposalPkrB: roundTo(post, 2),
    postProposalPctOfGdp: roundTo((post / nominalGdpPkrB) * 100),
    postProposalUtilizationPct: roundTo(postUtilization, 2),
    headroomRemainingPkrB: roundTo(capPkrB - post, 2),
    status: classifyStatus(postUtilization),
    unavailableReason: null,
  };
}

function describeMetric(name: string, metric: FrdlaMetricCheck): string | null {
  if (metric.status === 'UNAVAILABLE') {
    return `FRDLA ${name} cap could not be checked: ${metric.unavailableReason}.`;
  }
  if (metric.status === 'BREACH') {
    return `FRDLA ${name} cap BREACH: ${metric.postProposalPctOfGdp?.toFixed(2)}% of GDP vs ${metric.capPctOfGdp.toFixed(1)}% cap.`;
  }
  if (metric.status === 'WARNING') {
    return `FRDLA ${name} cap WARNING: utilization reaches ${metric.postProposalUtilizationPct?.toFixed(1)}% of the ${metric.capPctOfGdp.toFixed(1)}% cap.`;
  }
  return null;
}

/**
 * Evaluates the FRDLA annual new-guarantee ceiling and the outstanding-stock ceiling.
 * The stock check uses the risk-weighted figure only when one is reported; otherwise it
 * uses the nominal national stock and says so. Facility records are never summed.
 */
export function evaluateFrdlaHeadroom(
  macro: MacroFrdlaParams,
  proposedGuarantee?: ProposedGuaranteeInput,
): FrdlaHeadroomResult {
  const amount = proposedGuarantee?.amountPkrB;
  const hasProposal = isReported(amount) && amount > 0;
  const proposed = hasProposal ? amount : 0;
  const riskWeight = Math.min(
    100,
    Math.max(0, proposedGuarantee?.riskWeightPct ?? DEFAULT_PROPOSAL_RISK_WEIGHT_PCT),
  );
  const stockBasis: FrdlaStockBasis = isReported(macro.total_risk_weighted_guarantee_stock_pkr_b)
    ? 'risk_weighted'
    : 'nominal';

  const flow = evaluateMetric(
    macro.nominal_gdp_pkr_b,
    macro.frdla_annual_flow_cap_pct,
    macro.total_new_guarantees_flow_pkr_b,
    proposed,
    `FY${macro.fiscal_year} new guarantee flow`,
  );
  const stock =
    stockBasis === 'risk_weighted'
      ? evaluateMetric(
          macro.nominal_gdp_pkr_b,
          macro.frdla_stock_cap_pct,
          macro.total_risk_weighted_guarantee_stock_pkr_b,
          proposed * (riskWeight / 100),
          'risk-weighted guarantee stock',
        )
      : evaluateMetric(
          macro.nominal_gdp_pkr_b,
          macro.frdla_stock_cap_pct,
          macro.total_guarantee_stock_pkr_b,
          proposed,
          `FY${macro.fiscal_year} outstanding guarantee stock`,
        );

  const basisNote =
    stockBasis === 'nominal' && stock.status !== 'UNAVAILABLE'
      ? 'Stock is compared on a nominal (not risk-weighted) basis; the Act requires risk-weighted value and no valuation methodology was supplied.'
      : null;

  return {
    fiscalYear: macro.fiscal_year,
    nominalGdpPkrB: macro.nominal_gdp_pkr_b,
    stockBasis,
    flow,
    stock,
    status: combineStatus(flow.status, stock.status),
    hasProposal,
    warnings: [
      hasProposal ? null : 'Baseline only: no proposal amount was supplied, so no proposal has been tested.',describeMetric('flow', flow), describeMetric('stock', stock), basisNote].filter(
      (w): w is string => w !== null,
    ),
  };
}

export function hasCompleteFrdlaFigures(macro: MacroFrdlaParams): boolean {
  return (
    isReported(macro.nominal_gdp_pkr_b) &&
    isReported(macro.total_new_guarantees_flow_pkr_b) &&
    isReported(macro.total_guarantee_stock_pkr_b)
  );
}

/** Latest year with GDP, flow and stock; otherwise the latest year on record. */
export function selectDefaultFrdlaMacro(
  records: readonly MacroFrdlaParams[],
): MacroFrdlaParams | null {
  const newestFirst = [...records].sort((a, b) => b.fiscal_year - a.fiscal_year);
  return newestFirst.find(hasCompleteFrdlaFigures) ?? newestFirst[0] ?? null;
}
