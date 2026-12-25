import { useState } from 'react';
import type {
  AnalystMissionRequest,
  AnalystResult,
  BoardAgendaItem,
  CfDesk,
  ComplianceActionType,
  MergedWorkbenchDataset,
  MissionType,
} from '@cf-workbench/domain-rules';
import { CASE_HEADING, PASSAGES_HEADING, PSWF_SOE_ID, reservedAgendaItems } from '@cf-workbench/domain-rules';
import { Check, ChevronDown, ChevronRight, Copy, FileDown, Printer, X } from 'lucide-react';
import { downloadBriefDocx } from '../../lib/docxExport';
import { CaseForm, type CaseDraft } from './CaseForm';
import { OfficeExportPanel } from './OfficeExportPanel';
import { caseDetailsFrom } from './missionState';
import { FundAssetControl } from './FundAssetControl';
import { GateList } from './GateList';
import {
  getProvenanceBadge,
  getVerdictStyle,
} from '../../components/Formatters';

interface BriefingSheetPaneProps {
  readonly dataset: MergedWorkbenchDataset;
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

const MISSION_OPTIONS: readonly { readonly value: MissionType; readonly label: string }[] = [
  { value: 'ecc_summary', label: 'ECC / CCoSOE Views' },
  { value: 'board_brief', label: 'Board Risk Brief' },
  { value: 'statement_audit', label: 'Statement Audit' },
  { value: 'desk_brief', label: 'Desk Portfolio Note' },
];

const ACTION_OPTIONS: readonly { readonly value: ComplianceActionType; readonly label: string }[] = [
  { value: 'Sovereign_Guarantee', label: 'Sovereign Guarantee' },
  { value: 'PSO_Subsidy', label: 'PSO Subsidy' },
  { value: 'Equity_Injection', label: 'Equity Injection' },
  { value: 'CDL_Restructuring', label: 'CDL Restructuring' },
  { value: 'Portfolio_Review', label: 'Portfolio Review' },
];

const BOARD_AGENDA_OPTIONS: readonly {
  readonly value: BoardAgendaItem;
  readonly label: string;
  readonly reserved: boolean;
}[] = [
  { value: 'CEO_Appointment_Removal', label: 'CEO Appointment / Removal', reserved: true },
  { value: 'SCI_Business_Plan', label: 'SCI / 3-Year Business Plan', reserved: true },
  { value: 'Annual_Budget', label: 'Annual Budget', reserved: true },
  { value: 'Sale_Sizeable_Assets', label: 'Sale of Sizeable Assets', reserved: true },
  { value: 'Sale_Company_Assets', label: 'Sale of Company Assets', reserved: true },
  { value: 'Routine_Operations', label: 'Routine Operations', reserved: false },
];

/** A brief section shown as written, without the markdown emphasis marks. */
function TextSection({ title, body }: { readonly title: string; readonly body: string }) {
  return (
    <div className="mt-3">
      <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">{title}</h3>
      <p className="mt-1.5 whitespace-pre-line break-words text-[11px] text-[#0F172A]">
        {body.replace(/\*\*/g, '')}
      </p>
    </div>
  );
}

export function BriefingSheetPane({
  dataset,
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
}: BriefingSheetPaneProps) {
  const [auditOpen, setAuditOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [keywordInput, setKeywordInput] = useState((mission.queryKeywords ?? []).join(', '));

  const verdictStyle = getVerdictStyle(result.verdict);
  const scopeSection = result.brief.sections.find((sec) => sec.heading.startsWith('0.'));
  const recommendationSection = result.brief.sections.find((sec) => sec.heading.startsWith('3.'));
  const sourceCitations = result.brief.citations.filter((c) => c.startsWith('[source document]'));
  const caseSection = result.brief.sections.find((sec) => sec.heading === CASE_HEADING);
  const passagesSection = result.brief.sections.find((sec) => sec.heading === PASSAGES_HEADING);
  const selectedAgenda = mission.boardAgendaItems ?? [];
  const hasReservedChecked = reservedAgendaItems(selectedAgenda).length > 0;
  const targetSoe = dataset.soes_master.find((s) => s.soe_id === mission.soeId);
  const isFundEntity = Boolean(targetSoe?.in_pswf_schedule_i) || targetSoe?.soe_id === PSWF_SOE_ID;

  const draftOwner =
    mission.missionType === 'desk_brief' ? `${mission.desk ?? 'all desks'} portfolio` : (targetSoe?.short_name ?? 'no company');

  const toggleAgendaItem = (item: BoardAgendaItem) => {
    const next = selectedAgenda.includes(item)
      ? selectedAgenda.filter((i) => i !== item)
      : [...selectedAgenda, item];
    onMissionChange({ boardAgendaItems: next });
  };

  const buildCombinedResult = (): AnalystResult => {
    const extraBlocks: string[] = [];
    if (draftNotes.trim()) {
      extraBlocks.push(`## Officer's Draft Notes & Cabinet Summary\n\n${draftNotes.trim()}`);
    }
    if (insertedCitations.length > 0) {
      extraBlocks.push(
        `## Inserted Source & Statutory Citations\n\n${insertedCitations.map((c) => `- ${c}`).join('\n')}`,
      );
    }
    if (extraBlocks.length === 0) return result;
    const appendedMd = `${result.brief.markdown}\n\n${extraBlocks.join('\n\n')}`;
    const appendedSummary = draftNotes.trim()
      ? `${result.brief.executiveSummary}\n\nOfficer's Draft Note: ${draftNotes.trim()}`
      : result.brief.executiveSummary;
    return {
      ...result,
      brief: {
        ...result.brief,
        citations: [...result.brief.citations, ...insertedCitations.map((c) => `[inserted by officer] ${c}`)],
        executiveSummary: appendedSummary,
        markdown: appendedMd,
      },
    };
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(buildCombinedResult().brief.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      setExportError(null);
    } catch {
      setCopied(false);
      setExportError('Copy failed: the clipboard still holds what it held before.');
    }
  };

  const handleExportDocx = async () => {
    setExporting(true);
    try {
      await downloadBriefDocx(buildCombinedResult());
      setExportError(null);
    } catch {
      setExportError('Word export failed: no file was saved.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Compact Mission & Sec. 22(2) Controls */}
      <section className="no-print rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
        <div className="mb-2 flex items-center justify-between border-b border-[#E2E8F0] pb-1.5">
          <h2 className="text-[11px] font-semibold uppercase tracking-wide text-[#0F294A]">
            Mission &amp; Governance Controls
          </h2>
          <span className="font-mono text-[10px] text-[#64748B]">Deterministic</span>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block text-[10.5px] font-medium text-[#475569]">
            Mission
            <select
              value={mission.missionType}
              onChange={(e) => {
                const nextType = e.target.value as MissionType;
                onMissionChange({
                  missionType: nextType,
                  actionType:
                    nextType === 'board_brief'
                      ? 'Board_Agenda'
                      : nextType === 'ecc_summary'
                        ? 'Sovereign_Guarantee'
                        : 'Portfolio_Review',
                });
              }}
              className="mt-0.5 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[12px] font-normal text-[#0F172A] focus:border-[#065F46] focus:outline-none"
            >
              {MISSION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          {mission.missionType === 'desk_brief' ? (
            <label className="block text-[10.5px] font-medium text-[#475569]">
              Target desk
              <select
                value={mission.desk ?? ''}
                onChange={(e) => onMissionChange({ desk: (e.target.value || undefined) as CfDesk | undefined })}
                className="mt-0.5 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[12px] font-normal text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              >
                <option value="">All desks</option>
                <option value="CF-I">CF-I</option>
                <option value="CF-II">CF-II</option>
                <option value="CF-III">CF-III</option>
                <option value="CF-IV">CF-IV</option>
              </select>
            </label>
          ) : (
            <label className="block text-[10.5px] font-medium text-[#475569]">
              Target SOE
              <select
                value={mission.soeId ?? dataset.soes_master[0]?.soe_id ?? ''}
                onChange={(e) => onMissionChange({ soeId: e.target.value })}
                className="mt-0.5 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[12px] font-normal text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              >
                {dataset.soes_master.map((s) => (
                  <option key={s.soe_id} value={s.soe_id}>
                    {s.cf_desk ? `${s.short_name} (${s.cf_desk})` : s.short_name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {mission.missionType === 'ecc_summary' && (
            <label className="block text-[10.5px] font-medium text-[#475569] sm:col-span-2">
              ECC / CCoSOE action type
              <select
                value={mission.actionType ?? 'Sovereign_Guarantee'}
                onChange={(e) =>
                  onMissionChange({ actionType: e.target.value as ComplianceActionType })
                }
                className="mt-0.5 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[12px] font-normal text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {mission.missionType !== 'desk_brief' && isFundEntity && (
            <FundAssetControl
              value={mission.fundAssetUse}
              onChange={(fundAssetUse) => onMissionChange({ fundAssetUse })}
            />
          )}

          {mission.missionType === 'board_brief' && (
            <div className="sm:col-span-2">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[10.5px]">
                <span className="font-medium text-[#475569]">Board agenda items</span>
                {targetSoe?.in_pswf_schedule_i && selectedAgenda.includes('CEO_Appointment_Removal') && (
                  <span className="rounded-sm border border-[#B45309]/40 bg-[#FFFBEB] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#92400E]">
                    SOE Policy para 26: three-fourths majority for CEO
                  </span>
                )}
                {hasReservedChecked && !isFundEntity && (
                  <span className="rounded-sm border border-[#B91C1C]/40 bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[#B91C1C]">
                    Sec. 22(2): three-fourths majority required
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {BOARD_AGENDA_OPTIONS.map((opt) => {
                  const checked = selectedAgenda.includes(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-sm border px-2 py-1 text-[11px] ${
                        checked && opt.reserved && !isFundEntity
                          ? 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]'
                          : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#0F172A]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAgendaItem(opt.value)}
                        className="accent-[#065F46]"
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {mission.missionType !== 'desk_brief' && (
            <CaseForm
              company={targetSoe?.short_name ?? 'no company'}
              value={caseDraft}
              onChange={onCaseChange}
            />
          )}

          <label className="block text-[10.5px] font-medium text-[#475569] sm:col-span-2">
            Words to look for in the law and your documents
            <input
              type="text"
              value={keywordInput}
              placeholder="e.g. guarantee, tariff, pswf, pension"
              onChange={(e) => {
                setKeywordInput(e.target.value);
                const kws = e.target.value
                  .split(',')
                  .map((s) => s.trim())
                  .filter(Boolean);
                onMissionChange({ queryKeywords: kws });
              }}
              className="mt-0.5 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[12px] font-normal text-[#0F172A] placeholder:text-[#64748B] focus:border-[#065F46] focus:outline-none"
            />
          </label>
        </div>

        {exportError && (
          <p role="alert" className="rounded-sm border border-[#B91C1C]/40 bg-[#FEF2F2] p-2 text-[12px] text-[#B91C1C]">
            {exportError}
          </p>
        )}

        {/* Live Officer Draft Notes & Inserted Citations Strip */}
        <div className="mt-2.5 border-t border-[#E2E8F0] pt-2.5">
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="officer-draft-notes"
              className="text-[10.5px] font-semibold uppercase tracking-wide text-[#0F294A]"
            >
              Officer&apos;s Draft Notes / Cabinet Summary — kept for {draftOwner}
            </label>
            <span className="font-mono text-[9.5px] text-[#64748B]">14px prose</span>
          </div>
          {insertedCitations.length > 0 && (
            <div className="mb-1.5 flex flex-wrap gap-1">
              {insertedCitations.map((cit, idx) => (
                <span
                  key={`${cit}-${idx}`}
                  className="inline-flex max-w-full items-center gap-1 rounded-sm border border-[#065F46]/30 bg-[#F0FDF4] px-1.5 py-0.5 font-mono text-[10px] text-[#065F46]"
                >
                  <span className="truncate">{cit}</span>
                  <button
                    type="button"
                    aria-label="Remove citation"
                    onClick={() => onRemoveCitation(idx)}
                    className="shrink-0 hover:text-[#B91C1C]"
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </span>
              ))}
            </div>
          )}
          <textarea
            id="officer-draft-notes"
            rows={4}
            value={draftNotes}
            onChange={(e) => onDraftNotesChange(e.target.value)}
            placeholder="Click 'Insert citation into draft' on any KPI, metric, or statutory clause, or type Cabinet/ECC observations here..."
            className="prose-editor w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-2 text-[#0F172A] placeholder:text-[#64748B] focus:border-[#065F46] focus:bg-[#FFFFFF] focus:outline-none"
          />
        </div>

        {/* Action Toolbar */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5 border-t border-[#E2E8F0] pt-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportDocx()}
            className="inline-flex items-center gap-1 rounded-sm border border-[#065F46] bg-[#065F46] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#054d39] disabled:opacity-60"
          >
            <FileDown className="h-3.5 w-3.5" />
            {exporting ? 'Exporting...' : 'Export DOCX'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#15803D]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[#475569]" />
                Copy MD
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-sm border border-[#0F294A] bg-[#0F294A] px-2 py-1.5 text-[11px] font-medium text-white hover:bg-[#173964]"
          >
            <Printer className="h-3.5 w-3.5" />
            Print Brief
          </button>
        </div>

        <OfficeExportPanel
          result={result}
          officer={{
            notes: draftNotes,
            citations: insertedCitations,
            caseDetails:
              mission.missionType === 'desk_brief'
                ? undefined
                : caseDetailsFrom(mission.soeId ?? dataset.soes_master[0]?.soe_id, caseDraft),
          }}
        />
      </section>

      {/* Official Briefing Paper Preview */}
      <article className="briefing-sheet rounded-sm border border-[#E2E8F0] border-t-[3px] border-t-[#0F294A] bg-[#FFFFFF] px-4 py-4">
        <header className="border-b border-[#E2E8F0] pb-2 text-center">
          <div className="text-[12px] font-bold tracking-wider text-[#0F294A]">
            GOVERNMENT OF PAKISTAN
          </div>
          <div className="mt-0.5 text-[10.5px] font-semibold uppercase tracking-wide text-[#475569]">
            Finance Division (Corporate Finance Wing)
          </div>
        </header>

        <h1 className="mt-3 text-[15px] font-semibold leading-snug text-[#0F172A]">
          {result.brief.title}
        </h1>

        <dl className="mt-2.5 grid grid-cols-1 gap-x-3 gap-y-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 py-2 text-[11px] sm:grid-cols-2">
          <div>
            <dt className="text-[#64748B]">File Ref</dt>
            <dd className="font-mono font-medium text-[#0F172A]">{result.brief.fileRef}</dd>
          </div>
          <div>
            <dt className="text-[#64748B]">Date</dt>
            <dd className="font-mono text-[#0F172A]">{result.brief.date}</dd>
          </div>
          <div>
            <dt className="text-[#64748B]">Desk</dt>
            <dd className="font-medium text-[#0F172A]">{result.brief.desk}</dd>
          </div>
          <div>
            <dt className="text-[#64748B]">Subject</dt>
            <dd className="font-medium text-[#0F172A]">{result.brief.subject}</dd>
          </div>
        </dl>

        {/* Verdict Stamp */}
        <div
          className={`mt-2.5 rounded-sm border border-l-4 px-2.5 py-1.5 text-[11.5px] ${verdictStyle.className}`}
          style={{ borderLeftColor: verdictStyle.borderColor }}
        >
          <span className="mr-2 font-mono text-[9.5px] font-medium uppercase opacity-80">
            Determination
          </span>
          <span className="font-semibold">{verdictStyle.label}</span>
        </div>

        {caseSection && <TextSection title={caseSection.heading} body={caseSection.body} />}

        {/* Executive Summary */}
        <div className="mt-3">
          <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">
            Executive summary
          </h3>
          <p className="mt-1.5 text-[12px] leading-relaxed text-[#0F172A]">
            {result.brief.executiveSummary.replace(/\*\*/g, '')}
          </p>
          {insertedCitations.length > 0 && (
            <ul className="mt-2 hidden list-disc pl-4 text-[11px] text-[#0F172A] print:block">
              {insertedCitations.map((c) => (
                <li key={c}>Inserted citation: {c}</li>
              ))}
            </ul>
          )}
          {draftNotes.trim() && (
            <div className="mt-2 rounded-sm border border-[#065F46]/30 bg-[#F0FDF4]/60 p-2 text-[12px] leading-relaxed text-[#0F172A]">
              <div className="mb-0.5 font-mono text-[9.5px] font-semibold uppercase text-[#065F46]">
                Officer&apos;s Draft Notes
              </div>
              <div className="whitespace-pre-line">{draftNotes.trim()}</div>
            </div>
          )}
        </div>

        {/* Data gaps: what the brief could not use or check */}
        {(scopeSection || result.uncheckedDiagnostics.length > 0) && (
          <div className="mt-3">
            <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">
              Data gaps and diagnostics not checked
            </h3>
            {scopeSection && (
              <p className="mt-1.5 whitespace-pre-line text-[11px] text-[#475569]">{scopeSection.body}</p>
            )}
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-[#475569]">
              {result.uncheckedDiagnostics.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Compliance Gates */}
        <div className="mt-3">
          <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">
            Statutory and internal circular gates
          </h3>
          <GateList gates={result.compliance.gates} onOpenClause={onOpenClause} />
        </div>

        {passagesSection && <TextSection title={passagesSection.heading} body={passagesSection.body} />}

        {/* Flags and required actions: printed, so they must be on the page */}
        {result.anomalies.length > 0 && (
          <div className="mt-3">
            <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">
              Financial risk flags
            </h3>
            <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-[#0F172A]">
              {result.anomalies.map((a) => (
                <li key={`${a.title}-${a.detail}`}>
                  <span className="font-semibold">
                    [{a.severity.toUpperCase()}] {a.title}:
                  </span>{' '}
                  {a.detail}
                </li>
              ))}
            </ul>
          </div>
        )}

        {recommendationSection && (
          <div className="mt-3">
            <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">
              Recommendation and required actions
            </h3>
            <p className="mt-1.5 whitespace-pre-line text-[11px] text-[#0F172A]">
              {recommendationSection.body.replace(/\*\*/g, '')}
            </p>
          </div>
        )}

        {/* Bordered Financial Tables */}
        {result.brief.tables.map((tbl) => (
          <div key={tbl.title} className="mt-3">
            <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">
              {tbl.title}
            </h3>
            <div className="ledger-scroll mt-1.5 overflow-x-auto rounded-sm border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] font-semibold text-[#475569]">
                    {tbl.headers.map((h) => (
                      <th key={h} className="px-2 py-1">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {tbl.rows.map((row, idx) => (
                    <tr key={idx} className="even:bg-[#F8FAFC]/60">
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`px-2 py-1 font-mono tabular-nums ${
                            ci === 0 ? 'font-sans font-medium text-[#0F172A]' : 'text-[#0F172A]'
                          }`}
                        >
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        {sourceCitations.length > 0 && (
          <div className="mt-3">
            <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">
              Source documents
            </h3>
            <ul className="mt-1.5 space-y-0.5 font-mono text-[10px] text-[#475569]">
              {sourceCitations.map((cite) => (
                <li key={cite}>{cite.replace('[source document] ', '')}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Citations */}
        {result.legalHits.length > 0 && (
          <div className="mt-3">
            <h3 className="border-b border-[#E2E8F0] pb-1 text-[12px] font-semibold text-[#0F294A]">
              Ranked statute and document citations
            </h3>
            <ul className="mt-1.5 space-y-1 text-[11px]">
              {result.legalHits.map((hit) => {
                const badge = getProvenanceBadge(hit.documentType ?? hit.sourceLayer);
                return (
                  <li
                    key={hit.id}
                    className={`rounded-sm border px-2 py-1 ${
                      hit.sourceLayer === 'internal_om'
                        ? 'border-[#B45309]/40 bg-[#FFFBEB]'
                        : 'border-[#E2E8F0] bg-[#F8FAFC]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-medium text-[#0F172A]">{hit.title}</span>
                      <span className={`rounded-sm border px-1 py-0.2 font-mono text-[9px] ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <span className="font-mono text-[10px] text-[#475569]">{hit.citationRef}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Collapsible Deterministic Audit Trail */}
        <div className="no-print mt-3 border-t border-[#E2E8F0] pt-2">
          <button
            type="button"
            onClick={() => setAuditOpen((o) => !o)}
            className="flex w-full items-center justify-between text-left text-[11px] font-semibold text-[#0F172A]"
          >
            <span>Deterministic audit trail ({result.auditTrail.length} steps)</span>
            {auditOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[#475569]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[#475569]" />
            )}
          </button>
          {auditOpen && (
            <ol className="mt-1.5 space-y-1">
              {result.auditTrail.map((step) => (
                <li
                  key={step.step}
                  className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[10px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-semibold text-[#0F294A]">
                      Step {step.step}: {step.tool}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {step.provenance.map((p) => {
                        const b = getProvenanceBadge(p);
                        return (
                          <span key={p} className={`rounded-sm border px-1 py-0.2 text-[9px] ${b.className}`}>
                            {b.label}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mt-0.5 text-[#475569]">In: {step.inputsSummary}</div>
                  <div className="text-[#0F172A]">Out: {step.outputsSummary}</div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </article>
    </div>
  );
}
