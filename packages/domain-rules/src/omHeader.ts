/** Reads the head of a Finance Division memorandum. What it cannot read it leaves out. */
import { sentencesOf } from './sentences.js';

export interface OmHeader {
  /** As written, e.g. "No. F. 3(1) FO/2026-27". */
  readonly reference?: string;
  /** ISO date of the memorandum itself. */
  readonly date?: string;
  readonly subject?: string;
  readonly issuer?: string;
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

/** A file number, e.g. "9(3) Reg. 6/2024-100": digits, a bracketed number and a slash. */
export const FILE_NUMBER = String.raw`\d{1,3}\s?\(\d{1,4}\)[\w().\-]*(?:\s(?!and\b|or\b)[A-Za-z]+\.?\s?[\w().\-]*(?=\/))?(?:\/\s?[\w().\-]+)+(?:(?<=-)\s\d{1,4})?`;
/** "18.10.2001", "01.03.25", "1 st July, 2026", "1-Mar-2025" or "March 1, 2025". */
export const DATE_TEXT = String.raw`\d{1,2}[.\-\/]\d{1,2}[.\-\/](?:\d{4}|\d{2}(?!\d))|(?:\d{1,2}|I(?=st))\s?(?:st|nd|rd|th|['’]d)?[\s\-]+(?:of\s+)?[A-Za-z]{3,9}\.?[\s,\-]*\d{4}|[A-Z][a-z]{2,8}\.?\s+\d{1,2}(?:st|nd|rd|th)?\s?,?\s+\d{4}`;

const OWN_NUMBER = new RegExp(
  String.raw`(?:D\.\s?O\.\s?)?(?:(?:F\.\s?)?\bNo\b\.?\s?(?:F\b\.?\s?)?(?:No\b\.?\s?)?|\bF\.\s?)(?:[A-Z]{1,4}\.\s?)?${FILE_NUMBER}`,
  'gi',
);
/** A number straight after these belongs to something the text mentions; "MEMORANDUM" alone is a heading. */
const CITING =
  /(?:\b(?:[Ll]etter|LETTER|vide|[Rr]efer(?:s|red)?(?:\s+to)?|O\.?\s?M\.?s?|U\.\s?O\.|[Nn]otification|[Cc]ircular|Memorandum|[Rr]eference|Ref\.?|of|in|to))\s*:?\s*(?:Power Division\s*)?$/;
const ELSEWHERE = /\b(?:at|held|in)\s*$/i;
const OWN_DATE = new RegExp(String.raw`Islamabad\s?,?\s*(?:the\s+)?(?:dated\s+)?(${DATE_TEXT})`, 'i');
const SUBJECT = /\bSubject\s*:\s*-?\s*/i;
/** Where a subject line ends and the memorandum begins. */
const AFTER_SUBJECT =
  /\bThe undersigned\b|\bI am directed\b|\bDear Sir\b|\bMy dear\b|\bKindly\b|\bIn (?:partial|continuation|pursuance|supersession|compliance)\b|\bAs per\b|\bPlease\b|\bReference (?=your|to)|\bWith reference\b|\bEnclosed\b|\bThe Finance Division presents\b|\s\d{1,2}\.\s/;
/** A subject names a matter; with one of these it has run on into the memorandum. */
const PROSE = /\b(?:is|are|was|were|has|have|had|will|shall|been|decided|directed|please|enclosed|presents|refer|your)\b/i;
const MAX_SUBJECT = 250;
const HEAD_LENGTH = 500;

/** ISO form of a date as memoranda write it, or null when it is not a real date. */
export function parseDate(text: string): string | null {
  const value = text.trim();
  const numeric = /^(\d{1,2})[.\-/](\d{1,2})[.\-/](\d{2}|\d{4})$/.exec(value);
  const worded = /^(\d{1,2}|I)\s?(?:st|nd|rd|th|['’]d)?[\s\-]+(?:of\s+)?([A-Za-z]{3,9})\.?[\s,\-]*(\d{4})$/.exec(value);
  const monthFirst = /^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:st|nd|rd|th)?\s?,?\s+(\d{4})$/.exec(value);
  const dayText = numeric?.[1] ?? worded?.[1] ?? monthFirst?.[2];
  const day = dayText === 'I' ? 1 : Number(dayText);
  const name = worded?.[2] ?? monthFirst?.[1] ?? '';
  const month = numeric ? Number(numeric[2]) : MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
  const written = numeric?.[3] ?? worded?.[3] ?? monthFirst?.[3];
  const year = written?.length === 2 ? 2000 + Number(written) : Number(written);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (!year || month < 1 || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

function subjectOf(text: string, from: number): string | undefined {
  const rest = text.slice(from, from + MAX_SUBJECT + 80);
  const sentences = sentencesOf(rest);
  // The first full stop that ends a sentence, or the words that open the memorandum.
  const stop = sentences.length > 1 ? sentences[0]!.end : Number.POSITIVE_INFINITY;
  const end = Math.min(stop, AFTER_SUBJECT.exec(rest)?.index ?? Number.POSITIVE_INFINITY);
  if (!Number.isFinite(end)) return undefined;
  const subject = rest.slice(0, end).replace(/[\s.:;\-–]+$/, '');
  return subject.length > 0 && subject.length <= MAX_SUBJECT && !PROSE.test(subject) ? subject : undefined;
}

/** The first organisation named at the head, and only if it is the Finance Division or Ministry. */
function issuerOf(head: string): string | undefined {
  const first = /\bMinistry of [A-Z][A-Za-z]+|\b[A-Z][A-Za-z]+ Division\b/i.exec(head)?.[0].toLowerCase();
  if (first === 'ministry of finance') return 'Ministry of Finance';
  if (first !== 'finance division') return undefined;
  const wing = /\(\s*([A-Za-z][A-Za-z&\- ]{1,40}?)\s+Wing\s*\)/i.exec(head);
  return wing ? `Finance Division (${wing[1]} Wing)` : 'Finance Division';
}

export function parseOmHeader(body: string): OmHeader {
  const text = body.replace(/\s+/g, ' ').trim();
  const subject = SUBJECT.exec(text);
  // The head stops where the memorandum starts talking about other documents.
  const talk = /\bThe undersigned\b|\bI am directed\b|\brefer(?:s|red)? to\b/i.exec(text)?.index;
  const head = text.slice(0, Math.min(subject?.index ?? HEAD_LENGTH, talk ?? HEAD_LENGTH, HEAD_LENGTH));
  const number = [...head.matchAll(OWN_NUMBER)].find((m) => !CITING.test(head.slice(0, m.index)));
  const reference = number?.[0].replace(/[.\-/\s]+$/, '');
  const dated = OWN_DATE.exec(head);
  const date = dated && !ELSEWHERE.test(head.slice(0, dated.index)) ? parseDate(dated[1]!) : null;
  const title = subject ? subjectOf(text, subject.index + subject[0].length) : undefined;
  // Whoever the letter is addressed to did not issue it.
  const issuer = issuerOf(head.split(/\bTo\b\s*[,:]?\s*(?=The\b|Secretary|Additional|Joint|Special|Mr\.|Ms\.)|\bTo\s*:|\bThe Secretary\b/)[0]!);
  return {
    ...(reference ? { reference } : {}),
    ...(date ? { date } : {}),
    ...(title ? { subject: title } : {}),
    ...(issuer ? { issuer } : {}),
  };
}
