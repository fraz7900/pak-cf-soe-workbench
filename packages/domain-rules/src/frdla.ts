import type { DebtGuaranteeRecord, InstrumentType, MacroFrdlaParams, SoeMaster } from './schema.js';

const WARNING_UTILIZATION_PCT = 85.0;
const BREACH_UTILIZATION_PCT = 100.0;
const DEFAULT_RISK_WEIGHT_PCT = 100.0;
const MILLION_TO_BILLION = 1000.0;

export type FrdlaStatus = 'PASS' | 'WARNING' | 'BREACH';

export interface ProposedGuaranteeInput {
  readonly amountPkrB: number;
  readonly riskWeightPct?: number;
  readonly soeId?: string;
  readonly description?: string;
}

export interface FrdlaMetricCheck {
  readonly capPctOfGdp: number;
  readonly capPkrB: number;
  readonly baselinePkrB: number;
  readonly baselinePctOfGdp: number;
  readonly baselineUtilizationPct: number;
  readonly proposedAdditionPkrB: number;
  readonly postProposalPkrB: number;
  readonly postProposalPctOfGdp: number;
  readonly postProposalUtilizationPct: number;
  readonly headroomRemainingPkrB: number;
  readonly status: FrdlaStatus;
}

export interface FrdlaHeadroomResult {
  readonly fiscalYear: number;
  readonly nominalGdpPkrB: number;
  readonly flow: FrdlaMetricCheck;
  readonly stock: FrdlaMetricCheck;
  readonly status: FrdlaStatus;
  readonly warnings: readonly string[];
}

export interface MacroShockParams {
  readonly fxDepreciationPct: number;
  readonly kiborShockBps: number;
  readonly sofrShockBps: number;
  readonly cdlDefaultRatePct: number;
}

export interface InstrumentStressBreakdown {
  readonly instrumentType: InstrumentType;
  readonly fxRevaluationPkrB: number;
  readonly interestRateShockPkrB: number;
  readonly cdlDefaultBurdenPkrB: number;
  readonly totalIncrementalPkrB: number;
}

export interface SoeStressContribution {
  readonly soe_id: string;
  readonly short_name: string;
  readonly sector: string;
  readonly cf_desk: SoeMaster['cf_desk'];
  readonly fxRevaluationPkrB: number;
  readonly interestRateShockPkrB: number;
  readonly cdlDefaultBurdenPkrB: number;
  readonly totalIncrementalPkrB: number;
}

export interface MacroStressResult {
  readonly fiscalYear: number;
  readonly shocks: MacroShockParams;
  readonly activeFacilityCount: number;
  readonly fxRevaluationTotalPkrB: number;
  readonly interestRateShockTotalPkrB: number;
  readonly cdlDefaultBurdenTotalPkrB: number;
  readonly totalIncrementalCostPkrB: number;
  readonly pctOfGdpImpact: number;
  readonly byInstrumentType: readonly InstrumentStressBreakdown[];
  readonly top10Soes: readonly SoeStressContribution[];
}

function roundTo(value: number, decimals = 4): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

function classifyStatus(utilizationPct: number): FrdlaStatus {
  if (utilizationPct > BREACH_UTILIZATION_PCT) {
    return 'BREACH';
  }
  if (utilizationPct > WARNING_UTILIZATION_PCT) {
    return 'WARNING';
  }
  return 'PASS';
}

function worstStatus(a: FrdlaStatus, b: FrdlaStatus): FrdlaStatus {
  if (a === 'BREACH' || b === 'BREACH') return 'BREACH';
  if (a === 'WARNING' || b === 'WARNING') return 'WARNING';
  return 'PASS';
}

function evaluateMetric(
  nominalGdpPkrB: number,
  capPctOfGdp: number,
  baselinePkrB: number,
  additionPkrB: number,
): FrdlaMetricCheck {
  const safeGdp = nominalGdpPkrB > 0 ? nominalGdpPkrB : 1;
  const capPkrB = safeGdp * (capPctOfGdp / 100);
  const safeCap = capPkrB > 0 ? capPkrB : 1;

  const postProposalPkrB = baselinePkrB + additionPkrB;
  const baselinePctOfGdp = (baselinePkrB / safeGdp) * 100;
  const postProposalPctOfGdp = (postProposalPkrB / safeGdp) * 100;
  const baselineUtilizationPct = (baselinePkrB / safeCap) * 100;
  const postProposalUtilizationPct = (postProposalPkrB / safeCap) * 100;
  const headroomRemainingPkrB = capPkrB - postProposalPkrB;
  const status = classifyStatus(postProposalUtilizationPct);

  return {
    capPctOfGdp: roundTo(capPctOfGdp),
    capPkrB: roundTo(capPkrB, 2),
    baselinePkrB: roundTo(baselinePkrB, 2),
    baselinePctOfGdp: roundTo(baselinePctOfGdp),
    baselineUtilizationPct: roundTo(baselineUtilizationPct, 2),
    proposedAdditionPkrB: roundTo(additionPkrB, 2),
    postProposalPkrB: roundTo(postProposalPkrB, 2),
    postProposalPctOfGdp: roundTo(postProposalPctOfGdp),
    postProposalUtilizationPct: roundTo(postProposalUtilizationPct, 2),
    headroomRemainingPkrB: roundTo(headroomRemainingPkrB, 2),
    status,
  };
}

