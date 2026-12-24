import { useMemo, useState } from 'react';
import type {
  MergedWorkbenchDataset,
  ProvenanceMap,
  RecordProvenance,
  SoeMaster,
} from '@cf-workbench/domain-rules';
import { Search } from 'lucide-react';
import {
  formatIfrsRegimeLabel,
  formatPct,
  formatPkrB,
  getProvenanceBadge,
  getTriageBadgeClass,
} from '../../components/Formatters';
import type { DeskFilter } from '../../components/SecretariatHeader';
import { EntityDossierPanel } from './EntityDossierPanel';

type SortOption =
  | 'biggest_losses'
  | 'highest_fiscal_support'
  | 'highest_debt'
  | 'lowest_governance'
  | 'name_asc';

interface PortfolioRow {
  readonly soe: SoeMaster;
  readonly netProfitM: number;
  readonly revenueM: number;
  readonly netFiscalSupportM: number;
  readonly totalDebtM: number;
  readonly governanceScore: number | null;
  readonly governanceCompliant: boolean;
  readonly provenance: RecordProvenance;
}

interface PortfolioModuleProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly provenance: ProvenanceMap;
  readonly activeDesk: DeskFilter;
  readonly activeYear: number;
  readonly selectedSoeId: string | null;
  readonly onSelectSoe: (soeId: string | null) => void;
  readonly onDraftEccViews: (soeId: string) => void;
  readonly onPrepareBoardBrief: (soeId: string) => void;
}

