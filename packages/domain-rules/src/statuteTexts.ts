import { z } from 'zod';

const AmendmentSchema = z
  .object({ by: z.string(), detail: z.string().nullable(), original_text: z.string().nullable() })
  .strict();

const EntrySchema = z
  .object({
    kind: z.enum(['preamble', 'section', 'schedule']),
    number: z.string(),
    heading: z.string(),
    chapter: z.string().nullable(),
    text: z.string().min(1),
    source_file: z.string(),
    page_from: z.number().int(),
    page_to: z.number().int(),
    amendments: z.array(AmendmentSchema),
    notes: z.array(z.string()),
  })
  .strict();

export const StatuteActListSchema = z.array(
  z
    .object({
      act_id: z.string(),
      title: z.string(),
      as_amended_to: z.string(),
      notes: z.array(z.string()),
      entries: z.array(EntrySchema),
    })
    .strict(),
);

export type StatuteAct = z.infer<typeof StatuteActListSchema>[number];
export type StatuteEntry = StatuteAct['entries'][number];

const SHORT_TITLES: Readonly<Record<string, string>> = {
  'SOE-ACT-2023': 'SOE Act 2023',
  'PFM-ACT-2019': 'PFM Act 2019',
};

export function shortTitle(act: StatuteAct): string {
  return SHORT_TITLES[act.act_id] ?? act.title;
}

export function entryLabel(entry: StatuteEntry): string {
  if (entry.kind === 'preamble') return 'Preamble';
  return `${entry.kind === 'schedule' ? 'Schedule' : 'Section'} ${entry.number}`;
}

export function pageLabel(entry: StatuteEntry): string {
  return entry.page_from === entry.page_to
    ? `PDF p.${entry.page_from}`
    : `PDF pp.${entry.page_from}-${entry.page_to}`;
}

export function entryCitation(act: StatuteAct, entry: StatuteEntry): string {
  const amended = entry.amendments.length > 0 ? ' (as amended)' : '';
  const label = entryLabel(entry).replace(/^S(ection|chedule)/, (word) => word.toLowerCase());
  const heading = entry.kind === 'preamble' ? '' : ` — ${entry.heading}`;
  return `[${shortTitle(act)}, ${label}${amended}${heading}; ${entry.source_file} ${pageLabel(entry)}]`;
}

const SECTION_QUERY = /^(?:s|sec|section)?\.?\s*(\d+[a-z]?)$/i;
const SCHEDULE_QUERY = /^(?:sch|schedule)\.?\s*([ivx]+)$/i;

/** A number opens that section or schedule; otherwise every word typed must appear. */
export function filterEntries(
  entries: readonly StatuteEntry[],
  query: string,
): readonly StatuteEntry[] {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return entries;

  const byNumber = (kind: StatuteEntry['kind'], number: string) =>
    entries.filter((e) => e.kind === kind && e.number.toLowerCase() === number);
  const section = SECTION_QUERY.exec(trimmed)?.[1];
  if (section) return byNumber('section', section);
  const schedule = SCHEDULE_QUERY.exec(trimmed)?.[1];
  if (schedule) return byNumber('schedule', schedule);

  const words = trimmed.split(/\s+/);
  return entries.filter((e) => {
    const haystack = `${e.heading}\n${e.text}`.toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}
