import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  StatuteActListSchema,
  entryCitation,
  filterEntries,
} from '@cf-workbench/domain-rules';

const acts = StatuteActListSchema.parse(
  JSON.parse(readFileSync(resolve(__dirname, '../../public/data/statute_texts.json'), 'utf8')),
);
const [soe, pfm] = acts;
const numbers = (query: string) => filterEntries(soe!.entries, query).map((e) => `${e.kind} ${e.number}`);

describe('full statute texts', () => {
  it('returns every entry for an empty search', () => {
    expect(filterEntries(soe!.entries, '  ')).toHaveLength(soe!.entries.length);
  });

  it('finds a section or schedule by its number', () => {
    expect(numbers('13')).toEqual(['section 13']);
    expect(numbers('s. 22')).toEqual(['section 22']);
    expect(numbers('Section 2')).toEqual(['section 2']);
    expect(numbers('schedule ii')).toEqual(['schedule II']);
    expect(filterEntries(pfm!.entries, '40a').map((e) => e.number)).toEqual(['40A']);
  });

  it('needs every searched word to be present', () => {
    expect(numbers('nominations committee remove')).toContain('section 13');
    expect(numbers('nominations zzzz')).toEqual([]);
  });

  it('cites the file and pages, and says when a section was amended', () => {
    const removal = filterEntries(soe!.entries, '13')[0]!;
    expect(entryCitation(soe!, removal)).toMatch(
      /^\[SOE Act 2023, section 13 \(as amended\) — .+; SOEs_Act_2023\.pdf PDF pp?\.\d+/,
    );
  });
});
