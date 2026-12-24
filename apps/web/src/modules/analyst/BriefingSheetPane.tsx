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
import { Check, ChevronDown, ChevronRight, Copy, FileDown, Printer } from 'lucide-react';
import { downloadBriefDocx } from '../../lib/docxExport';
import {
  getGateStatusClass,
  getProvenanceBadge,
  getVerdictStyle,
} from '../../components/Formatters';

interface BriefingSheetPaneProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly mission: AnalystMissionRequest;
  readonly onMissionChange: (patch: Partial<AnalystMissionRequest>) => void;
  readonly result: AnalystResult;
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
  { value: 'Routine_Operations', label: 'Routine Operations', reserved: false },
];

export function BriefingSheetPane({
  dataset,
  mission,
  onMissionChange,
  result,
}: BriefingSheetPaneProps) {
  const [auditOpen, setAuditOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [keywordInput, setKeywordInput] = useState((mission.queryKeywords ?? []).join(', '));

  const verdictStyle = getVerdictStyle(result.verdict);
  const selectedAgenda = mission.boardAgendaItems ?? [];
  const hasReservedChecked = selectedAgenda.some((item) => item !== 'Routine_Operations');

  const toggleAgendaItem = (item: BoardAgendaItem) => {
    const next = selectedAgenda.includes(item)
      ? selectedAgenda.filter((i) => i !== item)
      : [...selectedAgenda, item];
    onMissionChange({ boardAgendaItems: next });
  };

  const handleCopyMarkdown = async () => {
    try {
      await navigator.clipboard.writeText(result.brief.markdown);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const handleExportDocx = async () => {
    setExporting(true);
    try {
      await downloadBriefDocx(result);
    } finally {
      setExporting(false);
    }
  };

  return (
    <aside className="flex flex-col gap-3">
      {/* Compact Analyst Mission Bar (hidden when printing) */}
      <section className="no-print border border-[var(--rule-hairline)] bg-[var(--bg-surface)] p-3.5">
        <div className="mb-2.5 flex items-center justify-between border-b border-[var(--rule-hairline)] pb-2">
          <h2 className="text-xs font-semibold text-[var(--ink-primary)]">
            Analyst mission controls
          </h2>
          <span className="font-mono-ref text-[10px] text-[var(--ink-muted)]">
            Deterministic engine
          </span>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <label className="block text-[11px] text-[var(--ink-muted)]">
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
              className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
            >
              {MISSION_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          {mission.missionType === 'desk_brief' ? (
            <label className="block text-[11px] text-[var(--ink-muted)]">
              Target desk
              <select
                value={mission.desk ?? 'CF-I'}
                onChange={(e) => onMissionChange({ desk: e.target.value as CfDesk })}
                className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
              >
                <option value="CF-I">CF-I</option>
                <option value="CF-II">CF-II</option>
                <option value="CF-III">CF-III</option>
                <option value="CF-IV">CF-IV</option>
              </select>
            </label>
          ) : (
            <label className="block text-[11px] text-[var(--ink-muted)]">
              Target SOE
              <select
                value={mission.soeId ?? dataset.soes_master[0]?.soe_id ?? ''}
                onChange={(e) => onMissionChange({ soeId: e.target.value })}
                className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
              >
                {dataset.soes_master.map((s) => (
                  <option key={s.soe_id} value={s.soe_id}>
                    {s.short_name} ({s.cf_desk})
                  </option>
                ))}
              </select>
            </label>
          )}

          {mission.missionType === 'ecc_summary' && (
            <label className="block text-[11px] text-[var(--ink-muted)] sm:col-span-2">
              ECC / CCoSOE action type
              <select
                value={mission.actionType ?? 'Sovereign_Guarantee'}
                onChange={(e) =>
                  onMissionChange({ actionType: e.target.value as ComplianceActionType })
                }
                className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
              >
                {ACTION_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </label>
          )}

          {mission.missionType === 'board_brief' && (
            <div className="sm:col-span-2">
              <div className="mb-1 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                <span className="text-[var(--ink-muted)]">Board agenda items</span>
                {hasReservedChecked && (
                  <span className="border border-[#9E2A2B]/45 bg-[#9E2A2B]/10 px-1.5 py-0.5 font-mono-ref text-[10px] font-medium text-[#9E2A2B]">
                    Sec. 22(2) 3/4 + Nominee Veto
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 gap-1 sm:grid-cols-2">
                {BOARD_AGENDA_OPTIONS.map((opt) => {
                  const checked = selectedAgenda.includes(opt.value);
                  return (
                    <label
                      key={opt.value}
                      className={`flex cursor-pointer items-center gap-1.5 border px-2 py-1 text-[11px] ${
                        checked && opt.reserved
                          ? 'border-[#9E2A2B]/45 bg-[#9E2A2B]/8 text-[#7B1E1F]'
                          : 'border-[var(--rule-hairline)] bg-[var(--bg-paper)] text-[var(--ink-primary)]'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleAgendaItem(opt.value)}
                        className="accent-[var(--treasury-green)]"
                      />
                      {opt.label}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          <label className="block text-[11px] text-[var(--ink-muted)] sm:col-span-2">
            Citation filter keywords (optional)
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
              className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--treasury-green)] focus:outline-none"
            />
          </label>
        </div>

        {/* Action Toolbar */}
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--rule-hairline)] pt-2.5">
          <button
            type="button"
            disabled={exporting}
            onClick={() => void handleExportDocx()}
            className="inline-flex items-center gap-1.5 border border-[var(--treasury-green)] bg-[var(--treasury-green)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#083c2b] disabled:opacity-60"
          >
            <FileDown className="h-3.5 w-3.5" />
            {exporting ? 'Exporting...' : 'Export Word brief'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopyMarkdown()}
            className="inline-flex items-center gap-1.5 border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--treasury-green)]"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[var(--treasury-green)]" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
                Copy Markdown
              </>
            )}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--treasury-green)]"
          >
            <Printer className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            Print PDF
          </button>
        </div>
      </section>

      {/* Official Briefing Paper Sheet */}
      <article className="briefing-sheet border border-[var(--rule-hairline)] border-t-[3px] border-t-[var(--treasury-green)] bg-[var(--bg-surface)] px-5 py-5">
        <header className="border-b border-[var(--rule-hairline)] pb-3 text-center">
          <div className="font-serif-official text-sm font-bold tracking-wide text-[var(--treasury-green)]">
            GOVERNMENT OF PAKISTAN
          </div>
          <div className="font-serif-official mt-0.5 text-xs font-semibold text-[var(--ink-muted)]">
            FINANCE DIVISION (CORPORATE FINANCE WING)
          </div>
        </header>

        <h1 className="font-serif-official mt-3.5 text-lg font-semibold leading-snug text-[var(--ink-primary)]">
          {result.brief.title}
        </h1>

        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-1.5 border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-3 py-2 text-[11px] sm:grid-cols-2">
          <div>
            <dt className="text-[var(--ink-muted)]">File Ref</dt>
            <dd className="font-mono-ref font-medium text-[var(--ink-primary)]">
              {result.brief.fileRef}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--ink-muted)]">Date</dt>
            <dd className="font-mono-ref text-[var(--ink-primary)]">{result.brief.date}</dd>
          </div>
          <div>
            <dt className="text-[var(--ink-muted)]">Desk</dt>
            <dd className="font-medium text-[var(--ink-primary)]">{result.brief.desk}</dd>
          </div>
          <div>
            <dt className="text-[var(--ink-muted)]">Subject</dt>
            <dd className="font-medium text-[var(--ink-primary)]">{result.brief.subject}</dd>
          </div>
        </dl>

        {/* Verdict Stamp */}
        <div
          className={`mt-3 border border-l-4 px-3 py-2 text-xs ${verdictStyle.className}`}
          style={{ borderLeftColor: verdictStyle.borderColor }}
        >
          <span className="mr-2 font-mono-ref text-[10px] font-medium uppercase opacity-80">
            Determination
          </span>
          <span className="font-semibold">{verdictStyle.label}</span>
        </div>

        {/* Executive Summary */}
        <div className="mt-4">
          <h3 className="font-serif-official border-b border-[var(--rule-hairline)] pb-1 text-sm font-semibold text-[var(--treasury-green)]">
            Executive summary
          </h3>
          <p className="mt-2 text-xs leading-relaxed text-[var(--ink-primary)]">
            {result.brief.executiveSummary.replace(/\*\*/g, '')}
          </p>
        </div>

        {/* Compliance Gates */}
        <div className="mt-4">
          <h3 className="font-serif-official border-b border-[var(--rule-hairline)] pb-1 text-sm font-semibold text-[var(--treasury-green)]">
            Statutory and internal circular gates
          </h3>
          <ul className="mt-2 space-y-1.5">
            {result.compliance.gates.map((g) => (
              <li
                key={g.gateId}
                className="border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2.5 py-1.5 text-[11px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-1.5">
                  <span className="font-semibold text-[var(--ink-primary)]">
                    {g.statute}{' '}
                    <span className="font-mono-ref font-normal text-[var(--ink-muted)]">
                      ({g.sectionRef})
                    </span>
                  </span>
                  <div className="flex items-center gap-1">
                    {g.sourceLayer === 'internal_om' && (
                      <span className="border border-[#A6721E]/45 bg-[#A6721E]/12 px-1 py-0.5 font-mono-ref text-[9px] text-[#855A13]">
                        Internal OM
                      </span>
                    )}
                    <span
                      className={`border px-1 py-0.5 font-mono-ref text-[9px] font-semibold ${getGateStatusClass(g.status)}`}
                    >
                      {g.status}
                    </span>
                  </div>
                </div>
                <p className="mt-0.5 text-[var(--ink-muted)]">{g.finding}</p>
              </li>
            ))}
          </ul>
        </div>

        {/* Bordered Financial Tables */}
        {result.brief.tables.map((tbl) => (
          <div key={tbl.title} className="mt-4">
            <h3 className="font-serif-official border-b border-[var(--rule-hairline)] pb-1 text-sm font-semibold text-[var(--treasury-green)]">
              {tbl.title}
            </h3>
            <div className="ledger-scroll mt-2 overflow-x-auto border border-[var(--rule-hairline)]">
              <table className="w-full border-collapse text-left text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--rule-hairline)] bg-[var(--bg-paper)] font-semibold text-[var(--ink-muted)]">
                    {tbl.headers.map((h) => (
                      <th key={h} className="px-2 py-1.5">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule-hairline)]">
                  {tbl.rows.map((row, idx) => (
                    <tr key={idx}>
                      {row.map((cell, ci) => (
                        <td
                          key={ci}
                          className={`px-2 py-1 tabular-nums ${ci === 0 ? 'font-medium text-[var(--ink-primary)]' : 'text-[var(--ink-primary)]'}`}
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

        {/* Citations */}
        {result.legalHits.length > 0 && (
          <div className="mt-4">
            <h3 className="font-serif-official border-b border-[var(--rule-hairline)] pb-1 text-sm font-semibold text-[var(--treasury-green)]">
              Ranked statutory and OM citations
            </h3>
            <ul className="mt-2 space-y-1 text-[11px]">
              {result.legalHits.map((hit) => {
                const badge = getProvenanceBadge(hit.sourceLayer);
                return (
                  <li
                    key={hit.id}
                    className={`border px-2 py-1 ${
                      hit.sourceLayer === 'internal_om'
                        ? 'border-[#A6721E]/45 bg-[#A6721E]/10'
                        : 'border-[var(--rule-hairline)] bg-[var(--bg-paper)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <span className="font-medium text-[var(--ink-primary)]">{hit.title}</span>
                      <span className={`border px-1 py-0.5 font-mono-ref text-[9px] ${badge.className}`}>
                        {badge.label}
                      </span>
                    </div>
                    <span className="font-mono-ref text-[10px] text-[var(--ink-muted)]">
                      {hit.citationRef}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {/* Collapsible Deterministic Audit Trail */}
        <div className="no-print mt-4 border-t border-[var(--rule-hairline)] pt-2.5">
          <button
            type="button"
            onClick={() => setAuditOpen((o) => !o)}
            className="flex w-full items-center justify-between text-left text-xs font-semibold text-[var(--ink-primary)]"
          >
            <span>Deterministic audit trail ({result.auditTrail.length} steps)</span>
            {auditOpen ? (
              <ChevronDown className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            ) : (
              <ChevronRight className="h-3.5 w-3.5 text-[var(--ink-muted)]" />
            )}
          </button>
          {auditOpen && (
            <ol className="mt-2 space-y-1.5">
              {result.auditTrail.map((step) => (
                <li
                  key={step.step}
                  className="border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2.5 py-1.5 font-mono-ref text-[10px]"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-semibold text-[var(--ink-primary)]">
                      Step {step.step}: {step.tool}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {step.provenance.map((p) => {
                        const b = getProvenanceBadge(p);
                        return (
                          <span key={p} className={`border px-1 py-0.5 text-[9px] ${b.className}`}>
                            {b.label}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                  <div className="mt-0.5 text-[var(--ink-muted)]">In: {step.inputsSummary}</div>
                  <div className="text-[var(--ink-primary)]">Out: {step.outputsSummary}</div>
                </li>
              ))}
            </ol>
          )}
        </div>
      </article>
    </aside>
  );
}
