import { useCallback, useMemo, useState } from 'react';
import {
  coverageStatement,
  scopeToDesk,
  findFlow,
  periodLabel,
  selectYearFlows,
  type CfDesk,
  type MergedWorkbenchDataset,
  type ProvenanceMap,
} from '@cf-workbench/domain-rules';
import type { InspectionRecord, WaterfallBucketKey } from '../../types/workbench';
import { EntityDossierPanel } from './EntityDossierPanel';
import { flowContributes } from './fiscalBuckets';
import { FiscalWaterfallChart } from './FiscalWaterfallChart';
import { PortfolioDataGrid, type PortfolioGridRow } from './PortfolioDataGrid';

function doesRowContributeToBucket(row: PortfolioGridRow, bucket: WaterfallBucketKey): boolean {
  return flowContributes(row.flow, bucket);
}

function reportedTrajectory(dataset: MergedWorkbenchDataset, soeId: string) {
  return dataset.financials_annual
    .filter((f) => f.soe_id === soeId && f.period_type === 'FY')
    .sort((a, b) => a.fiscal_year - b.fiscal_year)
    .flatMap((f) =>
      f.net_profit_pkr_m === null ? [] : [{ year: f.fiscal_year, netProfitM: f.net_profit_pkr_m }],
    )
    .slice(-3);
}

interface PortfolioModuleProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly provenance: ProvenanceMap;
  readonly activeDesk: CfDesk | 'ALL';
  readonly activeYear: number;
  readonly selectedSoeId: string | null;
  readonly onSelectSoe: (soeId: string | null) => void;
  readonly onDraftEccViews: (soeId: string) => void;
  readonly onPrepareBoardBrief: (soeId: string) => void;
  readonly onInspect: (record: InspectionRecord) => void;
}

const DESK_TITLES: Record<CfDesk | 'ALL', string> = {
  ALL: 'Companies',
  'CF-I': 'CF-I: Energy & Power Sector',
  'CF-II': 'CF-II: Transport & Infrastructure',
  'CF-III': 'CF-III: Commodities & Industry',
  'CF-IV': 'CF-IV: Governance & Misc PSEs',
};

