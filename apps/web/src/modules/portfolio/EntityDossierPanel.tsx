import { useMemo } from 'react';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  detectFinancialAnomalies,
  findFlow,
  isWithheld,
  auditLabel,
  selectYearFlows,
  listUncheckedDiagnostics,
  type MergedWorkbenchDataset,
  type RecordProvenance,
  type SoeMaster,
} from '@cf-workbench/domain-rules';
import { GovernanceChips } from './GovernanceChips';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, FileText, ShieldAlert, X } from 'lucide-react';
import {
  formatIfrsRegimeLabel,
  formatPct,
  formatPkrBLabeled,
  formatRatio,
  formatSourceRef,
  getProvenanceBadge,
  getTriageBadgeClass,
  NOT_REPORTED,
} from '../../components/Formatters';

interface EntityDossierPanelProps {
  readonly soe: SoeMaster;
  readonly dataset: MergedWorkbenchDataset;
  readonly activeYear: number;
  readonly financialProvenance: RecordProvenance;
  readonly onClose: () => void;
  readonly onDraftEccViews: (soeId: string) => void;
  readonly onPrepareBoardBrief: (soeId: string) => void;
}

function toChartBillions(millions: number | null | undefined): number | null {
  return millions === null || millions === undefined ? null : Number((millions / 1000).toFixed(1));
}