/**
 * Evaluates FRDLA 2005 (as amended) annual new guarantee flow ceiling (2.0% of GDP)
 * and cumulative risk-weighted guarantee stock ceiling (10.0% of GDP).
 */
export function evaluateFrdlaHeadroom(
  macro: MacroFrdlaParams,
  proposedGuarantee?: ProposedGuaranteeInput,
): FrdlaHeadroomResult {
  const proposedFlowPkrB = Math.max(0, proposedGuarantee?.amountPkrB ?? 0);
  const riskWeightPct = Math.min(100, Math.max(0, proposedGuarantee?.riskWeightPct ?? DEFAULT_RISK_WEIGHT_PCT));
  const proposedWeightedStockPkrB = proposedFlowPkrB * (riskWeightPct / 100);

  const flow = evaluateMetric(
    macro.nominal_gdp_pkr_b,
    macro.frdla_annual_flow_cap_pct,
    macro.total_new_guarantees_flow_pkr_b,
    proposedFlowPkrB,
  );

  const stock = evaluateMetric(
    macro.nominal_gdp_pkr_b,
    macro.frdla_stock_cap_pct,
    macro.total_risk_weighted_guarantee_stock_pkr_b,
    proposedWeightedStockPkrB,
  );

  const status = worstStatus(flow.status, stock.status);
  const warnings: string[] = [];

  if (flow.status === 'BREACH') {
    warnings.push(
      `FRDLA flow cap BREACH: post-proposal annual guarantee flow is ${flow.postProposalPctOfGdp.toFixed(2)}% of GDP vs ${flow.capPctOfGdp.toFixed(1)}% cap.`,
    );
  } else if (flow.status === 'WARNING') {
    warnings.push(
      `FRDLA flow cap WARNING: post-proposal utilization reaches ${flow.postProposalUtilizationPct.toFixed(1)}% of the ${flow.capPctOfGdp.toFixed(1)}% annual cap.`,
    );
  }

  if (stock.status === 'BREACH') {
    warnings.push(
      `FRDLA stock cap BREACH: post-proposal risk-weighted stock is ${stock.postProposalPctOfGdp.toFixed(2)}% of GDP vs ${stock.capPctOfGdp.toFixed(1)}% cap.`,
    );
  } else if (stock.status === 'WARNING') {
    warnings.push(
      `FRDLA stock cap WARNING: post-proposal utilization reaches ${stock.postProposalUtilizationPct.toFixed(1)}% of the ${stock.capPctOfGdp.toFixed(1)}% stock cap.`,
    );
  }

  return {
    fiscalYear: macro.fiscal_year,
    nominalGdpPkrB: macro.nominal_gdp_pkr_b,
    flow,
    stock,
    status,
    warnings,
  };
}

/**
 * Simulates deterministic macro shocks (FX depreciation, KIBOR/SOFR bps, CDL default rate)
 * across active/rolled-over SOE debt, guarantee, and CDL facilities.
 */
