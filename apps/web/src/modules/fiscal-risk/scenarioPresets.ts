/** Hypothetical what-if inputs chosen by the user. None of these is a data point. */
export interface ScenarioPreset {
  readonly id: string;
  readonly label: string;
  readonly amountPkrB: number;
  readonly riskWeightPct: number;
  readonly fxDepreciationPct: number;
  readonly kiborShockBps: number;
  readonly sofrShockBps: number;
  readonly cdlDefaultRatePct: number;
}

function preset(
  id: string,
  label: string,
  [amountPkrB, riskWeightPct]: readonly [number, number],
  [fxDepreciationPct, kiborShockBps, sofrShockBps, cdlDefaultRatePct]: readonly [number, number, number, number],
): ScenarioPreset {
  return { id, label, amountPkrB, riskWeightPct, fxDepreciationPct, kiborShockBps, sofrShockBps, cdlDefaultRatePct };
}

export const SCENARIO_PRESETS: readonly ScenarioPreset[] = [
  preset('baseline', 'Baseline', [0, 100], [0, 0, 0, 0]),
  preset('imf_fx', 'IMF FX Stress (+15% FX)', [120, 100], [15, 200, 100, 10]),
  preset('severe', 'Severe Shock (+25% FX / +300 bps)', [200, 100], [25, 300, 150, 20]),
  preset('phl_rollover', 'PHL Rollover (+PKR 50B @ 100% RW)', [50, 100], [10, 150, 50, 5]),
  preset('rw_relief', '50% Risk-Weight Relief (+PKR 50B @ 50% RW)', [50, 50], [10, 100, 50, 5]),
];
