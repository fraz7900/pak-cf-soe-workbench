import { describe, expect, it } from 'vitest';
import { SCENARIO_PRESETS } from '../modules/fiscal-risk/scenarioPresets';

describe('stress quick entries', () => {
  it('claim no scenario the public data cannot run', () => {
    for (const preset of SCENARIO_PRESETS) {
      expect(preset.label).not.toMatch(/IMF|FX|bps|rollover|shock|relief/i);
    }
  });

  it('fill either a guarantee or a loan default share, never both', () => {
    for (const preset of SCENARIO_PRESETS) {
      expect('amountPkrB' in preset && 'cdlDefaultRatePct' in preset).toBe(false);
    }
  });
});
