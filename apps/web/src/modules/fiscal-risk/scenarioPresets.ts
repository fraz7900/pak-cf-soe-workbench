/**
 * Quick entries for the officer. They are hypothetical inputs, not data points and not anyone's
 * published scenario. Each says in full what it fills in. None sets an exchange-rate or
 * interest-rate shock, because no facility on record states its currency or rate type.
 */
export type ScenarioPreset = { readonly id: string; readonly label: string } & (
  | { readonly kind: 'clear' }
  | { readonly kind: 'guarantee'; readonly amountPkrB: number; readonly riskWeightPct: number }
  | { readonly kind: 'cdl'; readonly cdlDefaultRatePct: number }
);

const guarantee = (id: string, amountPkrB: number, riskWeightPct: number): ScenarioPreset => ({
  id,
  kind: 'guarantee',
  label: `New guarantee PKR ${amountPkrB}B at ${riskWeightPct}% risk weight`,
  amountPkrB,
  riskWeightPct,
});

const cdlDefault = (cdlDefaultRatePct: number): ScenarioPreset => ({
  id: `cdl_${cdlDefaultRatePct}`,
  kind: 'cdl',
  label: `${cdlDefaultRatePct}% of development loans default`,
  cdlDefaultRatePct,
});

export const SCENARIO_PRESETS: readonly ScenarioPreset[] = [
  { id: 'clear', kind: 'clear', label: 'Clear' },
  guarantee('guarantee_50', 50, 100),
  guarantee('guarantee_50_half', 50, 50),
  guarantee('guarantee_200', 200, 100),
  cdlDefault(10),
  cdlDefault(25),
];
