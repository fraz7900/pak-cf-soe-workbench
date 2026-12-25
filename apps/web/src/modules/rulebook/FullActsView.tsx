import { useEffect, useState } from 'react';
import { PlusCircle, Search } from 'lucide-react';
import {
  StatuteActListSchema,
  entryCitation,
  entryLabel,
  filterEntries,
  pageLabel,
  shortTitle,
  type StatuteAct,
  type StatuteEntry,
} from '@cf-workbench/domain-rules';
import { requestData } from '../../lib/publicData';

type Load =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly message: string }
  | { readonly state: 'ready'; readonly acts: readonly StatuteAct[] };

function useStatuteTexts(): Load {
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  useEffect(() => {
    let live = true;
    const url = `${import.meta.env.BASE_URL || '/'}data/statute_texts.json`;
    requestData(url)
      .then((response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((json) => {
        if (live) setLoad({ state: 'ready', acts: StatuteActListSchema.parse(json) });
      })
      .catch((error: unknown) => {
        console.error('Could not load the full Act texts', error);
        if (live) setLoad({ state: 'failed', message: error instanceof Error ? error.message : String(error) });
      });
    return () => {
      live = false;
    };
  }, []);
  return load;
}

function EntryCard({
  act,
  entry,
  onInsertCitation,
}: {
  readonly act: StatuteAct;
  readonly entry: StatuteEntry;
  readonly onInsertCitation: (citation: string) => void;
}) {
  return (
    <article className="rounded-sm border border-line bg-surface p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-mono text-[12px] text-muted">
            {shortTitle(act)} · {entry.source_file} {pageLabel(entry)}
          </p>
          <h3 className="mt-0.5 text-[14.5px] font-semibold text-ink">
            {entryLabel(entry)}
            {entry.kind === 'preamble' ? '' : ` — ${entry.heading}`}
          </h3>
        </div>
        <button
          type="button"
          onClick={() => onInsertCitation(entryCitation(act, entry))}
          className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-treasury bg-gain-wash px-2.5 py-1 text-[13px] font-medium text-treasury hover:bg-treasury hover:text-white"
        >
          <PlusCircle className="h-3.5 w-3.5" />
          Insert citation into draft
        </button>
      </div>
      <p className="mt-1.5 whitespace-pre-wrap text-[14.5px] leading-relaxed text-ink">{entry.text}</p>
      {entry.amendments.map((amendment, index) => (
        <div key={index} className="mt-2 rounded-sm border border-seal/40 bg-seal-wash px-2 py-1 text-[13px] text-seal-dark">
          <span className="font-semibold">Amendment:</span> {amendment.by}. {amendment.detail}
          {amendment.original_text && (
            <p className="mt-1 whitespace-pre-wrap">Earlier wording: {amendment.original_text}</p>
          )}
        </div>
      ))}
      {entry.notes.length > 0 && (
        <ul className="mt-2 space-y-0.5 text-[13px] text-muted">
          {entry.notes.map((note) => (
            <li key={note}>Note: {note}</li>
          ))}
        </ul>
      )}
    </article>
  );
}

export function FullActsView({ onInsertCitation }: { readonly onInsertCitation: (citation: string) => void }) {
  const load = useStatuteTexts();
  const [actId, setActId] = useState('SOE-ACT-2023');
  const [query, setQuery] = useState('');

  if (load.state === 'loading') return <p className="text-[14.5px] text-muted">Loading the Acts…</p>;
  if (load.state === 'failed') {
    return (
      <p role="alert" className="rounded-sm border border-breach/40 bg-breach-wash p-3 text-[14.5px] text-breach">
        The full Act texts could not be loaded ({load.message}). Quote from the gazette copy.
      </p>
    );
  }

  const act = load.acts.find((a) => a.act_id === actId) ?? load.acts[0];
  if (!act) return <p className="text-[14.5px] text-muted">No Act text is on file.</p>;
  const entries = filterEntries(act.entries, query);

  return (
    <div className="space-y-2">
      <section className="rounded-sm border border-line bg-surface p-3">
        <div className="flex flex-wrap gap-1.5">
          {load.acts.map((a) => (
            <button
              key={a.act_id}
              type="button"
              aria-pressed={a.act_id === act.act_id}
              onClick={() => setActId(a.act_id)}
              className={`rounded-sm border px-2 py-1 text-[13px] font-medium ${
                a.act_id === act.act_id
                  ? 'border-treasury bg-treasury text-white'
                  : 'border-line bg-page text-muted'
              }`}
            >
              {shortTitle(a)}
            </button>
          ))}
        </div>
        <div className="relative mt-2">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-subtle" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search the full Act"
            placeholder="Section number (13, 40A), schedule (schedule III) or words"
            className="w-full rounded-sm border border-line bg-page py-2 pl-8 pr-3 text-[14.5px] focus:border-treasury focus:outline-none"
          />
        </div>
        <p className="mt-2 text-[13px] text-ink">
          <span className="font-semibold">{act.title}.</span> Text as amended to: {act.as_amended_to}.
        </p>
        <details className="mt-1 text-[13px] text-muted">
          <summary className="cursor-pointer font-medium">Read before quoting ({act.notes.length} notes)</summary>
          <ul className="mt-1 list-disc space-y-0.5 pl-4">
            {act.notes.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </details>
        <p className="mt-1 font-mono text-[12px] text-muted">
          {entries.length} of {act.entries.length} parts shown
        </p>
      </section>
      {entries.map((entry) => (
        <EntryCard key={`${entry.kind}-${entry.number}`} act={act} entry={entry} onInsertCitation={onInsertCitation} />
      ))}
    </div>
  );
}
