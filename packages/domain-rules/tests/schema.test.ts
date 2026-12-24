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
  it('validates soes_master.json (25 SOEs across CF-I to CF-IV)', () => {
    const parsed = z.array(SoeMasterSchema).parse(loadJson('soes_master.json'));
    expect(parsed.length).toBe(25);
    const desks = new Set(parsed.map((s) => s.cf_desk));
    expect(desks).toEqual(new Set(['CF-I', 'CF-II', 'CF-III', 'CF-IV']));
  });

  it('validates financials_annual.json (FY2023–FY2025)', () => {
    const parsed = z.array(FinancialAnnualSchema).parse(loadJson('financials_annual.json'));
    expect(parsed.length).toBe(75);
    for (const row of parsed) {
      const diff = Math.abs(row.total_assets_pkr_m - (row.total_liabilities_pkr_m + row.total_equity_pkr_m));
      const relDiff = diff / Math.max(Math.abs(row.total_assets_pkr_m), 1);
      expect(relDiff).toBeLessThanOrEqual(0.01);
    }
  });

  it('validates fiscal_flows.json', () => {
    const parsed = z.array(FiscalFlowSchema).parse(loadJson('fiscal_flows.json'));
    expect(parsed.length).toBe(75);
    for (const row of parsed) {
      const outflows =
        row.subsidy_tds_pkr_m +
        row.subsidy_commodity_pkr_m +
        row.subsidy_other_pkr_m +
        row.grants_pkr_m +
        row.equity_injection_pkr_m +
        row.cdl_disbursed_pkr_m +
        row.guarantee_called_pkr_m;
      const inflows =
        row.dividends_paid_pkr_m +
        row.taxes_paid_pkr_m +
        row.cdl_principal_repaid_pkr_m +
        row.cdl_markup_paid_pkr_m +
        row.guarantee_fee_paid_pkr_m;
      expect(Math.abs(row.net_fiscal_support_pkr_m - (outflows - inflows))).toBeLessThanOrEqual(0.5);
    }
  });

  it('validates debt_and_guarantees.json', () => {
    const parsed = z.array(DebtGuaranteeRecordSchema).parse(loadJson('debt_and_guarantees.json'));
    expect(parsed.length).toBeGreaterThanOrEqual(25);
  });

  it('validates governance_compliance.json', () => {
    const parsed = z.array(GovernanceComplianceSchema).parse(loadJson('governance_compliance.json'));
    expect(parsed.length).toBe(75);
  });

  it('validates macro_frdla_params.json', () => {
    const parsed = z.array(MacroFrdlaParamsSchema).parse(loadJson('macro_frdla_params.json'));
    expect(parsed.length).toBeGreaterThanOrEqual(3);
  });

  it('validates statutory_corpus.json (>= 22 clauses)', () => {
    const parsed = z.array(StatutoryClauseSchema).parse(loadJson('statutory_corpus.json'));
    expect(parsed.length).toBeGreaterThanOrEqual(22);
  });

  it('validates provenance.json manifest', () => {
    const parsed = ProvenanceManifestSchema.parse(loadJson('provenance.json'));
    expect(Object.keys(parsed.datasets).length).toBeGreaterThanOrEqual(7);
  });
});
