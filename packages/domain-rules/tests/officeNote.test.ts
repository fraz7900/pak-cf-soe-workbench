import { describe, expect, it } from 'vitest';
import {
  attachmentNote,
  classificationMarking,
  noteText,
  numberNote,
  officeNote,
  summaryOutline,
  type AnalystResult,
  type ComplianceGateStatus,
  type NoteBlock,
} from '../src/index.js';

const gate = (status: ComplianceGateStatus, finding: string) => ({
  gateId: `G-${status}`,
  statute: 'Zebra Act 2025',
  sectionRef: 's.1',
  status,
  title: 'Zebra rule',
  finding,
  requiredAction: null,
  sourceLayer: 'public_statute' as const,
  sensitivity: 'Public' as const,
  clauseIds: [],
  missingInputs: [],
});

function result(patch: Partial<AnalystResult> = {}): AnalystResult {
  return {
    missionType: 'ecc_summary',
    verdict: 'NOT_DETERMINED',
    compliance: {
      gates: [gate('NOT_CHECKED', 'No stock figure.'), gate('FAIL', 'Over the cap.')],
      requiredActions: ['Obtain the stock figure.'],
    },
    brief: {
      title: 'Zebra brief',
      date: '2000-01-01',
      subject: 'Views — Zebra Company (ZC) (FY2025)',
      executiveSummary: '**NOT_DETERMINED** for Zebra Company.',
      sections: [
        { heading: '0. Data Scope & Limitations', body: '- Balances are dated 30 June.' },
        { heading: '2. Financial Diagnostics & Risk Indicators', body: '**Not checked:**\n- DSCR: no debt service.' },
        { heading: 'Passages from Uploaded Documents', body: '**Internal OM: X**\n- “quoted words”' },
      ],
      tables: [{ title: 'Ratios', headers: ['Metric', 'Value'], rows: [['Current Ratio', '0.50x']] }],
      citations: ['[source document] Financial statement: ZC report p.3', '[public_statute] Zebra Act'],
    },
    ...patch,
  } as unknown as AnalystResult;
}

const caseDetails = { soeId: 'zc', reference: 'F.1', facts: 'First fact.\nSecond fact.', question: 'May it?', amountPkrB: 12.5 };
const input = { notes: '', citations: [] as string[], caseDetails };
const text = (blocks: readonly NoteBlock[], firstPara = 1, numbered = true) => noteText(blocks, { firstPara, numbered });
const between = (all: string, from: string, to: string) => all.slice(all.indexOf(from), all.indexOf(to));

