import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { evaluateComplianceGate, type ComplianceGateInput } from '../src/compliance.js';
import type { GovernanceCompliance, MacroFrdlaParams, SoeMaster, StatutoryClause } from '../src/schema.js';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../apps/web/public/data');
const corpus = JSON.parse(readFileSync(resolve(dataDir, 'statutory_corpus.json'), 'utf-8')) as StatutoryClause[];
const macros = JSON.parse(readFileSync(resolve(dataDir, 'macro_frdla_params.json'), 'utf-8')) as MacroFrdlaParams[];

const outsideFund: SoeMaster = {
  soe_id: 'test-co',
  name: 'Test Company Limited',
  short_name: 'TestCo',
  sector: 'Power',
  administrative_ministry: null,
  cf_desk: null,
  incorporation: null,
  legal_form: null,
  ifrs_regime: 'SECP_IFRS',
  soe_category: 'Commercial',
  is_psx_listed: null,
  psx_symbol: null,
  in_pswf_schedule_i: false,
  federal_ownership_pct: null,
  cmu_triage_tier: null,
  source_doc_id: 'TEST',
  source_page: 1,
};
const scheduleI: SoeMaster = { ...outsideFund, soe_id: 'ogdcl', short_name: 'OGDCL', in_pswf_schedule_i: true };

const goodRecord: GovernanceCompliance = {
  soe_id: 'test-co',
  fiscal_year: 2025,
  board_size: null,
  independent_directors: null,
  ex_officio_directors: null,
  has_independent_majority: null,
  sci_published: null,
  business_plan_3yr_approved: null,
  pso_agreement_signed: 'Yes',
  internal_audit_sec19_20_compliant: true,
  ifrs_oct2026_compliant: true,
  cmu_governance_score: null,
  data_status: 'verified_public',
  source_doc_id: 'TEST',
};

const gateOf = (input: ComplianceGateInput, gateId: string) =>
  evaluateComplianceGate(input).gates.find((g) => g.gateId === gateId);

const allActions = [
  'Sovereign_Guarantee',
  'PSO_Subsidy',
  'Equity_Injection',
  'CDL_Restructuring',
  'Board_Agenda',
  'Portfolio_Review',
] as const;

describe('Sovereign Wealth Fund bar is only s.31(1)', () => {
  it('raises no Fund gate or failure for any action type on a Schedule I entity', () => {
    for (const actionType of allActions) {
      const res = evaluateComplianceGate({ actionType, soe: scheduleI });
      expect(res.gates.some((g) => g.gateId.startsWith('PSWF'))).toBe(false);
      expect(res.gates.some((g) => g.status === 'FAIL')).toBe(false);
    }
  });

  it('fails only when Fund assets are actually put up', () => {
    const gate = gateOf(
      { actionType: 'CDL_Restructuring', soe: scheduleI, fundAssetUse: 'Collateral_For_Others' },
      'PSWF-ACT-S31-1',
    );
    expect(gate?.status).toBe('FAIL');
    expect(gate?.clauseIds).toEqual(['PSWF-ACT-S31-COLLATERAL']);
  });
});

describe('SWF Act s.50: SOE Act gates do not apply to Fund enterprises', () => {
  it('leaves SOE Act rules unapplied but keeps the Policy, never as passed', () => {
    const res = evaluateComplianceGate({
      actionType: 'Board_Agenda',
      soe: scheduleI,
      governance: goodRecord,
      boardAgendaItems: ['Routine_Operations'],
    });
    const act = res.gates.find((g) => g.gateId === 'SOE-ACT-S22-2');
    expect(act?.status).toBe('NOT_APPLICABLE');
    expect(act?.clauseIds).toContain('PSWF-ACT-S49-50-EXEMPTIONS');
    const policy = res.gates.find((g) => g.gateId === 'SOE-POL-P31-SECP');
    expect(policy?.status).toBe('NOT_CHECKED');
    expect(policy?.requiredAction).toContain('newer legislation');
    expect(policy?.clauseIds).not.toContain('SOE-ACT-S25-2-IFRS');
    expect(res.overallStatus).not.toBe('PASS');
  });

  it('applies Policy para 26, not Act s.22(2), to a CEO appointment', () => {
    const res = evaluateComplianceGate({
      actionType: 'Board_Agenda',
      soe: scheduleI,
      boardAgendaItems: ['CEO_Appointment_Removal'],
    });
    const act = res.gates.find((g) => g.gateId === 'SOE-ACT-S22-2');
    expect(act?.status).toBe('NOT_APPLICABLE');
    expect(act?.finding).toContain('chief executive officer');
    const policy = res.gates.find((g) => g.gateId === 'SOE-POL-P26-CEO');
    expect(policy?.status).toBe('ESCALATE_SPECIAL_MAJORITY');
    expect(policy?.requiredAction).toContain('newer legislation');
    expect(res.requiresSpecialMajority).toBe(true);
  });

  it('does not apply the SOE Act to the Fund itself', () => {
    const fund = { ...outsideFund, soe_id: 'pswf', in_pswf_schedule_i: null };
    const res = evaluateComplianceGate({ actionType: 'Board_Agenda', soe: fund, boardAgendaItems: ['Annual_Budget'] });
    expect(res.requiresSpecialMajority).toBe(false);
    expect(gateOf({ actionType: 'Board_Agenda', soe: fund }, 'SOE-ACT-S22-2')?.status).toBe('NOT_APPLICABLE');
  });
});

