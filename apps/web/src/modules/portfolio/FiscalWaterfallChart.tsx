import { useMemo, useState, type KeyboardEvent } from 'react';
import {
  describeGaps,
  fullYearFlows,
  gapSentence,
  scopeToDesk,
  type CfDesk,
  type MergedWorkbenchDataset,
  type ReportedSum,
} from '@cf-workbench/domain-rules';
import { likeForLike } from '../../utils/likeForLike';
import { formatPkrBLabeled, formatYoyPct } from '../../components/Formatters';
import type { WaterfallBucketKey } from '../../types/workbench';
import { BUCKET_VALUES, sumBucket, WATERFALL_BUCKET_LABELS } from './fiscalBuckets';

export interface LinkedSoeSummary {
  readonly shortName: string;
  readonly netFiscalSupportM: number | null;
  readonly periodLabel: string;
}

interface FiscalWaterfallChartProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeDesk: CfDesk | 'ALL';
  readonly activeYear: number;
  readonly pinnedBucket?: WaterfallBucketKey | null;
  readonly onPinnedBucketChange?: (bucket: WaterfallBucketKey | null) => void;
  readonly onHoverBucketChange?: (bucket: WaterfallBucketKey | null) => void;
  readonly linkedSoe?: LinkedSoeSummary | null;
}

interface WaterfallStep {
  readonly key: WaterfallBucketKey;
  readonly label: string;
  readonly shortLabel: string;
  /** null = no record reports this component. */
  readonly currB: number | null;
  /** Like-for-like pair: the same entities, full-year values in both years. */
  readonly prevB: number | null;
  readonly matchedCurrB: number | null;
  readonly matchedEntities: number;
  readonly coverage: ReportedSum;
  readonly startB: number;
  readonly endB: number;
  readonly kind: 'positive' | 'negative' | 'total';
}

const STEP_DEFS: readonly (readonly [WaterfallBucketKey, string, WaterfallStep['kind']])[] = [
  ['subsidies', 'Subsidies', 'positive'],
  ['grants', 'Grants', 'positive'],
  ['equity', 'Equity', 'positive'],
  ['govt_loans', 'Govt Loans', 'positive'],
  ['inflows', 'Less: Inflows', 'negative'],
  ['net_support', 'Net Support', 'total'],
];

function toBillions(total: number | null, kind: WaterfallStep['kind']): number | null {
  if (total === null) return null;
  return (kind === 'negative' ? -total : total) / 1000;
}

function buildSteps(
  dataset: MergedWorkbenchDataset,
  soeIds: ReadonlySet<string>,
  year: number,
): readonly WaterfallStep[] {
  // Full years with a net figure only, so the components add up to the net bar.
  const flowsFor = (fy: number) =>
    fullYearFlows(dataset.fiscal_flows, fy).filter((f) => soeIds.has(f.soe_id));
  const curr = flowsFor(year);
  const prev = flowsFor(year - 1);

  return STEP_DEFS.reduce<readonly WaterfallStep[]>((steps, [key, shortLabel, kind]) => {
    const coverage = sumBucket(curr, key);
    const currB = toBillions(coverage.total, kind);
    const change = likeForLike(curr, prev, BUCKET_VALUES[key]);
    const startB = kind === 'total' ? 0 : (steps[steps.length - 1]?.endB ?? 0);
    return [
      ...steps,
      {
        key,
        label: WATERFALL_BUCKET_LABELS[key],
        shortLabel,
        currB,
        prevB: toBillions(change.prev, kind),
        matchedCurrB: toBillions(change.curr, kind),
        matchedEntities: change.entities,
        coverage,
        startB,
        endB: startB + (currB ?? 0),
        kind,
      },
    ];
  }, []);
}

function formatBillions(val: number | null): string {
  if (val === null) return 'Not reported';
  const abs = Math.abs(val).toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return val < 0 ? `-PKR ${abs}B` : `PKR ${abs}B`;
}

function barLabel(val: number | null): string {
  if (val === null) return 'n/r';
  return val >= 0 ? `+${val.toFixed(0)}B` : `${val.toFixed(0)}B`;
}

