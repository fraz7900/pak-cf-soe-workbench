import { useMemo, useState } from 'react';
import type { CfDesk, MergedWorkbenchDataset } from '@cf-workbench/domain-rules';
import { formatYoyPct } from '../../components/Formatters';

interface FiscalWaterfallChartProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeDesk: CfDesk | 'ALL';
  readonly activeYear: number;
}

interface WaterfallStep {
  readonly key: string;
  readonly label: string;
  readonly shortLabel: string;
  readonly currB: number;
  readonly prevB: number;
  readonly startB: number;
  readonly endB: number;
  readonly kind: 'positive' | 'negative' | 'total';
}

function sumFlows(
  dataset: MergedWorkbenchDataset,
  deskIds: Set<string>,
  year: number,
) {
  const flows = dataset.fiscal_flows.filter(
    (f) => deskIds.has(f.soe_id) && f.fiscal_year === year,
  );
  const tdsB = flows.reduce((a, f) => a + f.subsidy_tds_pkr_m, 0) / 1000;
  const commOtherB =
    flows.reduce((a, f) => a + f.subsidy_commodity_pkr_m + f.subsidy_other_pkr_m, 0) / 1000;
  const grantsEquityB =
    flows.reduce((a, f) => a + f.grants_pkr_m + f.equity_injection_pkr_m, 0) / 1000;
  const cdlGuarB =
    flows.reduce((a, f) => a + f.cdl_disbursed_pkr_m + f.guarantee_called_pkr_m, 0) / 1000;
  const inflowsB =
    flows.reduce(
      (a, f) =>
        a +
        f.dividends_paid_pkr_m +
        f.taxes_paid_pkr_m +
        f.cdl_principal_repaid_pkr_m +
        f.cdl_markup_paid_pkr_m +
        f.guarantee_fee_paid_pkr_m,
      0,
    ) / 1000;
  const netB = flows.reduce((a, f) => a + f.net_fiscal_support_pkr_m, 0) / 1000;

  return { tdsB, commOtherB, grantsEquityB, cdlGuarB, inflowsB, netB };
}

