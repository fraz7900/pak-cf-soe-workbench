import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  buildLegalSearchIndex,
  mergeWorkbenchData,
  runAnalystMission,
  searchLegalCorpus,
  type InternalCircular,
  type WorkbenchDataset,
} from '../src/index.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = resolve(__dirname, '../../../apps/web/public/data');

function loadSeedDataset(): WorkbenchDataset {
  const load = <T>(file: string): T =>
    JSON.parse(readFileSync(resolve(dataDir, file), 'utf-8')) as T;
  return {
    soes_master: load('soes_master.json'),
    financials_annual: load('financials_annual.json'),
    fiscal_flows: load('fiscal_flows.json'),
    debt_and_guarantees: load('debt_and_guarantees.json'),
    governance_compliance: load('governance_compliance.json'),
    macro_frdla_params: load('macro_frdla_params.json'),
    statutory_corpus: load('statutory_corpus.json'),
  };
}

const sampleInternalCircular: InternalCircular = {
  circular_id: 'CIRC-2026-VETO',
  om_reference: 'F.No. 9(1)-CMU/2026',
  title: 'Internal OM on Nominee Director Veto & Guarantee Ceiling',
  issue_date: '2026-11-01',
  issuing_wing: 'CMU / Corporate Finance Wing',
  applicable_desks: ['CF-I', 'CF-II'],
  applicable_soes: [],
  sensitivity: 'Restricted',
  supersedes_ref: 'F.No. 9(1)-CMU/2024',
  body_text: 'Internal instruction reinforcing nominee director three-fourth vote veto check under SOE Act Section 22(2) and strict FRDLA 2% flow ceiling compliance.',
  source_filename: 'cmu-om-2026.pdf',
  ocr_used: false,
  created_at: '2026-11-01T10:00:00Z',
};

describe('mergeWorkbenchData (immutable overlay merger)', () => {
  it('merges overrides without mutating base arrays and tracks provenance accurately', () => {
    const base = loadSeedDataset();
    const firstSoe = base.soes_master[0]!;
    const originalName = firstSoe.name;

    const merged = mergeWorkbenchData(base, {
      soes_master: [{ ...firstSoe, name: 'Overridden SOE Name' }],
      internal_circulars: [sampleInternalCircular],
    });

    // Base must be untouched
    expect(base.soes_master[0]?.name).toBe(originalName);
    expect(merged.provenance.soes_master[firstSoe.soe_id]).toBe('internal_overlay');
    expect(merged.provenance.soes_master[base.soes_master[1]!.soe_id]).toBe('public');
    expect(merged.overlayCounts.soes_master).toBe(1);
    expect(merged.overlayCounts.internal_circulars).toBe(1);
    expect(merged.dataset.soes_master.find((s) => s.soe_id === firstSoe.soe_id)?.name).toBe(
      'Overridden SOE Name',
    );
  });
});

describe('Orama unified legal search engine', () => {
  it('expands synonyms and boosts internal OMs above baseline statutory clauses', () => {
    const base = loadSeedDataset();
    const index = buildLegalSearchIndex(base.statutory_corpus, [sampleInternalCircular]);
    expect(index.publicCount).toBe(base.statutory_corpus.length);
    expect(index.internalCount).toBe(1);

    const vetoHits = searchLegalCorpus(index, 'veto', { limit: 5 });
    expect(vetoHits.length).toBeGreaterThan(0);
    expect(vetoHits[0]?.sourceLayer).toBe('internal_om');
    expect(vetoHits[0]?.sensitivity).toBe('Restricted');
    expect(vetoHits.some((h) => h.id === 'SOE-ACT-S22-2')).toBe(true);

    const ceilingHits = searchLegalCorpus(index, 'ceiling', { limit: 5 });
    expect(ceilingHits.some((h) => h.id.includes('FRDLA'))).toBe(true);
  });
});