describe('the e-Office note', () => {
  const full = text(officeNote(result(), input));

  it('follows the order the Secretariat Instructions set for a note', () => {
    const order = [
      'Facts of the case',
      'Procedure',
      'Rules and regulations',
      'Other facts and figures',
      'Points for decision',
      'Suggested course of action',
    ].map((heading) => full.split('\n').indexOf(heading));

    expect(order.every((at) => at >= 0)).toBe(true);
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });

  it('numbers paragraphs continuously from the number the officer gives', () => {
    const numbers = [...text(officeNote(result(), input), 7).matchAll(/^(\d+)\. /gm)].map((m) => Number(m[1]));

    expect(numbers[0]).toBe(7);
    expect(numbers).toEqual(numbers.map((_, i) => 7 + i));
  });

  it('can leave numbering to e-Office', () => {
    expect(text(officeNote(result(), input), 1, false)).not.toMatch(/^\s*(\d+\.|\([ivx]+\)) /m);
  });

  it('has no markdown, letterhead or verdict code', () => {
    expect(full).not.toMatch(/\*\*|^#|\|---|GOVERNMENT OF PAKISTAN|NOT_DETERMINED/m);
  });

  it('keeps what was not checked, and says in words that no view can be formed', () => {
    expect(full).toContain('Not checked: Zebra Act 2025, s.1: No stock figure.');
    expect(full).toContain('Not satisfied: Zebra Act 2025, s.1: Over the cap.');
    expect(full).toContain('DSCR: no debt service.');
    expect(full).toContain('Balances are dated 30 June.');
    expect(full).toContain('no view can be formed');
  });

  it('carries the officer’s case, the sources and the figures', () => {
    expect(full).toContain('First fact.');
    expect(full).toContain('Second fact.');
    expect(full).toContain('PKR 12.5 billion');
    expect(between(full, 'Points for decision', 'Suggested course')).toContain('May it?');
    expect(full).toContain('Metric: Current Ratio; Value: 0.50x');
    expect(full).toContain('Financial statement: ZC report p.3');
    expect(full).toContain('Pp. ____/C');
    expect(full).toContain('para ____/N');
  });

  it('leaves marked blanks rather than inventing facts, procedure or a question', () => {
    const blank = text(officeNote(result(), { notes: '', citations: [] }));

    expect(blank).toContain('[Facts of the case: to be entered by the officer]');
    expect(blank).toContain('[Procedure to be followed: to be entered by the officer]');
    expect(blank).toContain('[Point for decision: to be entered by the officer]');
  });

  it('puts the officer’s own draft before the checks', () => {
    const action = text(officeNote(result(), { ...input, notes: 'I propose to wait.' })).split('Suggested course of action')[1]!;

    expect(action.indexOf('I propose to wait.')).toBeLessThan(action.indexOf('Obtain the stock figure.'));
  });

  it('states a verdict against the proposal', () => {
    expect(text(officeNote(result({ verdict: 'NOT_SUPPORTED' }), input))).toContain('not supported');
  });
});

describe('the plain attachment', () => {
  it('is marked a draft, dated as given, with no official heading', () => {
    const out = text(attachmentNote(result(), input, '2026-12-24'), 1, false);

    expect(out.startsWith('DRAFT — NOT ISSUED')).toBe(true);
    expect(out).toContain('2026-12-24');
    expect(out).not.toMatch(/GOVERNMENT OF PAKISTAN|\*\*|2000-01-01/);
    expect(out).toContain('Balances are dated 30 June.');
  });
});

describe('the blank Cabinet summary outline', () => {
  const out = text(summaryOutline());

  it('holds no company data and points to the paragraph that carries the proposal', () => {
    expect(out).not.toContain('Zebra');
    const proposal = /^(\d+)\. Proposal/m.exec(out)![1];
    expect(out).toContain(`contained in para ${proposal} above`);
  });

  it('cites consultation and keeps the pattern’s security marking', () => {
    expect(out).toContain('rules 8 and 18(4) of the Rules of Business, 1973');
    expect(out.startsWith('SECRET')).toBe(true);
  });
});

describe('numbering', () => {
  it('restarts sub-items under each paragraph', () => {
    const blocks: NoteBlock[] = [
      { kind: 'para', text: 'a' },
      { kind: 'item', text: 'b' },
      { kind: 'item', text: 'c' },
      { kind: 'para', text: 'd' },
      { kind: 'item', text: 'e' },
    ];

    expect(numberNote(blocks, { firstPara: 3, numbered: true }).map((b) => b.label)).toEqual(['3.', '(i)', '(ii)', '4.', '(i)']);
  });
});

describe('classification markings in a text', () => {
  it.each([
    ['SECRET\nNo. 1', 'SECRET'],
    ['TOP SECRET', 'TOP SECRET'],
    ['CONFIDENTIAL: for the Secretary', 'CONFIDENTIAL'],
  ])('finds the marking in %j', (body, marking) => expect(classificationMarking(body)).toBe(marking));

  it('ignores the words in running text', () => {
    expect(classificationMarking('The Secretary keeps confidential papers. SECRETARIAT.')).toBeNull();
  });
});

describe('caveats the note must not lose', () => {
  it('does not soften a refusal that one firm rule settles', () => {
    const both = result({
      verdict: 'NOT_SUPPORTED',
      compliance: {
        gates: [gate('FAIL', 'Firm rule.'), { ...gate('FAIL', 'Open rule.'), missingInputs: ['whether it applies'] }],
        requiredActions: [],
      },
    } as unknown as Partial<AnalystResult>);

    expect(/the indication is: .*/.exec(text(officeNote(both, input)))![0]).toBe('the indication is: not supported.');
  });

  it('says typed facts are neither verified nor analysed', () => {
    const out = text(officeNote(result(), input));

    expect(out).toContain('not verified by this tool');
    expect(out).toContain('The facts and question are not analysed');
    expect(text(officeNote(result(), { notes: '', citations: [] }))).not.toContain('not verified by this tool');
  });

  it.each([
    ['ESCALATE_SPECIAL_MAJORITY', 'ESCALATE_SPECIAL_MAJORITY'],
    ['NOT_SUPPORTED', 'FAIL'],
  ] as const)('calls a %s indication provisional when the rule may not apply', (verdict, status) => {
    const open = (missingInputs: readonly string[]) =>
      result({
        verdict,
        compliance: { gates: [{ ...gate(status, 'Rule.'), missingInputs }], requiredActions: [] },
      } as unknown as Partial<AnalystResult>);
    const indication = (r: AnalystResult) => /the indication is: .*/.exec(text(officeNote(r, input)))![0];

    expect(indication(open(['whether the Act applies']))).toContain('provisional');
    expect(indication(open([]))).not.toContain('provisional');
  });
});
