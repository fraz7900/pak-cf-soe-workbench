import { useMemo, useState } from 'react';
import {
  evaluateFrdlaHeadroom,
  simulateMacroStress,
  type FrdlaMetricCheck,
  type MergedWorkbenchDataset,
  type ProposedGuaranteeInput,
} from '@cf-workbench/domain-rules';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { FileText } from 'lucide-react';
import { formatPkrBDirect, getFrdlaStatusStyle } from '../../components/Formatters';

interface FrdlaStressModuleProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeYear: number;
  readonly onApplyProposalToBrief: (proposal: ProposedGuaranteeInput) => void;
}

function CeilingGauge({
  label,
  sublabel,
  metric,
}: {
  readonly label: string;
  readonly sublabel: string;
  readonly metric: FrdlaMetricCheck;
}) {
  const style = getFrdlaStatusStyle(metric.status);
  const scaleMax = Math.max(120, Math.ceil(metric.postProposalUtilizationPct / 10) * 10);
  const baselineWidth = Math.min(100, (metric.baselineUtilizationPct / scaleMax) * 100);
  const addedWidth = Math.min(
    100 - baselineWidth,
    ((metric.postProposalUtilizationPct - metric.baselineUtilizationPct) / scaleMax) * 100,
  );
  const warnTick = (85 / scaleMax) * 100;
  const capTick = (100 / scaleMax) * 100;

  return (
    <div className="border-t border-[var(--rule-hairline)] pt-3 first:border-t-0 first:pt-0">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <span className="text-xs font-semibold text-[var(--ink-primary)]">{label}</span>
          <span className="ml-2 text-[11px] text-[var(--ink-muted)]">{sublabel}</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="font-mono-ref text-xs tabular-nums text-[var(--ink-primary)]">
            {metric.postProposalPctOfGdp.toFixed(2)}% / {metric.capPctOfGdp.toFixed(1)}% GDP
          </span>
          <span className={`border px-1.5 py-0.5 font-mono-ref text-[10px] font-semibold ${style.badgeClass}`}>
            {metric.status}
          </span>
        </div>
      </div>

      <div className="relative mt-2 h-5 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)]">
        <div
          className="absolute inset-y-0 left-0 bg-[#162328]/75 transition-all"
          style={{ width: `${baselineWidth}%` }}
          title={`Baseline: ${metric.baselineUtilizationPct.toFixed(1)}% of cap`}
        />
        {addedWidth > 0 && (
          <div
            className="absolute inset-y-0 transition-all"
            style={{
              left: `${baselineWidth}%`,
              width: `${addedWidth}%`,
              backgroundColor: style.barColor,
            }}
            title={`Proposed addition: PKR ${metric.proposedAdditionPkrB.toFixed(1)}B`}
          />
        )}
        <div
          className="absolute inset-y-0 w-px bg-[#A6721E]"
          style={{ left: `${warnTick}%` }}
          title="85% warning threshold"
        />
        <div
          className="absolute inset-y-0 w-0.5 bg-[#9E2A2B]"
          style={{ left: `${capTick}%` }}
          title="100% statutory cap"
        />
      </div>

      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--ink-muted)]">
        <span>
          Baseline {formatPkrBDirect(metric.baselinePkrB)} ({metric.baselineUtilizationPct.toFixed(1)}% utilized)
        </span>
        <span
          className={`font-medium tabular-nums ${
            metric.headroomRemainingPkrB < 0 ? 'text-[#9E2A2B]' : 'text-[var(--ink-primary)]'
          }`}
        >
          Headroom {metric.headroomRemainingPkrB < 0 ? 'breach by ' : 'remaining: '}
          {formatPkrBDirect(Math.abs(metric.headroomRemainingPkrB))}
        </span>
      </div>
    </div>
  );
}

