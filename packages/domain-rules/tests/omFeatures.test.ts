import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  changesTo,
  findPassages,
  findRevisions,
  mergeWorkbenchData,
  parseOmHeader,
  runAnalystMission,
  type AnalystMissionRequest,
  type InternalCircular,
  type WorkbenchDataset,
} from '../src/index.js';

// Every memorandum here is invented; only the layout follows Finance Division practice.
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
    om_reference: 'No.F.9(9)TEST/2025',
    title: 'Invented memo',
    issue_date: '2025-03-01',
    issuing_wing: 'Test',
    applicable_desks: ['CF-I', 'CF-II', 'CF-III', 'CF-IV'],
    applicable_soes: [],
    sensitivity: 'Internal',
    supersedes_ref: null,
    body_text: 'A sovereign guarantee needs a zebra plan.',
    source_filename: 'manual-entry',
    ocr_used: false,
    created_at: '2025-03-01T00:00:00Z',
    ...overrides,
  };
}

const run = (docs: readonly InternalCircular[], request: Partial<AnalystMissionRequest> = {}) =>
  runAnalystMission(
    { missionType: 'ecc_summary', soeId: 'pesco', actionType: 'Sovereign_Guarantee', ...request },
    mergeWorkbenchData(base, { internal_circulars: docs }).dataset,
  );
const passagesOf = (result: ReturnType<typeof run>) =>
  result.brief.sections.find((s) => s.heading === 'Passages from Uploaded Documents')?.body ?? '';

const HEAD =
  'Government of Pakistan Finance Division (Budget Wing) ***** No. F. 3(1) ZZ/2026-27 Islamabad, the 1 st July, 2026 OFFICE MEMORANDUM Subject: STRATEGY FOR RELEASE OF ZEBRA FUNDS FOR FY 2026-27 The undersigned is directed to refer to the subject.';

describe('reading the head of a memorandum', () => {
  it('takes the number, date, subject and wing as written', () => {
    expect(parseOmHeader(HEAD)).toEqual({
      reference: 'No. F. 3(1) ZZ/2026-27',
      date: '2026-07-01',
      subject: 'STRATEGY FOR RELEASE OF ZEBRA FUNDS FOR FY 2026-27',
      issuer: 'Finance Division (Budget Wing)',
    });
  });

  it.each([
    ['Islamabad, the 22nd April , 2025', '2025-04-22'],
    ["Islamabad, the 22'd April , 2025", '2025-04-22'],
    ['Islamabad the Ist Sept., 2008.', '2008-09-01'],
    ['Islamabad the 12th February, 2024', '2024-02-12'],
    ['Islamabad, 16th October, 2025', '2025-10-16'],
  ])('reads the date in %j', (line, iso) => {
    expect(parseOmHeader(`Finance Division ${line} OFFICE MEMORANDUM`).date).toBe(iso);
  });

  it.each([
    ['D.O.No.F.4(1)-BR-II/2002-1408 Ministry of Finance', 'D.O.No.F.4(1)-BR-II/2002-1408'],
    ['No.F.NO.4(7)R-14/2024 OFFICE MEMORANDUM', 'No.F.NO.4(7)R-14/2024'],
    ['F. No. 2(16)CF-IV/2024/56- The Finance Secretary', 'F. No. 2(16)CF-IV/2024/56'],
    ['No.PF.10(4)HR-1/2023- Government of Pakistan', 'No.PF.10(4)HR-1/2023'],
  ])('reads the number in %j', (head, reference) => {
    expect(parseOmHeader(head).reference).toBe(reference);
  });

  it('leaves blank what it cannot read, and ignores dates and numbers in the body', () => {
    const text = 'A note with no head. Refer to O.M. No. 4(1)REG/2025 dated 07.07.2025 about zebras.';

    expect(parseOmHeader(`${'Filler words here. '.repeat(40)}${text}`)).toEqual({});
  });

  it('does not take a date that does not exist', () => {
    expect(parseOmHeader('Finance Division Islamabad, the 31st February, 2025').date).toBeUndefined();
  });
});

