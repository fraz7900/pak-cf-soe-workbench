import { formatPkrBDirect, getFrdlaStatusStyle } from '../../components/Formatters';
import type { FrdlaStatus } from '@cf-workbench/domain-rules';

export interface BulletThresholdMetric {
  readonly id: string;
  readonly label: string;
  readonly sublabel: string;
  /** null values mean the ceiling cannot be checked; see unavailableReason. */
  readonly baselineValue: number | null;
  readonly proposedValue: number | null;
  readonly capValue: number;
  readonly domainMax: number;
  readonly valueUnit: string;
  readonly baselinePkrB: number | null;
  readonly proposedAdditionPkrB: number;
  readonly headroomPkrB: number | null;
  readonly status: FrdlaStatus;
  readonly statusLabel: string;
  readonly unavailableReason?: string | null;
  readonly previewValuePct?: number | null;
  readonly previewLabel?: string | null;
  readonly previewStatus?: string | null;
}

interface FrdlaBulletChartProps {
  readonly metrics: readonly BulletThresholdMetric[];
}

function UnavailableMetric({ metric }: { readonly metric: BulletThresholdMetric }) {
  return (
    <div className="rounded-sm border border-dashed border-[#64748B]/50 bg-[#F8FAFC] px-3 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="text-[14px] font-semibold text-[#0F172A]">{metric.label}</span>
        <span
          className={`rounded-sm border px-1.5 py-0.5 font-mono text-[12px] font-semibold ${getFrdlaStatusStyle(metric.status).badgeClass}`}
        >
          {metric.statusLabel}
        </span>
      </div>
      <p className="mt-1 text-[13px] text-[#475569]">
        Cannot be checked against the {metric.capValue.toFixed(1)}% GDP cap:{' '}
        {metric.unavailableReason ?? 'required figure not reported'}.
      </p>
    </div>
  );
}

export function FrdlaBulletChart({ metrics }: FrdlaBulletChartProps) {
  const activeAnnouncement = metrics
    .filter((m) => m.previewValuePct !== null && m.previewValuePct !== undefined)
    .map(
      (m) =>
        `${m.label} preview ${m.previewValuePct!.toFixed(2)}${m.valueUnit}${m.previewStatus ? ` ${m.previewStatus}` : ''}`,
    )
    .join('. ');

  return (
    <div className="space-y-3">
      <div className="sr-only" aria-live="polite">
        {activeAnnouncement ||
          metrics
            .map(
              (m) =>
                m.proposedValue === null
                  ? `${m.label} unavailable`
                  : `${m.label} ${m.proposedValue.toFixed(2)}${m.valueUnit} of ${m.capValue.toFixed(1)}${m.valueUnit} cap, ${m.statusLabel}`,
            )
            .join('. ')}
      </div>

      {metrics.map((metric) => {
        const style = getFrdlaStatusStyle(metric.status);
        const { baselineValue, proposedValue, headroomPkrB } = metric;
        if (baselineValue === null || proposedValue === null || headroomPkrB === null) {
          return <UnavailableMetric key={metric.id} metric={metric} />;
        }
        const cap = Math.max(metric.capValue, 0.001);
        const domainMax = Math.max(metric.domainMax, cap);
        const baseUtilPct = (baselineValue / cap) * 100;
        const postUtilPct = (proposedValue / cap) * 100;

        const band70 = Math.min(100, ((cap * 0.7) / domainMax) * 100);
        const band85 = Math.min(100, ((cap * 0.85) / domainMax) * 100);
        const band100 = Math.min(100, (cap / domainMax) * 100);

        const baseW = Math.min(100, Math.max(0, (baselineValue / domainMax) * 100));
        const addW = Math.max(
          0,
          Math.min(100 - baseW, ((proposedValue - baselineValue) / domainMax) * 100),
        );

        const isPreviewing =
          metric.previewValuePct !== null && metric.previewValuePct !== undefined;
        const previewPosPct = isPreviewing
          ? Math.min(99, Math.max(1, (metric.previewValuePct! / domainMax) * 100))
          : 0;
        const deltaPp = isPreviewing ? metric.previewValuePct! - proposedValue : 0;
        const deltaSign = deltaPp >= 0 ? '+' : '';

        return (
          <div
            key={metric.id}
            className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2.5"
          >
            {/* Fixed-height Readout Strip */}
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <span className="text-[14px] font-semibold text-[#0F172A]">{metric.label}</span>
                <span className="ml-2 text-[13px] text-[#475569]">{metric.sublabel}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[14px] font-semibold tabular-nums text-[#0F172A]">
                  {proposedValue.toFixed(2)}
                  {metric.valueUnit} / {metric.capValue.toFixed(1)}
                  {metric.valueUnit}
                </span>
                <span
                  className={`rounded-sm border px-1.5 py-0.5 font-mono text-[12px] font-semibold ${style.badgeClass}`}
                >
                  {metric.statusLabel}
                </span>
              </div>
            </div>

            {/* Reserved-height italic hover-to-preview line (zero layout shift) */}
            <div
              data-testid="frdla-preview-line"
              className="mt-1 min-h-[20px] font-mono text-[12.5px] italic tabular-nums text-[#0F294A]"
            >
              {isPreviewing
                ? `Preview: ${metric.previewValuePct!.toFixed(2)}${metric.valueUnit} (${deltaSign}${deltaPp.toFixed(2)}pp vs current)${metric.previewStatus ? ` — ${metric.previewStatus}` : ''}${metric.previewLabel ? ` · ${metric.previewLabel}` : ''}`
                : ''}
            </div>

            {/* Horizontal Bullet Bar with Locked Fixed Scale Domain */}
            <div className="relative mt-1 h-6 w-full overflow-hidden rounded-sm border border-[#E2E8F0] bg-[#F8FAFC]">
              {/* 0–70% Safe band */}
              <div
                className="absolute inset-y-0 left-0 bg-[#F0FDF4]"
                style={{ width: `${band70}%` }}
              />
              {/* 70–85% Caution band */}
              <div
                className="absolute inset-y-0 bg-[#FFFBEB]"
                style={{ left: `${band70}%`, width: `${band85 - band70}%` }}
              />
              {/* 85–100% Warning band */}
              <div
                className="absolute inset-y-0 bg-[#FEF2F2]/75"
                style={{ left: `${band85}%`, width: `${band100 - band85}%` }}
              />

              {/* Baseline inner performance bar */}
              <div
                className="absolute top-[6px] bottom-[6px] left-0 bg-[#0F294A] transition-all"
                style={{ width: `${baseW}%` }}
              />

              {/* Proposed incremental segment */}
              {addW > 0 && (
                <div
                  className="absolute top-[6px] bottom-[6px] transition-all"
                  style={{
                    left: `${baseW}%`,
                    width: `${addW}%`,
                    backgroundColor: style.barColor,
                  }}
                />
              )}

              {/* 85% Warning vertical threshold marker */}
              <div
                className="absolute inset-y-0 w-px bg-[#B45309]"
                style={{ left: `${band85}%` }}
                title="85% warning threshold (tool policy, not law)"
              />

              {/* 100% Statutory cap vertical threshold marker */}
              <div
                className="absolute inset-y-0 w-[2px] bg-[#B91C1C]"
                style={{ left: `${band100}%` }}
                title="100% statutory cap"
              />

              {/* Hollow Ghost Ring Marker for Hover-to-Preview */}
              <div
                data-testid="frdla-ghost-marker"
                aria-hidden="true"
                className={`pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[#0F294A] bg-[#FFFFFF]/80 transition-opacity ${
                  isPreviewing ? 'opacity-100' : 'opacity-0'
                }`}
                style={{ left: `${previewPosPct}%` }}
              />
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[13px] text-[#475569]">
              <span className="font-mono text-[12.5px] tabular-nums">
                Baseline: {formatPkrBDirect(metric.baselinePkrB)} ({baseUtilPct.toFixed(1)}% of cap)
                {metric.proposedAdditionPkrB > 0
                  ? ` + Proposal ${formatPkrBDirect(metric.proposedAdditionPkrB)}`
                  : ''}
                {' · '}Post: {postUtilPct.toFixed(1)}% of cap
              </span>
              <span className="font-mono text-[12px] tabular-nums text-[#64748B]">
                Domain: 0%–{domainMax.toFixed(1)}% GDP
              </span>
              <span
                className={`font-mono text-[12.5px] font-medium tabular-nums ${
                  headroomPkrB < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {headroomPkrB < 0 ? 'Breach: ' : 'Headroom: '}
                {formatPkrBDirect(Math.abs(headroomPkrB))}
              </span>
            </div>
          </div>
        );
      })}

      {/* Band Legend */}
      <div className="flex flex-wrap items-center gap-4 px-1 text-[12px] font-medium text-[#475569]">
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-3 rounded-sm border border-[#15803D]/30 bg-[#F0FDF4]" />
          0–70% Safe Band
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-3 rounded-sm border border-[#B45309]/30 bg-[#FFFBEB]" />
          70–85% Watch Band
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2 w-3 rounded-sm border border-[#B91C1C]/30 bg-[#FEF2F2]" />
          85–100% Cap Zone
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-px bg-[#B45309]" />
          85% Warn Line (tool policy)
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-0.5 bg-[#B91C1C]" />
          100% Statutory Cap
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-[#0F294A] bg-[#FFFFFF]" />
          Preview of a quick entry
        </span>
      </div>
    </div>
  );
}