export function FiscalWaterfallChart({
  dataset,
  activeDesk,
  activeYear,
  pinnedBucket = null,
  onPinnedBucketChange,
  onHoverBucketChange,
  linkedSoe = null,
}: FiscalWaterfallChartProps) {
  const [scrubIndex, setScrubIndex] = useState<number>(5);
  const [hoveredKey, setHoveredKey] = useState<WaterfallBucketKey | null>(null);

  const scope = useMemo(
    () => scopeToDesk(dataset.soes_master, activeDesk === 'ALL' ? undefined : activeDesk),
    [dataset, activeDesk],
  );
  const steps = useMemo(
    () => buildSteps(dataset, new Set(scope.soes.map((soe) => soe.soe_id)), activeYear),
    [dataset, scope, activeYear],
  );
  const hasData = steps.some((step) => step.currB !== null);
  const leftOut = gapSentence(
    describeGaps(
      dataset,
      scope.soes,
      activeYear,
      new Set(fullYearFlows(dataset.fiscal_flows, activeYear).map((f) => f.soe_id)),
    ),
  );
  const scopeLabel =
    activeDesk === 'ALL' || scope.soes.length === dataset.soes_master.length
      ? `All ${scope.soes.length} SOEs`
      : activeDesk;

  const activeKey: WaterfallBucketKey =
    hoveredKey ?? pinnedBucket ?? steps[Math.min(scrubIndex, steps.length - 1)]?.key ?? 'net_support';
  const activeIdx = Math.max(
    0,
    steps.findIndex((s) => s.key === activeKey),
  );
  const activeStep = steps[activeIdx] ?? steps[steps.length - 1];

  const handleStepHover = (step: WaterfallStep | null) => {
    setHoveredKey(step ? step.key : null);
    onHoverBucketChange?.(step ? step.key : null);
  };

  const handleStepPin = (step: WaterfallStep, index: number) => {
    setScrubIndex(index);
    const nextPin = pinnedBucket === step.key ? null : step.key;
    onPinnedBucketChange?.(nextPin);
  };

  const handleSliderKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const lastIdx = steps.length - 1;
    let nextIdx: number | null = null;
    if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = lastIdx;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      nextIdx = Math.max(0, activeIdx - 1);
    } else if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      nextIdx = Math.min(lastIdx, activeIdx + 1);
    } else if (event.key === 'Escape' && pinnedBucket) {
      event.preventDefault();
      onPinnedBucketChange?.(null);
      return;
    }

    if (nextIdx !== null) {
      event.preventDefault();
      const target = steps[nextIdx];
      if (target) {
        setScrubIndex(nextIdx);
        setHoveredKey(null);
        onPinnedBucketChange?.(target.key);
      }
    }
  };

  // Compute SVG vertical scale
  const allValues = steps.flatMap((s) => [s.startB, s.endB, 0]);
  const rawMin = Math.min(...allValues, 0);
  const rawMax = Math.max(...allValues, 100);
  const pad = Math.max((rawMax - rawMin) * 0.14, 40);
  const yMin = rawMin < 0 ? rawMin - pad : 0;
  const yMax = rawMax + pad;
  const ySpan = Math.max(yMax - yMin, 1);

  const svgWidth = 680;
  const svgHeight = 200;
  const margin = { top: 24, right: 16, bottom: 32, left: 54 };
  const plotW = svgWidth - margin.left - margin.right;
  const plotH = svgHeight - margin.top - margin.bottom;

  const yPos = (val: number) => margin.top + ((yMax - val) / ySpan) * plotH;
  const zeroY = yPos(0);
  const slotW = plotW / steps.length;
  const barW = Math.min(68, slotW * 0.56);

  const gridTicks = [0, 0.25, 0.5, 0.75, 1].map((t) => yMin + t * ySpan);
  const activeYoy = activeStep ? formatYoyPct(activeStep.matchedCurrB, activeStep.prevB) : null;
  const activeValueText = activeStep
    ? `${activeStep.label}: ${formatBillions(activeStep.currB)} in FY${activeYear}${
        activeYoy !== null ? `, ${activeYoy >= 0 ? '+' : ''}${activeYoy.toFixed(1)}% YoY` : ''
      }`
    : '';

  const linkedNoteText = linkedSoe
    ? `Linked from grid: ${linkedSoe.shortName} — ${linkedSoe.periodLabel} Net Fiscal Support ${formatPkrBLabeled(
        linkedSoe.netFiscalSupportM,
      )}`
    : pinnedBucket
      ? `Pinned: highlighting contributing SOEs in Portfolio Grid (press Esc or Clear to release)`
      : activeStep && activeStep.coverage.reported < activeStep.coverage.of
        ? `Partial: ${activeStep.coverage.reported} of ${activeStep.coverage.of} values reported; missing values are excluded`
        : '';

  return (
    <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E2E8F0] pb-2">
        <div>
          <h2 className="text-[13px] font-semibold text-[#0F294A]">
            Fiscal Flow Waterfall Bridge (FY{activeYear} · {scopeLabel})
          </h2>
          <p className="text-[11px] text-[#475569]">
            Hover or click any bar to cross-highlight contributing SOEs in the grid; focus chart to scrub with Home / End / ← / →
          </p>
        </div>
        <span className="font-mono text-[11px] text-[#475569]">PKR Billions</span>
      </div>

      {!hasData && (
        <p className="mb-2 rounded-sm border border-dashed border-[#64748B]/50 bg-[#F8FAFC] px-3 py-2 text-[11px] text-[#475569]">
          No fiscal flow figures are on record for FY{activeYear}.
        </p>
      )}

      {/* Fixed-Height Readout Panel (Zero vertical layout shift) */}
      <div
        data-testid="waterfall-readout"
        className="mb-2.5 rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2"
      >
        <div className="flex min-h-[20px] items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold text-[#0F294A]">
            {activeStep?.label ?? 'Net Fiscal Support'}
          </span>
          {pinnedBucket && (
            <button
              type="button"
              onClick={() => onPinnedBucketChange?.(null)}
              className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[#065F46] hover:bg-[#F1F5F9]"
            >
              Clear pin
            </button>
          )}
        </div>
        <dl className="mt-1 grid grid-cols-3 gap-3 text-[12px]">
          <div>
            <dt className="text-[10px] text-[#475569]">FY{activeYear} Amount</dt>
            <dd className="font-mono font-semibold tabular-nums text-[#0F172A]">
              {activeStep ? formatBillions(activeStep.currB) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[#475569]">
              FY{activeYear - 1} (same {activeStep?.matchedEntities ?? 0} entities)
            </dt>
            <dd className="font-mono tabular-nums text-[#475569]">
              {activeStep ? formatBillions(activeStep.prevB) : '—'}
            </dd>
          </div>
          <div>
            <dt className="text-[10px] text-[#475569]">Like-for-like YoY</dt>
            <dd
              className={`font-mono font-medium tabular-nums ${
                activeYoy === null
                  ? 'text-[#475569]'
                  : activeStep?.kind === 'negative'
                    ? activeYoy <= 0
                      ? 'text-[#15803D]'
                      : 'text-[#B91C1C]'
                    : activeYoy > 0
                      ? 'text-[#B91C1C]'
                      : 'text-[#15803D]'
              }`}
            >
              {activeYoy === null ? '—' : `${activeYoy >= 0 ? '+' : ''}${activeYoy.toFixed(1)}%`}
            </dd>
          </div>
        </dl>
        <p className="mt-1 text-[10px] text-[#475569]">
          Year-on-year compares {formatBillions(activeStep?.matchedCurrB ?? null)} (FY{activeYear}) with{' '}
          {formatBillions(activeStep?.prevB ?? null)} for {activeStep?.matchedEntities ?? 0} entities with
          full-year values in both years.
          {leftOut ? ` ${leftOut}` : ''}
        </p>
        <p
          data-testid="waterfall-linked-note"
          className="mt-1 min-h-[18px] truncate font-mono text-[11px] text-[#065F46]"
        >
          {linkedNoteText}
        </p>
      </div>

      {/* Keyboard-Scrubbable SVG Waterfall Plot */}
      <div
        role="slider"
        tabIndex={0}
        aria-label="Fiscal flow waterfall bridge"
        aria-valuemin={0}
        aria-valuemax={steps.length - 1}
        aria-valuenow={activeIdx}
        aria-valuetext={activeValueText}
        onKeyDown={handleSliderKeyDown}
        onMouseLeave={() => handleStepHover(null)}
        className="w-full overflow-x-auto rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-1"
      >
        <svg
          viewBox={`0 0 ${svgWidth} ${svgHeight}`}
          className="h-[200px] w-full min-w-[520px] select-none"
          aria-hidden="true"
        >
          {/* Horizontal gridlines */}
          {gridTicks.map((tick, idx) => {
            const y = yPos(tick);
            return (
              <g key={idx}>
                <line
                  x1={margin.left}
                  y1={y}
                  x2={svgWidth - margin.right}
                  y2={y}
                  stroke="#E2E8F0"
                  strokeWidth={1}
                />
                <text
                  x={margin.left - 6}
                  y={y + 3}
                  textAnchor="end"
                  className="fill-[#475569] font-mono text-[9.5px]"
                >
                  {tick.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Baseline zero line */}
          <line
            x1={margin.left}
            y1={zeroY}
            x2={svgWidth - margin.right}
            y2={zeroY}
            stroke="#94A3B8"
            strokeWidth={1.25}
          />

          {/* Connector dashed lines */}
          {steps.slice(0, -1).map((step, i) => {
            const x1 = margin.left + i * slotW + slotW / 2 + barW / 2;
            const x2 = margin.left + (i + 1) * slotW + slotW / 2 - barW / 2;
            const y = yPos(step.endB);
            return (
              <line
                key={`conn-${step.key}`}
                x1={x1}
                y1={y}
                x2={x2}
                y2={y}
                stroke="#CBD5E1"
                strokeWidth={1}
                strokeDasharray="3 2"
              />
            );
          })}

          {/* Bars */}
          {steps.map((step, i) => {
            const cx = margin.left + i * slotW + slotW / 2;
            const x = cx - barW / 2;
            const topY = Math.min(yPos(step.startB), yPos(step.endB));
            const botY = Math.max(yPos(step.startB), yPos(step.endB));
            const height = Math.max(botY - topY, 2);
            const isActive = step.key === activeKey;

            const fill =
              step.kind === 'total'
                ? (step.currB ?? 0) > 0
                  ? '#0F294A'
                  : '#065F46'
                : step.kind === 'negative'
                  ? '#15803D'
                  : '#B91C1C';

            const labelY = topY - 6;

            return (
              <g
                key={step.key}
                className="cursor-pointer"
                onMouseEnter={() => handleStepHover(step)}
                onClick={() => handleStepPin(step, i)}
              >
                <rect
                  x={x - 3}
                  y={margin.top}
                  width={barW + 6}
                  height={plotH}
                  fill={isActive ? '#F1F5F9' : 'transparent'}
                />
                <rect
                  visibility={step.currB === null ? 'hidden' : 'visible'}
                  x={x}
                  y={topY}
                  width={barW}
                  height={height}
                  rx={2}
                  fill={fill}
                  fillOpacity={isActive ? 1 : 0.82}
                  stroke={isActive ? '#0F172A' : 'none'}
                  strokeWidth={isActive ? 1.5 : 0}
                />
                <text
                  x={cx}
                  y={Math.max(labelY, 12)}
                  textAnchor="middle"
                  className="fill-[#0F172A] font-mono text-[10px] font-semibold"
                >
                  {barLabel(step.currB)}
                </text>
                <text
                  x={cx}
                  y={svgHeight - 10}
                  textAnchor="middle"
                  className={`font-sans text-[10px] ${
                    isActive ? 'fill-[#0F294A] font-semibold' : 'fill-[#475569]'
                  }`}
                >
                  {step.shortLabel}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </section>
  );
}
