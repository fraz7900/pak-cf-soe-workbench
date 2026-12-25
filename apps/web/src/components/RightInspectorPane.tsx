import { useCallback, useEffect, useRef } from 'react';
import type {
  AnalystMissionRequest,
  AnalystResult,
  MergedWorkbenchDataset,
} from '@cf-workbench/domain-rules';
import { AlertTriangle, FileText, Info, PlusCircle, ShieldCheck, X } from 'lucide-react';
import { fieldName } from './fieldNames';
import type { InspectionRecord, InspectorTab } from '../types/workbench';
import { formatPct, getProvenanceBadge, NOT_REPORTED } from './Formatters';
import { BriefingSheetPane } from '../modules/analyst/BriefingSheetPane';
import type { CaseDraft } from '../modules/analyst/CaseForm';

interface RightInspectorPaneProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeYear: number;
  /** 'closed' is still rendered, so that printing the brief works from any screen. */
  readonly mode: 'page' | 'side' | 'closed';
  readonly onClose: () => void;
  readonly widthPx: number;
  readonly onWidthChange: (nextPx: number) => void;
  readonly activeTab: InspectorTab;
  readonly onTabChange: (tab: InspectorTab) => void;
  readonly inspectionRecord: InspectionRecord | null;
  readonly onInsertCitation: (citation: string) => void;
  readonly mission: AnalystMissionRequest;
  readonly onMissionChange: (patch: Partial<AnalystMissionRequest>) => void;
  readonly result: AnalystResult;
  readonly draftNotes: string;
  readonly onDraftNotesChange: (next: string) => void;
  readonly insertedCitations: readonly string[];
  readonly onRemoveCitation: (index: number) => void;
  readonly onOpenClause: (clauseId: string) => void;
  readonly caseDraft: CaseDraft;
  readonly onCaseChange: (patch: Partial<CaseDraft>) => void;
}

const MIN_WIDTH = 420;
const MAX_WIDTH = 560;

