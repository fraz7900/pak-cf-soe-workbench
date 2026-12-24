import { useState } from 'react';
import { formatPkrBDirect, getFrdlaStatusStyle } from '../../components/Formatters';
import type { FrdlaStatus } from '@cf-workbench/domain-rules';

export interface BulletThresholdMetric {
  readonly id: string;
  readonly label: string;
  readonly sublabel: string;
  readonly baselineValue: number;
  readonly proposedValue: number;
  readonly capValue: number;
  readonly valueUnit: string;
  readonly baselinePkrB: number;
  readonly proposedAdditionPkrB: number;
  readonly headroomPkrB: number;
  readonly status: FrdlaStatus;
}

interface FrdlaBulletChartProps {
  readonly metrics: readonly BulletThresholdMetric[];
}

export function FrdlaBulletChart({ metrics }: FrdlaBulletChartProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return (
    <div className="space-y-3">
      {metrics.map((metric) => {
        const style = getFrdlaStatusStyle(metric.status);
        const cap = Math.max(metric.capValue, 0.001);
        const baseUtilPct = (metric.baselineValue / cap) * 100;
        const postUtilPct = (metric.proposedValue / cap) * 100;
        const scaleMax = Math.max(120, Math.ceil(postUtilPct / 10) * 10);

        const band70 = (70 / scaleMax) * 100;
        const band85 = (85 / scaleMax) * 100;
        const band100 = (100 / scaleMax) * 100;

        const baseW = Math.min(100, (baseUtilPct / scaleMax) * 100);
        const addW = Math.max(0, Math.min(100 - baseW, ((postUtilPct - baseUtilPct) / scaleMax) * 100));
        const isHovered = hoveredId === metric.id;

        return (
          <div
            key={metric.id}
            onMouseEnter={() => setHoveredId(metric.id)}
            onMouseLeave={() => setHoveredId(null)}
            className="relative rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-3 py-2.5 transition-colors hover:border-[#0F294A]/40"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <span className="text-[12px] font-semibold text-[#0F172A]">{metric.label}</span>
                <span className="ml-2 text-[11px] text-[#475569]">{metric.sublabel}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[12px] font-semibold tabular-nums text-[#0F172A]">
                  {metric.proposedValue.toFixed(2)}
                  {metric.valueUnit} / {metric.capValue.toFixed(1)}
                  {metric.valueUnit}
                </span>
                <span
                  className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${style.badgeClass}`}
                >
                  {metric.status}
                </span>
              </div>
            </div>

            {/* Horizontal Bullet Bar with Qualitative Background Bands */}
            <div className="relative mt-2 h-6 w-full overflow-hidden rounded-sm border border-[#E2E8F0] bg-[#F8FAFC]">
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
                title="85% warning threshold"
              />

              {/* 100% Statutory cap vertical threshold marker */}
              <div
                className="absolute inset-y-0 w-[2px] bg-[#B91C1C]"
                style={{ left: `${band100}%` }}
                title="100% statutory cap"
              />
            </div>

            <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#475569]">
              <span className="font-mono text-[10.5px] tabular-nums">
                Baseline: {formatPkrBDirect(metric.baselinePkrB)} ({baseUtilPct.toFixed(1)}% of cap)
                {metric.proposedAdditionPkrB > 0
                  ? ` + Proposal ${formatPkrBDirect(metric.proposedAdditionPkrB)}`
                  : ''}
              </span>
              <span
                className={`font-mono text-[10.5px] font-medium tabular-nums ${
                  metric.headroomPkrB < 0 ? 'text-[#B91C1C]' : 'text-[#15803D]'
                }`}
              >
                {metric.headroomPkrB < 0 ? 'Breach: ' : 'Headroom: '}
                {formatPkrBDirect(Math.abs(metric.headroomPkrB))}
              </span>
            </div>

            {/* Hover Tooltip */}
            {isHovered && (
              <div className="pointer-events-none absolute right-3 -top-2 z-20 -translate-y-full rounded-sm border border-[#0F294A] bg-[#FFFFFF] px-2.5 py-1.5 font-mono text-[10px] text-[#0F172A]">
                {metric.label}: {metric.proposedValue.toFixed(2)}
                {metric.valueUnit} ({postUtilPct.toFixed(1)}% of cap) · Total{' '}
                {formatPkrBDirect(metric.baselinePkrB + metric.proposedAdditionPkrB)}
              </div>
            )}
          </div>
        );
      })}

      {/* Band Legend */}
      <div className="flex flex-wrap items-center gap-4 px-1 text-[10px] font-medium text-[#475569]">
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
          85% Warn Line
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="inline-block h-2.5 w-0.5 bg-[#B91C1C]" />
          100% Statutory Cap
        </span>
      </div>
    </div>
  );
}