export function FrdlaStressModule({
  dataset,
  activeYear,
  onApplyProposalToBrief,
}: FrdlaStressModuleProps) {
  const macro = useMemo(
    () =>
      dataset.macro_frdla_params.find((m) => m.fiscal_year === activeYear) ??
      dataset.macro_frdla_params[dataset.macro_frdla_params.length - 1] ??
      null,
    [dataset.macro_frdla_params, activeYear],
  );

  const [targetSoeId, setTargetSoeId] = useState(dataset.soes_master[0]?.soe_id ?? 'pesco');
  const [amountPkrB, setAmountPkrB] = useState<string>('120');
  const [riskWeightPct, setRiskWeightPct] = useState<string>('100');
  const [currency, setCurrency] = useState<'PKR' | 'USD' | 'CNY'>('PKR');

  const [fxDepreciationPct, setFxDepreciationPct] = useState(15);
  const [kiborShockBps, setKiborShockBps] = useState(200);
  const [sofrShockBps, setSofrShockBps] = useState(100);
  const [cdlDefaultRatePct, setCdlDefaultRatePct] = useState(10);

  const parsedAmount = Math.max(0, Number(amountPkrB) || 0);
  const parsedWeight = Math.min(100, Math.max(0, Number(riskWeightPct) || 0));

  const frdlaResult = useMemo(() => {
    if (!macro) return null;
    return evaluateFrdlaHeadroom(macro, {
      soeId: targetSoeId,
      amountPkrB: parsedAmount,
      riskWeightPct: parsedWeight,
      description: `Proposed ${currency} guarantee for ${targetSoeId.toUpperCase()}`,
    });
  }, [macro, targetSoeId, parsedAmount, parsedWeight, currency]);

  const stressResult = useMemo(() => {
    if (!macro) return null;
    return simulateMacroStress(dataset.debt_and_guarantees, dataset.soes_master, macro, {
      fxDepreciationPct,
      kiborShockBps,
      sofrShockBps,
      cdlDefaultRatePct,
    });
  }, [
    dataset.debt_and_guarantees,
    dataset.soes_master,
    macro,
    fxDepreciationPct,
    kiborShockBps,
    sofrShockBps,
    cdlDefaultRatePct,
  ]);

  if (!macro || !frdlaResult || !stressResult) {
    return (
      <div className="border border-[var(--rule-hairline)] bg-[var(--bg-surface)] p-6 text-sm text-[var(--ink-muted)]">
        Macro FRDLA parameters unavailable for FY{activeYear}.
      </div>
    );
  }

  const handleApplyProposal = () => {
    const soe = dataset.soes_master.find((s) => s.soe_id === targetSoeId);
    onApplyProposalToBrief({
      soeId: targetSoeId,
      amountPkrB: parsedAmount,
      riskWeightPct: parsedWeight,
      description: `Proposed ${currency} ${parsedAmount.toFixed(1)}B sovereign guarantee (${parsedWeight}% risk weight) for ${soe?.short_name ?? targetSoeId}`,
    });
  };

  return (
    <div className="space-y-4">
      {/* FRDLA Statutory Ceiling Gauges */}
      <section className="border border-[var(--rule-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--rule-hairline)] pb-2.5">
          <div>
            <h2 className="font-serif-official text-base font-semibold text-[var(--ink-primary)]">
              FRDLA 2005 statutory guarantee ceilings (FY{macro.fiscal_year})
            </h2>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Nominal GDP baseline {formatPkrBDirect(macro.nominal_gdp_pkr_b, 0)}{' '}
              <span className="mx-1.5 text-[var(--rule-hairline)]">|</span> Amber line 85% warning{' '}
              <span className="mx-1.5 text-[var(--rule-hairline)]">|</span> Crimson line 100% cap
            </p>
          </div>
          <span className="font-mono-ref text-[11px] text-[var(--ink-muted)]">
            PPP contingent ref: {formatPkrBDirect(macro.ppp_contingent_exposure_pkr_b, 0)}
          </span>
        </div>

        <div className="space-y-4">
          <CeilingGauge
            label="Annual new guarantee flow"
            sublabel="2.0% GDP statutory cap"
            metric={frdlaResult.flow}
          />
          <CeilingGauge
            label="Risk-weighted guarantee stock"
            sublabel="10.0% GDP statutory cap"
            metric={frdlaResult.stock}
          />
        </div>

        {/* What-If Guarantee Proposal */}
        <div className="mt-4 border-t border-[var(--rule-hairline)] pt-3.5">
          <h3 className="mb-2.5 text-xs font-semibold text-[var(--ink-primary)]">
            What-if new guarantee proposal
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <label className="block text-[11px] text-[var(--ink-muted)]">
              Target SOE
              <select
                value={targetSoeId}
                onChange={(e) => setTargetSoeId(e.target.value)}
                className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
              >
                {dataset.soes_master.map((s) => (
                  <option key={s.soe_id} value={s.soe_id}>
                    {s.short_name} ({s.cf_desk})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[11px] text-[var(--ink-muted)]">
              Guarantee amount (PKR B)
              <input
                type="number"
                min={0}
                step={10}
                value={amountPkrB}
                onChange={(e) => setAmountPkrB(e.target.value)}
                className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs tabular-nums text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
              />
            </label>

            <label className="block text-[11px] text-[var(--ink-muted)]">
              Risk weight (%)
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                value={riskWeightPct}
                onChange={(e) => setRiskWeightPct(e.target.value)}
                className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs tabular-nums text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
              />
            </label>

            <label className="block text-[11px] text-[var(--ink-muted)]">
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'PKR' | 'USD' | 'CNY')}
                className="mt-1 w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
              >
                <option value="PKR">PKR</option>
                <option value="USD">USD</option>
                <option value="CNY">CNY</option>
              </select>
            </label>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs text-[var(--ink-muted)]">
              Overall verdict:{' '}
              <span
                className={`ml-1 inline-block border px-1.5 py-0.5 font-mono-ref text-[11px] font-semibold ${getFrdlaStatusStyle(frdlaResult.status).badgeClass}`}
              >
                {frdlaResult.status}
              </span>
            </div>
            <button
              type="button"
              onClick={handleApplyProposal}
              className="inline-flex items-center gap-1.5 border border-[var(--treasury-green)] bg-[var(--treasury-green)] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#083c2b]"
            >
              <FileText className="h-3.5 w-3.5" />
              Apply proposal to ECC brief
            </button>
          </div>
        </div>
      </section>

      {/* Macro Stress Simulator */}
      <section className="border border-[var(--rule-hairline)] bg-[var(--bg-surface)] p-4">
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--rule-hairline)] pb-2.5">
          <div>
            <h2 className="font-serif-official text-base font-semibold text-[var(--ink-primary)]">
              Macro fiscal-risk stress simulator
            </h2>
            <p className="text-[11px] text-[var(--ink-muted)]">
              Evaluates {stressResult.activeFacilityCount} active and rolled-over facilities
            </p>
          </div>
          <div className="text-right">
            <div className="text-base font-semibold tabular-nums text-[#9E2A2B]">
              +{formatPkrBDirect(stressResult.totalIncrementalCostPkrB)}
            </div>
            <div className="text-[11px] tabular-nums text-[var(--ink-muted)]">
              {stressResult.pctOfGdpImpact.toFixed(2)}% of GDP incremental burden
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-[11px] text-[var(--ink-muted)]">
            <div className="flex justify-between">
              <span>USD/PKR depreciation</span>
              <span className="font-mono-ref font-medium text-[var(--ink-primary)]">
                {fxDepreciationPct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={fxDepreciationPct}
              onChange={(e) => setFxDepreciationPct(Number(e.target.value))}
              className="ledger-slider mt-2 w-full"
            />
          </label>

          <label className="block text-[11px] text-[var(--ink-muted)]">
            <div className="flex justify-between">
              <span>KIBOR shock</span>
              <span className="font-mono-ref font-medium text-[var(--ink-primary)]">
                {kiborShockBps} bps
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={600}
              step={25}
              value={kiborShockBps}
              onChange={(e) => setKiborShockBps(Number(e.target.value))}
              className="ledger-slider mt-2 w-full"
            />
          </label>

          <label className="block text-[11px] text-[var(--ink-muted)]">
            <div className="flex justify-between">
              <span>SOFR shock</span>
              <span className="font-mono-ref font-medium text-[var(--ink-primary)]">
                {sofrShockBps} bps
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={300}
              step={25}
              value={sofrShockBps}
              onChange={(e) => setSofrShockBps(Number(e.target.value))}
              className="ledger-slider mt-2 w-full"
            />
          </label>

          <label className="block text-[11px] text-[var(--ink-muted)]">
            <div className="flex justify-between">
              <span>CDL default rate</span>
              <span className="font-mono-ref font-medium text-[var(--ink-primary)]">
                {cdlDefaultRatePct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              step={1}
              value={cdlDefaultRatePct}
              onChange={(e) => setCdlDefaultRatePct(Number(e.target.value))}
              className="ledger-slider mt-2 w-full"
            />
          </label>
        </div>

        <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[var(--rule-hairline)] pt-4 xl:grid-cols-12">
          {/* Instrument Breakdown Table */}
          <div className="xl:col-span-6">
            <h3 className="mb-2 text-xs font-semibold text-[var(--ink-primary)]">
              Incremental burden by instrument (PKR B)
            </h3>
            <div className="ledger-scroll overflow-x-auto border border-[var(--rule-hairline)]">
              <table className="w-full border-collapse text-left text-xs">
                <thead>
                  <tr className="border-b border-[var(--rule-hairline)] bg-[var(--bg-paper)] text-[11px] font-semibold text-[var(--ink-muted)]">
                    <th className="px-2.5 py-1.5">Instrument</th>
                    <th className="px-2 py-1.5 text-right">FX</th>
                    <th className="px-2 py-1.5 text-right">Rate</th>
                    <th className="px-2 py-1.5 text-right">CDL</th>
                    <th className="px-2.5 py-1.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--rule-hairline)]">
                  {stressResult.byInstrumentType.map((row) => (
                    <tr key={row.instrumentType}>
                      <td className="px-2.5 py-1.5 text-[var(--ink-primary)]">
                        {row.instrumentType.replace(/_/g, ' ')}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {row.fxRevaluationPkrB.toFixed(1)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {row.interestRateShockPkrB.toFixed(1)}
                      </td>
                      <td className="px-2 py-1.5 text-right tabular-nums">
                        {row.cdlDefaultBurdenPkrB.toFixed(1)}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-semibold tabular-nums">
                        {row.totalIncrementalPkrB.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Top 10 Risk SOEs Horizontal Bar Chart */}
          <div className="xl:col-span-6">
            <h3 className="mb-2 text-xs font-semibold text-[var(--ink-primary)]">
              Top 10 risk-contributing SOEs (PKR B)
            </h3>
            <div className="h-[240px] w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] p-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...stressResult.top10Soes]}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 6, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="2 2" stroke="#D7DFDC" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: '#52646B', fontSize: 10 }}
                    axisLine={{ stroke: '#D7DFDC' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="short_name"
                    width={64}
                    tick={{ fill: '#162328', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`PKR ${Number(val).toFixed(1)}B`, 'Incremental burden']}
                    contentStyle={{
                      border: '1px solid #D7DFDC',
                      borderRadius: 0,
                      background: '#FFFFFF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar
                    dataKey="totalIncrementalPkrB"
                    fill="#9E2A2B"
                    radius={[0, 0, 0, 0]}
                    maxBarSize={16}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
