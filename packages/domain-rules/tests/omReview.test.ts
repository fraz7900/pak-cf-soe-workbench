/** Cases two reviewers showed to give a wrong or missing answer. Every text is invented. */
import { describe, expect, it } from 'vitest';
import {
  changeLabel,
  changesTo,
  findPassages,
  findRevisions,
  parseOmHeader,
  supersedesNothing,
  type InternalCircular,
} from '../src/index.js';

function doc(overrides: Partial<InternalCircular>): InternalCircular {
  return {
    circular_id: 'old',
    om_reference: 'No.F.9(9)TEST/2025',
    title: 'Invented memo',
    issue_date: '2025-03-01',
    issuing_wing: 'Test',
    applicable_desks: ['CF-I'],
    applicable_soes: [],
    sensitivity: 'Internal',
    supersedes_ref: null,
    body_text: 'Zebra text.',
    source_filename: 'manual-entry',
    ocr_used: false,
    created_at: '2025-03-01T00:00:00Z',
    ...overrides,
  };
}
const later = (body_text: string, extra: Partial<InternalCircular> = {}) =>
  doc({ circular_id: 'new', om_reference: 'No.F.9(10)TEST/2026', issue_date: '2026-01-01', body_text, ...extra });
const linked = (body: string, ...others: InternalCircular[]) =>
  [...changesTo([doc({}), later(body), ...others]).keys()];

const OPENING = 'The undersigned is directed to state.';
const cited = (text: string, word = 'otter') => findPassages(text, [word]).paragraphs[0];

describe('a paragraph number is given only when the numbering is clean', () => {
  it.each([
    ['a paragraph opening with a figure', `${OPENING} 2. A giraffe applies. 3. 50% of zebra funds are held. 4. An otter report.`, '4'],
    ['a paragraph opening in lower case', `${OPENING} 2. A giraffe applies. 3. e-Zebra filing applies. An otter report.`, '3'],
    ['a sentence ending in the current number', `${OPENING} 2. A giraffe applies in Quarter 2. An otter report.`, '2'],
  ])('reads %s', (_name, text, number) => expect(cited(text)).toBe(number));

  it.each([
    ['an inserted section 3A', `${OPENING} 2. A giraffe rule. 3. A zebra rule. 3A. An otter rule.`],
    ['an amendment footnote', `${OPENING} 2. A giraffe rule. 3. A zebra rule. 1[4. A walrus rule.] 5. An otter rule.`],
    ['a bracket instead of a stop', `${OPENING} 2. A giraffe rule. 3) An otter rule.`],
    ['a missed number', `${OPENING} 2. A giraffe rule. An otter rule. 4. A walrus rule.`],
    ['an annexure', `${OPENING} 2. A giraffe rule. ANNEXURE I Otter rates.`],
    ['a hyphenated section', `${OPENING} 2. A giraffe rule. 3. A zebra rule. 3-A. An otter rule.`],
    ['a number that lost its stop', `${OPENING} 2. A giraffe rule. 3 An otter rule.`],
    ['a short signature title', `${OPENING} 2. A giraffe rule. (Ali Zebra) DS (Regulation) Otter rates.`],
    ['a schedule', `${OPENING} 2. A giraffe rule. SCHEDULE Otter rates.`],
    ['a signature of another post', `${OPENING} 2. A giraffe rule. (Ali Zebra) Director (Budget) Otter rates.`],
  ])('gives none after %s', (_name, text) => expect(cited(text)).toBeUndefined());

  it('does not take "para No. 2." for a paragraph', () => {
    expect(cited('This refers to para No. 2. An otter report is filed.')).toBeUndefined();
  });

  it.each([
    ['b.', `${OPENING} 2. Limits: (a) the bank is rated; b. An otter report is filed.`],
    ['a capital', `${OPENING} 2. Limits: (a) the bank is rated; (B) An otter report is filed.`],
    ['a semicolon', `${OPENING} 2. Limits: (a) the bank is rated; and the otter report goes to all.`],
    ['commas', `${OPENING} 2. Limits: (a) the bank is rated, (b) half is kept, (c) an otter report is filed.`],
    ['no punctuation', `${OPENING} 2. Limits: (a) The bank is rated (b) An otter report is filed.`],
    ['an unbracketed letter', `${OPENING} 2. Limits: (a) The bank is rated; b) An otter report is filed.`],
  ])('gives no letter after %s', (_name, text) => expect(cited(text)).toBe('2'));
});

