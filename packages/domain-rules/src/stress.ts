import type { DebtGuaranteeRecord, InstrumentType, MacroFrdlaParams, SoeMaster } from './schema.js';
import { isReported, roundTo, sumReported } from './values.js';

const MILLION_TO_BILLION = 1000.0;

export interface MacroShockParams {
  readonly fxDepreciationPct: number;
  readonly kiborShockBps: number;
  readonly sofrShockBps: number;
  readonly cdlDefaultRatePct: number;
}

export type StressComponent = 'fx' | 'rate' | 'cdl';

export interface StressAvailability {
  readonly available: boolean;
  /** Why the test is disabled. */
  readonly reason: string | null;
  /** Coverage caveat when the test runs on only part of the data. */
  readonly note: string | null;
}

export type StressAvailabilityMap = Readonly<Record<StressComponent, StressAvailability>>;

interface ComponentValues {
  readonly fxRevaluationPkrB: number | null;
  readonly interestRateShockPkrB: number | null;
  readonly cdlDefaultBurdenPkrB: number | null;
  readonly totalIncrementalPkrB: number;
}

export interface InstrumentStressBreakdown extends ComponentValues {
  readonly instrumentType: InstrumentType;
}

export interface SoeStressContribution extends ComponentValues {
  readonly soe_id: string;
  readonly short_name: string;
  readonly sector: string;
  readonly cf_desk: SoeMaster['cf_desk'];
}

export interface MacroStressResult {
  readonly fiscalYear: number;
  readonly shocks: MacroShockParams;
  readonly activeFacilityCount: number;
  readonly availability: StressAvailabilityMap;
  readonly fxRevaluationTotalPkrB: number | null;
  readonly interestRateShockTotalPkrB: number | null;
  readonly cdlDefaultBurdenTotalPkrB: number | null;
  /** Sum of the tests that could run; null when none could. */
  readonly totalIncrementalCostPkrB: number | null;
  readonly isPartial: boolean;
  readonly pctOfGdpImpact: number | null;
  readonly byInstrumentType: readonly InstrumentStressBreakdown[];
  readonly top10Soes: readonly SoeStressContribution[];
  readonly notes: readonly string[];
}

interface FacilityShock {
  readonly soe_id: string;
  readonly instrumentType: InstrumentType;
  readonly fx: number | null;
  readonly rate: number | null;
  readonly cdl: number | null;
}

/** A facility with no reported status is still a reported outstanding balance. */
function outstandingFacilities(facilities: readonly DebtGuaranteeRecord[]) {
  return facilities.filter((f) => f.status !== 'Settled' && f.status !== 'Called');
}

function coverage(
  total: number,
  known: number,
  missingReason: string,
  partialLabel: string,
): StressAvailability {
  if (known === 0) return { available: false, reason: missingReason, note: null };
  const note = known < total ? `${partialLabel} not reported for ${total - known} of ${total} facilities; they are excluded.` : null;
  return { available: true, reason: null, note };
}

function cdlAvailability(facilities: readonly DebtGuaranteeRecord[]): StressAvailability {
  const cdls = facilities.filter((f) => f.instrument_type === 'CDL');
  if (cdls.length === 0) {
    return { available: false, reason: 'No cash development loan record in the dataset.', note: null };
  }
  const noMarkup = cdls.filter((f) => !isReported(f.accrued_markup_pkr_m)).length;
  const note =
    noMarkup > 0
      ? `Accrued markup not reported for ${noMarkup} of ${cdls.length} CDL records: burden is on principal only for those.`
      : null;
  return { available: true, reason: null, note };
}

export function assessStressAvailability(
  facilities: readonly DebtGuaranteeRecord[],
  macro: MacroFrdlaParams | null,
): StressAvailabilityMap {
  const live = outstandingFacilities(facilities);
  const missingRates = [
    isReported(macro?.kibor_6m_pct) ? null : '6M KIBOR',
    isReported(macro?.sofr_6m_pct) ? null : 'SOFR 180-day average',
  ].filter(Boolean);
  const rateContext = missingRates.length > 0 ? ` ${missingRates.join(' and ')} not reported.` : '';
  const fxContext = isReported(macro?.usd_pkr_avg) ? '' : ' Average USD/PKR not reported.';
  return {
    fx: coverage(
      live.length,
      live.filter((f) => Boolean(f.currency)).length,
      `No facility record states its currency.${fxContext}`,
      'Currency',
    ),
    rate: coverage(
      live.length,
      live.filter((f) => Boolean(f.rate_type)).length,
      `No facility record states its rate type.${rateContext}`,
      'Rate type',
    ),
    cdl: cdlAvailability(live),
  };
}