export function RightInspectorPane({
  dataset,
  activeYear,
  mode,
  onClose,
  widthPx,
  onWidthChange,
  activeTab,
  onTabChange,
  inspectionRecord,
  onInsertCitation,
  mission,
  onMissionChange,
  result,
  draftNotes,
  onDraftNotesChange,
  insertedCitations,
  onRemoveCitation,
  onOpenClause,
  caseDraft,
  onCaseChange,
}: RightInspectorPaneProps) {
  const draggingRef = useRef(false);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    draggingRef.current = true;
    document.body.style.cursor = 'col-resize';
    document.body.style.userSelect = 'none';
  }, []);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!draggingRef.current) return;
      const nextWidth = Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, window.innerWidth - e.clientX));
      onWidthChange(nextWidth);
    };
    const handleMouseUp = () => {
      if (!draggingRef.current) return;
      draggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [onWidthChange]);

  const macro = dataset.macro_frdla_params.find((m) => m.fiscal_year === activeYear) ?? null;

  return (
    <aside
      aria-label="Contextual inspector and policy drafter"
      style={mode === 'side' ? { width: `${widthPx}px` } : undefined}
      className={`print-only-root relative border-l border-[#E2E8F0] bg-[#FFFFFF] ${
        mode === 'closed' ? 'hidden' : mode === 'page' ? 'flex min-w-0 flex-1' : 'flex shrink-0 max-lg:!w-full'
      }`}
    >
      {/* Crisp 4px interactive drag handle */}
      {mode === 'side' && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize inspector pane"
          onMouseDown={handleMouseDown}
          className="no-print hidden w-[4px] shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-[#065F46]/40 lg:block"
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Persistent Top 2-Tab Toggle */}
        {mode !== 'page' && (
          <div className="no-print flex h-12 shrink-0 items-stretch border-b border-[#E2E8F0] bg-[#F8FAFC]">
            <button
              type="button"
              onClick={() => onTabChange('provenance')}
              className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 px-3 text-[14px] font-medium transition-colors ${
                activeTab === 'provenance'
                  ? 'border-[#065F46] bg-[#FFFFFF] text-[#065F46]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Source of a figure
            </button>
            <button
              type="button"
              onClick={() => onTabChange('drafter')}
              className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 border-l border-l-[#E2E8F0] px-3 text-[14px] font-medium transition-colors ${
                activeTab === 'drafter'
                  ? 'border-[#065F46] bg-[#FFFFFF] text-[#065F46]'
                  : 'border-transparent text-[#475569] hover:text-[#0F172A]'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Case note
              {insertedCitations.length > 0 && (
                <span className="rounded-sm border border-[#065F46]/30 bg-[#F0FDF4] px-1 font-mono text-[12px] text-[#065F46]">
                  {insertedCitations.length}
                </span>
              )}
            </button>
            {mode === 'side' && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close panel"
                className="flex w-12 shrink-0 items-center justify-center border-l border-[#E2E8F0] text-[#475569] hover:bg-[#F1F5F9] hover:text-[#0F172A]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {/* Scrollable Content */}
        <div className="ledger-scroll flex-1 overflow-y-auto p-3">
          <div className={mode === 'page' ? 'mx-auto max-w-[900px]' : undefined}>
          {activeTab === 'provenance' && (
            <div className="space-y-3">
              {inspectionRecord ? (
                <section className="rounded-sm border border-[#E2E8F0] border-t-2 border-t-[#0F294A] bg-[#FFFFFF] p-3">
                  <div className="flex items-start justify-between gap-2 border-b border-[#E2E8F0] pb-2">
                    <div>
                      <span className="inline-block rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-1.5 py-0.5 font-mono text-[12px] font-semibold uppercase text-[#475569]">
                        {inspectionRecord.category}
                      </span>
                      <h2 className="mt-1 text-[15.5px] font-semibold text-[#0F294A]">
                        {inspectionRecord.title}
                      </h2>
                      {inspectionRecord.subtitle && (
                        <p className="text-[13px] text-[#475569]">{inspectionRecord.subtitle}</p>
                      )}
                    </div>
                  </div>

                  {/* Primary Figure & YoY */}
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-2.5">
                    <div>
                      <div className="text-[12px] font-medium uppercase text-[#64748B]">
                        Current Value
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[19px] font-semibold tabular-nums ${
                          inspectionRecord.tone === 'critical'
                            ? 'text-[#B91C1C]'
                            : inspectionRecord.tone === 'positive'
                              ? 'text-[#15803D]'
                              : inspectionRecord.tone === 'warning'
                                ? 'text-[#B45309]'
                                : 'text-[#0F172A]'
                        }`}
                      >
                        {inspectionRecord.valueFormatted}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-medium uppercase text-[#64748B]">
                        Change on last year
                      </div>
                      <div className="mt-0.5 font-mono text-[14.5px] font-semibold tabular-nums text-[#0F172A]">
                        {inspectionRecord.yoyVariancePct !== null &&
                        inspectionRecord.yoyVariancePct !== undefined ? (
                          <span
                            className={
                              inspectionRecord.yoyVariancePct > 0
                                ? 'text-[#B45309]'
                                : 'text-[#15803D]'
                            }
                          >
                            {inspectionRecord.yoyVariancePct >= 0 ? '+' : ''}
                            {inspectionRecord.yoyVariancePct.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-[#64748B]">N/A</span>
                        )}
                      </div>
                      {inspectionRecord.priorValueFormatted && (
                        <div className="font-mono text-[12px] text-[#64748B]">
                          Prior: {inspectionRecord.priorValueFormatted}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Needs review amber guard */}
                  {inspectionRecord.missingEvidenceNote && (
                    <div
                      role="note"
                      className="mt-3 flex items-start gap-2 rounded-sm border border-[#B45309]/40 bg-[#FFFBEB] px-2.5 py-2 text-[13px] leading-snug text-[#B45309]"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]" />
                      <div>
                        <span className="font-semibold">Needs review:</span>{' '}
                        {inspectionRecord.missingEvidenceNote.replace(/^Needs review:\s*/i, '')}
                      </div>
                    </div>
                  )}

                  {/* Source Metadata */}
                  <dl className="mt-3 space-y-2 text-[14px]">
                    <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
                      <dt className="text-[#475569]">Source</dt>
                      <dd className="font-mono text-[13px] font-medium text-[#0F294A]">
                        {inspectionRecord.sourceDocId}
                      </dd>
                    </div>
                    {inspectionRecord.dataStatus && (
                      <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
                        <dt className="text-[#475569]">Status</dt>
                        <dd>
                          {(() => {
                            const b = getProvenanceBadge(inspectionRecord.dataStatus);
                            return (
                              <span
                                className={`rounded-sm border px-1.5 py-0.5 font-mono text-[12px] font-medium ${b.className}`}
                              >
                                {b.label}
                              </span>
                            );
                          })()}
                        </dd>
                      </div>
                    )}
                    <div>
                      <dt className="mb-1 text-[12.5px] font-semibold uppercase text-[#475569]">
                        How it is worked out
                      </dt>
                      <dd className="whitespace-pre-line rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-[14px] leading-relaxed text-[#0F172A]">
                        {inspectionRecord.formulaOrNote}
                      </dd>
                    </div>
                    {inspectionRecord.statutoryTriggers &&
                      inspectionRecord.statutoryTriggers.length > 0 && (
                        <div>
                          <dt className="mb-1 text-[12.5px] font-semibold uppercase text-[#475569]">
                            Related Statutory Triggers
                          </dt>
                          <dd className="flex flex-wrap gap-1">
                            {inspectionRecord.statutoryTriggers.map((t) => (
                              <span
                                key={t}
                                className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[12px] text-[#0F294A]"
                              >
                                {t}
                              </span>
                            ))}
                          </dd>
                        </div>
                      )}
                  </dl>

                  {/* Expandable Line-Item Decomposition */}
                  {inspectionRecord.components && inspectionRecord.components.length > 0 && (
                    <details
                      open
                      className="mt-3 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF]"
                    >
                      <summary className="cursor-pointer select-none border-b border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-1.5 text-[13px] font-semibold uppercase tracking-wide text-[#0F294A]">
                        Line-Item Decomposition ({inspectionRecord.components.length})
                      </summary>
                      <div className="ledger-scroll overflow-x-auto">
                        <table className="w-full border-collapse text-left text-[13px]">
                          <thead>
                            <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[12px] font-semibold uppercase text-[#64748B]">
                              <th className="px-2 py-1">Component</th>
                              <th className="px-2 py-1 text-right">Value</th>
                              <th className="px-2 py-1 text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E2E8F0]">
                            {inspectionRecord.components.map((comp) => {
                              const badge = comp.dataStatus ? getProvenanceBadge(comp.dataStatus) : null;
                              return (
                                <tr key={comp.label} className="even:bg-[#F8FAFC]/60">
                                  <td className="px-2 py-1 text-[#0F172A]">
                                    <div className="font-medium">{comp.label}</div>
                                    <div className="font-mono text-[12px] text-[#64748B]">
                                      {comp.sourceDocId}
                                      {comp.note ? ` · ${comp.note}` : ''}
                                    </div>
                                  </td>
                                  <td className="whitespace-nowrap px-2 py-1 text-right font-mono font-medium tabular-nums text-[#0F172A]">
                                    {comp.valueFormatted}
                                  </td>
                                  <td className="whitespace-nowrap px-2 py-1 text-right">
                                    {badge ? (
                                      <span
                                        className={`inline-block rounded-sm border px-1 py-0.5 font-mono text-[12px] font-medium ${badge.className}`}
                                      >
                                        {badge.label}
                                      </span>
                                    ) : (
                                      <span className="font-mono text-[12px] text-[#64748B]">—</span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </details>
                  )}

                  {/* Primary 1-Click Citation Action */}
                  <div className="mt-3 border-t border-[#E2E8F0] pt-3">
                    <button
                      type="button"
                      onClick={() => onInsertCitation(inspectionRecord.formattedCitation)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-[#065F46] bg-[#065F46] px-3 py-2 text-[14px] font-medium text-white hover:bg-[#054d39]"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Insert citation into draft
                    </button>
                    <p className="mt-1.5 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 font-mono text-[12px] text-[#475569]">
                      {inspectionRecord.formattedCitation}
                    </p>
                  </div>
                </section>
              ) : (
                <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
                  <div className="flex items-center gap-2 border-b border-[#E2E8F0] pb-2">
                    <Info className="h-4 w-4 text-[#0F294A]" />
                    <h2 className="text-[14.5px] font-semibold text-[#0F294A]">
                      Figures behind FY{activeYear}
                    </h2>
                  </div>
                  <p className="mt-2 text-[14px] leading-relaxed text-[#475569]">
                    Click a figure to see where it comes from and to quote it in your case note.
                  </p>
                  {macro && (
                    <dl className="mt-3 space-y-1.5 border-t border-[#E2E8F0] pt-2.5 text-[13px]">
                      <div className="flex justify-between">
                        <dt className="text-[#475569]">Nominal GDP Baseline</dt>
                        <dd className="font-mono font-medium tabular-nums text-[#0F172A]">
                          {macro.nominal_gdp_pkr_b === null
                            ? NOT_REPORTED
                            : `PKR ${macro.nominal_gdp_pkr_b.toLocaleString('en-US')}B`}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#475569]">USD / PKR (EoP)</dt>
                        <dd className="font-mono font-medium tabular-nums text-[#0F172A]">
                          {macro.usd_pkr_eop?.toFixed(1) ?? NOT_REPORTED}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#475569]">6M KIBOR / SOFR 180-day avg</dt>
                        <dd className="font-mono font-medium tabular-nums text-[#0F172A]">
                          {formatPct(macro.kibor_6m_pct, 2)} / {formatPct(macro.sofr_6m_pct, 2)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#475569]">FRDLA Macro Source</dt>
                        <dd className="font-mono text-[13px] text-[#0F294A]">
                          {macro.source_doc_id}
                        </dd>
                      </div>
                      {Object.entries(macro.field_sources).map(([field, ref]) => (
                        <div key={field} className="flex justify-between gap-2">
                          <dt className="truncate text-[#475569]">{fieldName(field)}</dt>
                          <dd className="shrink-0 font-mono text-[13px] text-[#0F294A]">{ref}</dd>
                        </div>
                      ))}
                    </dl>
                  )}
                </section>
              )}
            </div>
          )}

          {activeTab === 'drafter' && (
            <BriefingSheetPane
              dataset={dataset}
              mission={mission}
              onMissionChange={onMissionChange}
              result={result}
              draftNotes={draftNotes}
              onDraftNotesChange={onDraftNotesChange}
              insertedCitations={insertedCitations}
              onRemoveCitation={onRemoveCitation}
              onOpenClause={onOpenClause}
              caseDraft={caseDraft}
              onCaseChange={onCaseChange}
            />
          )}
          </div>
        </div>
      </div>
    </aside>
  );
}
