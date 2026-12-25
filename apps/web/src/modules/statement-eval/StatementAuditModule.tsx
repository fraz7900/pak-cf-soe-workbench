import { useMemo, useRef, useState } from 'react';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  detectFinancialAnomalies,
  findFlow,
  listUncheckedDiagnostics,
  type AnomalySeverity,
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
import { ClassificationSelect, type Classification } from '../../components/HandlingWarning';
import { exportRowsToCsv, exportRowsToXlsx } from '../../utils/tableExport';
import { buildRatioRows, ratioExportTable } from './ratioRows';
import { blankStatement, NO_COMPANY, unregisteredEntity } from './statementDraft';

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

const ANOMALY_CLASSES: Readonly<Record<AnomalySeverity, string>> = {
  critical: 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]',
  warning: 'border-[#B45309]/35 bg-[#FFFBEB] text-[#B45309]',
  info: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
};

export function StatementAuditModule({
  dataset,
  activeYear,
  onSendAuditToBrief,
}: StatementAuditModuleProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [statement, setStatement] = useState<FinancialAnnual | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [extractedPdfNote, setExtractedPdfNote] = useState<string | null>(null);
  const [classification, setClassification] = useState<Classification>('');
  /** A later file, or a refused classification, cancels a read still under way. */
  const latest = useRef(0);

  const handleLoadSample = () => {
    // A file still being read must not replace the example.
    latest.current += 1;
    setErrorMessage(null);
    setExtractedPdfNote(null);
    const parsed = parseUploadedStatementCsv(SAMPLE_UPLOAD_STATEMENT_CSV, NO_COMPANY);
    if (parsed.financial) {
      setStatement(parsed.financial);
      setStatusMessage('Loaded a fictitious example statement. These figures describe no real entity.');
    } else {
      setErrorMessage(parsed.error ?? 'Could not load sample statement.');
    }
  };

  const changeClassification = (next: Classification) => {
    setClassification(next);
    if (next === 'Normal' || next === '') return;
    latest.current += 1;
    setErrorMessage(null);
    setStatement(null);
    setStatusMessage(null);
    setExtractedPdfNote(null);
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file || classification !== 'Normal') return;
    // Asked again for the next file.
    setClassification('');
    const turn = ++latest.current;
    setErrorMessage(null);
    setStatusMessage(null);
    setExtractedPdfNote(null);
    // The statement on screen belongs to the previous file.
    setStatement(null);

    const lower = file.name.toLowerCase();
    try {
      if (lower.endsWith('.csv')) {
        const text = await file.text();
        if (turn !== latest.current) return;
        const parsed = parseUploadedStatementCsv(text, NO_COMPANY);
        if (parsed.financial) {
          setStatement(parsed.financial);
          setStatusMessage(`Parsed ${file.name} locally with zero upload.`);
        } else {
          setErrorMessage(parsed.error ?? 'Failed to parse CSV statement.');
        }
      } else if (lower.endsWith('.xlsx')) {
        const buffer = await file.arrayBuffer();
        if (turn !== latest.current) return;
        const res = parseSpreadsheetOverlay(buffer, file.name, 'financials_annual');
        if (res.validRows.length > 0 && res.validRows[0]) {
          const row = res.validRows[0];
          const name = dataset.soes_master.find((c) => c.soe_id === row.soe_id)?.short_name ?? row.soe_id;
          setStatement(row);
          setStatusMessage(
            `Loaded the first readable row from ${file.name}: ${name} FY${row.fiscal_year}. ` +
              `${res.validRows.length} row(s) readable, ${res.errors.length} problem(s) found in the others.`,
          );
        } else {
          setErrorMessage(
            res.errors[0]?.message ?? 'No valid statement rows found in uploaded workbook.',
          );
        }
      } else if (lower.endsWith('.pdf')) {
        const extracted = await extractDocumentText(file);
        if (turn !== latest.current) return;
        setExtractedPdfNote(
          extracted.isLikelyScanned
            ? extracted.warning
            : `Extracted ${extracted.text.length.toLocaleString('en-US')} characters across ${extracted.pageCount} page(s). Verify or enter key figures below before auditing.`,
        );
        setStatement(blankStatement(NO_COMPANY, activeYear, file.name));
      } else {
        setErrorMessage('Please upload a .csv, .xlsx, or .pdf financial statement.');
      }
    } catch (err) {
      if (turn !== latest.current) return;
      setErrorMessage(err instanceof Error ? err.message : String(err));
    }
  };

  const handleFieldEdit = (key: keyof FinancialAnnual, rawVal: string) => {
    if (!statement) return;
    if (rawVal.trim() === '') {
      setStatement({ ...statement, [key]: null });
      return;
    }
    const parsedNum = Number(rawVal);
    if (!Number.isFinite(parsedNum)) return;
    setStatement({ ...statement, [key]: parsedNum });
  };

  const needsCompany = statement?.soe_id === NO_COMPANY;

  const auditResult = useMemo(() => {
    if (!statement || statement.soe_id === NO_COMPANY) return null;
    const registered = dataset.soes_master.find((s) => s.soe_id === statement.soe_id);
    const soe = registered ?? unregisteredEntity(statement.soe_id);
    const flow = findFlow(dataset, soe.soe_id, statement.fiscal_year, statement.period_type);
    const peerBenchmarks = computeSectorPeerBenchmarks(
      soe.sector,
      statement.fiscal_year,
      dataset.soes_master,
      dataset.financials_annual,
      dataset.fiscal_flows,
      soe.soe_id,
    );
    const ratios = computeFinancialRatios(statement, flow);

    return {
      soe,
      isRegistered: Boolean(registered),
      ratios,
      peerBenchmarks,
      ratioRows: buildRatioRows(ratios, peerBenchmarks),
      anomalies: detectFinancialAnomalies(soe, statement, flow, peerBenchmarks),
      unchecked: listUncheckedDiagnostics(statement, flow, peerBenchmarks),
    };
  }, [statement, dataset]);

  const exportRatios = (write: (base: string, headers: string[], rows: (string | number)[][]) => void) => {
    if (!auditResult || !statement) return;
    const table = ratioExportTable(auditResult.ratioRows);
    const base = `statement-audit-${auditResult.soe.short_name.toLowerCase()}-fy${statement.fiscal_year}`;
    write(base, table.headers, table.rows);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[18px] font-semibold tracking-tight text-[#0F294A]">
          Check a set of accounts
        </h1>
        <span className="font-mono text-[13px] text-[#475569]">
          The file stays in this browser
        </span>
      </div>

      <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2.5">
          <p className="text-[14px] text-[#475569]">
            Upload CSV, XLSX, or PDF statements to compare its ratios with those of the companies held here.
          </p>
          <button
            type="button"
            onClick={handleLoadSample}
            className="rounded-sm border border-[#065F46] bg-[#F0FDF4] px-2.5 py-1.5 text-[13px] font-medium text-[#065F46] hover:bg-[#065F46] hover:text-white transition-colors"
          >
            Load fictitious example statement
          </button>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          <label className="block text-[12.5px] font-medium text-[#475569]">
            Company these accounts belong to
            <select
              value={statement && !needsCompany ? statement.soe_id : ''}
              disabled={!statement}
              onChange={(e) => {
                if (statement && e.target.value) setStatement({ ...statement, soe_id: e.target.value });
              }}
              className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[14px] font-normal text-[#0F172A] focus:border-[#065F46] focus:outline-none"
            >
              <option value="">{statement ? 'Choose the company…' : 'No file read yet'}</option>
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
              onChange={(e) => {
                void handleFileChange(e.target.files?.[0]);
                // The same file can be chosen again.
                e.target.value = '';
              }}
              className="hidden"
            />
            <ClassificationSelect value={classification} onChange={changeClassification} />
            <button
              type="button"
              disabled={classification !== 'Normal'}
              onClick={() => fileInputRef.current?.click()}
              className="mt-1 disabled:opacity-50 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-sm border border-dashed border-[#CBD5E1] bg-[#F8FAFC] px-4 py-2 text-[14px] font-medium text-[#0F172A] hover:border-[#065F46]"
            >
              <Upload className="h-4 w-4 text-[#065F46]" />
              Drop or select statement (.csv, .xlsx, .pdf)
            </button>
          </div>
        </div>

        {statusMessage && (
          <p className="mt-2 rounded-sm border border-[#15803D]/30 bg-[#F0FDF4] px-2.5 py-1.5 text-[14px] text-[#15803D]">
            {statusMessage}
          </p>
        )}
        {extractedPdfNote && (
          <p className="mt-2 rounded-sm border border-[#B45309]/35 bg-[#FFFBEB] px-2.5 py-1.5 text-[14px] text-[#B45309]">
            {extractedPdfNote}
          </p>
        )}
        {needsCompany && (
          <p role="alert" className="mt-2 rounded-sm border border-[#B45309]/35 bg-[#FFFBEB] px-2.5 py-1.5 text-[14px] font-medium text-[#B45309]">
            Choose the company these accounts belong to. No company code (soe_id) was read from this
            file, so no figures or ratios are shown until you do.
          </p>
        )}
        {errorMessage && (
          <p className="mt-2 rounded-sm border border-[#B91C1C]/35 bg-[#FEF2F2] px-2.5 py-1.5 text-[14px] text-[#B91C1C]">
            {errorMessage}
          </p>
        )}
      </section>

      {statement && auditResult && (
        <>
          <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
            <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] pb-2">
              <div>
                <h3 className="text-[14px] font-semibold text-[#0F172A]">
                  Parsed Figures — {auditResult.soe.short_name} FY{statement.fiscal_year} (
                  {statement.period_type})
                </h3>
                <p className="text-[13px] text-[#475569]">
                  Adjust any value inline before sending to the ECC / CCoSOE Drafter. A blank field
                  means not reported.
                </p>
                {!auditResult.isRegistered && (
                  <p className="text-[13px] text-[#B45309]">
                    "{statement.soe_id}" is not in the SOE register: no peer comparison, and it cannot
                    be sent to a brief.
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onSendAuditToBrief(statement)}
                disabled={!auditResult.isRegistered}
                className="disabled:opacity-40 inline-flex items-center gap-1.5 rounded-sm border border-[#065F46] bg-[#065F46] px-2.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#054d39]"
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
                  <label key={key} className="block text-[12px] font-medium text-[#475569]">
                    {label}
                    <input
                      type="number"
                      step="any"
                      value={displayVal}
                      onChange={(e) => handleFieldEdit(key, e.target.value)}
                      className="mt-0.5 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 font-mono text-[14px] font-normal tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none"
                    />
                  </label>
                );
              })}
            </div>
          </section>

          <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[14px] font-semibold text-[#0F172A]">
                Computed Ratios vs. Other {auditResult.peerBenchmarks.sector} Companies (n=
                {auditResult.peerBenchmarks.peerCount})
              </h3>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    exportRatios((base, headers, rows) => exportRowsToCsv(`${base}.csv`, headers, rows))
                  }
                  className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[13px] font-medium text-[#0F172A] hover:border-[#065F46]"
                >
                  <Download className="h-3 w-3" />
                  CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    exportRatios((base, headers, rows) =>
                      exportRowsToXlsx(`${base}.xlsx`, 'Ratio Comparison', headers, rows),
                    )
                  }
                  className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1 text-[13px] font-medium text-[#0F172A] hover:border-[#065F46]"
                >
                  <Download className="h-3 w-3" />
                  XLSX
                </button>
              </div>
            </div>

            <p className="text-[13px] text-[#475569]">
              The comparison is only with the companies held here in the same sector, not with the whole sector.
            </p>

            <div className="ledger-scroll overflow-x-auto rounded-sm border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-[14.5px]">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[13px] font-semibold uppercase text-[#475569]">
                    <th className="px-2.5 py-1.5">Ratio</th>
                    <th className="px-2.5 py-1.5 text-right">Statement</th>
                    <th className="px-2.5 py-1.5 text-right">Median of companies held</th>
                    <th className="px-2.5 py-1.5 text-right">P75 of companies held</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {auditResult.ratioRows.map((row) => (
                    <tr key={row.label} className="even:bg-[#F8FAFC]/60">
                      <td className="px-2.5 py-1.5">{row.label}</td>
                      <td
                        className="px-2.5 py-1.5 text-right font-mono font-semibold tabular-nums"
                        title={row.unavailableReason ?? undefined}
                      >
                        {row.value}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                        {row.median} <span className="text-[12px]">(n={row.peerCount})</span>
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums text-[#475569]">
                        {row.p75}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {auditResult.ratios.notes.length > 0 && (
              <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[13px] text-[#475569]">
                {auditResult.ratios.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}

            <div className="mt-3">
              <h4 className="mb-1.5 text-[13px] font-semibold uppercase text-[#475569]">
                Detected Anomalies ({auditResult.anomalies.length})
              </h4>
              {auditResult.anomalies.length === 0 ? (
                <p className="text-[14px] text-[#475569]">
                  {auditResult.unchecked.length === 0
                    ? 'No anomaly thresholds triggered.'
                    : 'No flags from the checks that could run.'}
                </p>
              ) : (
                <ul className="space-y-1">
                  {auditResult.anomalies.map((flag) => (
                    <li
                      key={flag.code}
                      className={`flex items-start gap-2 rounded-sm border px-2.5 py-1.5 text-[14px] ${ANOMALY_CLASSES[flag.severity]}`}
                    >
                      <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                      <div>
                        <span className="font-semibold">{flag.title}:</span> {flag.detail}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
              {auditResult.unchecked.length > 0 && (
                <div className="mt-2 text-[13px] text-[#475569]">
                  <span className="font-semibold">Not checked:</span>
                  <ul className="list-disc pl-4">
                    {auditResult.unchecked.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
