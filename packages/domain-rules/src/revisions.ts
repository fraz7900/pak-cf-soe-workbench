/**
 * Flags uploads that cite a memorandum near words of withdrawal or change.
 *
 * It does not decide what a sentence does to what. That takes reading it, so the
 * warning states only what is certain (this number is cited near these words) and
 * quotes them. Only the officer's own "Supersedes" entry is stated as a fact.
 */
import type { InternalCircular } from './schema.js';
import { DATE_TEXT, FILE_NUMBER, parseDate } from './omHeader.js';
import { concernsEntity } from './documents.js';
import { sentencesOf, type Span } from './sentences.js';

export type RevisionKind = 'withdraw' | 'suspend' | 'supersede' | 'modify' | 'correct';

export interface Citation {
  readonly key: string;
  /** ISO date the memorandum is cited with; '' when one is given that cannot be read. */
  readonly date: string | null;
}

export interface Revision {
  readonly kind: RevisionKind;
  readonly sentence: string;
  /** Memoranda cited in the sentence, or in the one it points back to. */
  readonly cited: readonly Citation[];
}

export interface Change {
  /** Id and reference of the upload that gives rise to the warning. */
  readonly byId: string;
  readonly by: string;
  readonly kind: RevisionKind;
  /** True only when the officer entered it under "Supersedes" and one upload fits. */
  readonly stated: boolean;
  /** The other upload's own words, quoted. */
  readonly sentence: string | null;
  /** The tool's remark about an entry, never presented as the document's words. */
  readonly note: string | null;
}

export const CHANGE_NOUN: Readonly<Record<RevisionKind, string>> = {
  withdraw: 'withdrawal',
  suspend: 'suspension',
  supersede: 'supersession',
  modify: 'modification',
  correct: 'correction',
};

export const CHANGE_CHECK_LIMIT =
  'A warning here means another upload cites the number (with a matching date, where one can be read) near words such as withdrawn, superseded or amended, or names it under “Supersedes”: read what it says. No warning does not mean a document is still in force.';

/** Words that are about money, not about a document, when these follow. */
const OF_MONEY = String.raw`(?!(?:\s+(?:their|its|any|such|the|of))*\s+(?:deposits?|funds?|money|amounts?|cash|balances?|investments?)\b)`;
const WORDS: readonly (readonly [RevisionKind, RegExp])[] = [
  [
    'withdraw',
    new RegExp(
      String.raw`\b(?:withdrawn|withdraw(?:s|ing)?${OF_MONEY}|withdrawal of${OF_MONEY}|cancell?ed|cancel(?:s|ling)?|cancellation of|rescind(?:s|ed|ing)?|revoke[sd]?|revocation of|repeal(?:s|ed)?|cease[sd]? to (?:have effect|be in force|apply)|no longer (?:in force|applicable|valid))\b`,
      'i',
    ),
  ],
  ['suspend', /\b(?:abeyance|suspended|suspends)\b/i],
  ['supersede', /\bsuper[sc](?:ed(?:e|es|ed|ing)|ession)\b/i],
  [
    'modify',
    /\b(?:modification|modified|modifies|amended|amends|amendments?|substituted|(?:is|are|stands?|be|been|hereby)\s+(?:hereby\s+)?(?:revised|replaced|deleted|omitted))\b/i,
  ],
  ['correct', /\bcorrigendum\b/i],
];

/** Words that make a number after them a citation, not the heading of this document. */
const CITING = /(?:\b(?:O\.\s?M\.?s?|vide|letter|refer(?:s|red)? to|of|in|under|to)|Memorandum)\s*$/;
const NUMBER_PREFIX = /(?:F\.?\s?)?(?:No\.?\s?)?(?:F\.?\s?)?$/i;
/** "dated", "dt:", "of", "issued on": a date shortly after a number is its date. */
const DATE_LEAD = String.raw`\s*,?\s*(?:(?:dated|dt|of|issued|on|the)\b\s?[.:]?\s*){0,3}`;
/** "No. X regarding the allowance, dated D": the date may follow the subject. */
const LATER_DATE = String.raw`^(?:(?!withdr|supersed|cancel|amend|modif|even number)[^0-9]){0,150}?\b(?:dated|dt)\b\s?[.:]?\s*(?:the\s+)?`;
const HEADING_LENGTH = 250;
const MAX_SENTENCE = 400;

export function changeLabel(change: Change): string {
  if (change.stated) return `SUPERSEDED by ${change.by}`;
  // A note, even an emptied one, marks a warning that comes from a “Supersedes” entry.
  return change.note === null
    ? `CHECK: ${change.by} cites it near words of ${CHANGE_NOUN[change.kind]}`
    : `CHECK: ${change.by} names this number under “Supersedes”`;
}