export function PortfolioModule({
  dataset,
  provenance,
  activeDesk,
  activeYear,
  selectedSoeId,
  onSelectSoe,
  onDraftEccViews,
  onPrepareBoardBrief,
}: PortfolioModuleProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<SortOption>('biggest_losses');

  const { rows, summary } = useMemo(() => {
    const deskSoes = dataset.soes_master.filter((s) =>
      activeDesk === 'ALL' || activeDesk === 'CMU' ? true : s.cf_desk === activeDesk,
    );

    const mapped: PortfolioRow[] = deskSoes.map((soe) => {
      const fin = dataset.financials_annual.find(
        (f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear && f.period_type === 'FY',
      );
      const flow = dataset.fiscal_flows.find(
        (f) => f.soe_id === soe.soe_id && f.fiscal_year === activeYear,
      );
      const gov = dataset.governance_compliance.find(
        (g) => g.soe_id === soe.soe_id && g.fiscal_year === activeYear,
      );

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
        netProfitM: fin?.net_profit_pkr_m ?? 0,
        revenueM: fin?.revenue_pkr_m ?? 0,
        netFiscalSupportM: flow?.net_fiscal_support_pkr_m ?? 0,
        totalDebtM: fin?.total_debt_pkr_m ?? 0,
        governanceScore: gov?.cmu_governance_score ?? null,
        governanceCompliant: Boolean(
          gov && gov.internal_audit_sec19_20_compliant && gov.ifrs_oct2026_compliant,
        ),
        provenance: isOverlay ? 'internal_overlay' : 'public',
      };
    });

    const lossMakersTotalM = mapped
      .filter((r) => r.netProfitM < 0)
      .reduce((acc, r) => acc + r.netProfitM, 0);
    const lossMakerCount = mapped.filter((r) => r.netProfitM < 0).length;
    const netFiscalSupportTotalM = mapped.reduce((acc, r) => acc + r.netFiscalSupportM, 0);
    const consolidatedDebtTotalM = mapped.reduce((acc, r) => acc + r.totalDebtM, 0);
    const compliantCount = mapped.filter((r) => r.governanceCompliant).length;
    const complianceRatePct =
      mapped.length > 0 ? (compliantCount / mapped.length) * 100 : null;

    return {
      rows: mapped,
      summary: {
        entityCount: mapped.length,
        lossMakersTotalM,
        lossMakerCount,
        netFiscalSupportTotalM,
        consolidatedDebtTotalM,
        complianceRatePct,
        compliantCount,
      },
    };
  }, [dataset, provenance, activeDesk, activeYear]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = q
      ? rows.filter(
          (r) =>
            r.soe.name.toLowerCase().includes(q) ||
            r.soe.short_name.toLowerCase().includes(q) ||
            r.soe.sector.toLowerCase().includes(q) ||
            r.soe.cf_desk.toLowerCase().includes(q),
        )
      : rows;

    return [...filtered].sort((a, b) => {
      switch (sortBy) {
        case 'biggest_losses':
          return a.netProfitM - b.netProfitM;
        case 'highest_fiscal_support':
          return b.netFiscalSupportM - a.netFiscalSupportM;
        case 'highest_debt':
          return b.totalDebtM - a.totalDebtM;
        case 'lowest_governance':
          return (a.governanceScore ?? 999) - (b.governanceScore ?? 999);
        case 'name_asc':
          return a.soe.short_name.localeCompare(b.soe.short_name);
      }
    });
  }, [rows, searchQuery, sortBy]);

  const selectedRow = useMemo(
    () => rows.find((r) => r.soe.soe_id === selectedSoeId) ?? null,
    [rows, selectedSoeId],
  );

  return (
    <div className="space-y-4">
      {/* Flat hairline-divided 4-figure Portfolio Summary Strip */}
      <section
        aria-label="Portfolio summary metrics"
        className="grid grid-cols-2 border border-[var(--rule-hairline)] bg-[var(--bg-surface)] md:grid-cols-4"
      >
        <div className="border-b border-r border-[var(--rule-hairline)] p-3.5 md:border-b-0">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            Aggregate loss-makers ({summary.lossMakerCount}/{summary.entityCount})
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-[#9E2A2B]">
            {formatPkrB(summary.lossMakersTotalM, { accounting: true })}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            FY{activeYear} net losses
          </div>
        </div>

        <div className="border-b border-[var(--rule-hairline)] p-3.5 md:border-b-0 md:border-r">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            Net fiscal support
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
            {formatPkrB(summary.netFiscalSupportTotalM)}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            Subsidies, grants, CDL less inflows
          </div>
        </div>

        <div className="border-r border-[var(--rule-hairline)] p-3.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            Consolidated debt stock
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--ink-primary)]">
            {formatPkrB(summary.consolidatedDebtTotalM)}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            Balance-sheet borrowings
          </div>
        </div>

        <div className="p-3.5">
          <div className="text-[11px] font-medium text-[var(--ink-muted)]">
            Governance compliance rate
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-[var(--treasury-green)]">
            {formatPct(summary.complianceRatePct, 0)}
          </div>
          <div className="mt-0.5 text-[11px] text-[var(--ink-muted)]">
            {summary.compliantCount} of {summary.entityCount} aligned (Audit &amp; IFRS)
          </div>
        </div>
      </section>

      {/* Entity Dossier Panel (when selected) */}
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

      {/* Filter & Sort Controls + Dense Ledger Table */}
      <section className="border border-[var(--rule-hairline)] bg-[var(--bg-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--rule-hairline)] px-4 py-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--ink-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search SOE, sector, or desk"
              className="w-full border border-[var(--rule-hairline)] bg-[var(--bg-paper)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--ink-primary)] placeholder:text-[var(--ink-muted)] focus:border-[var(--treasury-green)] focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-2 text-xs">
            <label htmlFor="portfolio-sort" className="text-[var(--ink-muted)]">
              Sort
            </label>
            <select
              id="portfolio-sort"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortOption)}
              className="border border-[var(--rule-hairline)] bg-[var(--bg-paper)] px-2 py-1.5 text-xs font-medium text-[var(--ink-primary)] focus:border-[var(--treasury-green)] focus:outline-none"
            >
              <option value="biggest_losses">Biggest Losses</option>
              <option value="highest_fiscal_support">Highest Fiscal Support</option>
              <option value="highest_debt">Highest Debt</option>
              <option value="lowest_governance">Lowest Governance Score</option>
              <option value="name_asc">Name A–Z</option>
            </select>
          </div>
        </div>

        <div className="ledger-scroll overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--rule-hairline)] bg-[var(--bg-paper)] text-[11px] font-semibold text-[var(--ink-muted)]">
                <th className="px-3 py-2">SOE</th>
                <th className="px-2.5 py-2">Desk</th>
                <th className="px-2.5 py-2 text-right">Net Profit / Loss</th>
                <th className="px-2.5 py-2 text-right">Net Fiscal Support</th>
                <th className="px-2.5 py-2">Triage</th>
                <th className="px-2.5 py-2">Oct 2026 IFRS Regime</th>
                <th className="px-3 py-2">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--rule-hairline)]">
              {filteredRows.map((row) => {
                const isSelected = row.soe.soe_id === selectedSoeId;
                const provBadge = getProvenanceBadge(row.provenance);
                return (
                  <tr
                    key={row.soe.soe_id}
                    onClick={() => onSelectSoe(isSelected ? null : row.soe.soe_id)}
                    className={`cursor-pointer transition-colors ${
                      isSelected
                        ? 'bg-[#0A4D38]/7'
                        : 'hover:bg-[var(--bg-paper)]'
                    }`}
                  >
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-[var(--ink-primary)]">
                          {row.soe.short_name}
                        </span>
                        {row.soe.in_pswf_schedule_i && (
                          <span className="border border-[#9E2A2B]/35 px-1 py-0.5 font-mono-ref text-[9px] text-[#9E2A2B]">
                            PSWF
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[var(--ink-muted)] truncate max-w-[230px]">
                        {row.soe.sector}
                      </div>
                    </td>
                    <td className="px-2.5 py-2 font-mono-ref text-[11px] text-[var(--ink-muted)]">
                      {row.soe.cf_desk}
                    </td>
                    <td
                      className={`px-2.5 py-2 text-right font-medium tabular-nums ${
                        row.netProfitM < 0 ? 'text-[#9E2A2B]' : 'text-[#0A4D38]'
                      }`}
                    >
                      {formatPkrB(row.netProfitM, { accounting: true })}
                    </td>
                    <td className="px-2.5 py-2 text-right tabular-nums text-[var(--ink-primary)]">
                      {formatPkrB(row.netFiscalSupportM)}
                    </td>
                    <td className="px-2.5 py-2">
                      <span
                        className={`inline-block border px-1.5 py-0.5 text-[10px] font-medium ${getTriageBadgeClass(row.soe.cmu_triage_tier)}`}
                      >
                        {row.soe.cmu_triage_tier}
                      </span>
                    </td>
                    <td className="px-2.5 py-2 font-mono-ref text-[11px] text-[var(--ink-muted)]">
                      {formatIfrsRegimeLabel(row.soe.ifrs_regime)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`inline-block border px-1.5 py-0.5 text-[10px] font-medium ${provBadge.className}`}
                      >
                        {provBadge.label}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {filteredRows.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-xs text-[var(--ink-muted)]">
                    No entities match the current desk and search criteria.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
