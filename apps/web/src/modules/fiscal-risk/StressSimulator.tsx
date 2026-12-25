import {
  type MacroStressResult,
  type StressAvailability,
} from '@cf-workbench/domain-rules';
import { AlertTriangle } from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatPkrBDirect } from '../../components/Formatters';

export interface ShockControl {
  readonly label: string;
  readonly value: number;
  readonly unit: string;
  readonly max: number;
  readonly step: number;
  readonly availability: StressAvailability;
  readonly onChange: (value: number) => void;
}

function ShockSlider({ label, value, unit, max, step, availability, onChange }: ShockControl) {
  return (
    <label className="block text-[13px] text-muted">
      <div className="flex justify-between">
        <span>{label}</span>
        <span className="font-mono font-semibold text-ink">
          {availability.available ? `${value}${unit}` : 'Disabled'}
        </span>
      </div>
      <input
        type="range"
        min={0}
        max={max}
        step={step}
        value={value}
        disabled={!availability.available}
        onChange={(e) => onChange(Number(e.target.value))}
        className="ledger-slider mt-1.5 w-full disabled:opacity-40"
      />
      {availability.reason && <span className="mt-1 block text-[12px]">{availability.reason}</span>}
    </label>
  );
}

function burdenCell(value: number | null) {
  return value === null ? <span title="Not available">—</span> : value.toFixed(1);
}

function InstrumentTable({ result }: { readonly result: MacroStressResult }) {
  return (
    <div className="ledger-scroll overflow-x-auto rounded-sm border border-line">
      <table className="data-table data-table-tight text-[14px]">
        <thead>
          <tr>
            <th>Instrument</th>
            <th className="text-right">FX</th>
            <th className="text-right">Rate</th>
            <th className="text-right">CDL</th>
            <th className="text-right">Total</th>
          </tr>
        </thead>
        <tbody>
          {result.byInstrumentType.map((row) => (
            <tr key={row.instrumentType}>
              <td className="text-ink">{row.instrumentType.replace(/_/g, ' ')}</td>
              <td className="text-right font-mono tabular-nums">{burdenCell(row.fxRevaluationPkrB)}</td>
              <td className="text-right font-mono tabular-nums">{burdenCell(row.interestRateShockPkrB)}</td>
              <td className="text-right font-mono tabular-nums">{burdenCell(row.cdlDefaultBurdenPkrB)}</td>
              <td className="text-right font-mono font-semibold tabular-nums text-breach">
                {row.totalIncrementalPkrB.toFixed(1)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TopSoeChart({ result }: { readonly result: MacroStressResult }) {
  return (
    <div className="h-[205px] w-full rounded-sm border border-line bg-page p-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={[...result.top10Soes]} layout="vertical" margin={{ top: 2, right: 14, left: 6, bottom: 2 }}>
          <CartesianGrid strokeDasharray="2 2" stroke="var(--color-line)" horizontal={false} />
          <XAxis type="number" tick={{ fill: 'var(--color-muted)', fontSize: 12 }} axisLine={{ stroke: 'var(--color-line)' }} tickLine={false} />
          <YAxis type="category" dataKey="short_name" width={62} tick={{ fill: 'var(--color-ink)', fontSize: 12 }} axisLine={false} tickLine={false} />
          <Tooltip
            formatter={(val: unknown) => [`PKR ${Number(val).toFixed(1)}B`, 'Incremental burden']}
            contentStyle={{ border: '1px solid var(--color-line)', borderRadius: 2, background: 'var(--color-surface)', fontSize: '13px' }}
          />
          <Bar dataKey="totalIncrementalPkrB" fill="var(--color-breach)" radius={[0, 2, 2, 0]} maxBarSize={14} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function StressSimulator({
  result,
  controls,
}: {
  readonly result: MacroStressResult;
  readonly controls: readonly ShockControl[];
}) {
  const total = result.totalIncrementalCostPkrB;
  return (
    <section className="rounded-sm border border-line bg-surface p-3">
      <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
        <div>
          <h2 className="text-[14px] font-semibold text-ink">What if loans default or rates move?</h2>
          <p className="text-[13px] text-muted">
            {result.activeFacilityCount} facility records; shocks are hypothetical inputs
          </p>
        </div>
        <div className="text-right">
          <span className="font-mono text-[15.5px] font-semibold tabular-nums text-breach">
            {total === null ? 'Not available' : `+${formatPkrBDirect(total)}`}
          </span>
          <span className="ml-2 font-mono text-[13px] text-muted">
            {result.pctOfGdpImpact === null ? '' : `(${result.pctOfGdpImpact.toFixed(2)}% GDP)`}
            {result.isPartial && total !== null ? ' · partial' : ''}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {controls.map((control) => (
          <ShockSlider key={control.label} {...control} />
        ))}
      </div>

      <div className="mt-3 grid grid-cols-1 gap-3 border-t border-line pt-3 xl:grid-cols-12">
        <div className="xl:col-span-6">
          <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Incremental Burden by Instrument (PKR B)</h3>
          <InstrumentTable result={result} />
        </div>
        <div className="xl:col-span-6">
          <h3 className="mb-1.5 text-[13px] font-semibold text-ink">Top 10 Risk-Contributing SOEs (PKR B)</h3>
          <TopSoeChart result={result} />
        </div>
      </div>
      <div className="mt-3 flex items-start gap-2 rounded-sm border border-seal/40 bg-seal-wash px-3 py-2 text-[13px] leading-snug text-seal">
        <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-seal" />
        <div>
          <span className="font-semibold">Verification &amp; Scope Caveat:</span>{' '}
          {result.notes.join(' ')} Upload internal DMO facility schedules in the Private Vault for
          contract-level figures.
        </div>
      </div>
    </section>
  );
}
