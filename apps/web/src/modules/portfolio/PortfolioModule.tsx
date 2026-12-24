import { useMemo } from 'react';
import type {
  CfDesk,
  MergedWorkbenchDataset,
  ProvenanceMap,
} from '@cf-workbench/domain-rules';
import type { InspectionRecord } from '../../types/workbench';
import { EntityDossierPanel } from './EntityDossierPanel';
import { FiscalWaterfallChart } from './FiscalWaterfallChart';
import { PortfolioDataGrid, type PortfolioGridRow } from './PortfolioDataGrid';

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
  ALL: 'Wing Overview — All 25 Federal SOEs',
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
  const rows = useMemo<readonly PortfolioGridRow[]>(() => {
    const deskSoes = dataset.soes_master.filter((s) =>
      activeDesk === 'ALL' ? true : s.cf_desk === activeDesk,
    );

    return deskSoes.map((soe) => {
      const fin =
        dataset.financials_annual.find(
          (f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear && f.period_type === 'FY',
        ) ?? null;
      const prevFin =
        dataset.financials_annual.find(
          (f) =>
            f.soe_id === soe.soe_id && f.fiscal_year === activeYear - 1 && f.period_type === 'FY',
        ) ?? null;
      const flow =
        dataset.fiscal_flows.find((f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear) ??
        null;
      const prevFlow =
        dataset.fiscal_flows.find(
          (f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear - 1,
        ) ?? null;
      const gov =
        dataset.governance_compliance.find(
          (g) => g.soe_id === soe.soe_id && g.fiscal_year === activeYear,
        ) ?? null;

      const trajectory = dataset.financials_annual
        .filter((f) => f.soe_id === soe.soe_id && f.period_type === 'FY')
        .sort((a, b) => a.fiscal_year - b.fiscal_year)
        .slice(-3)
        .map((f) => ({ year: f.fiscal_year, netProfitM: f.net_profit_pkr_m }));

      const finKey = `${soe.soe_id}::${activeYear}::FY`;
      const flowKey = `${soe.soe_id}::${activeYear}`;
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
        revenueM: fin?.revenue_pkr_m ?? 0,
        netProfitM: fin?.net_profit_pkr_m ?? 0,
        netFiscalSupportM: flow?.net_fiscal_support_pkr_m ?? 0,
        totalDebtM: fin?.total_debt_pkr_m ?? 0,
        trajectory,
        provenance: isOverlay ? 'internal_overlay' : 'public',
        dataStatus: fin?.data_status ?? 'indicative_estimate',
      };
    });
  }, [dataset, provenance, activeDesk, activeYear]);

  const selectedRow = useMemo(
    () => rows.find((r) => r.soe.soe_id === selectedSoeId) ?? null,
    [rows, selectedSoeId],
  );

  return (
    <div className="space-y-3">
      {/* Compact Header Strip */}
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[15px] font-semibold tracking-tight text-[#0F294A]">
          {DESK_TITLES[activeDesk]}
        </h1>
        <span className="font-mono text-[11px] text-[#475569]">
          Click any numeric cell for Audit &amp; Provenance · Click SOE name for Dossier
        </span>
      </div>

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
      />

      {/* Fiscal Flow Waterfall Bridge */}
      <FiscalWaterfallChart
        dataset={dataset}
        activeDesk={activeDesk}
        activeYear={activeYear}
      />
    </div>
  );
}