/** The part of a reference that identifies it, however it was typed. */
export function referenceKey(reference: string): string {
  const joined = reference.replace(/\/\s+/g, '/');
  const number = new RegExp(FILE_NUMBER).exec(joined)?.[0] ?? joined;
  // "4(1)/REG.6", "4(1)-Reg.6" and "4(1) REG.6" are one number.
  return number.replace(/\s+/g, '').replace(/\)[.\-/]+/, ')').replace(/[.\-/]+$/, '').toLowerCase();
}

interface Found {
  readonly at: number;
  readonly citations: readonly Citation[];
}

/** Each number in the text with the dates given for it. */
function citationsIn(text: string): readonly Found[] {
  // Several memoranda of one number are often cited together: "dated X, Y and Z".
  const list = String.raw`(?:${DATE_TEXT})(?:\s*(?:,|and|&)\s*(?:dated\s+)?(?:${DATE_TEXT}))*`;
  const pattern = new RegExp(String.raw`(${FILE_NUMBER})(?:(${DATE_LEAD})(${list})?)?`, 'gi');
  return [...text.matchAll(pattern)].map((m) => {
    const key = referenceKey(m[1]!);
    const rest = text.slice(m.index + m[0].length);
    const written = m[3] ?? new RegExp(`${LATER_DATE}(${DATE_TEXT})`, 'i').exec(rest)?.[1] ?? '';
    const dates = [...written.matchAll(new RegExp(DATE_TEXT, 'gi'))].flatMap((d) => parseDate(d[0]) ?? []);
    // A date that cannot be read leaves the number to speak for itself.
    const citations = (dates.length > 0 ? dates : [null]).map((date) => ({ key, date }));
    return { at: m.index, citations };
  });
}

/** Where this document prints its own number at the head; that is not a citation. */
function headingNumberAt(text: string, ownKey: string): number | undefined {
  return citationsIn(text.slice(0, HEADING_LENGTH)).find(
    (f) =>
      f.citations[0]!.key === ownKey && !CITING.test(text.slice(0, f.at).replace(NUMBER_PREFIX, '').trimEnd()),
  )?.at;
}

/** "of even number dated X": the number just cited or, when none is, this document's own. */
function evenNumber(sentence: string, ownKey: string): readonly Citation[] {
  const match = new RegExp(String.raw`\bof even number\b${DATE_LEAD}(${DATE_TEXT})`, 'i').exec(sentence);
  const date = match ? parseDate(match[1]!) : null;
  if (!match || !date) return [];
  const before = citationsIn(sentence.slice(0, match.index)).flatMap((f) => f.citations);
  const key = before[before.length - 1]?.key ?? ownKey;
  return key ? [{ key, date }] : [];
}

function shorten(sentence: string, at: number): string {
  if (sentence.length <= MAX_SENTENCE) return sentence;
  const from = Math.max(0, at - MAX_SENTENCE / 2);
  return `${from > 0 ? '…' : ''}${sentence.slice(from, from + MAX_SENTENCE)}…`;
}

/** `ownReference` lets the number at the head, and "of even number", be read as the document's own. */
export function findRevisions(body: string, ownReference = ''): readonly Revision[] {
  const text = body.replace(/\s+/g, ' ').trim();
  const ownKey = ownReference ? referenceKey(ownReference) : '';
  const heading = ownKey ? headingNumberAt(text, ownKey) : undefined;
  // The head has no full stop, so it is cut off from the first sentence of the memorandum.
  const opening = Math.max(0, text.search(/\bThe undersigned is directed\b|\bI am directed\b/i));
  const spans: readonly Span[] = [
    ...sentencesOf(text.slice(0, opening)),
    ...sentencesOf(text.slice(opening)).map((s) => ({ start: s.start + opening, end: s.end + opening })),
  ].filter((s) => s.end > s.start);
  const citedIn = (span: Span) =>
    citationsIn(text.slice(span.start, span.end))
      .filter((f) => span.start + f.at !== heading)
      .flatMap((f) => f.citations);

  return spans.flatMap((span, i) => {
    const sentence = text.slice(span.start, span.end).trim();
    const found = WORDS.map(([kind, pattern]) => ({ kind, at: pattern.exec(sentence)?.index })).find(
      (w) => w.at !== undefined,
    );
    if (!found) return [];
    const named = [...citedIn(span), ...evenNumber(sentence, ownKey)];
    // With no number of its own, the sentence is about something near it: the one before.
    const pointed = named.length === 0 && i > 0 ? citedIn(spans[i - 1]!) : named;
    return [{ kind: found.kind, sentence: shorten(sentence, found.at!), cited: pointed }];
  });
}