describe('a warning says only that the number is cited near words of change', () => {
  const X = 'O.M. No. F.9(9)TEST/2025';
  const labels = (body: string) => (changesTo([doc({}), later(body)]).get('old') ?? []).map(changeLabel);

  it.each([
    `${X} has not been withdrawn.`,
    `The request that ${X} be withdrawn has not been acceded to.`,
    `In terms of ${X}, the advance facility stands withdrawn.`,
    `In supersession of all previous instructions, the rates in ${X} shall continue to apply.`,
    `Power Division has recommended that ${X} be withdrawn.`,
  ])('never says what the sentence does to it: %s', (body) => {
    expect(labels(body)).toHaveLength(1);
    expect(labels(body)[0]).toMatch(/^CHECK: .* cites it near words of /);
  });

  it.each([
    `We hereby withdraw the ${X}.`,
    `This Office Memorandum supersedes ${X}.`,
    `This letter cancels ${X}.`,
    `The undersigned is directed to convey the withdrawal of ${X}.`,
    `On the request of the Ministry, ${X} is hereby withdrawn.`,
    `${X} is hereby withdrawn and shall not be applied to any case.`,
    `${X} is hereby cancelled.`,
    `${X} is hereby rescinded.`,
    `${X} is hereby revoked.`,
    `${X} shall stand repealed.`,
    `${X} is superceded.`,
    `${X} is held in abeyance.`,
    `${X} is, hereby, withdrawn.`,
    `${X} will cease to have effect.`,
    `Corrigendum In the ${X}, read giraffe.`,
    `Para 2 of ${X} shall be substituted as under.`,
    `Refer to ${X} on the subject. The same is hereby withdrawn.`,
    `No. F.9(9) TEST/ 2025 dt. 01.03.2025 is hereby withdrawn.`,
    `O.Ms. No. F.9(9)TEST/2025 dated 05.05.2024, 01.03.2025 and 19.06.2025 are withdrawn.`,
    `${X}, dated the 1st March, 2025 is withdrawn.`,
  ])('warns: %s', (body) => expect(labels(body)).toHaveLength(1));

  it.each([
    `${X}, dated the 1st July, 2025 is withdrawn.`,
    `${X} of 1st July, 2025 is withdrawn.`,
    `${X} dated: 1st July, 2025 is withdrawn.`,
    `${X} issued on 1st July, 2025 is withdrawn.`,
    `Enterprises may not withdraw deposits before maturity except as per the instructions in ${X}.`,
  ])('does not warn: %s', (body) => expect(labels(body)).toEqual([]));

  it('keeps the words quoted as written', () => {
    const [found] = findRevisions(`${X} is, hereby, withdrawn.`);

    expect(found?.sentence).toBe(`${X} is, hereby, withdrawn.`);
  });

  it('adds "of even number" to what else the sentence cites', () => {
    const sibling = doc({ om_reference: 'No.F.9(10)TEST/2026' });
    const other = doc({ circular_id: 'other', om_reference: 'No.F.2(2)OTHER/2024' });
    const changer = later(
      'In continuation of this Division O.M. of even number dated 1st March, 2025, O.M. No. F.2(2)OTHER/2024 is hereby withdrawn.',
    );

    expect([...changesTo([sibling, other, changer]).keys()].sort()).toEqual(['old', 'other']);
  });

  it.each(['No. F. 9(10)TEST/2026', 'No.F.9(10)TEST/2026'])(
    'does not count the number at its own head, printed as %j',
    (printed) => {
      const sibling = doc({ om_reference: 'F.9(10)TEST/2026' });
      const changer = later(`${printed} NOTIFICATION Zebra instructions are hereby withdrawn.`);

      expect(changesTo([sibling, changer]).get('old')).toBeUndefined();
    },
  );

  it('counts the same number when a sentence plainly cites it', () => {
    const twin = later('O.M. No.F.9(9)TEST/2025 is hereby withdrawn.', { om_reference: 'No.F.9(9)TEST/2025' });

    expect(changesTo([doc({}), twin]).get('old')).toHaveLength(1);
    expect(findRevisions(twin.body_text, twin.om_reference)[0]?.sentence).toBe(twin.body_text);
  });

  it('reads a year range as a year, not as a serial', () => {
    const ranged = doc({ om_reference: 'No.3(1) FO/2026-27', issue_date: '2025-01-01' });

    expect([...changesTo([ranged, later('O.M. No. 3(1) FO/2026 is withdrawn.')]).keys()]).toEqual([]);
  });

  it('does not call a memorandum superseded when the typed number fits several', () => {
    const second = doc({ circular_id: 'second', issue_date: '2025-07-01' });
    const after = doc({ circular_id: 'after', issue_date: '2026-06-01' });
    const changes = changesTo([doc({}), second, after, later('Text.', { supersedes_ref: 'No.F.9(9)TEST/2025' })]);

    expect(changes.get('after')).toBeUndefined();
    expect(changes.get('old')?.[0]?.stated).toBe(false);
    expect(changes.get('second')?.[0]?.stated).toBe(false);
  });

  it('asks for a check when the typed date is wrong, and says when nothing fits', () => {
    const off = later('Text.', { supersedes_ref: 'No.F.9(9)TEST/2025 dated 02.03.2025' });
    const none = later('Text.', { supersedes_ref: 'No. 4-1/2023' });

    expect(changesTo([doc({}), off]).get('old')?.map(changeLabel)).toEqual([
      'CHECK: No.F.9(10)TEST/2026 names this number under “Supersedes”',
    ]);
    expect(supersedesNothing(none, [doc({}), none])).toBe(true);
    expect(supersedesNothing(off, [doc({}), off])).toBe(true);
  });
});

