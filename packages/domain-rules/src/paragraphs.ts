/**
 * Paragraph numbers, read from the text only where the numbering is unmistakable.
 * A missing number costs the officer a look; a wrong one gets quoted. So anything
 * irregular ends the numbering instead of being guessed past.
 */
import { sentencesOf, type Span } from './sentences.js';

interface Marker {
  readonly n: number;
  readonly index: number;
}

interface Candidate extends Marker {
  /** Written as a paragraph number is: "3. " and after the end of a sentence or heading. */
  readonly plain: boolean;
  /** A form this reader cannot follow: "3A.", "3)", "1[4.", "3 .", "3.The". */
  readonly odd: boolean;
}

interface Numbering {
  readonly markers: readonly Marker[];
  /** No number is given from here on. */
  readonly limit: number;
}

/** The words that open the unnumbered first paragraph of a memorandum. */
const OPENING = /\bThe undersigned is directed\b|\bI am directed\b/i;

/** Addressees, annexes and whatever follows a signature are not paragraphs of the memorandum. */
const END_OF_TEXT: readonly RegExp[] = [
  /\bCopy (?:forwarded |for information )?to\s*:|\bCopy for [Ii]nformation\b|\bDistribution\b[^.:]{0,30}:|\bC\.C\./,
  /\b(?:ANNEXURE|ANNEX|APPENDIX|SCHEDULE)\b|\bEnclosures?\s*:|\bEncl\b|\bAnnex(?:ure)?\s*[-–]?\s*(?:[A-Z]|[IVX]+|\d+)\b(?=\s+[A-Z])/,
  /\((?:[A-Za-z.'’\-]+\s*){1,6}\)\s*(?:(?:Section|Under|Deputy|Joint|Additional|Special|Assistant|Senior|Finance|Accounts|Financial)\s+){0,3}(?:Officer|Secretary|Advis[eo]r|Director|DS|JS|SO)\b/i,
  /\bSchedule\s*-\s*(?:[IVX]+|\d+)\b(?=\s+[A-Z])/,
];

/** "3.", and the forms that should not be mistaken for it: "3A.", "3-A.", "3)", "1[4.", "3 .". */
const NUMBERED = /(?<=^|\s|\[)(\d{1,3})((?:[-–]?[A-Z]{1,2})?)\s?([.)])(?!\d)/g;
/** A number that has lost its stop: "3 An otter …" or "3, An otter …" after the end of a sentence. */
const STOPLESS = /(?<=[.:;]\s)(\d{1,3}),?\s+(?=[A-Z][a-z])/g;
/** "para No. 2." and the like name a number; they do not open a paragraph. */
const NAMING = /\b(?:No|Nos|para|paras|Sr|Sl|S|sec|section|clause|item|page|Rs|Vol|Part|Annex)\.?\s*$/i;

/** "(c)" where it opens an item of a list, not in a reference such as "clause (c)". */
const ITEM = /(?<=(?:^|[:;.\-–—]|[;,]\s*(?:and|or))\s*)\(([a-z])\)\s/g;

function candidatesIn(text: string): readonly Candidate[] {
  const numbered = [...text.matchAll(NUMBERED)].map((m) => {
    const before = text.slice(Math.max(0, m.index - 12), m.index);
    const odd = m[0] !== `${m[1]}.` || !/^\s/.test(text.slice(m.index + m[0].length)) || before.endsWith('[');
    const plain = !odd && /(?:^|[.:;!?"”’)\]]\s*)$/.test(before) && !NAMING.test(before);
    return { n: Number(m[1]), index: m.index, plain, odd };
  });
  const stopless = [...text.matchAll(STOPLESS)].map((m) => ({ n: Number(m[1]), index: m.index, plain: false, odd: true }));
  return [...numbered, ...stopless].sort((a, b) => a.index - b.index);
}

/** Markers running 1, 2, 3 … or 2, 3 …; none when a number appears twice. */
function numberingOf(text: string): Numbering {
  const candidates = candidatesIn(text);
  const scanned = candidates.reduce<Numbering>(
    ({ markers, limit }, c) => {
      if (c.index >= limit) return { markers, limit };
      const last = markers[markers.length - 1];
      if (!last) return c.plain && c.n <= 2 ? { markers: [c], limit } : { markers, limit };
      if (c.n === last.n + 1) return c.plain ? { markers: [...markers, c], limit } : { markers, limit: c.index };
      // A later number means one was missed somewhere after the last marker.
      if (c.plain && (c.n === last.n + 2 || c.n === last.n + 3)) return { markers, limit: last.index };
      // An odd form beside the current number may be an inserted paragraph.
      return c.odd && c.n === last.n ? { markers, limit: c.index } : { markers, limit };
    },
    { markers: [], limit: text.length },
  );
  const repeated = scanned.markers.some((m) => candidates.filter((c) => c.plain && c.n === m.n).length > 1);
  return repeated ? { markers: [], limit: 0 } : scanned;
}

/** The letter of the list item holding `position`, when the items run (a), (b), (c) … up to it. */
function letterAt(paragraph: string, sentenceFrom: number, position: number): string | undefined {
  const items = [...paragraph.slice(0, position).matchAll(ITEM)];
  const run = items.reduce<readonly RegExpMatchArray[]>(
    (found, m) => (m[1] === String.fromCharCode(97 + found.length) ? [...found, m] : found),
    [],
  );
  const last = run[run.length - 1];
  if (!last || last !== items[items.length - 1] || last.index! < sentenceFrom) return undefined;
  // A semicolon closes the item; what follows may belong to the whole paragraph.
  if (paragraph.slice(last.index! + 3, position).includes(';')) return undefined;
  // The next letter written any other way means the words may belong to that item.
  const next = String.fromCharCode(97 + run.length);
  const other = new RegExp(`(?:^|[\\s;:,.(])\\(?${next}[).\\-–]\\s`, 'i');
  const unread = other.test(paragraph.slice(last.index! + 3, position));
  return unread ? undefined : last[1];
}

/** "3" or "3(c)" for the words at `position` of white-space-collapsed text, or undefined. */
export function paragraphFinder(text: string): (position: number) => string | undefined {
  const end = Math.min(...END_OF_TEXT.map((p) => p.exec(text)?.index ?? text.length));
  const { markers, limit } = numberingOf(text.slice(0, end));
  const sentences: readonly Span[] = sentencesOf(text);
  const opening = OPENING.exec(text)?.index;
  const first = markers[0];
  // A list numbered from 1 after the opening words belongs to the first paragraph, not the memo.
  const usable = first && !(first.n === 1 && opening !== undefined && opening < first.index);

  return (position) => {
    if (!usable || position >= limit) return undefined;
    const marker = [...markers].reverse().find((m) => m.index <= position);
    const number = marker ? marker.n : first.n === 2 && opening !== undefined && opening <= position ? 1 : undefined;
    if (number === undefined) return undefined;
    const sentence = sentences.find((s) => position < s.end);
    const start = marker?.index ?? opening ?? 0;
    const sentenceFrom = Math.max(sentence?.start ?? 0, start) - start;
    const letter = letterAt(text.slice(start), sentenceFrom, position - start);
    return letter ? `${number}(${letter})` : String(number);
  };
}