export function FiscalWaterfallChart({
  dataset,
  activeDesk,
  activeYear,
}: FiscalWaterfallChartProps) {
  const [hoveredStep, setHoveredStep] = useState<WaterfallStep | null>(null);

  const steps = useMemo<readonly WaterfallStep[]>(() => {
    const deskIds = new Set(
      dataset.soes_master
        .filter((s) => (activeDesk === 'ALL' ? true : s.cf_desk === activeDesk))
        .map((s) => s.soe_id),
    );
    const curr = sumFlows(dataset, deskIds, activeYear);
    const prev = sumFlows(dataset, deskIds, activeYear - 1);

    let running = 0;
    const tds: WaterfallStep = {
      key: 'tds',
      label: 'Subsidies (TDS)',
      shortLabel: 'TDS Sub.',
      currB: curr.tdsB,
      prevB: prev.tdsB,
      startB: 0,
      endB: curr.tdsB,
      kind: 'positive',
    };
    running = curr.tdsB;

    const comm: WaterfallStep = {
      key: 'comm',
      label: 'Commodity & Other Subsidies',
      shortLabel: 'Comm./Oth.',
      currB: curr.commOtherB,
      prevB: prev.commOtherB,
      startB: running,
      endB: running + curr.commOtherB,
      kind: 'positive',
    };
    running += curr.commOtherB;

    const grants: WaterfallStep = {
      key: 'grants',
      label: 'Grants & Equity Injections',
      shortLabel: 'Grants/Eq.',
      currB: curr.grantsEquityB,
      prevB: prev.grantsEquityB,
      startB: running,
      endB: running + curr.grantsEquityB,
      kind: 'positive',
    };
    running += curr.grantsEquityB;

    const cdl: WaterfallStep = {
      key: 'cdl',
      label: 'CDLs Disbursed & Called Guar.',
      shortLabel: 'CDL/Guar.',
      currB: curr.cdlGuarB,
      prevB: prev.cdlGuarB,
      startB: running,
      endB: running + curr.cdlGuarB,
      kind: 'positive',
    };
    running += curr.cdlGuarB;

    const inflows: WaterfallStep = {
      key: 'inflows',
      label: 'Less: Dividends, Taxes & Repayments',
      shortLabel: 'Inflows',
      currB: -curr.inflowsB,
      prevB: -prev.inflowsB,
      startB: running,
      endB: running - curr.inflowsB,
      kind: 'negative',
    };

    const net: WaterfallStep = {
      key: 'net',
      label: 'Net Fiscal Support',
      shortLabel: 'Net Support',
      currB: curr.netB,
      prevB: prev.netB,
      startB: 0,
      endB: curr.netB,
      kind: 'total',
    };

    return [tds, comm, grants, cdl, inflows, net];
  }, [dataset, activeDesk, activeYear]);

  const width = 720;
  const height = 210;
  const margin = { top: 24, right: 18, bottom: 32, left: 52 };
  const plotW = width - margin.left - margin.right;
  const plotH = height - margin.top - margin.bottom;

  const allY = steps.flatMap((s) => [s.startB, s.endB, 0]);
  const rawMin = Math.min(...allY);
  const rawMax = Math.max(...allY);
  const minY = Math.min(0, Math.floor(rawMin / 200) * 200);
  const maxY = Math.max(100, Math.ceil((rawMax * 1.12) / 100) * 100);
  const spanY = Math.max(maxY - minY, 1);

  const yToPx = (val: number) => margin.top + (1 - (val - minY) / spanY) * plotH;
  const zeroY = yToPx(0);
  const colW = plotW / steps.length;
  const barW = Math.min(68, colW * 0.62);

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => minY + t * spanY);

  return (
    <section className="relative rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-[12px] font-semibold text-[#0F172A]">
            Fiscal Flow Bridge — FY{activeYear} ({activeDesk === 'ALL' ? 'Wing Aggregate' : activeDesk})
          </h3>
          <p className="text-[11px] text-[#475569]">
            Gross budget outflows to net federal fiscal support (PKR Billions)
          </p>
        </div>
        <div className="flex items-center gap-3 text-[10px] font-medium text-[#475569]">
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-[#B91C1C]" />
            Outflow
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-[#15803D]" />
            Inflow
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="inline-block h-2 w-2 rounded-sm bg-[#0F294A]" />
            Net Total
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[200px] w-full min-w-[540px]"
          role="img"
          aria-label="Fiscal flow waterfall chart"
        >
          {/* Horizontal gridlines */}
          {gridTicks.map((tick, idx) => {
            const y = yToPx(tick);
            return (
              <g key={idx}>
                <line
                  x1={margin.left}
                  x2={width - margin.right}
                  y1={y}
                  y2={y}
                  stroke={Math.abs(tick) < 1 ? '#64748B' : '#E2E8F0'}
                  strokeWidth={Math.abs(tick) < 1 ? 1 : 0.75}
                />
                <text
                  x={margin.left - 8}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#64748B] font-mono text-[9.5px] tabular-nums"
                >
                  {Math.round(tick).toLocaleString('en-US')}
                </text>
              </g>
            );
          })}

          {/* Waterfall bars & connectors */}
          {steps.map((step, i) => {
            const cx = margin.left + i * colW + colW / 2;
            const x = cx - barW / 2;
            const yTop = Math.min(yToPx(step.startB), yToPx(step.endB));
            const yBot = Math.max(yToPx(step.startB), yToPx(step.endB));
            const rectH = Math.max(2, yBot - yTop);
            const fill =
              step.kind === 'total'
                ? '#0F294A'
                : step.kind === 'negative'
                  ? '#15803D'
                  : '#B91C1C';
            const isHovered = hoveredStep?.key === step.key;
            const nextStep = steps[i + 1];
            const connectorY = yToPx(step.endB);

            const labelText =
              step.kind === 'total'
                ? `${step.currB.toFixed(0)}B`
                : step.currB >= 0
                  ? `+${step.currB.toFixed(0)}B`
                  : `${step.currB.toFixed(0)}B`;
            const labelY = step.kind === 'negative' ? Math.min(yTop - 5, zeroY - 6) : yTop - 5;

            return (
              <g
                key={step.key}
                className="cursor-pointer"
                onMouseEnter={() => setHoveredStep(step)}
                onMouseLeave={() => setHoveredStep(null)}
              >
                {nextStep && nextStep.kind !== 'total' && (
                  <line
                    x1={x + barW}
                    x2={x + colW}
                    y1={connectorY}
                    y2={connectorY}
                    stroke="#94A3B8"
                    strokeWidth={0.9}
                    strokeDasharray="3 2"
                  />
                )}
                <rect
                  x={x}
                  y={yTop}
                  width={barW}
                  height={rectH}
                  rx={2}
                  fill={fill}
                  opacity={isHovered ? 1 : 0.9}
                  stroke={isHovered ? '#0F172A' : 'none'}
                  strokeWidth={isHovered ? 1 : 0}
                />
                <text
                  x={cx}
                  y={Math.max(12, labelY)}
                  textAnchor="middle"
                  className={`font-mono text-[10px] font-semibold tabular-nums ${
                    step.kind === 'negative'
                      ? 'fill-[#15803D]'
                      : step.kind === 'total'
                        ? 'fill-[#0F294A]'
                        : 'fill-[#B91C1C]'
                  }`}
                >
                  {labelText}
                </text>
                <text
                  x={cx}
                  y={height - 12}
                  textAnchor="middle"
                  className="fill-[#475569] text-[10px] font-medium"
                >
                  {step.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      {/* Rich Hover Tooltip */}
      {hoveredStep && (
        <div className="pointer-events-none absolute right-3 top-12 rounded-sm border border-[#0F294A] bg-[#FFFFFF] px-2.5 py-2 text-[11px]">
          <div className="font-semibold text-[#0F172A]">{hoveredStep.label}</div>
          <div className="mt-0.5 font-mono text-[12px] font-semibold tabular-nums text-[#0F294A]">
            {hoveredStep.currB >= 0 ? '' : '-'}PKR {Math.abs(hoveredStep.currB).toFixed(1)}B
          </div>
          {(() => {
            const yoy = formatYoyPct(Math.abs(hoveredStep.currB), Math.abs(hoveredStep.prevB));
            if (yoy === null) {
              return (
                <div className="font-mono text-[10px] text-[#64748B]">
                  Prior FY: PKR {Math.abs(hoveredStep.prevB).toFixed(1)}B
                </div>
              );
            }
            return (
              <div className="font-mono text-[10px] text-[#475569]">
                YoY vs FY{activeYear - 1}:{' '}
                <span className={yoy > 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'}>
                  {yoy >= 0 ? '+' : ''}
                  {yoy.toFixed(1)}%
                </span>
              </div>
            );
          })()}
        </div>
      )}
    </section>
  );
}