describe('the head of a memorandum is not filled from what it cites', () => {
  it.each([
    'Finance Division No. F.1-5/2025-BR Refer to O.M. No. 4(1)REG/2025 on zebras.',
    'The Finance Division letter No. 4(1)REG/2025 refers to the meeting held at Islamabad, 5th March, 2025.',
    'Finance Division Office Memorandum No. 4(1)REG/2025 was discussed and a meeting was held in Islamabad, 5th March, 2025.',
    'Finance Division O.M No. 4(1)REG/2025 on zebras.',
    'Finance Division Reference: Power Division U.O. No. 4(1)REG/2025 Subject: Zebras.',
  ])('fills no number or date: %s', (text) => {
    expect(parseOmHeader(text).reference).toBeUndefined();
    expect(parseOmHeader(text).date).toBeUndefined();
  });

  it('reads a number written with F. alone', () => {
    const text = 'Finance Division F.3(1)ZZ/2026-27 The undersigned is directed to refer to O.M. No. 4(1)REG/2025.';

    expect(parseOmHeader(text).reference).toBe('F.3(1)ZZ/2026-27');
  });

  it.each([
    ['SUBJECT: SURRENDER OF SAVINGS BY 30th April, 2025. The Committee has directed it.', 'SURRENDER OF SAVINGS BY 30th April, 2025'],
    ['Subject: Role of The Finance Division in zebra matters. The undersigned is directed.', 'Role of The Finance Division in zebra matters'],
  ])('takes the whole subject: %s', (tail, subject) => {
    expect(parseOmHeader(`Finance Division OFFICE MEMORANDUM ${tail}`).subject).toBe(subject);
  });

  it('leaves blank a subject that runs into the memorandum', () => {
    const text = 'Finance Division OFFICE MEMORANDUM Subject: Austerity measures It has been decided that zebras are banned. 2.';

    expect(parseOmHeader(text).subject).toBeUndefined();
  });

  it('keeps a subject with a colon whole', () => {
    const text = 'Finance Division Subject: Amendment in Zebra Rules: Revision of Rates The undersigned is directed.';

    expect(parseOmHeader(text).subject).toBe('Amendment in Zebra Rules: Revision of Rates');
  });

  it('does not take the addressee for the issuer', () => {
    const text = 'State Bank of Pakistan To: The Secretary, Finance Division Subject: Zebras. The undersigned';

    expect(parseOmHeader(text).issuer).toBeUndefined();
  });

  it('does not name Finance as issuer of another ministry’s letter', () => {
    const text = 'Government of Pakistan Ministry of Energy (Power Division) To: The Secretary, Finance Division Subject: Zebras. The undersigned';

    expect(parseOmHeader(text).issuer).toBeUndefined();
  });
});