describe('runAnalystMission (all 4 missions on real Top-25 seed data)', () => {
  const base = loadSeedDataset();
  const merged = mergeWorkbenchData(base, {
    internal_circulars: [sampleInternalCircular],
  }).dataset;
  const firstSoeId = merged.soes_master[0]!.soe_id;

  it('executes ecc_summary with FRDLA check and audit trail', () => {
    const res = runAnalystMission(
      {
        missionType: 'ecc_summary',
        soeId: firstSoeId,
        fiscalYear: 2025,
        actionType: 'Sovereign_Guarantee',
        proposedGuarantee: { amountPkrB: 2000, riskWeightPct: 100 }, // 812.8 + 2000 breaches 2% flow cap
      },
      merged,
    );
    expect(res.missionType).toBe('ecc_summary');
    expect(res.verdict).toBe('NOT_SUPPORTED');
    expect(res.compliance.frdlaEvaluation?.status).toBe('BREACH');
    // Statements are FY2025; the guarantee position is the latest complete year.
    expect(res.compliance.frdlaEvaluation?.fiscalYear).toBe(2026);
    expect(res.auditTrail.length).toBeGreaterThanOrEqual(3);
    expect(res.brief.markdown).toContain('FINANCE DIVISION');
    expect(res.brief.tables.length).toBeGreaterThanOrEqual(2);
  });

  it('executes board_brief and triggers ESCALATE_SPECIAL_MAJORITY on reserved item', () => {
    const res = runAnalystMission(
      {
        missionType: 'board_brief',
        soeId: firstSoeId,
        fiscalYear: 2025,
        boardAgendaItems: ['CEO_Appointment_Removal'],
      },
      merged,
    );
    expect(res.verdict).toBe('ESCALATE_SPECIAL_MAJORITY');
    expect(res.compliance.requiresSpecialMajority).toBe(true);
    expect(res.brief.executiveSummary).toContain('ESCALATE_SPECIAL_MAJORITY');
  });

  it('executes statement_audit with custom uploaded financial statement', () => {
    const baseFin = merged.financials_annual.find(
      (f) => f.soe_id === firstSoeId && f.fiscal_year === 2025,
    )!;
    const res = runAnalystMission(
      {
        missionType: 'statement_audit',
        soeId: firstSoeId,
        fiscalYear: 2025,
        customFinancial: {
          ...baseFin,
          total_equity_pkr_m: -50000,
          audit_opinion: 'Adverse',
          data_status: 'internal_overlay',
        },
      },
      merged,
    );
    expect(res.ratios?.debtToEquity).toBeNull();
    expect(res.anomalies.some((a) => a.code === 'NEG_EQUITY')).toBe(true);
    expect(res.anomalies.some((a) => a.code === 'AUDIT_OPINION_RISK')).toBe(true);
    expect(res.auditTrail[0]?.provenance).toContain('internal_overlay');
  });

  it('executes desk_brief across CF-I portfolio', () => {
    const res = runAnalystMission(
      {
        missionType: 'desk_brief',
        desk: 'CF-I',
        fiscalYear: 2025,
      },
      merged,
    );
    expect(res.missionType).toBe('desk_brief');
    expect(res.brief.desk).toBe('CF-I');
    expect(res.legalHits.length).toBeGreaterThan(0);
    expect(res.brief.markdown).toContain('CF-I');
    expect(res.brief.markdown).toContain('No verified desk assignment exists');
    expect(res.auditTrail[0]?.inputsSummary).toContain(`SOEs=${merged.soes_master.length}`);
  });

  it('never reaches a supportive verdict when checks were skipped', () => {
    for (const soe of merged.soes_master) {
      const res = runAnalystMission({ missionType: 'statement_audit', soeId: soe.soe_id }, merged);
      expect(['SUPPORTED', 'CONDITIONALLY_SUPPORTED']).not.toContain(res.verdict);
    }
  });

  it('says the entity has no statement rather than reporting a clean result', () => {
    const res = runAnalystMission(
      { missionType: 'statement_audit', soeId: firstSoeId, fiscalYear: 2019 },
      merged,
    );
    expect(res.verdict).toBe('NOT_DETERMINED');
    expect(res.ratios).toBeNull();
    expect(res.brief.markdown).toContain('no full-year statement for FY2019');
  });
});
