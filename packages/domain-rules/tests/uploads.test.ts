import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildLegalSearchIndex,
  documentTypeOf,
  findPassages,
  InternalCircularSchema,
  mergeWorkbenchData,
  runAnalystMission,
  searchLegalCorpus,
  type AnalystMissionRequest,
  type AnalystResult,
  type InternalCircular,
  type WorkbenchDataset,
} from '../src/index.js';

const dataDir = resolve(__dirname, '../../../apps/web/public/data');
const load = <T>(name: string): T => JSON.parse(readFileSync(resolve(dataDir, name), 'utf-8')) as T;

const base: WorkbenchDataset = {
  soes_master: load('soes_master.json'),
  financials_annual: load('financials_annual.json'),
  fiscal_flows: load('fiscal_flows.json'),
  debt_and_guarantees: load('debt_and_guarantees.json'),
  governance_compliance: load('governance_compliance.json'),
  macro_frdla_params: load('macro_frdla_params.json'),
  statutory_corpus: load('statutory_corpus.json'),
};

const filler = 'Invented filler for a software test that states no requirement at all. '.repeat(10);

function doc(overrides: Partial<InternalCircular>): InternalCircular {
  return {
    circular_id: 'd1',
    om_reference: 'TEST-1',
    title: 'Invented document',
    issue_date: '2026-01-01',
    issuing_wing: 'Test',
    applicable_desks: ['CF-I', 'CF-II', 'CF-III', 'CF-IV'],
    applicable_soes: [],
    sensitivity: 'Internal',
    supersedes_ref: null,
    body_text: `${filler} Any sovereign guarantee shall require a zebra recovery plan. ${filler}`,
    source_filename: 'manual-entry',
    ocr_used: false,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function run(
  docs: readonly InternalCircular[],
  request: Partial<AnalystMissionRequest> = {},
): AnalystResult {
  const { dataset } = mergeWorkbenchData(base, { internal_circulars: docs });
  return runAnalystMission(
    { missionType: 'ecc_summary', soeId: 'pesco', actionType: 'Sovereign_Guarantee', ...request },
    dataset,
  );
}

const section = (result: AnalystResult, heading: string) =>
  result.brief.sections.find((s) => s.heading === heading)?.body ?? '';
const PASSAGES = 'Passages from Uploaded Documents';
const CASE = 'Case as Entered by the Officer';
const uploadGates = (result: AnalystResult) =>
  result.compliance.gates.filter((g) => g.gateId.startsWith('INTERNAL-OM-'));

describe('document type', () => {
  it('treats a document saved before types existed as an OM', () => {
    expect(documentTypeOf(doc({}))).toBe('om');
    expect(InternalCircularSchema.parse(doc({ document_type: 'law' })).document_type).toBe('law');
  });

  it('names a law and a case paper for what they are', () => {
    const result = run([
      doc({ circular_id: 'law', document_type: 'law', om_reference: 'ACT-1' }),
      doc({ circular_id: 'case', document_type: 'case_paper', om_reference: 'CASE-1' }),
    ]);
    const statutes = new Map(uploadGates(result).map((g) => [g.sectionRef, g.statute]));

    expect(statutes.get('ACT-1')).toContain('Uploaded law');
    expect(statutes.get('CASE-1')).toContain('Case paper');
    expect([...statutes.values()].join()).not.toContain('OM');
    const index = buildLegalSearchIndex([], [doc({ circular_id: 'law', document_type: 'law' })]);
    expect(searchLegalCorpus(index, 'zebra')[0]?.documentType).toBe('law');
    expect(result.brief.executiveSummary).not.toContain('internal Finance Division OM');
  });
});

describe('a document tied to a company', () => {
  const tied = doc({ applicable_soes: ['pesco'] });

  it('stays out of another company’s brief: gates, citations and passages', () => {
    const result = run([tied], { soeId: 'nha' });

    expect(uploadGates(result)).toHaveLength(0);
    expect(result.legalHits.some((h) => h.id === 'd1')).toBe(false);
    expect(result.brief.markdown).not.toContain('TEST-1');
    expect(result.compliance.gates.some((g) => g.gateId === 'INTERNAL-DESK-SCOPE')).toBe(false);
  });

  it('appears in its own company’s brief even when it uses other words', () => {
    const other = doc({ applicable_soes: ['pesco'], body_text: 'Guarantees for power companies need a plan.' });
    const result = run([other]);

    expect(uploadGates(result).map((g) => g.sectionRef)).toEqual(['TEST-1']);
    expect(section(result, PASSAGES)).toContain('Guarantees for power companies need a plan.');
  });
});

describe('matching passages', () => {
  it('quotes the words as written, not the opening of the document', () => {
    const found = findPassages(doc({}).body_text, ['zebra recovery']);

    expect(found.passages[0]).toContain('Any sovereign guarantee shall require a zebra recovery plan.');
    expect(found.passages[0]?.startsWith('…')).toBe(true);
    expect(found.wordsOnly).toEqual([]);
  });

  it('falls back to single words and says so', () => {
    const found = findPassages('Guarantees for power companies need a plan.', ['Sovereign Guarantee']);

    expect(found.wordsOnly).toEqual(['Sovereign Guarantee']);
    expect(found.passages).toHaveLength(1);
  });

  it('matches whole words only and returns nothing when the words are absent', () => {
    expect(findPassages('The capital account is closed.', ['cap']).passages).toEqual([]);
  });

  it('counts the places it does not show', () => {
    const body = Array.from({ length: 5 }, (_, i) => `Zebra rule ${i}. ${filler}`).join(' ');
    const found = findPassages(body, ['zebra']);

    expect(found.passages).toHaveLength(3);
    expect(found.totalPlaces).toBe(5);
  });

  it('shows the matching line in a search result', () => {
    const index = buildLegalSearchIndex(base.statutory_corpus, [doc({})]);
    const hit = searchLegalCorpus(index, 'zebra recovery').find((h) => h.id === 'd1');

    expect(hit?.snippet).toContain('zebra recovery plan');
  });

  it('quotes the passage in the brief and marks a restricted one', () => {
    const result = run([doc({ sensitivity: 'Restricted' })]);

    expect(section(result, PASSAGES)).toContain('zebra recovery plan');
    expect(section(result, PASSAGES)).toContain('RESTRICTED');
    expect(result.brief.markdown).toContain('zebra recovery plan');
  });

  it('says so when a tied document has none of the words', () => {
    const result = run([doc({ applicable_soes: ['pesco'], body_text: 'Nothing relevant here.' })]);

    expect(section(result, PASSAGES)).toContain('No passage');
  });
});

describe('the officer’s case', () => {
  const caseDetails = {
    soeId: 'pesco',
    reference: 'CASE-42',
    facts: 'Invented facts: the company asks for cover.',
    question: 'Can the zebra guarantee be issued?',
    amountPkrB: 12,
  };

  it('opens the brief with the facts, the question and the amount', () => {
    const result = run([], { caseDetails });
    const body = section(result, CASE);

    expect(result.brief.sections[0]?.heading).toBe(CASE);
    expect(body).toContain('CASE-42');
    expect(body).toContain('Invented facts: the company asks for cover.');
    expect(body).toContain('Can the zebra guarantee be issued?');
    expect(body).toContain('PKR 12');
    expect(body).toContain('not verified');
  });

  it('tests the amount against the guarantee limits', () => {
    expect(run([], { caseDetails }).compliance.frdlaEvaluation?.hasProposal).toBe(true);
    expect(run([], { caseDetails: { ...caseDetails, amountPkrB: undefined } }).compliance.frdlaEvaluation?.hasProposal).toBe(false);
  });

  it('does not turn the amount of another kind of action into a guarantee', () => {
    const result = run([], { actionType: 'Equity_Injection', caseDetails });

    expect(result.compliance.frdlaEvaluation).toBeNull();
    expect(section(result, CASE)).toContain('PKR 12');
  });

  it('is not used for a different company or a portfolio note', () => {
    expect(section(run([], { soeId: 'nha', caseDetails }), CASE)).toBe('');
    expect(section(run([], { missionType: 'desk_brief', caseDetails }), CASE)).toBe('');
  });

  it('adds no section when the form is empty', () => {
    const empty = { soeId: 'pesco', reference: '  ', facts: '', question: '' };

    expect(run([], { caseDetails: empty }).brief.sections.some((s) => s.heading === CASE)).toBe(false);
  });
});
