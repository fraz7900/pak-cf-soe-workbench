import { useEffect, useMemo, useState } from 'react';
import {
  buildLegalSearchIndex,
  searchLegalCorpus,
  type MergedWorkbenchDataset,
  CHANGE_CHECK_LIMIT,
  DOCUMENT_TYPE_LABELS,
  findRevisions,
  changeLabel,
  changesTo,
  documentTypeOf,
  findPassages,
  type DocumentType,
} from '@cf-workbench/domain-rules';
import { BookOpen, PlusCircle, Search } from 'lucide-react';
import { formatEffectiveDate, formatSourceRef } from '../../components/Formatters';
import type { InspectionRecord } from '../../types/workbench';
import { FullActsView } from './FullActsView';

type InstrumentFilter =
  | 'ALL'
  | 'INTERNAL_OM'
  | 'SOE_Act_2023'
  | 'SOE_Policy_2023'
  | 'SOE_Regulations_2024'
  | 'FRDLA_2005'
  | 'PFM_Act_2019'
  | 'PSWF_Act_2023'
  | 'P3A_FCCL'
  | 'FD_Notification';

interface RulebookModuleProps {
  readonly dataset: MergedWorkbenchDataset;
  /** A search to run, or a clause id to open. */
  readonly request?: { readonly query: string };
  readonly onInsertCitation: (citation: string) => void;
  readonly onInspect: (record: InspectionRecord) => void;
}

const INSTRUMENT_TABS: readonly { readonly id: InstrumentFilter; readonly label: string }[] = [
  { id: 'ALL', label: 'All' },
  { id: 'INTERNAL_OM', label: 'Your documents' },
  { id: 'SOE_Act_2023', label: 'SOE Act 2023' },
  { id: 'SOE_Policy_2023', label: 'SOE Policy 2023' },
  { id: 'SOE_Regulations_2024', label: 'CMU Regulations 2024' },
  { id: 'FRDLA_2005', label: 'FRDLA 2005' },
  { id: 'PFM_Act_2019', label: 'PFM Act 2019' },
  { id: 'PSWF_Act_2023', label: 'PSWF Act' },
  { id: 'P3A_FCCL', label: 'P3A FCCL' },
  { id: 'FD_Notification', label: 'Notifications' },
];

function formatInstrumentLabel(inst: string): string {
  switch (inst) {
    case 'SOE_Act_2023':
      return 'SOE Act 2023';
    case 'SOE_Policy_2023':
      return 'SOE Policy 2023';
    case 'SOE_Regulations_2024':
      return 'CMU Audit and Risk Regulations 2024';
    case 'FRDLA_2005':
      return 'FRDLA 2005';
    case 'PFM_Act_2019':
      return 'PFM Act 2019';
    case 'PSWF_Act_2023':
      return 'PSWF Act';
    case 'P3A_FCCL':
      return 'P3A FCCL';
    case 'FD_Notification':
      return 'Finance Division Notification';
    default:
      return inst;
  }
}

interface UnifiedClauseCard {
  readonly id: string;
  readonly sourceLayer: 'public_statute' | 'internal_om';
  readonly documentType?: DocumentType;
  readonly instrumentKey: InstrumentFilter;
  readonly instrumentLabel: string;
  readonly sectionCode: string;
  readonly title: string;
  readonly effectiveDate: string | null;
  readonly amendmentNote: string | null;
  readonly fullText: string;
  readonly triggerTags: readonly string[];
  readonly formattedCitation: string;
  readonly sourceRef: string;
  readonly score?: number;
  /** Where an uploaded document holds the words searched for. */
  readonly passage?: string;
  readonly passageLabel?: string;
}

function passageFor(text: string, query: string, unit: string) {
  const found = findPassages(text, [query]);
  const match = found.wordsOnly.length > 0 ? 'Passage with some of the words' : 'Matching passage';
  const paragraph = found.paragraphs[0];
  return {
    passage: found.passages[0],
    passageLabel: paragraph ? `${match}, words in ${unit} ${paragraph}` : match,
  };
}