describe('words that change an earlier memorandum', () => {
  it.each([
    ['The O.M. No. F.9(9)TEST/2025 dated 01.03.2025 is hereby withdrawn.', 'withdraw'],
    ['In supersession of O.M. No. F.9(9)TEST/2025, the following applies.', 'supersede'],
    ['In partial modification of O.M.No.9(9)TEST/2025 dated 01.03.2025, a plan is needed.', 'modify'],
    ['Corrigendum to O.M. No. F.9(9)TEST/2025: read giraffe for zebra.', 'correct'],
    ['Refer to O.Ms. No. F.9(9)TEST/2025 and No. F.9(8)TEST/2025. The aforesaid O.Ms stand withdrawn.', 'withdraw'],
  ])('finds the change and its target: %s', (text, kind) => {
    const found = findRevisions(text);

    expect(found[0]?.kind).toBe(kind);
    expect(found.flatMap((r) => r.cited.map((c) => c.key))).toContain('9(9)test/2025');
  });

  it('reports words of change that name no number', () => {
    const [found] = findRevisions('These instructions supersede all previous instructions on the subject.');

    expect(found?.kind).toBe('supersede');
    expect(found?.cited).toEqual([]);
  });

  it.each(['The withdrawal of funds needs approval.', 'Read with O.M. No. F.9(9)TEST/2025.'])(
    'claims no change for: %s',
    (text) => expect(findRevisions(text)).toEqual([]),
  );

  const old = doc({ circular_id: 'old' });
  const changer = (body_text: string, extra: Partial<InternalCircular> = {}) =>
    doc({ circular_id: 'new', om_reference: 'No.F.9(10)TEST/2026', issue_date: '2026-01-01', body_text, ...extra });

  it('links a later upload to the one it names', () => {
    const changes = changesTo([old, changer('O.M. No. F.9(9)TEST/2025 dated 01.03.2025 is hereby withdrawn.')]);

    expect(changes.get('old')?.[0]).toMatchObject({ by: 'No.F.9(10)TEST/2026', kind: 'withdraw', stated: false });
  });

  it('does not link a different memorandum on the same file, or an earlier one', () => {
    const otherDate = changer('O.M. No. F.9(9)TEST/2025 dated 05.05.2025 is hereby withdrawn.');
    const earlier = changer('O.M. No. F.9(9)TEST/2025 is hereby withdrawn.', { issue_date: '2024-01-01' });
    const otherNumber = changer('O.M. No. F.9(99)TEST/2025 is hereby withdrawn.');

    for (const other of [otherDate, earlier, otherNumber]) {
      expect(changesTo([old, other]).get('old')).toBeUndefined();
    }
  });

  it('warns in the brief beside the changed memorandum, even when the changer did not match', () => {
    const result = run([old, changer('O.M. No. F.9(9)TEST/2025 is hereby withdrawn.')]);
    const gate = result.compliance.gates.find((g) => g.gateId === 'INTERNAL-OM-old');

    expect(gate?.finding).toContain('No.F.9(10)TEST/2026 cites it near words of withdrawal');
    expect(passagesOf(result)).toContain('CHECK: No.F.9(10)TEST/2026 cites it near words of withdrawal');
    expect(passagesOf(result)).toContain('is hereby withdrawn');
  });

  it('keeps another company’s memorandum out of the warning', () => {
    const tied = changer('O.M. No. F.9(9)TEST/2025 is hereby withdrawn.', { applicable_soes: ['nha'] });

    expect(passagesOf(run([old, tied]))).not.toContain('F.9(10)TEST/2026');
  });

  it('shows what a memorandum itself says it changes', () => {
    const own = doc({ body_text: 'A sovereign guarantee needs a plan. All previous instructions are superseded.' });

    expect(passagesOf(run([own]))).toContain('This document has words such as amended, withdrawn or cancelled');
  });
});

describe('citing by paragraph', () => {
  const memo = `${HEAD} A zebra plan is needed. 2. A giraffe levy applies. 3. Deposits are limited as follows: (a) The bank is rated. (b) Not more than half is kept with one bank; (c) An otter report is filed. 4. This issues with approval.`;
  const cite = (word: string) => findPassages(memo, [word]).paragraphs[0];

  it.each([
    ['zebra plan', '1'],
    ['giraffe', '2'],
    ['half', '3(b)'],
    ['otter', '3(c)'],
  ])('cites %s as paragraph %s', (word, number) => expect(cite(word)).toBe(number));

  it('gives no number when the numbering repeats', () => {
    const enclosed = `${memo} Further matters. 2. A second giraffe paragraph.`;

    expect(findPassages(enclosed, ['otter']).paragraphs).toEqual([undefined]);
  });

  it('gives no number for a numbered list inside the first paragraph', () => {
    const list = 'The undersigned is directed to state the rules: 1. An otter rule. 2. A zebra rule.';

    expect(findPassages(list, ['zebra']).paragraphs).toEqual([undefined]);
  });

  it('puts it in the brief, and says to check it', () => {
    const body = passagesOf(run([doc({ body_text: `${HEAD} Text. 2. A sovereign guarantee needs a plan.` })]));

    expect(body).toContain('- Words in para 2: “');
    expect(body).toContain('check them against the original');
  });

  it('says section for an uploaded law', () => {
    const law = doc({ document_type: 'law', body_text: '1. Title. This Act. 2. Guarantee. A sovereign guarantee needs a plan.' });

    expect(passagesOf(run([law]))).toContain('- Words in section 2: “');
  });
});

