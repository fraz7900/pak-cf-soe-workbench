import { describe, expect, it } from 'vitest';
import { latestFinancialYear } from '../src/analystData.js';
import { frdlaTable } from '../src/briefContent.js';
import { evaluateFrdlaGate, fiscalYearOf } from '../src/fiscalGates.js';
import { evaluateFrdlaHeadroom } from '../src/frdla.js';
import type { FinancialAnnual, MacroFrdlaParams } from '../src/schema.js';

const macro = {
  fiscal_year: 2026,
  nominal_gdp_pkr_b: 100000,
  total_new_guarantees_flow_pkr_b: 100,
  total_guarantee_stock_pkr_b: 1000,
  total_risk_weighted_guarantee_stock_pkr_b: null,
  frdla_annual_flow_cap_pct: 2,
  frdla_stock_cap_pct: 10,
} as MacroFrdlaParams;

const row = (soe_id: string, fiscal_year: number) =>
  ({ soe_id, fiscal_year, period_type: 'FY' }) as FinancialAnnual;

describe('a guarantee is not cleared on an earlier year', () => {
  const frdla = evaluateFrdlaHeadroom(macro, { amountPkrB: 10 });

  it('names the fiscal year by the June it ends in', () => {
    expect(fiscalYearOf(new Date(2026, 5, 30))).toBe(2026);
    expect(fiscalYearOf(new Date(2026, 6, 1))).toBe(2027);
  });

  it('passes within the tested year and is not checked after it', () => {
    expect(evaluateFrdlaGate(frdla, new Date(2026, 4, 1)).status).toBe('PASS');
    expect(evaluateFrdlaGate(frdla, new Date(2026, 11, 24)).status).toBe('NOT_CHECKED');
  });

  it('prints no PASS for a past year in the brief table', () => {
    const later = frdlaTable(frdla, new Date(2026, 11, 24)).rows.map((r) => r.at(-1));
    expect(later).toEqual(['NOT CHECKED (FY2026 FIGURES)', 'NOT CHECKED (FY2026 FIGURES)']);
  });

  it('keeps the bar on clearing a breach found on a past year', () => {
    const breach = evaluateFrdlaHeadroom(macro, { amountPkrB: 5000 });
    const gate = evaluateFrdlaGate(breach, new Date(2026, 11, 24));
    expect(gate.status).toBe('FAIL');
    expect(gate.requiredAction).toContain('Do not clear');
    expect(gate.requiredAction).toContain('FY2027');
  });
});

describe('default year', () => {
  const rows = [row('a', 2025), row('b', 2025), row('c', 2025), row('a', 2026), row('d', 2024)];

  it('follows the portfolio, and keeps an entity that stops earlier', () => {
    expect(latestFinancialYear(rows)).toBe(2025);
    expect(latestFinancialYear(rows, 'a')).toBe(2025);
    expect(latestFinancialYear(rows, 'd')).toBe(2024);
  });
});
