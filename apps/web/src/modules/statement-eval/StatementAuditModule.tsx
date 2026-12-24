import { useMemo, useRef, useState } from 'react';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  detectFinancialAnomalies,
  type FinancialAnnual,
  type MergedWorkbenchDataset,
} from '@cf-workbench/domain-rules';
import { AlertTriangle, FileText, Upload } from 'lucide-react';
import {
  extractDocumentText,
  parseSpreadsheetOverlay,
  parseUploadedStatementCsv,
  SAMPLE_UPLOAD_STATEMENT_CSV,
} from '../../lib/docParsers';
import { formatPct, formatRatio } from '../../components/Formatters';

interface StatementAuditModuleProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeYear: number;
  readonly onSendAuditToBrief: (financial: FinancialAnnual) => void;
}

const EDITABLE_FIELDS: readonly {
  readonly key: keyof FinancialAnnual;
  readonly label: string;
}[] = [
  { key: 'revenue_pkr_m', label: 'Revenue (PKR M)' },
  { key: 'operating_expenses_pkr_m', label: 'Operating expenses (PKR M)' },
  { key: 'payroll_expense_pkr_m', label: 'Payroll (PKR M)' },
  { key: 'ebitda_pkr_m', label: 'EBITDA (PKR M)' },
  { key: 'ebit_pkr_m', label: 'EBIT (PKR M)' },
  { key: 'finance_cost_pkr_m', label: 'Finance cost (PKR M)' },
  { key: 'net_profit_pkr_m', label: 'Net profit / (loss) (PKR M)' },
  { key: 'total_assets_pkr_m', label: 'Total assets (PKR M)' },
  { key: 'current_assets_pkr_m', label: 'Current assets (PKR M)' },
  { key: 'cash_equiv_pkr_m', label: 'Cash & equiv (PKR M)' },
  { key: 'current_liabilities_pkr_m', label: 'Current liabilities (PKR M)' },
  { key: 'total_debt_pkr_m', label: 'Total debt (PKR M)' },
  { key: 'total_equity_pkr_m', label: 'Total equity (PKR M)' },
  { key: 'unfunded_pension_pkr_m', label: 'Unfunded pension (PKR M)' },
];

