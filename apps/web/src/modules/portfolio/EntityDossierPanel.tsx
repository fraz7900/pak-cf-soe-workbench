import { useMemo } from 'react';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  detectFinancialAnomalies,
  type MergedWorkbenchDataset,
  type RecordProvenance,
  type SoeMaster,
} from '@cf-workbench/domain-rules';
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
  formatPkrB,
  formatRatio,
  getProvenanceBadge,
  getTriageBadgeClass,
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
      dataset.fiscal_flows.find((f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear) ??
      null;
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
    );

    const ratios = fin ? computeFinancialRatios(fin, flow) : null;
    const anomalies = fin ? detectFinancialAnomalies(soe, fin, flow, peerBenchmarks) : [];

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
      const fl = dataset.fiscal_flows.find(
        (row) => row.soe_id === soe.soe_id && row.fiscal_year === yr,
      );
      return {
        year: `FY${yr}`,
        netProfitB: f ? Number((f.net_profit_pkr_m / 1000).toFixed(1)) : 0,
        fiscalSupportB: fl ? Number((fl.net_fiscal_support_pkr_m / 1000).toFixed(1)) : 0,
      };
    });

    const provBadge = getProvenanceBadge(financialProvenance);

    return { fin, flow, gov, ratios, anomalies, chartData, provBadge };
  }, [soe, dataset, activeYear, financialProvenance]);

  const { fin, gov, ratios, anomalies, chartData, provBadge } = analysis;

  return (
    <section className="border border-[var(--rule-hairline)] border-t-2 border-t-[var(--treasury-green)] bg-[var(--bg-surface)]">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--rule-hairline)] px-4 py-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-serif-official text-lg font-semibold text-[var(--ink-primary)]">
              {soe.name}
            </h3>
            <span
              className={`border px-1.5 py-0.5 text-[11px] font-medium ${getTriageBadgeClass(soe.cmu_triage_tier)}`}
            >
              {soe.cmu_triage_tier}
            </span>
            <span className={`border px-1.5 py-0.5 text-[11px] font-medium ${provBadge.className}`}>
              {provBadge.label}
            </span>
            {soe.in_pswf_schedule_i && (
              <span className="border border-[#9E2A2B]/40 bg-[#9E2A2B]/10 px-1.5 py-0.5 font-mono-ref text-[11px] font-medium text-[#9E2A2B]">
                PSWF Schedule I
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {soe.cf_desk} <span className="mx-1.5 text-[var(--rule-hairline)]">|</span>{' '}
            {soe.sector} <span className="mx-1.5 text-[var(--rule-hairline)]">|</span>{' '}
            {soe.administrative_ministry}{' '}
            <span className="mx-1.5 text-[var(--rule-hairline)]">|</span>{' '}
            <span className="font-mono-ref">{formatIfrsRegimeLabel(soe.ifrs_regime)}</span>{' '}
            <span className="mx-1.5 text-[var(--rule-hairline)]">|</span>{' '}
            Federal stake {soe.federal_ownership_pct.toFixed(1)}%
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onDraftEccViews(soe.soe_id)}
            className="inline-flex items-center gap-1.5 border border-[var(--treasury-green)] bg-[var(--treasury-green)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#083c2b]"
          >
            <FileText className="h-3.5 w-3.5" />
            Draft ECC views
          </button>
          <button
            type="button"
            onClick={() => onPrepareBoardBrief(soe.soe_id)}
            className="inline-flex items-center gap-1.5 border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-3 py-1.5 text-xs font-medium text-[var(--ink-primary)] hover:border-[var(--treasury-green)]"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-[var(--treasury-green)]" />
            Prepare board brief
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dossier"
            className="border border-transparent p-1 text-[var(--ink-muted)] hover:border-[var(--rule-hairline)] hover:text-[var(--ink-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-[var(--rule-hairline)] xl:grid-cols-12 xl:divide-x xl:divide-y-0">
        {/* 3-year chart */}
        <div className="p-4 xl:col-span-6">
          <div className="mb-2 flex items-center justify-between">
            <h4 className="text-xs font-semibold text-[var(--ink-primary)]">
              Three-year net profit/loss and net fiscal support (PKR B)
            </h4>
            {fin && (
              <span className="font-mono-ref text-[11px] text-[var(--ink-muted)]">
                Audit: {fin.audit_opinion}
              </span>
            )}
          </div>
          <div className="h-[200px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 2" stroke="#D7DFDC" vertical={false} />
                <XAxis
                  dataKey="year"
                  tick={{ fill: '#52646B', fontSize: 11 }}
                  axisLine={{ stroke: '#D7DFDC' }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: '#52646B', fontSize: 11 }}
                  axisLine={false}
                  tickLine={false}
                />
                <ReferenceLine y={0} stroke="#52646B" strokeWidth={1} />
                <Tooltip
                  formatter={(value: unknown, name: unknown) => [
                    `PKR ${Number(value).toFixed(1)}B`,
                    name === 'netProfitB' ? 'Net Profit / Loss' : 'Net Fiscal Support',
                  ]}
                  contentStyle={{
                    border: '1px solid #D7DFDC',
                    borderRadius: 0,
                    background: '#FFFFFF',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '11px' }}
                  formatter={(value: string) =>
                    value === 'netProfitB' ? 'Net profit / (loss)' : 'Net fiscal support'
                  }
                />
                <Bar dataKey="netProfitB" fill="#0A4D38" radius={[0, 0, 0, 0]} maxBarSize={36} />
                <Bar dataKey="fiscalSupportB" fill="#9E2A2B" radius={[0, 0, 0, 0]} maxBarSize={36} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Computed ratios */}
        <div className="p-4 xl:col-span-6">
          <h4 className="mb-2 text-xs font-semibold text-[var(--ink-primary)]">
            Computed ratios and unfunded obligations (FY{activeYear})
          </h4>
          {ratios && fin ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-[var(--rule-hairline)] pt-2 sm:grid-cols-3">
              <div>
                <dt className="text-[11px] text-[var(--ink-muted)]">DSCR</dt>
                <dd
                  className={`text-sm font-semibold tabular-nums ${
                    ratios.dscr !== null && ratios.dscr < 1 ? 'text-[#9E2A2B]' : ''
                  }`}
                >
                  {formatRatio(ratios.dscr)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--ink-muted)]">Current ratio</dt>
                <dd
                  className={`text-sm font-semibold tabular-nums ${
                    ratios.currentRatio !== null && ratios.currentRatio < 1 ? 'text-[#A6721E]' : ''
                  }`}
                >
                  {formatRatio(ratios.currentRatio)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--ink-muted)]">Interest coverage</dt>
                <dd
                  className={`text-sm font-semibold tabular-nums ${
                    ratios.interestCoverage !== null && ratios.interestCoverage < 1.5
                      ? 'text-[#A6721E]'
                      : ''
                  }`}
                >
                  {formatRatio(ratios.interestCoverage)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--ink-muted)]">Payroll / revenue</dt>
                <dd className="text-sm font-semibold tabular-nums">
                  {formatPct(ratios.payrollToRevenuePct)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--ink-muted)]">Unfunded pension</dt>
                <dd className="text-sm font-semibold tabular-nums">
                  {formatPkrB(fin.unfunded_pension_pkr_m)}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] text-[var(--ink-muted)]">Equity position</dt>
                <dd
                  className={`text-sm font-semibold tabular-nums ${
                    fin.total_equity_pkr_m < 0 ? 'text-[#9E2A2B]' : ''
                  }`}
                >
                  {formatPkrB(fin.total_equity_pkr_m, { accounting: true })}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="text-xs text-[var(--ink-muted)]">
              No FY{activeYear} annual statement available for {soe.short_name}.
            </p>
          )}

          {gov && (
            <div className="mt-3 border-t border-[var(--rule-hairline)] pt-2.5">
              <div className="flex flex-wrap gap-1.5 text-[11px]">
                <span className="border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-0.5 text-[var(--ink-primary)]">
                  CMU score {gov.cmu_governance_score}/100
                </span>
                <span
                  className={`border px-2 py-0.5 ${
                    gov.has_independent_majority
                      ? 'border-[#0A4D38]/30 bg-[#0A4D38]/8 text-[#0A4D38]'
                      : 'border-[#A6721E]/40 bg-[#A6721E]/10 text-[#855A13]'
                  }`}
                >
                  Independent board: {gov.independent_directors}/{gov.board_size}
                </span>
                <span
                  className={`border px-2 py-0.5 ${
                    gov.internal_audit_sec19_20_compliant
                      ? 'border-[#0A4D38]/30 bg-[#0A4D38]/8 text-[#0A4D38]'
                      : 'border-[#9E2A2B]/35 bg-[#9E2A2B]/10 text-[#9E2A2B]'
                  }`}
                >
                  Sec. 19–20 audit: {gov.internal_audit_sec19_20_compliant ? 'Yes' : 'No'}
                </span>
                <span
                  className={`border px-2 py-0.5 ${
                    gov.ifrs_oct2026_compliant
                      ? 'border-[#0A4D38]/30 bg-[#0A4D38]/8 text-[#0A4D38]'
                      : 'border-[#A6721E]/40 bg-[#A6721E]/10 text-[#855A13]'
                  }`}
                >
                  Oct 2026 IFRS: {gov.ifrs_oct2026_compliant ? 'Aligned' : 'Gap'}
                </span>
                <span className="border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-0.5 text-[var(--ink-muted)]">
                  PSO agreement: {gov.pso_agreement_signed.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Anomaly list */}
      <div className="border-t border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-4 py-3">
        <h4 className="mb-2 text-xs font-semibold text-[var(--ink-primary)]">
          Detected risk flags and anomalies ({anomalies.length})
        </h4>
        {anomalies.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">
            No critical or warning financial anomalies triggered for FY{activeYear}.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {anomalies.map((flag) => (
              <li
                key={flag.code}
                className={`flex items-start gap-2 border px-2.5 py-1.5 text-xs ${
                  flag.severity === 'critical'
                    ? 'border-[#9E2A2B]/35 bg-[#9E2A2B]/8 text-[#7B1E1F]'
                    : flag.severity === 'warning'
                      ? 'border-[#A6721E]/40 bg-[#A6721E]/10 text-[#724D10]'
                      : 'border-[var(--rule-hairline)] bg-[var(--bg-surface)] text-[var(--ink-primary)]'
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
  );
}