export function RulebookModule({
  dataset,
  request,
  onInsertCitation,
  onInspect,
}: RulebookModuleProps) {
  const [query, setQuery] = useState(request?.query ?? '');
  const [filter, setFilter] = useState<InstrumentFilter>('ALL');
  const [view, setView] = useState<'extracts' | 'full'>('extracts');

  useEffect(() => {
    if (request?.query) {
      setQuery(request.query);
      setFilter('ALL');
      setView('extracts');
    }
  }, [request]);

  const searchIndex = useMemo(
    () => buildLegalSearchIndex(dataset.statutory_corpus, dataset.internal_circulars),
    [dataset.statutory_corpus, dataset.internal_circulars],
  );

  const allCards = useMemo<readonly UnifiedClauseCard[]>(() => {
    const changes = changesTo(dataset.internal_circulars);
    // A citation goes into a company's draft, so it never names another company's document.
    const forDraft = changesTo(dataset.internal_circulars, { soeId: undefined });
    const warnings = (id: string) => (forDraft.get(id) ?? []).map((c) => `; ${changeLabel(c)}`).join('');
    const omCards: UnifiedClauseCard[] = dataset.internal_circulars.map((om) => ({
      id: om.circular_id,
      sourceLayer: 'internal_om',
      instrumentKey: 'INTERNAL_OM',
      instrumentLabel: DOCUMENT_TYPE_LABELS[documentTypeOf(om)],
      documentType: documentTypeOf(om),
      sectionCode: om.om_reference,
      title: om.title,
      effectiveDate: om.issue_date,
      amendmentNote:
        [om.supersedes_ref ? `Supersedes ${om.supersedes_ref}` : '', ...(changes.get(om.circular_id) ?? []).map(changeLabel)]
          .concat(findRevisions(om.body_text, om.om_reference).length > 0 ? ['Has words such as amended or cancelled: check what they refer to'] : [])
          .filter(Boolean)
          .join('; ') || null,
      fullText: om.body_text,
      triggerTags: om.applicable_desks,
      sourceRef: om.source_filename,
      formattedCitation: `[${DOCUMENT_TYPE_LABELS[documentTypeOf(om)]} ${om.om_reference} (${om.issuing_wing}, ${om.issue_date}) — ${om.title}${warnings(om.circular_id)}]`,
    }));

    const statuteCards: UnifiedClauseCard[] = dataset.statutory_corpus.map((c) => ({
      id: c.clause_id,
      sourceLayer: 'public_statute',
      instrumentKey: c.instrument as InstrumentFilter,
      instrumentLabel: formatInstrumentLabel(c.instrument),
      sectionCode: c.section_ref,
      title: c.title,
      effectiveDate: c.effective_date,
      amendmentNote: c.amendment_note,
      fullText: c.text,
      triggerTags: c.trigger_tags,
      formattedCitation: `[${formatInstrumentLabel(c.instrument)}, ${c.section_ref} — ${c.title}; ${formatSourceRef(c.source_doc_id, c.source_page)}]`,
      sourceRef: formatSourceRef(c.source_doc_id, c.source_page),
    }));

    return [...omCards, ...statuteCards];
  }, [dataset.statutory_corpus, dataset.internal_circulars]);

  const displayedCards = useMemo<readonly UnifiedClauseCard[]>(() => {
    const trimmed = query.trim();
    let ordered: UnifiedClauseCard[];

    const exact = allCards.filter((c) => c.id === trimmed);

    if (exact.length > 0) {
      ordered = exact;
    } else if (trimmed) {
      const hits = searchLegalCorpus(searchIndex, trimmed, { limit: 40 });
      const cardMap = new Map(allCards.map((c) => [c.id, c]));
      const matched: UnifiedClauseCard[] = [];
      for (const h of hits) {
        const card = cardMap.get(h.id);
        if (card) {
          matched.push({
            ...card,
            score: h.score,
            ...(card.documentType ? passageFor(card.fullText, trimmed, card.documentType === 'law' ? 'section' : 'para') : {}),
          });
        }
      }
      ordered = matched;
    } else {
      ordered = [...allCards];
    }

    if (filter === 'ALL') return ordered;
    return ordered.filter((c) => c.instrumentKey === filter);
  }, [query, searchIndex, allCards, filter]);

  const handleInspectClause = (card: UnifiedClauseCard) => {
    onInspect({
      id: card.id,
      category: card.sourceLayer === 'internal_om' ? 'Uploaded Document' : 'Statutory Clause',
      title: `${card.sectionCode} — ${card.title}`,
      subtitle: `${card.instrumentLabel} · Effective ${formatEffectiveDate(card.effectiveDate)}`,
      valueFormatted: card.sectionCode,
      sourceDocId: card.sourceRef,
      dataStatus: card.documentType ?? card.sourceLayer,
      formulaOrNote: card.amendmentNote
        ? `${card.fullText}\n\nAmendment Note: ${card.amendmentNote}`
        : card.fullText,
      statutoryTriggers: card.triggerTags,
      formattedCitation: card.formattedCitation,
      tone: card.sourceLayer === 'internal_om' ? 'warning' : 'neutral',
    });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="flex items-center gap-1.5 text-[15px] font-semibold tracking-tight text-[#0F294A]">
          <BookOpen className="h-4 w-4 text-[#065F46]" />
          SOE Act &amp; Statutory Rulebook
        </h1>
        <span className="font-mono text-[11px] text-[#475569]">
          {dataset.statutory_corpus.length} public clauses · {dataset.internal_circulars.length} of your documents
        </span>
      </div>

      <div className="flex gap-1.5">
        {(['extracts', 'full'] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className={`rounded-sm border px-3 py-1.5 text-[12px] font-medium ${
              view === key
                ? 'border-[#0F294A] bg-[#0F294A] text-white'
                : 'border-[#E2E8F0] bg-[#FFFFFF] text-[#475569]'
            }`}
          >
            {key === 'extracts' ? 'Quoted extracts' : 'Full Acts (SOE Act, PFM Act)'}
          </button>
        ))}
      </div>

      {view === 'full' && <FullActsView onInsertCitation={onInsertCitation} />}

      {view === 'extracts' && (
        <>
          {/* Search & Instrument Filter Bar */}
          <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search law and your documents (e.g. guarantee stock, FRDLA 2%, Section 3)..."
                className="w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] py-2 pl-8 pr-3 text-[13px] text-[#0F172A] placeholder:text-[#64748B] focus:border-[#065F46] focus:bg-[#FFFFFF] focus:outline-none"
              />
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {INSTRUMENT_TABS.map((tab) => {
                const active = filter === tab.id;
                const count =
                  tab.id === 'ALL'
                    ? allCards.length
                    : allCards.filter((c) => c.instrumentKey === tab.id).length;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={`rounded-sm border px-2 py-1 text-[11px] font-medium transition-colors ${
                      active
                        ? 'border-[#065F46] bg-[#065F46] text-white'
                        : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#0F294A] hover:text-[#0F172A]'
                    }`}
                  >
                    {tab.label}
                    <span className={`ml-1 font-mono text-[10px] ${active ? 'text-white/80' : 'text-[#64748B]'}`}>
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Clause Cards */}
          <div className="space-y-2">
            {dataset.internal_circulars.length > 0 && (
              <p className="text-[10.5px] text-[#475569]">{CHANGE_CHECK_LIMIT}</p>
            )}
            {displayedCards.length === 0 ? (
              <div className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-4 py-8 text-center text-[13px] text-[#475569]">
                {filter !== 'ALL' && !allCards.some((c) => c.instrumentKey === filter)
                  ? 'No verified text is on file for this instrument. Checks that depend on it are reported as not checked.'
                  : 'No statutory clauses or documents match your current search and filter.'}
              </div>
            ) : (
              displayedCards.map((card) => {
                const isInternal = card.sourceLayer === 'internal_om';
                const isHighlightedAmendment = Boolean(
                  card.amendmentNote &&
                    (card.amendmentNote.includes('2026') || card.amendmentNote.toLowerCase().includes('ifrs') || card.amendmentNote.toLowerCase().includes('pswf')),
                );

                return (
                  <article
                    key={card.id}
                    onClick={() => handleInspectClause(card)}
                    className={`cursor-pointer rounded-sm border p-3 transition-colors hover:border-[#0F294A]/50 ${
                      isInternal
                        ? 'border-[#B45309]/45 bg-[#FFFBEB]'
                        : 'border-[#E2E8F0] bg-[#FFFFFF]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`rounded-sm border px-1.5 py-0.5 font-mono text-[11px] font-semibold ${
                              isInternal
                                ? 'border-[#B45309]/40 bg-[#FFFFFF] text-[#B45309]'
                                : 'border-[#0F294A]/25 bg-[#F8FAFC] text-[#0F294A]'
                            }`}
                          >
                            {card.sectionCode}
                          </span>
                          <span className="text-[11px] font-medium text-[#475569]">
                            {card.instrumentLabel}
                          </span>
                          <span className="font-mono text-[10px] text-[#64748B]">
                            Eff. {formatEffectiveDate(card.effectiveDate)}
                          </span>
                          <span className="font-mono text-[10px] text-[#64748B]">{card.sourceRef}</span>
                          {card.score !== undefined && (
                            <span className="font-mono text-[10px] text-[#065F46]">
                              score {card.score.toFixed(2)}
                            </span>
                          )}
                        </div>
                        <h3 className="mt-1 text-[13px] font-semibold text-[#0F172A]">{card.title}</h3>
                      </div>

                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInsertCitation(card.formattedCitation);
                        }}
                        className="inline-flex shrink-0 items-center gap-1 rounded-sm border border-[#065F46] bg-[#F0FDF4] px-2.5 py-1 text-[11px] font-medium text-[#065F46] hover:bg-[#065F46] hover:text-white transition-colors"
                      >
                        <PlusCircle className="h-3.5 w-3.5" />
                        Insert citation into draft
                      </button>
                    </div>

                    {card.passage && (
                      <p className="mt-1.5 rounded-sm border-l-2 border-[#B45309] bg-[#FFFFFF] px-2 py-1 text-[12px] leading-relaxed text-[#0F172A]">
                        <span className="font-semibold">{card.passageLabel}:</span> “{card.passage}”
                      </p>
                    )}

                    <p className="mt-1.5 whitespace-pre-line text-[13px] leading-relaxed text-[#0F172A]">
                      {card.fullText}
                    </p>

                    {card.amendmentNote && (
                      <div
                        className={`mt-2 rounded-sm border px-2 py-1 text-[11px] ${
                          isHighlightedAmendment
                            ? 'border-[#B45309]/40 bg-[#FFFBEB] text-[#B45309]'
                            : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]'
                        }`}
                      >
                        <span className="font-semibold">Amendment / Note:</span> {card.amendmentNote}
                      </div>
                    )}

                    {card.triggerTags.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1">
                        {card.triggerTags.map((tag) => (
                          <span
                            key={tag}
                            className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.2 font-mono text-[9.5px] text-[#475569]"
                          >
                            {tag}
                          </span>
                        ))}
                      </div>
                    )}
                  </article>
                );
              })
            )}
          </div>
        </>
      )}
    </div>
  );
}