export function EntityDossierPanel({
  soe,
  dataset,
  activeYear,
  financialProvenance,
  onClose,
  onDraftEccViews,
  onPrepareBoardBrief,
}: EntityDossierPanelProps) {
  const analysis = useMemo(() => {
    const fin =
      dataset.financials_annual.find(
        (f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear && f.period_type === 'FY',
      ) ?? null;
    const flow =
      selectYearFlows(dataset.fiscal_flows, activeYear).find((f) => f.soe_id === soe.soe_id) ?? null;
    const gov =
      dataset.governance_compliance.find(
        (g) => g.soe_id === soe.soe_id && g.fiscal_year === activeYear,
      ) ?? null;

    const peerBenchmarks = computeSectorPeerBenchmarks(
      soe.sector,
      activeYear,
      dataset.soes_master,
      dataset.financials_annual,
      dataset.fiscal_flows,
      soe.soe_id,
    );

    const ratios = fin ? computeFinancialRatios(fin, flow) : null;
    const anomalies = fin ? detectFinancialAnomalies(soe, fin, flow, peerBenchmarks) : [];
    const unchecked = fin ? listUncheckedDiagnostics(fin, flow, peerBenchmarks) : [];
    const partYear = fin
      ? null
      : (dataset.financials_annual.find(
          (f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear && f.period_type !== 'FY',
        ) ?? null);

    const years = Array.from(
      new Set([
        ...dataset.financials_annual
          .filter((f) => f.soe_id === soe.soe_id && f.period_type === 'FY')
          .map((f) => f.fiscal_year),
        ...dataset.fiscal_flows.filter((f) => f.soe_id === soe.soe_id).map((f) => f.fiscal_year),
      ]),
    )
      .sort((a, b) => a - b)
      .slice(-3);

    const chartData = years.map((yr) => {
      const f = dataset.financials_annual.find(
        (row) => row.soe_id === soe.soe_id && row.fiscal_year === yr && row.period_type === 'FY',
      );
      // The chart compares years, so part-year flows are left as gaps.
      const fl = findFlow(dataset, soe.soe_id, yr);
      return {
        year: `FY${yr}`,
        // null leaves a gap in the chart; a missing year is not a zero year.
        netProfitB: toChartBillions(f?.net_profit_pkr_m),
        fiscalSupportB: toChartBillions(fl?.net_fiscal_support_pkr_m),
      };
    });

    const provBadge = getProvenanceBadge(financialProvenance);

    return { fin, flow, gov, ratios, anomalies, unchecked, partYear, chartData, provBadge };
  }, [soe, dataset, activeYear, financialProvenance]);

  const { fin, flow, gov, ratios, anomalies, unchecked, partYear, chartData, provBadge } = analysis;

  return (
    <section className="rounded-sm border border-line border-t-2 border-t-navy bg-surface">
      <div className="flex flex-wrap items-start justify-between gap-2 border-b border-line bg-page px-3 py-2.5">
        <div>
          <div className="flex flex-wrap items-center gap-1.5">
            <h3 className="text-[15.5px] font-semibold text-navy">{soe.name}</h3>
            {soe.cmu_triage_tier && (
              <span
                className={`rounded-sm border px-1.5 py-0.5 text-[12px] font-semibold ${getTriageBadgeClass(soe.cmu_triage_tier)}`}
              >
                {soe.cmu_triage_tier}
              </span>
            )}
            <span
              className={`rounded-sm border px-1.5 py-0.5 text-[12px] font-medium ${provBadge.className}`}
            >
              {provBadge.label}
            </span>
            {soe.in_pswf_schedule_i && (
              <span
                title="Listed in Sovereign Wealth Fund Act 2023 Schedule I. s.50 exempts Fund-majority enterprises from the SOE Act, so its rules are not applied here."
                className="rounded-sm border border-breach/35 bg-breach-wash px-1.5 py-0.5 font-mono text-[12px] font-medium text-breach">
                PSWF Schedule I
              </span>
            )}
          </div>
          <p className="mt-0.5 text-[13px] text-muted">
            {soe.cf_desk ? `${soe.cf_desk} · ` : ''}
            {soe.sector} · {soe.administrative_ministry ?? 'Ministry not reported'}
            {soe.ifrs_regime ? ` · IFRS regime: ${formatIfrsRegimeLabel(soe.ifrs_regime)}` : ''} · <span title="Shares held by the Government of Pakistan itself; holdings through other state entities are not counted">
              Direct GoP shareholding {formatPct(soe.federal_ownership_pct)}
            </span> ·{' '}
            <span title="As printed in the Central Monitoring Unit's FY2025 report. It is not a finding under the SOE Act or Policy.">
              CMU company type: {soe.cmu_company_type ?? NOT_REPORTED}
            </span>
          </p>
          {(fin ?? partYear)?.source_note && (
            <p className="mt-1 text-[13px] text-muted">
              <span className="font-semibold text-ink">Note on these accounts:</span> {(fin ?? partYear)?.source_note}
            </p>
          )}
          {flow && flow.period_type !== 'FY' && (
            <p className="mt-1 text-[13px] text-muted">Flows are {flow.period_type} part-year and are not charted.</p>
          )}
          <details className="mt-1 text-[13px] text-muted">
            <summary className="cursor-pointer text-treasury">Show sources</summary>
            <p className="mt-0.5 font-mono">
              Entity: {formatSourceRef(soe.source_doc_id, soe.source_page)} · Statement:{' '}
              {formatSourceRef(fin?.source_doc_id, fin?.source_page)} · Flows:{' '}
              {formatSourceRef(flow?.source_doc_id, flow?.source_page)}
            </p>
            {Object.keys(fin?.field_sources ?? {}).length > 0 && (
              <p className="mt-0.5 font-mono">
                Values from other documents:{' '}
                {Object.entries(fin?.field_sources ?? {})
                  .map(([field, ref]) => `${field.replace(/_pkr_m$/, '').replace(/_/g, ' ')}: ${ref}`)
                  .join(' · ')}
              </p>
            )}
          </details>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onDraftEccViews(soe.soe_id)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-treasury bg-treasury px-2.5 py-1 text-[13px] font-medium text-white hover:bg-treasury-dark"
          >
            <FileText className="h-3 w-3" />
            Draft ECC views
          </button>
          <button
            type="button"
            onClick={() => onPrepareBoardBrief(soe.soe_id)}
            className="inline-flex items-center gap-1.5 rounded-sm border border-line bg-surface px-2.5 py-1 text-[13px] font-medium text-ink hover:border-treasury"
          >
            <ShieldAlert className="h-3 w-3 text-treasury" />
            Prepare board brief
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close company details"
            className="rounded-sm border border-transparent p-1 text-muted hover:border-line hover:bg-surface hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-line xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        {/* 3-year chart */}
        <div className="p-3 xl:col-span-6">
          <div className="mb-1.5 flex items-center justify-between">
            <h4 className="text-[13px] font-semibold text-ink">
              3-Year Net Profit/(Loss) vs. Net Fiscal Support (PKR B)
            </h4>
            {fin && (
              <span className="font-mono text-[12px] text-muted">
                Audit: {auditLabel(fin) ?? NOT_REPORTED}
              </span>
            )}
          </div>
          <div className="h-[175px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 6, right: 10, left: -14, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="var(--color-line)" vertical={false} />
                <XAxis
                  dataKey="year"
                  tick={{ fill: 'var(--color-muted)', fontSize: 12 }}
                  axisLine={{ stroke: 'var(--color-line)' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: 'var(--color-muted)', fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine y={0} stroke="var(--color-muted)" strokeWidth={1} />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    value === null || value === undefined ? NOT_REPORTED : `PKR ${Number(value).toFixed(1)}B`,
                    name === 'netProfitB' ? 'Net Profit / Loss' : 'Net Fiscal Support',
                  ]}
                  contentStyle={{
                    border: '1px solid var(--color-line)',
                    borderRadius: 2,
                    background: 'var(--color-surface)',
                    fontSize: '13px',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px' }}
                  formatter={(value: string) =>
                    value === 'netProfitB' ? 'Net profit / (loss)' : 'Net fiscal support'
                  }
                />
                <Bar dataKey="netProfitB" fill="var(--color-navy)" radius={[2, 2, 0, 0]} maxBarSize={32} />
                <Bar dataKey="fiscalSupportB" fill="var(--color-seal-bright)" radius={[2, 2, 0, 0]} maxBarSize={32} />
              </BarChart>
            </ResponsiveContainer>
          </div>
          <p className="mt-1 text-[13px] text-muted">
            Fiscal support below zero means the company paid the government more than it received.
          </p>
        </div>

        {/* Computed ratios */}
        <div className="p-3 xl:col-span-6">
          <h4 className="mb-1.5 text-[13px] font-semibold text-ink">
            Key Ratios &amp; Unfunded Obligations (FY{activeYear})
          </h4>
          {ratios && fin ? (
            <dl className="grid grid-cols-2 gap-x-3 gap-y-2 border-t border-line pt-2 sm:grid-cols-3">
              {ratios.dscr !== null && (
                <div>
                  <dt className="text-[12px] uppercase text-subtle">DSCR</dt>
                  <dd
                    className={`font-mono text-[14.5px] font-semibold tabular-nums ${
                      ratios.dscr !== null && ratios.dscr < 1 ? 'text-breach' : 'text-ink'
                    }`}
                  >
                    {formatRatio(ratios.dscr)}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[12px] uppercase text-subtle">Current Ratio</dt>
                <dd
                  className={`font-mono text-[14.5px] font-semibold tabular-nums ${
                    ratios.currentRatio !== null && ratios.currentRatio < 1
                      ? 'text-seal'
                      : 'text-ink'
                  }`}
                >
                  {formatRatio(ratios.currentRatio)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] uppercase text-subtle">Interest Cov.</dt>
                <dd
                  className={`font-mono text-[14.5px] font-semibold tabular-nums ${
                    ratios.interestCoverage !== null && ratios.interestCoverage < 1.5
                      ? 'text-seal'
                      : 'text-ink'
                  }`}
                >
                  {formatRatio(ratios.interestCoverage)}
                </dd>
              </div>
              {ratios.payrollToRevenuePct !== null && (
                <div>
                  <dt className="text-[12px] uppercase text-subtle">Payroll / Rev</dt>
                  <dd className="font-mono text-[14.5px] font-semibold tabular-nums text-ink">
                    {formatPct(ratios.payrollToRevenuePct)}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-[12px] uppercase text-subtle">Unfunded Pension</dt>
                <dd className="font-mono text-[14.5px] font-semibold tabular-nums text-ink">
                  {formatPkrBLabeled(fin.unfunded_pension_pkr_m)}
                </dd>
              </div>
              <div>
                <dt className="text-[12px] uppercase text-subtle">Equity Position</dt>
                <dd
                  className={`font-mono text-[14.5px] font-semibold tabular-nums ${
                    fin.total_equity_pkr_m === null
                      ? 'text-muted'
                      : fin.total_equity_pkr_m < 0
                        ? 'text-breach'
                        : 'text-gain'
                  }`}
                >
                  {formatPkrBLabeled(fin.total_equity_pkr_m, { accounting: true })}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-[14px] text-muted">
              No FY{activeYear} annual statement available for {soe.short_name}.
              {partYear
                ? isWithheld(partYear)
                  ? ' Its figures are withheld, for the reason given in the note above.'
                  : ` A ${partYear.period_type} part-year statement is on record (${formatSourceRef(partYear.source_doc_id, partYear.source_page)}); it is not annualised or compared here.`
                : ''}
            </p>
          )}

          {gov && <GovernanceChips gov={gov} />}
        </div>
      </div>

      {unchecked.length > 0 && (
        <details className="border-t border-line px-3 py-2 text-[13px] text-muted">
          <summary className="cursor-pointer font-medium">
            {unchecked.length} diagnostic(s) not checked
          </summary>
          <ul className="mt-1 list-disc pl-4">
            {unchecked.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </details>
      )}

      {/* Anomaly list */}
      {anomalies.length > 0 && (
        <div className="border-t border-line bg-page px-3 py-2">
          <ul className="space-y-1">
            {anomalies.map((flag) => (
              <li
                key={flag.code}
                className={`flex items-start gap-2 rounded-sm border px-2 py-1 text-[13px] ${
                  flag.severity === 'critical'
                    ? 'border-breach/30 bg-breach-wash text-breach'
                    : flag.severity === 'warning'
                      ? 'border-seal/35 bg-seal-wash text-seal'
                      : 'border-line bg-surface text-ink'
                }`}
              >
                <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                <div>
                  <span className="font-semibold">{flag.title}:</span> {flag.detail}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