/** Whether `doc` carries the cited number; a file holds many, so a date must agree when given. */
function isCited(doc: InternalCircular, cited: Citation): boolean {
  const key = referenceKey(doc.om_reference);
  const rest = key.startsWith(`${cited.key}-`) ? key.slice(cited.key.length + 1) : '';
  const year = /\d{4}$/.exec(cited.key)?.[0];
  // "2026-27" is a financial year; "-403" after a number is a serial.
  const range = year !== undefined && rest === String((Number(year) + 1) % 100).padStart(2, '0');
  const serial = /^\d{1,4}$/.test(rest) && !range;
  return (key === cited.key || serial) && (cited.date === null || cited.date === doc.issue_date);
}

/** The officer's "Supersedes" entry, without the date that may follow the number. */
function typedCitations(entry: string): readonly Citation[] {
  const found = citationsIn(entry).flatMap((f) => f.citations);
  if (found.length > 0) return found;
  const date = new RegExp(DATE_TEXT, 'i').exec(entry)?.[0];
  const number = entry.replace(new RegExp(String.raw`${DATE_LEAD}(?:${DATE_TEXT}).*$`, 'i'), '');
  return [{ key: referenceKey(number), date: date ? parseDate(date) : null }];
}

type Pinned = readonly [string, Change];

/** Why an entry that names this number is not taken as a fact. */
function doubtAbout(target: InternalCircular, by: InternalCircular, exact: number): string {
  if (exact > 1) return 'It fits more than one upload.';
  return target.issue_date > by.issue_date
    ? 'This upload is dated after the document that names it.'
    : 'The date does not match.';
}

/** A fact only when exactly one earlier upload fits; otherwise the officer is asked to check. */
function typedChanges(by: InternalCircular, docs: readonly InternalCircular[]): readonly Pinned[] {
  const entry = by.supersedes_ref;
  if (!entry) return [];
  const cited = typedCitations(entry);
  const others = docs.filter((d) => d !== by);
  const exact = others.filter((d) => d.issue_date <= by.issue_date && cited.some((c) => isCited(d, c)));
  const loose = others.filter((d) => cited.some((c) => isCited(d, { ...c, date: null })));
  const fits = exact.length > 0 ? exact : loose;
  const sure = exact.length === 1;
  return fits.map((d) => [
    d.circular_id,
    {
      byId: by.circular_id,
      by: by.om_reference,
      kind: 'supersede',
      stated: sure,
      sentence: null,
      note: sure ? null : `“Supersedes” was entered as ${entry}. ${doubtAbout(d, by, exact.length)}`,
    },
  ]);
}

/** True when no saved upload is exactly what the officer named under "Supersedes". */
export function supersedesNothing(doc: InternalCircular, docs: readonly InternalCircular[]): boolean {
  const fits = typedChanges(doc, docs);
  // Several exact fits are flagged on each; a number-only fit is still not the document named.
  return Boolean(doc.supersedes_ref) && !fits.some(([, c]) => c.stated || c.note?.endsWith('more than one upload.'));
}

function readChanges(by: InternalCircular, docs: readonly InternalCircular[]): readonly Pinned[] {
  const earlier = docs.filter((d) => d !== by && d.issue_date <= by.issue_date);
  return findRevisions(by.body_text, by.om_reference).flatMap((revision) =>
    earlier
      .filter((d) => revision.cited.some((cited) => isCited(d, cited)))
      .map((d): Pinned => [
        d.circular_id,
        {
          byId: by.circular_id,
          by: by.om_reference,
          kind: revision.kind,
          stated: false,
          sentence: revision.sentence,
          note: null,
        },
      ]),
  );
}

const NOT_SHOWN = 'a document not shown here';

/** Who is reading: a company's brief, or (soeId undefined) something not tied to any company. */
export interface Reader {
  readonly soeId: string | undefined;
}

/** A document tied to another company still warns, but is neither named nor quoted. */
function redacted(changes: readonly Pinned[], by: InternalCircular, reader: Reader | undefined): readonly Pinned[] {
  if (!reader || concernsEntity(by, reader.soeId)) return changes;
  return changes.map(([id, change]) => [
    id,
    { ...change, by: NOT_SHOWN, sentence: null, note: change.note === null ? null : '' },
  ]);
}

/** For each document: the warnings other uploads give rise to. */
export function changesTo(
  docs: readonly InternalCircular[],
  reader?: Reader,
): ReadonlyMap<string, readonly Change[]> {
  const found = docs.flatMap((by) => redacted([...typedChanges(by, docs), ...readChanges(by, docs)], by, reader));
  return found.reduce((map, [id, change]) => {
    const earlier = map.get(id) ?? [];
    const repeat = earlier.some((c) => c.byId === change.byId && c.kind === change.kind);
    return repeat ? map : new Map(map).set(id, [...earlier, change]);
  }, new Map<string, readonly Change[]>());
}