export function StatementAuditModule({
  dataset,
  activeYear,
  onSendAuditToBrief,
}: StatementAuditModuleProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedSoeId, setSelectedSoeId] = useState(dataset.soes_master[0]?.soe_id ?? 'pesco');
  const [statement, setStatement] = useState<FinancialAnnual | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [extractedPdfNote, setExtractedPdfNote] = useState<string | null>(null);

  const handleLoadSample = () => {
    setErrorMessage(null);
    setExtractedPdfNote(null);
    const parsed = parseUploadedStatementCsv(SAMPLE_UPLOAD_STATEMENT_CSV, 'pesco');
    if (parsed.financial) {
      setSelectedSoeId(parsed.financial.soe_id);
      setStatement(parsed.financial);
      setStatusMessage(
        'Loaded sample FY2026 H1 management accounts for PESCO (DISCO unaudited sample).',
      );
    } else {
      setErrorMessage(parsed.error ?? 'Could not load sample statement.');
    }
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    setExtractedPdfNote(null);

    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.csv')) {
        const text = await file.text();
        const parsed = parseUploadedStatementCsv(text, selectedSoeId);
        if (parsed.financial) {
          setSelectedSoeId(parsed.financial.soe_id);
          setStatement(parsed.financial);
          setStatusMessage(`Parsed ${file.name} locally with zero upload.`);
        } else {
          setErrorMessage(parsed.error ?? 'Failed to parse CSV statement.');
        }
      } else if (lower.endsWith('.xlsx')) {
        const buffer = await file.arrayBuffer();
        const res = parseSpreadsheetOverlay(buffer, file.name, 'financials_annual');
        if (res.validRows.length > 0 && res.validRows[0]) {
          setSelectedSoeId(res.validRows[0].soe_id);
          setStatement(res.validRows[0]);
          setStatusMessage(
            `Parsed first statement row from ${file.name} (${res.validRows.length} valid row(s)).`,
          );
        } else {
          setErrorMessage(
            res.errors[0]?.message ?? 'No valid statement rows found in uploaded workbook.',
          );
        }
      } else if (lower.endsWith('.pdf')) {
        const extracted = await extractDocumentText(file);
        setExtractedPdfNote(
          extracted.isLikelyScanned
            ? extracted.warning
            : `Extracted ${extracted.text.length.toLocaleString('en-US')} characters across ${extracted.pageCount} page(s). Verify or enter key figures below before auditing.`,
        );
        const baseline =
          dataset.financials_annual.find(
            (f) => f.soe_id === selectedSoeId && f.fiscal_year === activeYear && f.period_type === 'FY',
          ) ?? null;
        if (baseline) {
          setStatement({
            ...baseline,
            data_status: 'internal_overlay',
            source_doc_id: file.name,
            source_note: `Manual verification from PDF: ${file.name}`,
          });
        }
      } else {
        setErrorMessage('Please upload a .csv, .xlsx, or .pdf financial statement.');
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFieldEdit = (key: keyof FinancialAnnual, rawVal: string) => {
    if (!statement) return;
    if (rawVal.trim() === '' && key === 'payroll_expense_pkr_m') {
      setStatement({ ...statement, payroll_expense_pkr_m: null });
      return;
    }
    const parsedNum = Number(rawVal);
    if (!Number.isFinite(parsedNum)) return;
    setStatement({ ...statement, [key]: parsedNum });
  };

  const auditResult = useMemo(() => {
    if (!statement) return null;
    const soe =
      dataset.soes_master.find((s) => s.soe_id === statement.soe_id) ??
      dataset.soes_master.find((s) => s.soe_id === selectedSoeId) ??
      null;
    if (!soe) return null;

    const flow =
      dataset.fiscal_flows.find(
        (f) => f.soe_id === soe.soe_id && f.fiscal_year === statement.fiscal_year,
      ) ??
      dataset.fiscal_flows.find((f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear) ??
      null;

    const peerYear = dataset.financials_annual.some(
      (f) => f.fiscal_year === statement.fiscal_year && f.period_type === 'FY',
    )
      ? statement.fiscal_year
      : activeYear;

    const peerBenchmarks = computeSectorPeerBenchmarks(
      soe.sector,
      peerYear,
      dataset.soes_master,
      dataset.financials_annual,
      dataset.fiscal_flows,
    );

    const ratios = computeFinancialRatios(statement, flow);
    const anomalies = detectFinancialAnomalies(soe, statement, flow, peerBenchmarks);

    return { soe, ratios, peerBenchmarks, anomalies };
  }, [statement, selectedSoeId, dataset, activeYear]);

  return (
    <div className="space-y-4">
      <section className="border border-[var(--rule-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--rule-hairline)] pb-3">
          <div>
            <h2 className="font-serif-official text-base font-semibold text-[var(--ink-primary)]">
              Local financial statement audit
            </h2>
            <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
              Files are parsed inside your browser and never transmitted externally.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLoadSample}
            className="border border-[var(--treasury-green)] bg-[var(--bg-paper)] px-3 py-1.5 text-xs font-medium text-[var(--treasury-green)] hover:bg-[var(--treasury-green)] hover:text-white transition-colors"
          >
            Load sample FY26 DISCO statement
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <label className="block text-[11px] text-[var(--ink-muted)]">
            Fallback SOE (for PDF or untagged CSV)
            <select
              value={selectedSoeId}
              onChange={(e) => {
                setSelectedSoeId(e.target.value);
                if (statement) {
                  setStatement({ ...statement, soe_id: e.target.value });
                }
              }}
              className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
            >
              {dataset.soes_master.map((s) => (
                <option key={s.soe_id} value={s.soe_id}>
                  {s.short_name} — {s.sector}
                </option>
              ))}
            </select>
          </label>

          <div className="sm:col-span-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv,.xlsx,.pdf"
              onChange={(e) => void handleFileChange(e.target.files?.[0])}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex h-full min-h-[54px] w-full items-center justify-center gap-2 border border-dashed border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-4 py-2 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--treasury-green)]"
            >
              <Upload className="h-4 w-4 text-[var(--treasury-green)]" />
              Drop or select statement (.csv, .xlsx, .pdf)
            </button>
          </div>
        </div>

        {statusMessage && (
          <p className="mt-2.5 border border-[#0A4D38]/30 bg-[#0A4D38]/8 px-3 py-1.5 text-xs text-[#0A4D38]">
            {statusMessage}
          </p>
        )}
        {extractedPdfNote && (
          <p className="mt-2.5 border border-[#A6721E]/40 bg-[#A6721E]/10 px-3 py-1.5 text-xs text-[#724D10]">
            {extractedPdfNote}
          </p>
        )}
        {errorMessage && (
          <p className="mt-2.5 border border-[#9E2A2B]/40 bg-[#9E2A2B]/10 px-3 py-1.5 text-xs text-[#9E2A2B]">
            {errorMessage}
          </p>
        )}
      </section>

      {statement && auditResult && (
        <>
          {/* Editable figures */}
          <section className="border border-[var(--rule-hairline)] bg-[var(--bg-surface)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule-hairline)] pb-2.5">
              <div>
                <h3 className="text-xs font-semibold text-[var(--ink-primary)]">
                  Parsed figures — {auditResult.soe.short_name} FY{statement.fiscal_year} (
                  {statement.period_type})
                </h3>
                <p className="text-[11px] text-[var(--ink-muted)]">
                  Adjust any value inline to correct extraction errors before sending to the brief.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSendAuditToBrief(statement)}
                className="inline-flex items-center gap-1.5 border border-[var(--treasury-green)] bg-[var(--treasury-green)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#083c2b]"
              >
                <FileText className="h-3.5 w-3.5" />
                Send statement audit to brief
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
              {EDITABLE_FIELDS.map(({ key, label }) => {
                const rawVal = statement[key];
                const displayVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
                return (
                  <label key={key} className="block text-[10px] text-[var(--ink-muted)]">
                    {label}
                    <input
                      type="number"
                      step="any"
                      value={displayVal}
                      onChange={(e) => handleFieldEdit(key, e.target.value)}
                      className="mt-0.5 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1 text-xs tabular-nums text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
                    />
                  </label>
                );
              })}
            </div>
          </section>

          {/* Ratios vs Sector Peer Medians */}
          <section className="border border-[var(--rule-hairline)] bg-[var(--bg-surface)] p-4">
            <h3 className="mb-2 text-xs font-semibold text-[var(--ink-primary)]">
              Computed ratios vs {auditResult.peerBenchmarks.sector} peer medians (n=
              {auditResult.peerBenchmarks.peerCount})
            </h3>
            <div className="ledger-scroll overflow-x-auto border border-[var(--rule-hairline)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--rule-hairline)] bg-[var(--bg-paper)] text-[11px] font-semibold text-[var(--ink-muted)]">
                    <th className="px-3 py-1.5">Ratio</th>
                    <th className="px-3 py-1.5 text-right">Statement</th>
                    <th className="px-3 py-1.5 text-right">Sector median</th>
                    <th className="px-3 py-1.5 text-right">Sector P75</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule-hairline)]">
                  <tr>
                    <td className="px-3 py-1.5">DSCR</td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                      {formatRatio(auditResult.ratios.dscr)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatRatio(auditResult.peerBenchmarks.dscr.median)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatRatio(auditResult.peerBenchmarks.dscr.p75)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Interest coverage</td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                      {formatRatio(auditResult.ratios.interestCoverage)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatRatio(auditResult.peerBenchmarks.interestCoverage.median)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatRatio(auditResult.peerBenchmarks.interestCoverage.p75)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Current ratio</td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                      {formatRatio(auditResult.ratios.currentRatio)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatRatio(auditResult.peerBenchmarks.currentRatio.median)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatRatio(auditResult.peerBenchmarks.currentRatio.p75)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Payroll / revenue</td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                      {formatPct(auditResult.ratios.payrollToRevenuePct)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatPct(auditResult.peerBenchmarks.payrollToRevenuePct.median)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatPct(auditResult.peerBenchmarks.payrollToRevenuePct.p75)}
                    </td>
                  </tr>
                  <tr>
                    <td className="px-3 py-1.5">Net margin</td>
                    <td className="px-3 py-1.5 text-right font-semibold tabular-nums">
                      {formatPct(auditResult.ratios.netMarginPct)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatPct(auditResult.peerBenchmarks.netMarginPct.median)}
                    </td>
                    <td className="px-3 py-1.5 text-right tabular-nums text-[var(--ink-muted)]">
                      {formatPct(auditResult.peerBenchmarks.netMarginPct.p75)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-3">
              <h4 className="mb-1.5 text-xs font-semibold text-[var(--ink-primary)]">
                Detected anomalies ({auditResult.anomalies.length})
              </h4>
              {auditResult.anomalies.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">No anomaly thresholds triggered.</p>
              ) : (
                <ul className="space-y-1.5">
                  {auditResult.anomalies.map((flag) => (
                    <li
                      key={flag.code}
                      className={`flex items-start gap-2 border px-2.5 py-1.5 text-xs ${
                        flag.severity === 'critical'
                          ? 'border-[#9E2A2B]/35 bg-[#9E2A2B]/8 text-[#7B1E1F]'
                          : 'border-[#A6721E]/40 bg-[#A6721E]/10 text-[#724D10]'
                      }`}
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <div>
                        <span className="font-semibold">{flag.title}:</span> {flag.detail}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
