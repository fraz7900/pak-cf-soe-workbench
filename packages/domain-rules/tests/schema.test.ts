import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import {
  DebtGuaranteeRecordSchema,
  FinancialAnnualSchema,
  FiscalFlowSchema,
  GovernanceComplianceSchema,
  InternalCircularSchema,
  MacroFrdlaParamsSchema,
  ProvenanceManifestSchema,
  SoeMasterSchema,
  StatutoryClauseSchema,
} from '../src/schema.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const repoRoot = resolve(__dirname, '../../..');
const dataDir = resolve(repoRoot, 'apps/web/public/data');
const canonicalSchemaPath = resolve(__dirname, '../schema/canonical.schema.json');

interface JsonSchemaDef {
  properties?: Record<string, unknown>;
}

interface CanonicalJsonSchema {
  $defs: Record<string, JsonSchemaDef>;
}

function loadJson(filename: string): unknown {
  return JSON.parse(readFileSync(resolve(dataDir, filename), 'utf-8')) as unknown;
}

describe('Canonical JSON Schema parity', () => {
  const canonical = JSON.parse(
    readFileSync(canonicalSchemaPath, 'utf-8'),
  ) as CanonicalJsonSchema;

  const modelPairs: Array<[string, z.AnyZodObject]> = [
    ['SoeMaster', SoeMasterSchema],
    ['FinancialAnnual', FinancialAnnualSchema],
    ['FiscalFlow', FiscalFlowSchema],
    ['DebtGuaranteeRecord', DebtGuaranteeRecordSchema],
    ['GovernanceCompliance', GovernanceComplianceSchema],
    ['MacroFrdlaParams', MacroFrdlaParamsSchema],
    ['StatutoryClause', StatutoryClauseSchema],
    ['InternalCircular', InternalCircularSchema],
  ];

  for (const [defName, zodSchema] of modelPairs) {
    it(`matches property keys for ${defName}`, () => {
      const jsonDef = canonical.$defs[defName];
      expect(jsonDef, `Missing $defs.${defName} in canonical.schema.json`).toBeDefined();
      const pythonKeys = Object.keys(jsonDef?.properties ?? {}).sort();
      const zodKeys = Object.keys(zodSchema.shape).sort();
      expect(zodKeys).toEqual(pythonKeys);
    });
  }
});

describe('Public baseline datasets validate against Zod schemas', () => {
  it('validates soes_master.json (77 companies and the Fund, no unverified desk or triage assignment)', () => {
    const parsed = z.array(SoeMasterSchema).parse(loadJson('soes_master.json'));
    expect(parsed.length).toBe(78);
    expect(parsed.every((s) => s.cf_desk === null && s.cmu_triage_tier === null)).toBe(true);
  });

  it('validates financials_annual.json (FY2023–FY2025, all with a source document)', () => {
    const parsed = z.array(FinancialAnnualSchema).parse(loadJson('financials_annual.json'));
    expect(parsed.length).toBe(232);
    for (const row of parsed) {
      expect(row.data_status).toBe('verified_public');
      expect(row.source_doc_id).toBeTruthy();
      expect(row.source_page).not.toBeNull();
      const { total_assets_pkr_m: assets, total_liabilities_pkr_m: liabilities, total_equity_pkr_m: equity } = row;
      if (assets === null || liabilities === null || equity === null) continue;
      expect(Math.abs(assets - (liabilities + equity)) / Math.max(Math.abs(assets), 1)).toBeLessThanOrEqual(0.01);
    }
  });

  it('validates fiscal_flows.json and reconciles rows with complete inputs', () => {
    const parsed = z.array(FiscalFlowSchema).parse(loadJson('fiscal_flows.json'));
    expect(parsed.length).toBe(154);
    let reconciled = 0;
    for (const row of parsed) {
      const outflows = [row.subsidies_pkr_m, row.grants_pkr_m, row.equity_injection_pkr_m, row.govt_loans_pkr_m];
      const inflows = [row.other_tax_contribution_pkr_m, row.taxes_paid_pkr_m, row.dividends_paid_pkr_m, row.markup_accrued_pkr_m];
      const net = row.net_fiscal_support_pkr_m;
      if (net === null || [...outflows, ...inflows].some((v) => v === null)) continue;
      const sum = (values: readonly (number | null)[]) => values.reduce<number>((a, v) => a + (v as number), 0);
      expect(Math.abs(net - (sum(outflows) - sum(inflows)))).toBeLessThanOrEqual(2.0);
      reconciled += 1;
    }
    expect(reconciled).toBeGreaterThan(0);
  });

  it('validates debt_and_guarantees.json', () => {
    const parsed = z.array(DebtGuaranteeRecordSchema).parse(loadJson('debt_and_guarantees.json'));
    expect(parsed.length).toBe(76);
    expect(parsed.every((r) => r.source_doc_id !== '' && r.source_page !== null)).toBe(true);
  });

  it('validates governance_compliance.json (empty: no verified source)', () => {
    const parsed = z.array(GovernanceComplianceSchema).parse(loadJson('governance_compliance.json'));
    expect(parsed).toEqual([]);
  });

  it('validates macro_frdla_params.json', () => {
    const parsed = z.array(MacroFrdlaParamsSchema).parse(loadJson('macro_frdla_params.json'));
    expect(parsed.map((m) => m.fiscal_year)).toEqual([2023, 2024, 2025, 2026]);
  });

  it('validates statutory_corpus.json (every clause page-cited)', () => {
    const parsed = z.array(StatutoryClauseSchema).parse(loadJson('statutory_corpus.json'));
    expect(parsed.length).toBe(69);
    expect(parsed.every((c) => c.source_doc_id && c.source_page !== null)).toBe(true);
  });

  it('validates provenance.json manifest', () => {
    const parsed = ProvenanceManifestSchema.parse(loadJson('provenance.json'));
    expect(Object.keys(parsed.datasets).length).toBeGreaterThanOrEqual(7);
  });
});
