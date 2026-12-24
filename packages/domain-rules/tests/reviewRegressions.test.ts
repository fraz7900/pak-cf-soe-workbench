import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  evaluateComplianceGate,
  mergeWorkbenchData,
  runAnalystMission,
  type CustomComplianceRule,
  type FinancialAnnual,
  type GovernanceCompliance,
  type WorkbenchDataset,
} from '../src/index.js';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../apps/web/public/data');
const load = <T>(file: string): T => JSON.parse(readFileSync(resolve(dataDir, file), 'utf-8')) as T;

const base: WorkbenchDataset = {
  soes_master: load('soes_master.json'),
  financials_annual: load('financials_annual.json'),
  fiscal_flows: load('fiscal_flows.json'),
  debt_and_guarantees: load('debt_and_guarantees.json'),
  governance_compliance: load('governance_compliance.json'),
  macro_frdla_params: load('macro_frdla_params.json'),
  statutory_corpus: load('statutory_corpus.json'),
};
const { dataset } = mergeWorkbenchData(base, {});

function statement(soeId: string, fiscalYear: number): FinancialAnnual {
  const found = dataset.financials_annual.find(
    (f) => f.soe_id === soeId && f.fiscal_year === fiscalYear && f.period_type === 'FY',
  );
  if (!found) throw new Error(`no statement for ${soeId} FY${fiscalYear}`);
  return found;
}

const deskRule: CustomComplianceRule = {
  rule_id: 'desk-rule',
  title: 'CF-II desk rule',
  description: 'Attach the cash-flow memo.',
  severity: 'fail',
  applicable_desks: ['CF-II'],
  applicable_soes: [],
  sensitivity: 'Internal',
};

describe('inputs of one company never print under another', () => {
  it('rejects an uploaded statement and a proposal belonging to a different entity', () => {
    const foreign = { ...statement('qesco', 2025), net_profit_pkr_m: 987654321 };

    const res = runAnalystMission(
      {
        missionType: 'ecc_summary',
        soeId: 'pesco',
        customFinancial: foreign,
        proposedGuarantee: { soeId: 'qesco', amountPkrB: 5000 },
      },
      dataset,
    );

    expect(res.brief.markdown).not.toContain('987,654,321');
    expect(res.uncheckedDiagnostics.join(' ')).toContain('Uploaded statement for "qesco" not used');
    expect(res.uncheckedDiagnostics.join(' ')).toContain('Proposed guarantee for "qesco" not used');
    expect(res.compliance.frdlaEvaluation?.hasProposal).toBe(false);
    expect(res.verdict).toBe('NOT_DETERMINED');
  });
});

describe('FRDLA with no proposal amount', () => {
  it.each([undefined, 0, Number.NaN])('is not checked when the amount is %s', (amountPkrB) => {
    const res = runAnalystMission(
      {
        missionType: 'ecc_summary',
        soeId: 'pesco',
        proposedGuarantee: amountPkrB === undefined ? undefined : { amountPkrB },
      },
      dataset,
    );
    const gate = res.compliance.gates.find((g) => g.gateId === 'FRDLA-2005-S3');

    expect(gate?.status).toBe('NOT_CHECKED');
    expect(gate?.missingInputs).toContain('proposed guarantee amount');
    expect(gate?.finding).toContain('Baseline only');
    expect(res.brief.markdown).toContain('baseline only');
  });
});

describe('desk brief', () => {
  const withRule = { ...dataset, custom_rules: [deskRule] };

  it('ignores the selected entity', () => {
    const forPesco = runAnalystMission({ missionType: 'desk_brief', soeId: 'pesco' }, dataset);
    const forNone = runAnalystMission({ missionType: 'desk_brief' }, dataset);

    expect(forPesco.ratios).toBeNull();
    expect(forPesco.brief.subject).toBe(forNone.brief.subject);
    expect(forPesco.anomalies).toEqual(forNone.anomalies);
    expect(forPesco.anomalies.every((a) => a.title.includes(': '))).toBe(true);
  });

  it.each([undefined, 'CF-II' as const])('applies desk-scoped rules when the desk is %s', (desk) => {
    const res = runAnalystMission({ missionType: 'desk_brief', desk }, withRule);

    expect(res.compliance.gates.map((g) => g.gateId)).toContain('CUSTOM-RULE-desk-rule');
    expect(res.verdict).toBe('NOT_SUPPORTED');
  });
});

describe('uploaded statement year', () => {
  it('drives the flow record and the subject', () => {
    const custom = { ...statement('pesco', 2024), data_status: 'internal_overlay' as const };

    const res = runAnalystMission(
      { missionType: 'statement_audit', soeId: 'pesco', fiscalYear: 2025, customFinancial: custom },
      dataset,
    );

    expect(res.brief.subject).toContain('FY2024');
    expect(res.brief.citations.join(' ')).toContain('Fiscal flows FY2024');
    expect(res.brief.citations.join(' ')).not.toContain('Fiscal flows FY2025');
  });
});

describe('unknown governance findings', () => {
  const unknown: GovernanceCompliance = {
    soe_id: 'pesco',
    fiscal_year: 2025,
    board_size: null,
    independent_directors: null,
    ex_officio_directors: null,
    has_independent_majority: null,
    sci_published: null,
    business_plan_3yr_approved: null,
    pso_agreement_signed: null,
    internal_audit_sec19_20_compliant: null,
    ifrs_oct2026_compliant: null,
    cmu_governance_score: null,
    data_status: 'internal_overlay',
    source_doc_id: 'upload.xlsx',
  };
  const soe = { ...dataset.soes_master[0]!, soe_id: 'pesco', ifrs_regime: 'SECP_IFRS' as const };

  it('is not checked, never failed or passed', () => {
    const res = evaluateComplianceGate({ actionType: 'PSO_Subsidy', soe, governance: unknown });
    const byId = new Map(res.gates.map((g) => [g.gateId, g]));

    expect(byId.get('SOE-ACT-S7-PSO')?.status).toBe('NOT_CHECKED');
    expect(byId.get('SOE-POL-P31-SECP')?.status).toBe('NOT_CHECKED');
    expect(byId.get('SOE-POL-P31-SECP')?.finding).not.toContain('NON-COMPLIANT');
  });

  it('keeps a known adverse finding beside an unknown one', () => {
    const res = evaluateComplianceGate({
      actionType: 'Portfolio_Review',
      soe,
      governance: { ...unknown, ifrs_oct2026_compliant: false },
    });

    expect(res.gates.find((g) => g.gateId === 'SOE-POL-P31-SECP')?.status).toBe('WARNING');
  });
});

describe('period and peer rules', () => {
  it('does not divide a part-year flow by full-year revenue', () => {
    const flow = { ...dataset.fiscal_flows[0]!, period_type: '6M' as const };
    const financial = statement(flow.soe_id, flow.fiscal_year);

    const ratios = computeFinancialRatios(financial, flow);

    expect(ratios.netFiscalSupportToRevenuePct).toBeNull();
    expect(ratios.unavailable.netFiscalSupportToRevenuePct).toContain('6M');
  });

  it('does not count a company as its own payroll peer', () => {
    const financials = [{ ...statement('pesco', 2025), payroll_expense_pkr_m: 100 }];

    const peers = computeSectorPeerBenchmarks(
      'Power', 2025, dataset.soes_master, financials, [], 'pesco',
    );

    expect(peers.payrollToRevenuePct).toMatchObject({ count: 0, p75: null });
  });
});
