import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  buildLegalSearchIndex,
  findPassages,
  mergeWorkbenchData,
  parseAmountPkrB,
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
    body_text: 'No sovereign guarantee may be issued.',
    source_filename: 'manual-entry',
    ocr_used: false,
    created_at: '2026-01-01T00:00:00Z',
    ...overrides,
  };
}

function run(docs: readonly InternalCircular[], request: Partial<AnalystMissionRequest> = {}): AnalystResult {
  const { dataset } = mergeWorkbenchData(base, { internal_circulars: docs });
  return runAnalystMission(
    { missionType: 'ecc_summary', soeId: 'pesco', actionType: 'Sovereign_Guarantee', ...request },
    dataset,
  );
}

const body = (result: AnalystResult, heading: string) =>
  result.brief.sections.find((s) => s.heading === heading)?.body ?? '';
const passages = (result: AnalystResult) => body(result, 'Passages from Uploaded Documents');
const quote = (text: string, terms: readonly string[] = ['sovereign guarantee']) =>
  findPassages(text, terms).passages.join(' | ');

describe('a quote never drops what reverses or limits it', () => {
  it.each([
    'Under no circumstances shall the following be approved: sovereign guarantee for any distribution company.',
    'Under this memo and on the advice of the Ministry, no loan above Rs. 5 billion shall carry a sovereign guarantee.',
    'A sovereign guarantee may be issued only where the exposure remains within the limit of Rs. 5 billion for the year.',
    'No. F.2(1)-CF. A sovereign guarantee shall not be issued; this applies to all companies.',
  ])('keeps the whole sentence: %s', (sentence) => {
    expect(quote(sentence)).toContain(sentence.replace(/^No\. F\.2\(1\)-CF\. /, ''));
  });

  it('keeps the proviso that follows', () => {
    const text = `A sovereign guarantee may be issued. Provided that none is issued ${'for any loss making company '.repeat(12)}at all.`;

    expect(quote(text)).toContain('Provided that none is issued');
    expect(quote(text)).toContain('at all.');
  });

  it('keeps the sentence before, which may carry the prohibition', () => {
    const text = 'The following are prohibited. A sovereign guarantee for a distribution company.';

    expect(quote(text)).toContain('The following are prohibited.');
  });

  it('says so in words when a very long sentence has to be cut', () => {
    const text = `No ${'company of any description and '.repeat(80)}shall receive a sovereign guarantee ${'in any year or form '.repeat(40)}ever.`;

    expect(quote(text)).toContain('[cut mid-sentence]');
  });
});

describe('one matcher for the brief and the quote', () => {
  it.each(['sovereign\nguarantee', 'sovereign  guarantee', 'sovereign-guarantee'])(
    'finds a phrase broken as %j',
    (broken) => {
      const result = run([doc({ body_text: `No ${broken} may be issued.` })]);

      expect(result.compliance.matchedCirculars).toHaveLength(1);
      expect(passages(result)).toContain('may be issued');
    },
  );

  it('names an upload it could not match, and gives the real reason', () => {
    const result = run([doc({ om_reference: 'UNSEEN-1', body_text: 'Invented text about pensions.' })]);
    const gate = result.compliance.gates.find((g) => g.gateId === 'INTERNAL-DESK-SCOPE');

    expect(gate?.finding).toContain('UNSEEN-1');
    expect(gate?.finding).toContain('words looked for');
    expect(passages(result)).toContain('UNSEEN-1');
  });
});

describe('company ties hold in portfolio notes', () => {
  it('leaves a tied document out and says how many', () => {
    const tied = doc({ om_reference: 'TIED-1', applicable_soes: ['pesco'] });
    const result = run([tied], { missionType: 'desk_brief', desk: 'CF-III', actionType: 'Portfolio_Review' });

    expect(result.brief.markdown).not.toContain('TIED-1');
    expect(passages(result)).toContain('1 document(s) tied to one company');
  });
});

describe('the officer’s own words', () => {
  const text = `No sovereign guarantee may be issued. ${'Invented filler sentence here. '.repeat(20)}Tariff receivables and the subsidy are netted off.`;

  it('are looked for even when another term matched as a phrase', () => {
    const found = findPassages(text, ['tariff differential subsidy', 'Sovereign Guarantee']);

    expect(found.passages.join()).toContain('Tariff receivables');
    expect(found.wordsOnly).toEqual(['tariff differential subsidy']);
    expect(found.missing).toEqual([]);
  });

  it('are reported when absent', () => {
    expect(findPassages(text, ['giraffe', 'guarantee']).missing).toEqual(['giraffe']);
  });
});

describe('a restricted document is still unread', () => {
  it('is not checked, not merely a warning', () => {
    const result = run([doc({ sensitivity: 'Restricted' })]);

    expect(result.compliance.gates.find((g) => g.gateId === 'INTERNAL-OM-d1')?.status).toBe('NOT_CHECKED');
    expect(result.compliance.isComplete).toBe(false);
  });
});

