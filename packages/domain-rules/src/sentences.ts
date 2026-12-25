/** Sentence boundaries in the prose of memoranda and laws. */

export interface Span {
  readonly start: number;
  readonly end: number;
}

/** A full stop after one of these, or after a single capital, does not end a sentence. */
const ABBREVIATION =
  /(?:^|[\s(])(?:rs|dt|no|nos|f\.\s?no|s|ss|sec|secs|art|cl|para|paras|m\/s|i\.e|e\.g|viz|vs|mr|mrs|ms|dr|govt|div|ltd|pvt|co|st|reg|sch|ch|pt|vol|p|pp|u\/s|addl|corp|deptt|dept|asstt|engg|w\.e\.f|w\.r\.t|approx|[a-z])\.$/i;
/** "O.M.", "O.Ms.", "D.O.", "S.R.O.": nor does a run of dotted letters. */
const DOTTED = /(?:^|[\s(’'])(?:[a-z]\.)+[a-z]{1,2}\.$/i;
/** "2.", "4.3." or "ii." numbers a paragraph; it is not a sentence of its own. */
const NUMBERING = /(?:^|[\s(])(?:\d{1,3}(?:\.\d{1,3})*|[ivxl]{1,5})\.$/i;

/** Breaks only at . ! ?, never at ; or :, and merges when in doubt. */
export function sentencesOf(text: string): readonly Span[] {
  const ends = [...text.matchAll(/[.!?]["'”’)\]]*(?=\s+(?!\p{Ll}))/gu)]
    .filter((m) => {
      const before = text.slice(Math.max(0, m.index - 12), m.index + 1);
      return m[0][0] !== '.' || ![ABBREVIATION, DOTTED, NUMBERING].some((p) => p.test(before));
    })
    .map((m) => m.index + m[0].length);
  const bounds = [0, ...ends, text.length];
  return bounds.slice(1).map((end, i) => ({ start: i === 0 ? 0 : bounds[i]! + 1, end }));
}