function shockFacility(
  fac: DebtGuaranteeRecord,
  shocks: MacroShockParams,
  availability: StressAvailabilityMap,
): FacilityShock {
  const fxRate = shocks.fxDepreciationPct / 100;
  const fx = fac.currency ? (fac.currency === 'PKR' ? 0 : fac.principal_pkr_m * fxRate) : null;
  const stressedPrincipal = fac.principal_pkr_m + (fx ?? 0);
  const bps =
    fac.rate_type === 'KIBOR_Spread'
      ? shocks.kiborShockBps
      : fac.rate_type === 'SOFR_Spread'
        ? shocks.sofrShockBps
        : 0;
  const rate = fac.rate_type ? stressedPrincipal * (bps / 10000) : null;
  const cdlBase =
    fac.principal_pkr_m + (isReported(fac.accrued_markup_pkr_m) ? fac.accrued_markup_pkr_m : 0);
  // null, not 0: the CDL test says nothing about other instruments.
  const cdl = fac.instrument_type === 'CDL' ? cdlBase * (shocks.cdlDefaultRatePct / 100) : null;
  return {
    soe_id: fac.soe_id,
    instrumentType: fac.instrument_type,
    fx,
    rate,
    cdl: availability.cdl.available ? cdl : null,
  };
}

function toBillions(millions: number | null): number | null {
  return millions === null ? null : roundTo(millions / MILLION_TO_BILLION);
}

function aggregate(shocks: readonly FacilityShock[]): ComponentValues {
  const fx = sumReported(shocks.map((s) => s.fx)).total;
  const rate = sumReported(shocks.map((s) => s.rate)).total;
  const cdl = sumReported(shocks.map((s) => s.cdl)).total;
  return {
    fxRevaluationPkrB: toBillions(fx),
    interestRateShockPkrB: toBillions(rate),
    cdlDefaultBurdenPkrB: toBillions(cdl),
    totalIncrementalPkrB: roundTo(((fx ?? 0) + (rate ?? 0) + (cdl ?? 0)) / MILLION_TO_BILLION),
  };
}

function groupBy<K>(shocks: readonly FacilityShock[], key: (s: FacilityShock) => K) {
  return shocks.reduce(
    (map, s) => new Map(map).set(key(s), [...(map.get(key(s)) ?? []), s]),
    new Map<K, readonly FacilityShock[]>(),
  );
}

function stressNotes(live: readonly DebtGuaranteeRecord[], availability: StressAvailabilityMap) {
  const dates = live.map((f) => f.as_of_date).filter(Boolean).sort();
  const noStatus = live.filter((f) => !f.status).length;
  const hasGuarantees = live.some((f) => f.instrument_type === 'Sovereign_Guarantee');
  return [
    ...Object.values(availability).flatMap((a) => (a.note ? [a.note] : [])),
    noStatus > 0 ? `Status not reported for ${noStatus} of ${live.length} records; all are reported balances and are included.` : null,
    dates.length > 0 ? `Balances are dated ${dates[0]} to ${dates[dates.length - 1]}.` : null,
    hasGuarantees ? 'A guarantee and the loan it backs can describe the same debt, so totals across records may double count.' : null,
  ].filter((n): n is string => n !== null);
}

/**
 * Deterministic macro shocks on the facility records. A test whose inputs are not reported
 * is disabled with a reason instead of running on zeros.
 */
export function simulateMacroStress(
  facilities: readonly DebtGuaranteeRecord[],
  soes: readonly SoeMaster[],
  macro: MacroFrdlaParams,
  shocks: MacroShockParams,
): MacroStressResult {
  const soeMap = new Map(soes.map((s) => [s.soe_id, s] as const));
  const availability = assessStressAvailability(facilities, macro);
  const live = outstandingFacilities(facilities);
  const shocked = live.map((f) => shockFacility(f, shocks, availability));
  const totals = aggregate(shocked);
  const anyAvailable = Object.values(availability).some((a) => a.available);
  const total = anyAvailable ? totals.totalIncrementalPkrB : null;
  const gdp = macro.nominal_gdp_pkr_b;
  const hasValue = (v: ComponentValues) =>
    v.fxRevaluationPkrB !== null || v.interestRateShockPkrB !== null || v.cdlDefaultBurdenPkrB !== null;

  const byInstrumentType = [...groupBy(shocked, (s) => s.instrumentType)]
    .map(([instrumentType, group]) => ({ instrumentType, ...aggregate(group) }))
    .filter(hasValue)
    .sort((a, b) => b.totalIncrementalPkrB - a.totalIncrementalPkrB);

  const top10Soes = [...groupBy(shocked, (s) => s.soe_id)]
    .map(([soeId, group]) => {
      const meta = soeMap.get(soeId);
      return {
        soe_id: soeId,
        short_name: meta?.short_name ?? soeId.toUpperCase(),
        sector: meta?.sector ?? 'Not reported',
        cf_desk: meta?.cf_desk ?? null,
        ...aggregate(group),
      };
    })
    .filter(hasValue)
    .sort((a, b) => b.totalIncrementalPkrB - a.totalIncrementalPkrB)
    .slice(0, 10);

  return {
    fiscalYear: macro.fiscal_year,
    shocks: { ...shocks },
    activeFacilityCount: live.length,
    availability,
    fxRevaluationTotalPkrB: totals.fxRevaluationPkrB,
    interestRateShockTotalPkrB: totals.interestRateShockPkrB,
    cdlDefaultBurdenTotalPkrB: totals.cdlDefaultBurdenPkrB,
    totalIncrementalCostPkrB: total,
    isPartial: Object.values(availability).some((a) => !a.available || a.note !== null),
    pctOfGdpImpact: total !== null && isReported(gdp) && gdp > 0 ? roundTo((total / gdp) * 100) : null,
    byInstrumentType,
    top10Soes,
    notes: stressNotes(live, availability),
  };
}