describe('a superseded document is marked', () => {
  it('in the gate and beside its quote', () => {
    const old = doc({ circular_id: 'a', om_reference: 'OM-A' });
    const newer = doc({ circular_id: 'b', om_reference: 'OM-B', supersedes_ref: 'om-a ' });
    const result = run([old, newer]);

    expect(result.compliance.gates.find((g) => g.gateId === 'INTERNAL-OM-a')?.finding).toContain('superseded by OM-B');
    expect(passages(result)).toContain('SUPERSEDED by OM-B');
  });
});

describe('the case amount', () => {
  it.each([
    ['12.5', 12.5],
    ['1,250', 1250],
    [' 40 ', 40],
  ])('reads %j', (text, value) => {
    expect(parseAmountPkrB(text)).toBe(value);
  });

  it.each(['12,5', '0', '-5', 'ten', '1,00'])('refuses %j', (text) => {
    expect(parseAmountPkrB(text)).toBeUndefined();
  });

  it('says an unreadable amount was not tested', () => {
    const result = run([], { caseDetails: { soeId: 'pesco', unreadAmount: '12,5' } });

    expect(body(result, 'Case as Entered by the Officer')).toContain('“12,5” was not understood');
  });

  it('says the facts and question are not analysed, and carries the risk weight', () => {
    const result = run([], {
      caseDetails: { soeId: 'pesco', facts: 'Invented.', amountPkrB: 10, riskWeightPct: 50 },
    });

    expect(body(result, 'Case as Entered by the Officer')).toContain('not analysed');
    expect(body(result, 'Case as Entered by the Officer')).toContain('50%');
  });
});

describe('a search snippet holds only the source’s words', () => {
  const snippet = (body_text: string, query: string) => {
    const index = buildLegalSearchIndex([], [doc({ body_text, supersedes_ref: 'OM-9' })]);
    return searchLegalCorpus(index, query)[0]?.snippet ?? '';
  };

  it('adds no supersedes note to the quote', () => {
    expect(snippet('A zebra clause.', 'zebra')).toBe('A zebra clause.');
  });

  it('says when only some of the words, or none, are in the text', () => {
    expect(snippet('A zebra clause.', 'zebra recovery')).toMatch(/^Some of the words: /);
    expect(snippet('A giraffe clause.', 'OM-9')).toMatch(/^Opening text: /);
  });
});

it('keeps a long qualifying sentence that follows', () => {
  const text = `A sovereign guarantee may be issued. However, this does not apply to ${'any loss making company or '.repeat(14)}its subsidiaries.`;

  expect(quote(text)).toContain('its subsidiaries.');
});

describe('the dotted abbreviations OMs are written with', () => {
  it.each(['O.M.', 'D.O.', 'U.O.', 'S.R.O.'])('does not end a sentence at %s', (short) => {
    const text = `A sovereign guarantee shall not be issued except as laid down in ${short} No. 4 and ${short} No. 7 for companies in default.`;

    expect(quote(text)).toContain('for companies in default.');
  });
});

describe('numbered paragraphs and lists', () => {
  it.each([
    [
      '1. A sovereign guarantee may be issued to PESCO. 2. The above shall not apply while the company is in default. 3. Filler.',
      'The above shall not apply while the company is in default.',
    ],
    [
      '5. The following will stand withdrawn. 6. Issue of cash development loans. 7. Issue of any sovereign guarantee to PESCO. 8. Grant of subsidy.',
      'will stand withdrawn',
    ],
    [
      'The following shall not be considered for any company in default: 1. Cash development loan. 2. Equity injection. 3. Sovereign guarantee. 4. Grant.',
      'shall not be considered',
    ],
    [
      'None of these is allowed. (a) Cash development loan. (b) Equity injection. (c) Sovereign guarantee. (d) Grant.',
      'None of these is allowed.',
    ],
    [
      '2.1. A sovereign guarantee may be issued to PESCO. 2.2. The above shall not apply while the company is in default. 2.3. Filler.',
      'The above shall not apply while the company is in default.',
    ],
    [
      '4. The following stand withdrawn. 4.1. Cash loans. 4.2. Equity. 4.3. Sovereign guarantee. 4.4. Grant.',
      'stand withdrawn',
    ],
    [
      '4. The following stand withdrawn. 4.1 Cash loans. 4.2 Equity. 4.3 Sovereign guarantee. 4.4 Grant.',
      'stand withdrawn',
    ],
    [
      '7. A sovereign guarantee may be issued. It needs approval. 8. However, no company in default qualifies.',
      'no company in default qualifies',
    ],
  ])('keeps what governs the item: %s', (text, governing) => {
    expect(quote(text)).toContain(governing);
  });

  it('says it is part of a list when the opening words do not fit', () => {
    const items = Array.from({ length: 60 }, (_, i) => `${i + 1}. An invented item of the list here.`).join(' ');
    const text = `None of these is allowed. ${items} 61. Sovereign guarantee. 62. Grant.`;

    expect(quote(text)).toContain('[part of a list');
  });
});
