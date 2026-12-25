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
      className={`print-only-root relative border-l border-line bg-surface ${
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
          className="no-print hidden w-[4px] shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-treasury/40 lg:block"
        />
      )}

      <div className="flex min-w-0 flex-1 flex-col overflow-hidden">
        {/* Persistent Top 2-Tab Toggle */}
        {mode !== 'page' && (
          <div className="no-print flex h-12 shrink-0 items-stretch border-b border-line bg-page">
            <button
              type="button"
              onClick={() => onTabChange('provenance')}
              className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 px-3 text-[14px] font-medium transition-colors ${
                activeTab === 'provenance'
                  ? 'border-treasury bg-surface text-treasury'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Source of a figure
            </button>
            <button
              type="button"
              onClick={() => onTabChange('drafter')}
              className={`flex flex-1 items-center justify-center gap-1.5 border-b-2 border-l border-l-line px-3 text-[14px] font-medium transition-colors ${
                activeTab === 'drafter'
                  ? 'border-treasury bg-surface text-treasury'
                  : 'border-transparent text-muted hover:text-ink'
              }`}
            >
              <FileText className="h-3.5 w-3.5" />
              Case note
              {insertedCitations.length > 0 && (
                <span className="rounded-sm border border-treasury/30 bg-gain-wash px-1 font-mono text-[12px] text-treasury">
                  {insertedCitations.length}
                </span>
              )}
            </button>
            {mode === 'side' && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close panel"
                className="flex w-12 shrink-0 items-center justify-center border-l border-line text-muted hover:bg-wash hover:text-ink"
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
                <section className="rounded-sm border border-line border-t-2 border-t-navy bg-surface p-3">
                  <div className="flex items-start justify-between gap-2 border-b border-line pb-2">
                    <div>
                      <span className="inline-block rounded-sm border border-line bg-page px-1.5 py-0.5 font-mono text-[12px] font-semibold uppercase text-muted">
                        {inspectionRecord.category}
                      </span>
                      <h2 className="mt-1 text-[15.5px] font-semibold text-navy">
                        {inspectionRecord.title}
                      </h2>
                      {inspectionRecord.subtitle && (
                        <p className="text-[13px] text-muted">{inspectionRecord.subtitle}</p>
                      )}
                    </div>
                  </div>

                  {/* Primary Figure & YoY */}
                  <div className="mt-3 grid grid-cols-2 gap-2 rounded-sm border border-line bg-page p-2.5">
                    <div>
                      <div className="text-[12px] font-medium uppercase text-subtle">
                        Current Value
                      </div>
                      <div
                        className={`mt-0.5 font-mono text-[19px] font-semibold tabular-nums ${
                          inspectionRecord.tone === 'critical'
                            ? 'text-breach'
                            : inspectionRecord.tone === 'positive'
                              ? 'text-gain'
                              : inspectionRecord.tone === 'warning'
                                ? 'text-seal'
                                : 'text-ink'
                        }`}
                      >
                        {inspectionRecord.valueFormatted}
                      </div>
                    </div>
                    <div>
                      <div className="text-[12px] font-medium uppercase text-subtle">
                        Change on last year
                      </div>
                      <div className="mt-0.5 font-mono text-[14.5px] font-semibold tabular-nums text-ink">
                        {inspectionRecord.yoyVariancePct !== null &&
                        inspectionRecord.yoyVariancePct !== undefined ? (
                          <span
                            className={
                              inspectionRecord.yoyVariancePct > 0
                                ? 'text-seal'
                                : 'text-gain'
                            }
                          >
                            {inspectionRecord.yoyVariancePct >= 0 ? '+' : ''}
                            {inspectionRecord.yoyVariancePct.toFixed(1)}%
                          </span>
                        ) : (
                          <span className="text-subtle">N/A</span>
                        )}
                      </div>
                      {inspectionRecord.priorValueFormatted && (
                        <div className="font-mono text-[12px] text-subtle">
                          Prior: {inspectionRecord.priorValueFormatted}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Needs review amber guard */}
                  {inspectionRecord.missingEvidenceNote && (
                    <div
                      role="note"
                      className="mt-3 flex items-start gap-2 rounded-sm border border-seal/40 bg-seal-wash px-2.5 py-2 text-[13px] leading-snug text-seal"
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-seal" />
                      <div>
                        <span className="font-semibold">Needs review:</span>{' '}
                        {inspectionRecord.missingEvidenceNote.replace(/^Needs review:\s*/i, '')}
                      </div>
                    </div>
                  )}

                  {/* Source Metadata */}
                  <dl className="mt-3 space-y-2 text-[14px]">
                    <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
                      <dt className="text-muted">Source</dt>
                      <dd className="font-mono text-[13px] font-medium text-navy">
                        {inspectionRecord.sourceDocId}
                      </dd>
                    </div>
                    {inspectionRecord.dataStatus && (
                      <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
                        <dt className="text-muted">Status</dt>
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
                      <dt className="mb-1 text-[12.5px] font-semibold uppercase text-muted">
                        How it is worked out
                      </dt>
                      <dd className="whitespace-pre-line rounded-sm border border-line bg-page p-2 text-[14px] leading-relaxed text-ink">
                        {inspectionRecord.formulaOrNote}
                      </dd>
                    </div>
                    {inspectionRecord.statutoryTriggers &&
                      inspectionRecord.statutoryTriggers.length > 0 && (
                        <div>
                          <dt className="mb-1 text-[12.5px] font-semibold uppercase text-muted">
                            Related Statutory Triggers
                          </dt>
                          <dd className="flex flex-wrap gap-1">
                            {inspectionRecord.statutoryTriggers.map((t) => (
                              <span
                                key={t}
                                className="rounded-sm border border-line bg-surface px-1.5 py-0.5 font-mono text-[12px] text-navy"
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
                      className="mt-3 rounded-sm border border-line bg-surface"
                    >
                      <summary className="cursor-pointer select-none border-b border-line bg-page px-2.5 py-1.5 text-[13px] font-semibold uppercase tracking-wide text-navy">
                        Line-Item Decomposition ({inspectionRecord.components.length})
                      </summary>
                      <div className="ledger-scroll overflow-x-auto">
                        <table className="data-table data-table-tight text-[13px]">
                          <thead>
                            <tr>
                              <th>Component</th>
                              <th className="text-right">Value</th>
                              <th className="text-right">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {inspectionRecord.components.map((comp) => {
                              const badge = comp.dataStatus ? getProvenanceBadge(comp.dataStatus) : null;
                              return (
                                <tr key={comp.label}>
                                  <td className="text-ink">
                                    <div className="font-medium">{comp.label}</div>
                                    <div className="font-mono text-[12px] text-subtle">
                                      {comp.sourceDocId}
                                      {comp.note ? ` · ${comp.note}` : ''}
                                    </div>
                                  </td>
                                  <td className="whitespace-nowrap text-right font-mono font-medium tabular-nums text-ink">
                                    {comp.valueFormatted}
                                  </td>
                                  <td className="whitespace-nowrap text-right">
                                    {badge ? (
                                      <span
                                        className={`inline-block rounded-sm border px-1 py-0.5 font-mono text-[12px] font-medium ${badge.className}`}
                                      >
                                        {badge.label}
                                      </span>
                                    ) : (
                                      <span className="font-mono text-[12px] text-subtle">—</span>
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
                  <div className="mt-3 border-t border-line pt-3">
                    <button
                      type="button"
                      onClick={() => onInsertCitation(inspectionRecord.formattedCitation)}
                      className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-treasury bg-treasury px-3 py-2 text-[14px] font-medium text-white hover:bg-treasury-dark"
                    >
                      <PlusCircle className="h-3.5 w-3.5" />
                      Insert citation into draft
                    </button>
                    <p className="mt-1.5 rounded-sm border border-line bg-page px-2 py-1 font-mono text-[12px] text-muted">
                      {inspectionRecord.formattedCitation}
                    </p>
                  </div>
                </section>
              ) : (
                <section className="rounded-sm border border-line bg-surface p-3">
                  <div className="flex items-center gap-2 border-b border-line pb-2">
                    <Info className="h-4 w-4 text-navy" />
                    <h2 className="text-[14.5px] font-semibold text-navy">
                      Figures behind FY{activeYear}
                    </h2>
                  </div>
                  <p className="mt-2 text-[14px] leading-relaxed text-muted">
                    Click a figure to see where it comes from and to quote it in your case note.
                  </p>
                  {macro && (
                    <dl className="mt-3 space-y-1.5 border-t border-line pt-2.5 text-[13px]">
                      <div className="flex justify-between">
                        <dt className="text-muted">Nominal GDP Baseline</dt>
                        <dd className="font-mono font-medium tabular-nums text-ink">
                          {macro.nominal_gdp_pkr_b === null
                            ? NOT_REPORTED
                            : `PKR ${macro.nominal_gdp_pkr_b.toLocaleString('en-US')}B`}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-muted">USD / PKR (EoP)</dt>
                        <dd className="font-mono font-medium tabular-nums text-ink">
                          {macro.usd_pkr_eop?.toFixed(1) ?? NOT_REPORTED}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-muted">6M KIBOR / SOFR 180-day avg</dt>
                        <dd className="font-mono font-medium tabular-nums text-ink">
                          {formatPct(macro.kibor_6m_pct, 2)} / {formatPct(macro.sofr_6m_pct, 2)}
                        </dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-muted">FRDLA Macro Source</dt>
                        <dd className="font-mono text-[13px] text-navy">
                          {macro.source_doc_id}
                        </dd>
                      </div>
                      {Object.entries(macro.field_sources).map(([field, ref]) => (
                        <div key={field} className="flex justify-between gap-2">
                          <dt className="truncate text-muted">{fieldName(field)}</dt>
                          <dd className="shrink-0 font-mono text-[13px] text-navy">{ref}</dd>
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
