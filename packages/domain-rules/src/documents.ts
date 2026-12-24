/** Documents an officer uploads: what kind each is, whom it concerns, and where it says what. */
import type { DocumentType, InternalCircular } from './schema.js';

export const DOCUMENT_TYPE_LABELS: Readonly<Record<DocumentType, string>> = {
  law: 'Uploaded law',
  om: 'Internal OM',
  case_paper: 'Case paper',
};

/** Documents saved before types existed were all entered as OMs. */
export function documentTypeOf(doc: Pick<InternalCircular, 'document_type'>): DocumentType {
  return doc.document_type ?? 'om';
}

/** A document tied to companies concerns only them, so never a portfolio (no `soeId`). */
export function concernsEntity(
  doc: Pick<InternalCircular, 'applicable_soes'>,
  soeId: string | null | undefined,
): boolean {
  return doc.applicable_soes.length === 0 || (!!soeId && doc.applicable_soes.includes(soeId));
}

/** For each document another upload says it supersedes: the reference of the newer one. */
export function supersededBy(docs: readonly InternalCircular[]): ReadonlyMap<string, string> {
  const key = (reference: string) => reference.replace(/\s+/g, '').toLowerCase();
  const newer = new Map(
    docs.flatMap((d) => (d.supersedes_ref ? [[key(d.supersedes_ref), d.om_reference] as const] : [])),
  );
  return new Map(
    docs.flatMap((d) => {
      const by = newer.get(key(d.om_reference));
      return by && by !== d.om_reference ? [[d.circular_id, by] as const] : [];
    }),
  );
}

// --- finding words ---------------------------------------------------------------------------

function escapePattern(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** One word, matching its singular and plural. */
function wordPattern(word: string): string {
  if (word.length > 3 && /[^aeiou]ies$/i.test(word)) return `${escapePattern(word.slice(0, -3))}(?:y|ies)`;
  if (word.length > 3 && /[^aeiou\d]y$/i.test(word)) return `${escapePattern(word.slice(0, -1))}(?:y|ies)`;
  if (word.length > 4 && /(?:x|ch|sh)es$/i.test(word)) return `${escapePattern(word.slice(0, -2))}(?:es)?`;
  const stem = word.length > 3 && /[a-rt-z]s$/.test(word) ? word.slice(0, -1) : word;
  return `${escapePattern(stem)}(?:es|s)?`;
}

/** Whole words only; the words of a phrase may be split by spaces, line breaks or hyphens. */
function termPattern(term: string): RegExp {
  const words = term.split(/[\s\-–—_]+/).filter(Boolean).map(wordPattern);
  return new RegExp(`(?<![\\p{L}\\p{N}])${words.join('[\\s\\-–—_]+')}(?![\\p{L}\\p{N}])`, 'giu');
}

/** Whether `text` holds the term as a whole word or phrase. */
export function mentions(text: string, term: string): boolean {
  return /[\p{L}\p{N}]/u.test(term) && termPattern(term.trim()).test(text);
}

const MIN_WORD_LENGTH = 4;
const COMMON_WORDS: ReadonlySet<string> = new Set([
  'with', 'from', 'that', 'this', 'shall', 'have', 'will', 'been', 'their', 'which', 'under',
]);

interface Place {
  readonly start: number;
  readonly end: number;
  readonly term: string;
  readonly word: string;
}

function placesOf(text: string, term: string, word: string): readonly Place[] {
  return [...text.matchAll(termPattern(word))].map((m) => ({
    start: m.index,
    end: m.index + m[0].length,
    term,
    word: word.toLowerCase(),
  }));
}

interface TermPlaces {
  readonly term: string;
  readonly places: readonly Place[];
  readonly wordsOnly: boolean;
}

/** The whole phrase where it occurs, otherwise its significant words. */
function lookFor(text: string, term: string): TermPlaces {
  const whole = placesOf(text, term, term);
  const words = term
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= MIN_WORD_LENGTH && !COMMON_WORDS.has(w.toLowerCase()));
  if (whole.length > 0 || words.length < 2) return { term, places: whole, wordsOnly: false };
  return { term, places: words.flatMap((w) => placesOf(text, term, w)), wordsOnly: true };
}

// --- quoting whole sentences -----------------------------------------------------------------

interface Span {
  readonly start: number;
  readonly end: number;
}