describe('SOE Act s.22(2)', () => {
  it('states the three-fourths rule including the nominee director vote, with no veto language', () => {
    const gate = gateOf(
      { actionType: 'Board_Agenda', soe: outsideFund, boardAgendaItems: ['Sale_Company_Assets'] },
      'SOE-ACT-S22-2',
    );
    expect(gate?.status).toBe('ESCALATE_SPECIAL_MAJORITY');
    expect(gate?.finding).toContain('(e) sale of assets of the company');
    expect(gate?.finding).toContain('three-fourths majority, which includes the vote of the nominee director');
    const wording = `${gate?.title} ${gate?.finding} ${gate?.requiredAction}`;
    expect(wording).not.toMatch(/veto|affirmative|clearance/i);
  });
});

describe('PSO agreement', () => {
  const request = (soe: SoeMaster, signed: 'Yes' | 'No' | 'Not_Applicable') => ({
    actionType: 'PSO_Subsidy' as const,
    soe,
    governance: { ...goodRecord, pso_agreement_signed: signed },
  });

  it('never passes on a signature alone: approvals are not recorded', () => {
    const gate = gateOf(request(outsideFund, 'Yes'), 'SOE-ACT-S7-PSO');
    expect(gate?.status).toBe('NOT_CHECKED');
    expect(gate?.finding).toContain('the Federal Government and the Board');
  });

  it('does not fail a record marked not applicable', () => {
    const gate = gateOf(request(outsideFund, 'Not_Applicable'), 'SOE-ACT-S7-PSO');
    expect(gate?.status).toBe('NOT_CHECKED');
  });

  it('never passes an entity named in SOE Act Schedule I', () => {
    const listed = { ...outsideFund, soe_id: 'pso' };
    const gate = gateOf(
      { actionType: 'Board_Agenda', soe: listed, boardAgendaItems: ['Routine_Operations'] },
      'SOE-ACT-S22-2',
    );
    expect(gate?.status).toBe('NOT_CHECKED');
    expect(gate?.clauseIds).toContain('SOE-ACT-SCHED1');
  });

  it('cites the law without compensation-in-full, KPI or pre-disbursement claims', () => {
    const gate = gateOf(request(outsideFund, 'No'), 'SOE-ACT-S7-PSO');
    // Required only for an obligation inconsistent with the primary objective, which is not recorded.
    expect(gate?.status).toBe('WARNING');
    expect(gate?.finding).toContain('commercial SOE');
    expect(gate?.finding).not.toContain('not established');
    expect(`${gate?.title} ${gate?.finding} ${gate?.requiredAction}`).not.toMatch(/full compensation|KPI|before disbursement/i);
  });

  it('is provisional when commercial status is not established', () => {
    const gate = gateOf(request({ ...outsideFund, soe_category: null }, 'No'), 'SOE-ACT-S7-PSO');
    expect(gate?.finding).toContain('commercial SOE is not established');
    expect(gate?.finding).toContain('provisional');
    expect(gate?.missingInputs).toContain('commercial SOE status');
  });
});

describe('clause citations', () => {
  const known = new Set(corpus.map((c) => c.clause_id));

  it('cites only clause ids that exist in the public corpus, on every statutory gate', () => {
    const macro = macros[macros.length - 1];
    for (const actionType of allActions) {
      for (const ifrs_regime of ['SECP_IFRS', 'SBP_BCO1962', 'AGP_Statutory', null] as const) {
        const res = evaluateComplianceGate({
          actionType,
          soe: { ...scheduleI, ifrs_regime },
          governance: goodRecord,
          macro,
          proposedGuarantee: { amountPkrB: 100000 },
          boardAgendaItems: ['CEO_Appointment_Removal'],
          isUncompensatedMandate: true,
          fundAssetUse: 'Lending_To_Federal_Government',
        });
        for (const gate of res.gates) {
          expect(gate.clauseIds.length, gate.gateId).toBeGreaterThan(0);
          expect(gate.clauseIds.filter((id) => !known.has(id)), gate.gateId).toEqual([]);
        }
      }
    }
  });
});