export function simulateMacroStress(
  facilities: readonly DebtGuaranteeRecord[],
  soes: readonly SoeMaster[],
  macro: MacroFrdlaParams,
  shocks: MacroShockParams,
): MacroStressResult {
  const soeMap = new Map<string, SoeMaster>();
  for (const soe of soes) {
    soeMap.set(soe.soe_id, soe);
  }

  const fxRate = Number.isFinite(shocks.fxDepreciationPct) ? shocks.fxDepreciationPct / 100 : 0;
  const kiborRate = Number.isFinite(shocks.kiborShockBps) ? shocks.kiborShockBps / 10000 : 0;
  const sofrRate = Number.isFinite(shocks.sofrShockBps) ? shocks.sofrShockBps / 10000 : 0;
  const cdlDefaultRate = Number.isFinite(shocks.cdlDefaultRatePct) ? shocks.cdlDefaultRatePct / 100 : 0;

  const instrumentTotals = new Map<
    InstrumentType,
    { fx: number; rate: number; cdl: number }
  >();
  const soeTotals = new Map<string, { fx: number; rate: number; cdl: number }>();

  let activeFacilityCount = 0;
  let fxTotalM = 0;
  let rateTotalM = 0;
  let cdlTotalM = 0;

  for (const fac of facilities) {
    if (fac.status !== 'Active' && fac.status !== 'Rolled_Over') {
      continue;
    }
    activeFacilityCount += 1;

    const isFx = fac.currency !== 'PKR';
    const fxRevalM = isFx ? fac.principal_pkr_m * fxRate : 0;
    const stressedPrincipalM = fac.principal_pkr_m + fxRevalM;

    let rateShockM = 0;
    if (fac.rate_type === 'KIBOR_Spread') {
      rateShockM = stressedPrincipalM * kiborRate;
    } else if (fac.rate_type === 'SOFR_Spread') {
      rateShockM = stressedPrincipalM * sofrRate;
    }

    const cdlShockM =
      fac.instrument_type === 'CDL'
        ? (fac.principal_pkr_m + fac.accrued_markup_pkr_m) * cdlDefaultRate
        : 0;

    fxTotalM += fxRevalM;
    rateTotalM += rateShockM;
    cdlTotalM += cdlShockM;

    const instAcc = instrumentTotals.get(fac.instrument_type) ?? { fx: 0, rate: 0, cdl: 0 };
    instrumentTotals.set(fac.instrument_type, {
      fx: instAcc.fx + fxRevalM,
      rate: instAcc.rate + rateShockM,
      cdl: instAcc.cdl + cdlShockM,
    });

    const soeAcc = soeTotals.get(fac.soe_id) ?? { fx: 0, rate: 0, cdl: 0 };
    soeTotals.set(fac.soe_id, {
      fx: soeAcc.fx + fxRevalM,
      rate: soeAcc.rate + rateShockM,
      cdl: soeAcc.cdl + cdlShockM,
    });
  }

  const byInstrumentType: InstrumentStressBreakdown[] = Array.from(instrumentTotals.entries())
    .map(([instrumentType, acc]) => {
      const fxB = acc.fx / MILLION_TO_BILLION;
      const rateB = acc.rate / MILLION_TO_BILLION;
      const cdlB = acc.cdl / MILLION_TO_BILLION;
      return {
        instrumentType,
        fxRevaluationPkrB: roundTo(fxB),
        interestRateShockPkrB: roundTo(rateB),
        cdlDefaultBurdenPkrB: roundTo(cdlB),
        totalIncrementalPkrB: roundTo(fxB + rateB + cdlB),
      };
    })
    .sort((a, b) => b.totalIncrementalPkrB - a.totalIncrementalPkrB);

  const top10Soes: SoeStressContribution[] = Array.from(soeTotals.entries())
    .map(([soeId, acc]) => {
      const meta = soeMap.get(soeId);
      const fxB = acc.fx / MILLION_TO_BILLION;
      const rateB = acc.rate / MILLION_TO_BILLION;
      const cdlB = acc.cdl / MILLION_TO_BILLION;
      return {
        soe_id: soeId,
        short_name: meta?.short_name ?? soeId.toUpperCase(),
        sector: meta?.sector ?? 'Unknown',
        cf_desk: meta?.cf_desk ?? 'CF-I',
        fxRevaluationPkrB: roundTo(fxB),
        interestRateShockPkrB: roundTo(rateB),
        cdlDefaultBurdenPkrB: roundTo(cdlB),
        totalIncrementalPkrB: roundTo(fxB + rateB + cdlB),
      };
    })
    .sort((a, b) => b.totalIncrementalPkrB - a.totalIncrementalPkrB)
    .slice(0, 10);

  const fxRevaluationTotalPkrB = roundTo(fxTotalM / MILLION_TO_BILLION);
  const interestRateShockTotalPkrB = roundTo(rateTotalM / MILLION_TO_BILLION);
  const cdlDefaultBurdenTotalPkrB = roundTo(cdlTotalM / MILLION_TO_BILLION);
  const totalIncrementalCostPkrB = roundTo(
    (fxTotalM + rateTotalM + cdlTotalM) / MILLION_TO_BILLION,
  );
  const safeGdp = macro.nominal_gdp_pkr_b > 0 ? macro.nominal_gdp_pkr_b : 1;
  const pctOfGdpImpact = roundTo((totalIncrementalCostPkrB / safeGdp) * 100);

  return {
    fiscalYear: macro.fiscal_year,
    shocks: { ...shocks },
    activeFacilityCount,
    fxRevaluationTotalPkrB,
    interestRateShockTotalPkrB,
    cdlDefaultBurdenTotalPkrB,
    totalIncrementalCostPkrB,
    pctOfGdpImpact,
    byInstrumentType,
    top10Soes,
  };
}