/** A full stop after one of these, or after a single capital, does not end a sentence. */
const ABBREVIATION =
  /(?:^|[\s(])(?:rs|no|nos|f\.\s?no|s|ss|sec|secs|art|cl|para|paras|m\/s|i\.e|e\.g|viz|vs|mr|mrs|ms|dr|govt|div|ltd|pvt|co|st|reg|sch|ch|pt|vol|p|pp|u\/s|w\.e\.f|w\.r\.t|approx|[a-z])\.$/i;
/** "O.M.", "D.O.", "S.R.O.": nor does a run of dotted letters. */
const DOTTED = /(?:^|[\s(])(?:[a-z]\.){2,}$/i;
/** "2.", "4.3." or "ii." numbers a paragraph; it is not a sentence of its own. */
const NUMBERING = /(?:^|[\s(])(?:\d{1,3}(?:\.\d{1,3})*|[ivxl]{1,5})\.$/i;
/** A sentence that opens a numbered, lettered or bulleted item. */
const LIST_ITEM = /^(?:[•▪‣–-]|\(?(?:\d{1,3}|[ivxl]{1,5}|[a-z])[.)]|\d{1,3}(?:\.\d{1,3})+\.?)\s/i;
/** Sentences that limit the one before them, however far they run. */
const QUALIFIER =
  /^["'“(]?(?:provided|however|except|unless|but|notwithstanding|subject to|nothing|no such|this (?:does|shall) not)\b/i;
const MAX_QUOTE = 1500;
const CUT_BEFORE = 500;
const CUT_AFTER = 700;
const MAX_PASSAGES = 3;
const CUT = '[cut mid-sentence]';

/** Breaks only at . ! ?, never at ; or :, and merges when in doubt. */
function sentencesOf(text: string): readonly Span[] {
  const ends = [...text.matchAll(/[.!?]["'”’)\]]*(?=\s+(?!\p{Ll}))/gu)]
    .filter((m) => {
      const before = text.slice(Math.max(0, m.index - 12), m.index + 1);
      return m[0][0] !== '.' || ![ABBREVIATION, DOTTED, NUMBERING].some((p) => p.test(before));
    })
    .map((m) => m.index + m[0].length);
  const bounds = [0, ...ends, text.length];
  return bounds.slice(1).map((end, i) => ({ start: i === 0 ? 0 : bounds[i]! + 1, end }));
}

interface Window extends Span {
  readonly cutStart: boolean;
  readonly cutEnd: boolean;
  /** Neighbouring sentences left out because they are too long. */
  readonly noLead: boolean;
  readonly noTail: boolean;
  /** An item of a list, which may be governed by words further up. */
  readonly listItem: boolean;
}

/** The sentence holding the place, the one before, the one after and any qualifications. */
function windowFor(text: string, sentences: readonly Span[], place: Place): Window {
  const first = Math.max(0, sentences.findIndex((s) => place.start < s.end));
  const last = Math.max(first, sentences.findIndex((s) => place.end <= s.end));
  // "8. However, ..." still qualifies what came before it.
  const qualifies = (i: number) => QUALIFIER.test(text.slice(sentences[i]!.start).replace(LIST_ITEM, ''));
  let after = Math.min(last + 1, sentences.length - 1);
  while (after + 1 < sentences.length && qualifies(after + 1)) after += 1;
  const listed = (i: number) => LIST_ITEM.test(text.slice(sentences[i]!.start));
  const listItem = listed(first);
  // A list item is read with the words that introduce the list, back past the items between.
  let lead = Math.max(0, first - 1);
  while (listItem && lead > 0 && listed(lead)) lead -= 1;
  const own = { start: sentences[first]!.start, end: sentences[last]!.end };
  const wide = { start: sentences[lead]!.start, end: sentences[after]!.end };
  const near = sentences[Math.max(0, first - 1)]!.start;
  const whole = { cutStart: false, cutEnd: false, noLead: false, noTail: false, listItem };
  if (wide.end - wide.start <= MAX_QUOTE) return { ...wide, ...whole };

  if (own.end - own.start <= MAX_QUOTE) {
    const fits = after > last && qualifies(last + 1) && wide.end - own.start <= MAX_QUOTE;
    // Keep the following sentence if the one before still fits beside it.
    const end = fits || wide.end - near <= MAX_QUOTE ? wide.end : own.end;
    const start = [wide.start, near].find((s) => end - s <= MAX_QUOTE) ?? own.start;
    return { ...whole, start, end, noLead: start > wide.start, noTail: end < wide.end };
  }

  const from = Math.max(own.start, place.start - CUT_BEFORE);
  const to = Math.min(own.end, place.end + CUT_AFTER);
  const start = from === own.start ? from : Math.min(text.indexOf(' ', from) + 1 || from, place.start);
  const end = to === own.end ? to : Math.max(text.lastIndexOf(' ', to), place.end);
  return { ...whole, start, end, cutStart: start > own.start, cutEnd: end < own.end };
}

function holds(window: Window, place: Place): boolean {
  return place.start >= window.start && place.end <= window.end;
}

function windowsOver(text: string, places: readonly Place[]): readonly Window[] {
  const sentences = sentencesOf(text);
  const ordered = [...places].sort((a, b) => a.start - b.start);
  return ordered.reduce<readonly Window[]>((windows, place) => {
    const previous = windows[windows.length - 1];
    if (previous && holds(previous, place)) return windows;
    return [...windows, windowFor(text, sentences, place)];
  }, []);
}

/** One window per term in the order given, then the richest of the rest; in reading order. */
function choose(windows: readonly Window[], looked: readonly TermPlaces[]): readonly Window[] {
  const all = looked.flatMap((l) => l.places);
  const score = (w: Window) => {
    const inside = all.filter((p) => holds(w, p));
    return new Set(inside.map((p) => p.term)).size * 100 + new Set(inside.map((p) => p.word)).size;
  };
  const ranked = [...windows].sort((a, b) => score(b) - score(a) || a.start - b.start);
  const byTerm = looked.reduce<readonly Window[]>((chosen, l) => {
    if (chosen.length >= MAX_PASSAGES || l.places.some((p) => chosen.some((w) => holds(w, p)))) return chosen;
    const best = ranked.find((w) => l.places.some((p) => holds(w, p)));
    return best ? [...chosen, best] : chosen;
  }, []);
  const rest = ranked.filter((w) => !byTerm.includes(w)).slice(0, MAX_PASSAGES - byTerm.length);
  return [...byTerm, ...rest].sort((a, b) => a.start - b.start);
}

function quoteOf(text: string, w: Window): string {
  const lead = w.cutStart ? `${CUT} …` : w.noLead ? '[sentence before not shown] …' : w.start > 0 ? '…' : '';
  const tail = w.cutEnd ? `… ${CUT}` : w.noTail ? '… [sentence after not shown]' : w.end < text.length ? '…' : '';
  // Unless the quote goes back to the start, a list's opening words may be further up.
  const list = w.listItem && w.start > 0 ? '[part of a list or numbered series; check what introduces it] ' : '';
  return `${list}${lead}${text.slice(w.start, w.end).trim()}${tail}`;
}

export interface PassageResult {
  /** Verbatim extracts, with white space collapsed and "…" where text is left out. */
  readonly passages: readonly string[];
  /** Separate places in the document where the words appear, shown or not. */
  readonly totalPlaces: number;
  /** Phrases found only as separate words. */
  readonly wordsOnly: readonly string[];
  /** Terms the document does not hold at all. */
  readonly missing: readonly string[];
  /** Terms it holds, but in none of the extracts shown. */
  readonly notShown: readonly string[];
}

/** The places in `body` that hold the words looked for, quoted as written. Earlier terms come first. */
export function findPassages(body: string, terms: readonly string[]): PassageResult {
  const text = body.replace(/\s+/g, ' ').trim();
  const unique = new Map(
    terms
      .map((t) => t.trim())
      .filter((t) => /[\p{L}\p{N}]/u.test(t))
      .map((t) => [t.toLowerCase(), t] as const),
  );
  const looked = [...unique.values()].map((term) => lookFor(text, term));
  const found = looked.filter((l) => l.places.length > 0);
  const windows = windowsOver(text, found.flatMap((l) => l.places));
  const chosen = choose(windows, found);
  return {
    passages: chosen.map((w) => quoteOf(text, w)),
    totalPlaces: windows.length,
    wordsOnly: found.filter((l) => l.wordsOnly).map((l) => l.term),
    missing: looked.filter((l) => l.places.length === 0).map((l) => l.term),
    notShown: found.filter((l) => !l.places.some((p) => chosen.some((w) => holds(w, p)))).map((l) => l.term),
  };
}