export function PortfolioModule({
  dataset,
  provenance,
  activeDesk,
  activeYear,
  selectedSoeId,
  onSelectSoe,
  onDraftEccViews,
  onPrepareBoardBrief,
  onInspect,
}: PortfolioModuleProps) {
  const scope = useMemo(
    () => scopeToDesk(dataset.soes_master, activeDesk === 'ALL' ? undefined : activeDesk),
    [dataset, activeDesk],
  );

  const rows = useMemo<readonly PortfolioGridRow[]>(() => {
    const yearFlows = selectYearFlows(dataset.fiscal_flows, activeYear);
    return scope.soes.map((soe) => {
      const fin =
        dataset.financials_annual.find(
          (f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear && f.period_type === 'FY',
        ) ?? null;
      const prevFin =
        dataset.financials_annual.find(
          (f) =>
            f.soe_id === soe.soe_id && f.fiscal_year === activeYear - 1 && f.period_type === 'FY',
        ) ?? null;
      const flow = yearFlows.find((f) => f.soe_id === soe.soe_id) ?? null;
      // A part-year flow is never compared with a full year.
      const prevFlow =
        flow?.period_type === 'FY' ? findFlow(dataset, soe.soe_id, activeYear - 1) : null;
      const gov =
        dataset.governance_compliance.find(
          (g) => g.soe_id === soe.soe_id && g.fiscal_year === activeYear,
        ) ?? null;

      const partYear = fin
        ? null
        : (dataset.financials_annual.find(
            (f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear && f.period_type !== 'FY',
          ) ?? null);

      const finKey = `${soe.soe_id}::${activeYear}::FY`;
      const flowKey = `${soe.soe_id}::${activeYear}::${flow?.period_type ?? 'FY'}`;
      const govKey = `${soe.soe_id}::${activeYear}`;
      const isOverlay =
        provenance.soes_master[soe.soe_id] === 'internal_overlay' ||
        provenance.financials_annual[finKey] === 'internal_overlay' ||
        provenance.fiscal_flows[flowKey] === 'internal_overlay' ||
        provenance.governance_compliance[govKey] === 'internal_overlay';

      return {
        soe,
        fin,
        prevFin,
        flow,
        prevFlow,
        gov,
        revenueM: fin?.revenue_pkr_m ?? null,
        netProfitM: fin?.net_profit_pkr_m ?? null,
        netFiscalSupportM: flow?.net_fiscal_support_pkr_m ?? null,
        totalDebtM: fin?.total_debt_pkr_m ?? null,
        trajectory: reportedTrajectory(dataset, soe.soe_id),
        provenance: isOverlay ? 'internal_overlay' : 'public',
        dataStatus: fin?.data_status ?? null,
        partYear,
      };
    });
  }, [dataset, provenance, scope, activeYear]);

  const [pinnedBucket, setPinnedBucket] = useState<WaterfallBucketKey | null>(null);
  const [hoveredBucket, setHoveredBucket] = useState<WaterfallBucketKey | null>(null);
  const [hoveredSoeId, setHoveredSoeId] = useState<string | null>(null);
  const activeBucket = hoveredBucket ?? pinnedBucket;

  const selectedRow = useMemo(
    () => rows.find((r) => r.soe.soe_id === selectedSoeId) ?? null,
    [rows, selectedSoeId],
  );

  const hoveredRow = useMemo(
    () => rows.find((r) => r.soe.soe_id === hoveredSoeId) ?? null,
    [rows, hoveredSoeId],
  );

  const handleClearBucket = useCallback(() => {
    setPinnedBucket(null);
    setHoveredBucket(null);
  }, []);

  return (
    <div className="space-y-3">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[18px] font-semibold tracking-tight text-[#0F294A]">
          {DESK_TITLES[activeDesk]}
        </h1>
        <span className="text-[13px] text-[#475569]">
          Click a company name for its details, or a figure for its source.
        </span>
      </div>

      <p
        role="note"
        className="rounded-sm border border-[#B45309]/40 bg-[#FFFBEB] px-3 py-2 text-[14px] text-[#92400E]"
      >
        {coverageStatement(dataset.soes_master, activeYear)}
      </p>

      {scope.note && (
        <p
          role="note"
          className="rounded-sm border border-dashed border-[#64748B]/50 bg-[#F8FAFC] px-3 py-2 text-[14px] text-[#475569]"
        >
          {scope.note}
        </p>
      )}

      {/* Inline Compact Entity Dossier (when SOE selected) */}
      {selectedRow && (
        <EntityDossierPanel
          soe={selectedRow.soe}
          dataset={dataset}
          activeYear={activeYear}
          financialProvenance={selectedRow.provenance}
          onClose={() => onSelectSoe(null)}
          onDraftEccViews={onDraftEccViews}
          onPrepareBoardBrief={onPrepareBoardBrief}
        />
      )}

      {/* High-Density @tanstack/react-table v8 Grid */}
      <PortfolioDataGrid
        rows={rows}
        activeYear={activeYear}
        deskLabel={activeDesk === 'ALL' ? 'wing-overview' : activeDesk}
        selectedSoeId={selectedSoeId}
        onSelectSoe={onSelectSoe}
        onInspect={onInspect}
        activeBucket={activeBucket}
        onClearBucket={handleClearBucket}
        rowContributesToBucket={doesRowContributeToBucket}
        onHoverSoe={setHoveredSoeId}
      />

      {/* Fiscal Flow Waterfall Bridge */}
      <FiscalWaterfallChart
        dataset={dataset}
        activeDesk={activeDesk}
        activeYear={activeYear}
        pinnedBucket={pinnedBucket}
        onPinnedBucketChange={setPinnedBucket}
        onHoverBucketChange={setHoveredBucket}
        linkedSoe={
          hoveredRow
            ? {
                shortName: hoveredRow.soe.short_name,
                netFiscalSupportM: hoveredRow.netFiscalSupportM,
                periodLabel: periodLabel(activeYear, hoveredRow.flow?.period_type ?? 'FY'),
              }
            : null
        }
      />
    </div>
  );
}