describe('wordings from the last review', () => {
  const X = 'O.M. No. F.9(9)TEST/2025';
  const labels = (body: string, target = doc({})) =>
    (changesTo([target, later(body)]).get('old') ?? []).map(changeLabel);

  it.each([
    'O.M. No. 4(1)REG.6/2025 is hereby withdrawn.',
    'O.M. No. 4(1)-Reg.6/2025 is hereby withdrawn.',
    'O.M. No. 4(1)- Reg.6/2025 is hereby withdrawn.',
  ])('takes one number however it is punctuated: %s', (body) => {
    expect(labels(body, doc({ om_reference: 'No.4(1)/REG.6/2025' }))).toHaveLength(1);
  });

  it.each([
    `It has been decided to cancel the ${X}.`,
    `It has been decided to withdraw para 3 of ${X}.`,
    `The President is pleased to withdraw, with immediate effect, ${X}.`,
    `It has been decided to withdraw all instructions issued in ${X}.`,
    `Withdrawing ${X}, the Division issues these.`,
    `Para 3 of ${X} is hereby replaced.`,
    `Refer to ${X}. The O.M. ibid is hereby withdrawn.`,
    `Refer to ${X}. The O.M. referred to above is hereby withdrawn.`,
    `Refer to ${X}. The said circular is hereby withdrawn.`,
    `Refer to ${X}. It is hereby withdrawn.`,
    `${X} dated 1st of March, 2025 is withdrawn.`,
    `${X} dated March 1, 2025 is withdrawn.`,
    `${X} dated 01.03.25 is withdrawn.`,
    `${X} dated 1-Mar-2025 is withdrawn.`,
    `${X} and O.M. of even number dated 5th April, 2025 are hereby withdrawn.`,
  ])('warns: %s', (body) => expect(labels(body)).toHaveLength(1));

  it('gives "of even number" to the number just cited, not to the changer', () => {
    const april = doc({ circular_id: 'april', issue_date: '2025-04-05' });
    const sibling = doc({ circular_id: 'sibling', om_reference: 'No.F.9(10)TEST/2026', issue_date: '2025-04-05' });
    const body = `${X} dated 1st March, 2025 and O.M. of even number dated 5th April, 2025 are hereby withdrawn.`;

    expect([...changesTo([doc({}), april, sibling, later(body)]).keys()].sort()).toEqual(['april', 'old']);
  });

  it.each([
    `${X} on the subject noted above dated 1st July, 2025 is hereby withdrawn.`,
    `${X} regarding zebra allowance, dated 1st July, 2025, is hereby withdrawn.`,
  ])('does not lose a date that follows the subject: %s', (body) => expect(labels(body)).toEqual([]));

  it('words a typed entry that does not match as what it is, and keeps saying so', () => {
    const june = doc({ issue_date: '2026-06-01' });
    const by = later('Text.', { supersedes_ref: 'F.9(9)TEST/2025' });
    const [change] = changesTo([june, by]).get('old') ?? [];

    expect(changeLabel(change!)).toBe('CHECK: No.F.9(10)TEST/2026 names this number under “Supersedes”');
    expect(change?.note).toContain('dated after the document that names it');
    expect(supersedesNothing(by, [june, by])).toBe(true);
  });

  it.each([
    'Please refer to your letter No. 1 dated 2nd May.',
    'Reference your U.O. No. 5.',
    'The Finance Division presents its compliments to all.',
    'Enclosed please find a copy.',
  ])('ends the subject before %j', (opening) => {
    expect(parseOmHeader(`Finance Division Subject: Zebra Funds ${opening}`).subject).toBe('Zebra Funds');
  });

  it('does not cut a subject at an abbreviation', () => {
    const text = 'Finance Division Subject: Grant of allowance to Addl. Secretaries of Zebra Corp. Limited The undersigned';

    expect(parseOmHeader(text).subject).toBe('Grant of allowance to Addl. Secretaries of Zebra Corp. Limited');
  });

  it.each(['To Secretary, Finance Division', 'To, The Additional Finance Secretary (CF), Finance Division'])(
    'does not take the addressee %j for the issuer',
    (to) => expect(parseOmHeader(`State Bank of Pakistan ${to} Subject: Zebras. The undersigned`).issuer).toBeUndefined(),
  );

  it.each(['(A. Zebra) Additional Finance Secretary', '(A. Zebra) Assistant Accounts Officer', 'Schedule-I Rates'])(
    'numbers nothing after %j',
    (end) => expect(cited(`${OPENING} 2. A giraffe rule. ${end} An otter table.`)).toBeUndefined(),
  );
});
