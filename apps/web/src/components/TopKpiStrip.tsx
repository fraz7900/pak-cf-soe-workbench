import { useMemo } from 'react';
import { scopeToDesk, type CfDesk, type MergedWorkbenchDataset } from '@cf-workbench/domain-rules';
import type { InspectionRecord } from '../types/workbench';
import { buildKpiItems } from './kpiItems';

interface TopKpiStripProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeDesk: CfDesk | 'ALL';
  readonly activeYear: number;
  /** FRDLA figures can be a year ahead of the latest SOE statements. */
  readonly frdlaYear: number;
  readonly onInspect: (record: InspectionRecord) => void;
}

export function TopKpiStrip({
  dataset,
  activeDesk,
  activeYear,
  frdlaYear,
  onInspect,
}: TopKpiStripProps) {
  const items = useMemo(() => {
    const scope = scopeToDesk(dataset.soes_master, activeDesk === 'ALL' ? undefined : activeDesk);
    const label =
      activeDesk === 'ALL' || scope.soes.length === dataset.soes_master.length
        ? `${scope.soes.length} entities held`
        : `${activeDesk} (${scope.soes.length} SOEs)`;
    const all = buildKpiItems({ dataset, soes: scope.soes, label, year: activeYear, frdlaYear });
    // No governance record is on file, so a box that can only say "Not reported" is left out.
    return dataset.governance_compliance.length > 0 ? all : all.filter((item) => item.key !== 'gov');
  }, [dataset, activeDesk, activeYear, frdlaYear]);

  return (
    <header
      aria-label="Top fiscal KPI strip"
      className="no-print flex min-h-14 shrink-0 items-stretch overflow-x-auto border-b border-[#E2E8F0] bg-[#FFFFFF]"
    >
      {items.map((item, idx) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onInspect(item.record)}
          title={`Click to inspect ${item.label} provenance`}
          className={`flex min-w-[148px] flex-1 flex-col justify-start px-3 py-1.5 text-left transition-colors hover:bg-[#F1F5F9] focus:bg-[#F1F5F9] focus:outline-none ${
            idx > 0 ? 'border-l border-[#E2E8F0]' : ''
          }`}
        >
          <span className="text-[12px] font-medium uppercase leading-tight tracking-wide text-[#475569]">
            {item.label}
          </span>
          <span className={`whitespace-nowrap font-mono text-[14.5px] font-semibold leading-snug tabular-nums ${item.valueColor}`}>
            {item.value}
          </span>
          <span className="font-mono text-[12px] leading-tight text-[#64748B]">{item.sub}</span>
        </button>
      ))}
    </header>
  );
}
