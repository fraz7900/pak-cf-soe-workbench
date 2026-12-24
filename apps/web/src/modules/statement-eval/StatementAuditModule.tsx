import { useMemo, useRef, useState } from 'react';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  detectFinancialAnomalies,
  type FinancialAnnual,
  type MergedWorkbenchDataset,
} from '@cf-workbench/domain-rules';
import { AlertTriangle, Download, FileText, Upload } from 'lucide-react';
import {
  extractDocumentText,
  parseSpreadsheetOverlay,
  parseUploadedStatementCsv,
  SAMPLE_UPLOAD_STATEMENT_CSV,
} from '../../lib/docParsers';
import { formatPct, formatRatio } from '../../components/Formatters';
import { exportRowsToCsv, exportRowsToXlsx } from '../../utils/tableExport';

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

  const buildRatioExport = () => {
    if (!auditResult || !statement) return null;
    const headers = ['Ratio', 'Statement', 'Sector Median', 'Sector P75'];
    const rows = [
      [
        'DSCR',
        formatRatio(auditResult.ratios.dscr),
        formatRatio(auditResult.peerBenchmarks.dscr.median),
        formatRatio(auditResult.peerBenchmarks.dscr.p75),
      ],
      [
        'Interest coverage',
        formatRatio(auditResult.ratios.interestCoverage),
        formatRatio(auditResult.peerBenchmarks.interestCoverage.median),
        formatRatio(auditResult.peerBenchmarks.interestCoverage.p75),
      ],
      [
        'Current ratio',
        formatRatio(auditResult.ratios.currentRatio),
        formatRatio(auditResult.peerBenchmarks.currentRatio.median),
        formatRatio(auditResult.peerBenchmarks.currentRatio.p75),
      ],
      [
        'Payroll / revenue',
        formatPct(auditResult.ratios.payrollToRevenuePct),
        formatPct(auditResult.peerBenchmarks.payrollToRevenuePct.median),
        formatPct(auditResult.peerBenchmarks.payrollToRevenuePct.p75),
      ],
      [
        'Net margin',
        formatPct(auditResult.ratios.netMarginPct),
        formatPct(auditResult.peerBenchmarks.netMarginPct.median),
        formatPct(auditResult.peerBenchmarks.netMarginPct.p75),
      ],
    ];
    return {
      headers,
      rows,
      baseName: `statement-audit-${auditResult.soe.short_name.toLowerCase()}-fy${statement.fiscal_year}`,
    };
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[15px] font-semibold tracking-tight text-[#0F294A]">
          Local Financial Statement Audit
        </h1>
        <span className="font-mono text-[11px] text-[#475569]">
          100% browser-side parsing · Zero external upload
        </span>
      </div>

      <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
          <p className="text-[12px] text-[#475569]">
            Upload CSV, XLSX, or PDF statements to compute ratios vs. sector medians.
          </p>
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-sm border border-[#065F46] bg-[#F0FDF4] px-2.5 py-1.5 text-[11px] font-medium text-[#065F46] hover:bg-[#065F46] hover:text-white transition-colors"
          >
            Load sample FY26 DISCO statement
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label className="block text-[10.5px] font-medium text-[#475569]">
            Fallback SOE (for PDF / untagged CSV)
            <select
              value={selectedSoeId}
              onChange={(e) => {
                setSelectedSoeId(e.target.value);
                if (statement) {
                  setStatement({ ...statement, soe_id: e.target.value });
                }
              }}
              className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[12px] font-normal text-[#0F172A] focus:border-[#065F46] focus:outline-none"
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
              className="flex h-full min-h-[52px] w-full items-center justify-center gap-2 rounded-sm border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2 text-[12px] font-medium text-[#0F172A] hover:border-[#065F46]"
            >
              <Upload className="h-4 w-4 text-[#065F46]" />
              Drop or select statement (.csv, .xlsx, .pdf)
            </button>
          </div>
        </div>

        {statusMessage && (
          <p className="mt-2 rounded-sm border border-[#15803D]/30 bg-[#F0FDF4] px-2.5 py-1.5 text-[12px] text-[#15803D]">
            {statusMessage}
          </p>
        )}
        {extractedPdfNote && (
          <p className="mt-2 rounded-sm border border-[#B45309]/35 bg-[#FFFBEB] px-2.5 py-1.5 text-[12px] text-[#B45309]">
            {extractedPdfNote}
          </p>
        )}
        {errorMessage && (
          <p className="mt-2 rounded-sm border border-[#B91C1C]/35 bg-[#FEF2F2] px-2.5 py-1.5 text-[12px] text-[#B91C1C]">
            {errorMessage}
          </p>
        )}
      </section>

      {statement && auditResult && (
        <>
          <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
              <div>
                <h3 className="text-[12px] font-semibold text-[#0F172A]">
                  Parsed Figures — {auditResult.soe.short_name} FY{statement.fiscal_year} (
                  {statement.period_type})
                </h3>
                <p className="text-[11px] text-[#475569]">
                  Adjust any value inline before sending to the ECC / CCoSOE Drafter.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onSendAuditToBrief(statement)}
                className="inline-flex items-center gap-1.5 rounded-sm border border-[#065F46] bg-[#065F46] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#054d39]"
              >
                <FileText className="h-3.5 w-3.5" />
                Send statement audit to brief
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {EDITABLE_FIELDS.map(({ key, label }) => {
                const rawVal = statement[key];
                const displayVal = rawVal === null || rawVal === undefined ? '' : String(rawVal);
                return (
                  <label key={key} className="block text-[10px] font-medium text-[#475569]">
                    {label}
                    <input
                      type="number"
                      step="any"
                      value={displayVal}
                      onChange={(e) => handleFieldEdit(key, e.target.value)}
                      className="mt-0.5 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 font-mono text-[12px] font-normal tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none"
                    />
                  </label>
                );
              })}
            </div>
          </section>

          <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold text-[#0F172A]">
                Computed Ratios vs. {auditResult.peerBenchmarks.sector} Peer Medians (n=
                {auditResult.peerBenchmarks.peerCount})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const p = buildRatioExport();
                    if (p) exportRowsToCsv(`${p.baseName}.csv`, p.headers, p.rows);
                  }}
                  className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46]"
                >
                  <Download className="h-3 w-3" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const p = buildRatioExport();
                    if (p) exportRowsToXlsx(`${p.baseName}.xlsx`, 'Ratio Comparison', p.headers, p.rows);
                  }}
                  className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46]"
                >
                  <Download className="h-3 w-3" />
                  XLSX
                </button>
              </div>
            </div>

            <div className="ledger-scroll overflow-x-auto rounded-sm border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-[13px]">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[11px] font-semibold uppercase text-[#475569]">
                    <th className="px-2.5 py-1.5">Ratio</th>
                    <th className="px-2.5 py-1.5 text-right">Statement</th>
                    <th className="px-2.5 py-1.5 text-right">Sector Median</th>
                    <th className="px-2.5 py-1.5 text-right">Sector P75</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  <tr className="even:bg-[#F8FAFC]/60">
                    <td className="px-2.5 py-1.5">DSCR</td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums">
                      {formatRatio(auditResult.ratios.dscr)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatRatio(auditResult.peerBenchmarks.dscr.median)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatRatio(auditResult.peerBenchmarks.dscr.p75)}
                    </td>
                  </tr>
                  <tr className="even:bg-[#F8FAFC]/60">
                    <td className="px-2.5 py-1.5">Interest coverage</td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums">
                      {formatRatio(auditResult.ratios.interestCoverage)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatRatio(auditResult.peerBenchmarks.interestCoverage.median)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatRatio(auditResult.peerBenchmarks.interestCoverage.p75)}
                    </td>
                  </tr>
                  <tr className="even:bg-[#F8FAFC]/60">
                    <td className="px-2.5 py-1.5">Current ratio</td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums">
                      {formatRatio(auditResult.ratios.currentRatio)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatRatio(auditResult.peerBenchmarks.currentRatio.median)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatRatio(auditResult.peerBenchmarks.currentRatio.p75)}
                    </td>
                  </tr>
                  <tr className="even:bg-[#F8FAFC]/60">
                    <td className="px-2.5 py-1.5">Payroll / revenue</td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums">
                      {formatPct(auditResult.ratios.payrollToRevenuePct)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatPct(auditResult.peerBenchmarks.payrollToRevenuePct.median)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatPct(auditResult.peerBenchmarks.payrollToRevenuePct.p75)}
                    </td>
                  </tr>
                  <tr className="even:bg-[#F8FAFC]/60">
                    <td className="px-2.5 py-1.5">Net margin</td>
                    <td className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums">
                      {formatPct(auditResult.ratios.netMarginPct)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatPct(auditResult.peerBenchmarks.netMarginPct.median)}
                    </td>
                    <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                      {formatPct(auditResult.peerBenchmarks.netMarginPct.p75)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="mt-3">
              <h4 className="mb-1.5 text-[11px] font-semibold uppercase text-[#475569]">
                Detected Anomalies ({auditResult.anomalies.length})
              </h4>
              {auditResult.anomalies.length === 0 ? (
                <p className="text-[12px] text-[#475569]">No anomaly thresholds triggered.</p>
              ) : (
                <ul className="space-y-1">
                  {auditResult.anomalies.map((flag) => (
                    <li
                      key={flag.code}
                      className={`flex items-start gap-2 rounded-sm border px-2.5 py-1.5 text-[12px] ${
                        flag.severity === 'critical'
                          ? 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]'
                          : 'border-[#B45309]/35 bg-[#FFFBEB] text-[#B45309]'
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