describe('layouts seen in published memoranda', () => {
  it('ends a capitals subject where ordinary prose starts', () => {
    const text = 'Finance Division OFFICE MEMORANDUM SUBJECT: SURRENDER OF ZEBRAS BY 30TH APRIL, 2025. The Zoo Committee has directed it.';

    expect(parseOmHeader(text).subject).toBe('SURRENDER OF ZEBRAS BY 30TH APRIL, 2025');
  });

  it('does not count the memorandum’s own number among those it withdraws', () => {
    const changer = doc({
      circular_id: 'new',
      om_reference: 'No.F.9(10)TEST/2026',
      issue_date: '2026-01-01',
      body_text:
        'No.F.9(10)TEST/2026 SUBJECT: ZEBRAS The undersigned is directed to refer to O.M. No. F.9(9)TEST/2025 and to state that it is hereby withdrawn.',
    });
    const sameFile = doc({ circular_id: 'same', om_reference: 'F.9(10)TEST/2026', issue_date: '2025-12-01' });

    expect(changesTo([changer, sameFile]).get('same')).toBeUndefined();
  });

  it('takes a second date given for the same number', () => {
    const [found] = findRevisions('O.Ms. No. F.9(9)TEST/2025 dated 01.03.2025 and dated 19-06-2025 are hereby withdrawn.');

    expect(found?.cited.map((c) => c.date)).toEqual(['2025-03-01', '2025-06-19']);
  });

  it('reads the heading of a corrigendum', () => {
    expect(findRevisions('CORRIGENDUM In the O.M. No. F.9(9)TEST/2025, read giraffe.')[0]?.kind).toBe('correct');
  });

  it.each(['Copy forwarded to:', 'Distribution:', 'Copy to:', 'Copy for information to'])(
    'keeps paragraph numbers when a numbered list follows %j',
    (heading) => {
      const text = `The undersigned is directed to state. 2. A giraffe levy applies. 3. This issues with approval. ${heading} 1. Auditor. 2. Controller. 3. Chairman of the otter board.`;

      expect(findPassages(text, ['giraffe']).paragraphs).toEqual(['2']);
      expect(findPassages(text, ['otter']).paragraphs).toEqual([undefined]);
    },
  );
});

describe('paragraph numbers that would mislead', () => {
  const opening = 'The undersigned is directed to state.';

  it('does not read a cross-reference as a sub-paragraph', () => {
    const text = `${opening} 2. A giraffe under clause (b) pays a levy.`;

    expect(findPassages(text, ['levy']).paragraphs).toEqual(['2']);
  });

  it('does not read a roman numeral as the letter i', () => {
    const text = `${opening} 2. Conditions: (i) A giraffe levy applies.`;

    expect(findPassages(text, ['levy']).paragraphs).toEqual(['2']);
  });

  it('numbers nothing after the signature', () => {
    const text = `${opening} 2. This issues with approval. (A. Zebra Khan) Section Officer (ZZ) An otter table follows.`;

    expect(findPassages(text, ['otter']).paragraphs).toEqual([undefined]);
  });
});

describe('the committee on whether the SOEs Act applies', () => {
  const referral = 'F. No. 2(16)CF-IV/2024/56';

  it('is in the rulebook with its source', () => {
    const clause = base.statutory_corpus.find((c) => c.clause_id === 'FD-SOE-COMMITTEE-2024');

    expect(clause).toMatchObject({ effective_date: '2024-02-12', source_doc_id: 'FD-SOE-COMMITTEE-2024', source_page: 1 });
    expect(clause?.text).toContain('may refer questions/queries relating to applicability of SOEs Act, 2023');
  });

  it('is pointed to once when it is not established that the Act applies', () => {
    const actions = run([], { soeId: 'pso' }).compliance.requiredActions.filter((a) => a.includes(referral));

    expect(actions).toHaveLength(1);
    expect(actions[0]).toContain('has not been checked');
  });

  it('is not raised for a company of the Sovereign Wealth Fund, whose position is settled', () => {
    const exempt = base.soes_master.find((s) => s.in_pswf_schedule_i === true);

    expect(exempt).toBeDefined();
    expect(run([], { soeId: exempt!.soe_id }).compliance.requiredActions.join(' ')).not.toContain(referral);
  });
});

describe('the warning follows the memorandum', () => {
  const old = doc({ circular_id: 'old' });
  const changer = doc({
    circular_id: 'new',
    om_reference: 'No.F.9(10)TEST/2026',
    issue_date: '2026-01-01',
    body_text: 'O.M. No. F.9(9)TEST/2025 is hereby withdrawn.',
  });

  it('into the citations and the action to take', () => {
    const result = run([old, changer]);

    expect(result.brief.citations.join('\n')).toContain('CHECK: No.F.9(10)TEST/2026 cites it near words of withdrawal');
    expect(result.compliance.requiredActions.join(' ')).toContain('First check whether No.F.9(9)TEST/2025 is still in force');
  });

  it('from another company’s document, without naming it', () => {
    const result = run([old, { ...changer, applicable_soes: ['nha'] }]);
    const text = JSON.stringify([result.brief, result.compliance, result.legalHits]);

    expect(text).toContain('a document not shown here cites it near words of withdrawal');
    expect(text).not.toContain('F.9(10)TEST/2026');
  });

  it('keeps a change it cannot pin in sight, and says the check is partial', () => {
    const vague = doc({ circular_id: 'vague', om_reference: 'No.F.1(1)TEST/2026', body_text: 'The earlier orders stand cancelled.' });
    const body = passagesOf(run([vague]));

    expect(body).toContain('The earlier orders stand cancelled.');
    expect(body).toContain('No warning does not mean a document is still in force.');
  });
});
