import { useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import type {
  DataStatus,
  FinancialAnnual,
  FiscalFlow,
  GovernanceCompliance,
  RecordProvenance,
  SoeMaster,
} from '@cf-workbench/domain-rules';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Printer, Search } from 'lucide-react';
import {
  formatIfrsRegimeLabel,
  formatPkrB,
  formatPkrBLabeled,
  getProvenanceBadge,
  getTriageBadgeClass,
} from '../../components/Formatters';
import type { InspectionComponentLine, InspectionRecord, WaterfallBucketKey } from '../../types/workbench';
import { WATERFALL_BUCKET_LABELS } from './FiscalWaterfallChart';
import { exportRowsToCsv, exportRowsToXlsx } from '../../utils/tableExport';

export interface TrajectoryPoint {
  readonly year: number;
  readonly netProfitM: number;
}

export interface PortfolioGridRow {
  readonly soe: SoeMaster;
  readonly fin: FinancialAnnual | null;
  readonly prevFin: FinancialAnnual | null;
  readonly flow: FiscalFlow | null;
  readonly prevFlow: FiscalFlow | null;
  readonly gov: GovernanceCompliance | null;
  readonly revenueM: number;
  readonly netProfitM: number;
  readonly netFiscalSupportM: number;
  readonly totalDebtM: number;
  readonly trajectory: readonly TrajectoryPoint[];
  readonly provenance: RecordProvenance;
  readonly dataStatus: DataStatus;
}

interface PortfolioDataGridProps {
  readonly rows: readonly PortfolioGridRow[];
  readonly activeYear: number;
  readonly deskLabel: string;
  readonly selectedSoeId: string | null;
  readonly onSelectSoe: (soeId: string | null) => void;
  readonly onInspect: (record: InspectionRecord) => void;
  readonly activeBucket?: WaterfallBucketKey | null;
  readonly onClearBucket?: () => void;
  readonly rowContributesToBucket?: (row: PortfolioGridRow, bucket: WaterfallBucketKey) => boolean;
  readonly onHoverSoe?: (soeId: string | null) => void;
}

function calcYoyPct(current: number | null | undefined, prior: number | null | undefined): number | null {
  if (current === null || current === undefined || prior === null || prior === undefined) {
    return null;
  }
  if (Math.abs(prior) < 1e-6) return null;
  return ((current - prior) / Math.abs(prior)) * 100;
}

function InlineSparkline({ points }: { readonly points: readonly TrajectoryPoint[] }) {
  if (points.length === 0) {
    return <span className="font-mono text-[11px] text-[#475569]">—</span>;
  }
  const width = 60;
  const height = 18;
  const padX = 3;
  const padY = 3;
  const values = points.map((p) => p.netProfitM);
  const minVal = Math.min(...values, 0);
  const maxVal = Math.max(...values, 0);
  const span = Math.max(maxVal - minVal, 1);

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (idx / (points.length - 1)) * (width - padX * 2);
    const y = padY + (1 - (p.netProfitM - minVal) / span) * (height - padY * 2);
    return { x, y, val: p.netProfitM, year: p.year };
  });

  const zeroY = padY + (1 - (0 - minVal) / span) * (height - padY * 2);
  const last = coords[coords.length - 1];
  if (!last) return null;
  const stroke = last.val < 0 ? '#B91C1C' : '#15803D';
  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(' ');
  const tooltip = points
    .map((p) => `FY${p.year}: ${formatPkrB(p.netProfitM)}B`)
    .join(' | ');

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="inline-block align-middle"
      role="img"
      aria-label={`Multi-year net profit trajectory: ${tooltip}`}
    >
      <title>{tooltip}</title>
      <line
        x1={padX}
        y1={zeroY}
        x2={width - padX}
        y2={zeroY}
        stroke="#CBD5E1"
        strokeWidth={0.75}
        strokeDasharray="2 2"
      />
      {coords.length > 1 && (
        <polyline
          fill="none"
          stroke={stroke}
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
          points={polylinePoints}
        />
      )}
      <circle cx={last.x} cy={last.y} r={2} fill={stroke} />
    </svg>
  );
}

function buildMissingEvidenceNote(row: PortfolioGridRow): string | null {
  if (row.fin?.payroll_expense_pkr_m === null || row.dataStatus === 'indicative_estimate') {
    return 'Needs review: sub-line breakdown uses indicative estimates or omits separately disclosed payroll in public CMU summary — upload internal Excel overlay in Private Vault to replace.';
  }
  return null;
}

export function PortfolioDataGrid({
  rows,
  activeYear,
  deskLabel,
  selectedSoeId,
  onSelectSoe,
  onInspect,
  activeBucket = null,
  onClearBucket,
  rowContributesToBucket,
  onHoverSoe,
}: PortfolioDataGridProps) {
  const [sorting, setSorting] = useState<SortingState>([{ id: 'netProfitM', desc: false }]);
  const [globalFilter, setGlobalFilter] = useState('');

  const data = useMemo(() => [...rows], [rows]);

  const inspectMetric = (
    row: PortfolioGridRow,
    metric: 'revenue' | 'net_profit' | 'fiscal_support' | 'debt',
  ) => {
    const fyTag = `FY${activeYear}`;
    if (metric === 'revenue') {
      const val = formatPkrBLabeled(row.revenueM);
      const src = row.fin?.source_doc_id ?? 'CMU-BASELINE';
      onInspect({
        id: `${row.soe.soe_id}-rev-${activeYear}`,
        category: 'SOE Metric',
        title: `${row.soe.short_name} — Operating Revenue (${fyTag})`,
        subtitle: `${row.soe.name} (${row.soe.cf_desk})`,
        valueFormatted: val,
        sourceDocId: src,
        dataStatus: row.provenance === 'internal_overlay' ? 'internal_overlay' : row.dataStatus,
        yoyVariancePct: calcYoyPct(row.fin?.revenue_pkr_m, row.prevFin?.revenue_pkr_m),
        priorValueFormatted: row.prevFin ? formatPkrBLabeled(row.prevFin.revenue_pkr_m) : null,
        formulaOrNote:
          row.fin?.source_note || 'Reported operating revenue from annual financial statement.',
        statutoryTriggers: ['SOE Act 2023 Sec. 8(4) SCI', 'SOE Policy Oct 2026 Para 31 IFRS'],
        formattedCitation: `[${row.soe.short_name} ${fyTag} Revenue: ${val}; Source: ${src}]`,
        tone: 'neutral',
      });
      return;
    }

    if (metric === 'net_profit') {
      const val = formatPkrBLabeled(row.netProfitM);
      const src = row.fin?.source_doc_id ?? 'CMU-BASELINE';
      const status = row.provenance === 'internal_overlay' ? 'internal_overlay' : row.dataStatus;
      const fin = row.fin;
      const components: InspectionComponentLine[] | undefined = fin
        ? [
            { label: 'Operating Revenue', valueFormatted: formatPkrBLabeled(fin.revenue_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'EBITDA', valueFormatted: formatPkrBLabeled(fin.ebitda_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'Operating Profit (EBIT)', valueFormatted: formatPkrBLabeled(fin.ebit_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'Finance Cost', valueFormatted: formatPkrBLabeled(fin.finance_cost_pkr_m), sourceDocId: src, dataStatus: status },
            {
              label: 'Implied D&A (EBITDA − EBIT)',
              valueFormatted: formatPkrBLabeled(fin.ebitda_pkr_m - fin.ebit_pkr_m),
              sourceDocId: src,
              dataStatus: status,
            },
            {
              label: 'Payroll Expense',
              valueFormatted:
                fin.payroll_expense_pkr_m === null
                  ? 'Not disclosed'
                  : formatPkrBLabeled(fin.payroll_expense_pkr_m),
              sourceDocId: src,
              dataStatus: status,
              note: fin.payroll_expense_pkr_m === null ? 'Omitted in public summary' : undefined,
            },
            {
              label: 'Tax & Other Non-Operating (Implied)',
              valueFormatted: formatPkrBLabeled(fin.ebit_pkr_m - fin.finance_cost_pkr_m - fin.net_profit_pkr_m),
              sourceDocId: src,
              dataStatus: status,
            },
            { label: 'Net Profit / (Loss)', valueFormatted: formatPkrBLabeled(fin.net_profit_pkr_m), sourceDocId: src, dataStatus: status },
          ]
        : undefined;
      onInspect({
        id: `${row.soe.soe_id}-np-${activeYear}`,
        category: 'SOE Metric',
        title: `${row.soe.short_name} — Net Profit / (Loss) (${fyTag})`,
        subtitle: `${row.soe.name} (${row.soe.cf_desk})`,
        valueFormatted: val,
        sourceDocId: src,
        dataStatus: status,
        yoyVariancePct: calcYoyPct(row.fin?.net_profit_pkr_m, row.prevFin?.net_profit_pkr_m),
        priorValueFormatted: row.prevFin ? formatPkrBLabeled(row.prevFin.net_profit_pkr_m) : null,
        formulaOrNote:
          row.fin?.source_note || 'Net profit/(loss) after finance costs and tax per CMU report.',
        statutoryTriggers:
          row.netProfitM < 0
            ? ['SOE Act 2023 Sec. 7 PSO Evaluation', 'CMU Triage Classification']
            : ['SOE Act 2023 Commercial Return Tracking'],
        formattedCitation: `[${row.soe.short_name} ${fyTag} Net Profit/(Loss): ${val}; Source: ${src}]`,
        tone: row.netProfitM < 0 ? 'critical' : 'positive',
        components,
        missingEvidenceNote: buildMissingEvidenceNote(row),
      });
      return;
    }

    if (metric === 'fiscal_support') {
      const val = formatPkrBLabeled(row.netFiscalSupportM);
      const src = row.flow?.source_doc_id ?? 'MOF-BUDGET';
      const status =
        row.provenance === 'internal_overlay'
          ? 'internal_overlay'
          : row.flow?.data_status ?? row.dataStatus;
      const fl = row.flow;
      const components: InspectionComponentLine[] | undefined = fl
        ? [
            { label: 'TDS Subsidies', valueFormatted: formatPkrBLabeled(fl.subsidy_tds_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'Commodity & Other Subsidies', valueFormatted: formatPkrBLabeled(fl.subsidy_commodity_pkr_m + fl.subsidy_other_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'Grants', valueFormatted: formatPkrBLabeled(fl.grants_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'Equity Injections', valueFormatted: formatPkrBLabeled(fl.equity_injection_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'CDLs Disbursed', valueFormatted: formatPkrBLabeled(fl.cdl_disbursed_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'Called Guarantees', valueFormatted: formatPkrBLabeled(fl.guarantee_called_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'Less: Dividends', valueFormatted: formatPkrBLabeled(-fl.dividends_paid_pkr_m), sourceDocId: src, dataStatus: status },
            { label: 'Less: Taxes', valueFormatted: formatPkrBLabeled(-fl.taxes_paid_pkr_m), sourceDocId: src, dataStatus: status },
            {
              label: 'Less: CDL Principal/Markup & Fees',
              valueFormatted: formatPkrBLabeled(
                -(fl.cdl_principal_repaid_pkr_m + fl.cdl_markup_paid_pkr_m + fl.guarantee_fee_paid_pkr_m),
              ),
              sourceDocId: src,
              dataStatus: status,
            },
          ]
        : undefined;
      onInspect({
        id: `${row.soe.soe_id}-flow-${activeYear}`,
        category: 'SOE Metric',
        title: `${row.soe.short_name} — Net Fiscal Support (${fyTag})`,
        subtitle: `${row.soe.name} (${row.soe.cf_desk})`,
        valueFormatted: val,
        sourceDocId: src,
        dataStatus: status,
        yoyVariancePct: calcYoyPct(
          row.flow?.net_fiscal_support_pkr_m,
          row.prevFlow?.net_fiscal_support_pkr_m,
        ),
        priorValueFormatted: row.prevFlow
          ? formatPkrBLabeled(row.prevFlow.net_fiscal_support_pkr_m)
          : null,
        formulaOrNote:
          'Outflows (TDS + Commodity/Other Subsidies + Grants + Equity + CDLs + Called Guarantees) minus Inflows (Dividends + Taxes + CDL Repayments + Guarantee Fees).',
        statutoryTriggers: ['PFM Act 2019 Sec. 6 Case-by-Case Release', 'SOE Act Sec. 7 Sched-II PSO'],
        formattedCitation: `[${row.soe.short_name} ${fyTag} Net Fiscal Support: ${val}; Source: ${src}]`,
        tone: row.netFiscalSupportM > 0 ? 'warning' : 'positive',
        components,
        missingEvidenceNote: buildMissingEvidenceNote(row),
      });
      return;
    }

    const val = formatPkrBLabeled(row.totalDebtM);
    const src = row.fin?.source_doc_id ?? 'DMO-CMU';
    const debtStatus = row.provenance === 'internal_overlay' ? 'internal_overlay' : row.dataStatus;
    const debtFin = row.fin;
    const debtComponents: InspectionComponentLine[] | undefined = debtFin
      ? [
          { label: 'Total Debt', valueFormatted: formatPkrBLabeled(debtFin.total_debt_pkr_m), sourceDocId: src, dataStatus: debtStatus },
          { label: 'Total Equity', valueFormatted: formatPkrBLabeled(debtFin.total_equity_pkr_m), sourceDocId: src, dataStatus: debtStatus },
          { label: 'Total Assets', valueFormatted: formatPkrBLabeled(debtFin.total_assets_pkr_m), sourceDocId: src, dataStatus: debtStatus },
          { label: 'Current Assets', valueFormatted: formatPkrBLabeled(debtFin.current_assets_pkr_m), sourceDocId: src, dataStatus: debtStatus },
          { label: 'Current Liabilities', valueFormatted: formatPkrBLabeled(debtFin.current_liabilities_pkr_m), sourceDocId: src, dataStatus: debtStatus },
          { label: 'Cash & Equivalents', valueFormatted: formatPkrBLabeled(debtFin.cash_equiv_pkr_m), sourceDocId: src, dataStatus: debtStatus },
          { label: 'Unfunded Pension Liability', valueFormatted: formatPkrBLabeled(debtFin.unfunded_pension_pkr_m), sourceDocId: src, dataStatus: debtStatus },
        ]
      : undefined;
    onInspect({
      id: `${row.soe.soe_id}-debt-${activeYear}`,
      category: 'SOE Metric',
      title: `${row.soe.short_name} — Consolidated Debt & Exposure (${fyTag})`,
      subtitle: `${row.soe.name} (${row.soe.cf_desk})`,
      valueFormatted: val,
      sourceDocId: src,
      dataStatus: debtStatus,
      yoyVariancePct: calcYoyPct(row.fin?.total_debt_pkr_m, row.prevFin?.total_debt_pkr_m),
      priorValueFormatted: row.prevFin ? formatPkrBLabeled(row.prevFin.total_debt_pkr_m) : null,
      formulaOrNote:
        'Enterprise interest-bearing obligations including commercial bank loans, CDLs, foreign re-lent loans, and guaranteed facilities.',
      statutoryTriggers: ['FRDLA 2005 2% Flow / 10% Stock Cap', 'PFM Act Sec. 4(3)(a) Contingent Liabilities'],
      formattedCitation: `[${row.soe.short_name} ${fyTag} Total Debt: ${val}; Source: ${src}]`,
      tone: row.totalDebtM > 200_000 ? 'warning' : 'neutral',
      components: debtComponents,
      missingEvidenceNote: buildMissingEvidenceNote(row),
    });
  };

  const columns = useMemo<ColumnDef<PortfolioGridRow>[]>(
    () => [
      {
        id: 'entity_group',
        header: 'Entity',
        columns: [
          {
            id: 'soeName',
            accessorFn: (row) => `${row.soe.short_name} ${row.soe.name} ${row.soe.cf_desk}`,
            header: 'SOE',
            cell: ({ row }) => {
              const item = row.original;
              const isSelected = selectedSoeId === item.soe.soe_id;
              return (
                <button
                  type="button"
                  onClick={() => onSelectSoe(isSelected ? null : item.soe.soe_id)}
                  className="group flex w-full items-center justify-between gap-2 text-left"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`truncate font-semibold ${
                          isSelected ? 'text-[#065F46]' : 'text-[#0F172A] group-hover:text-[#0F294A]'
                        }`}
                      >
                        {item.soe.short_name}
                      </span>
                      {item.soe.in_pswf_schedule_i && (
                        <span className="rounded-sm border border-[#0F294A]/25 bg-[#F8FAFC] px-1 py-0.2 font-mono text-[10px] text-[#0F294A]">
                          PSWF
                        </span>
                      )}
                    </div>
                    <div className="truncate text-[11px] text-[#475569]">
                      {item.soe.cf_desk} · {item.soe.sector}
                    </div>
                  </div>
                </button>
              );
            },
          },
        ],
      },
      {
        id: 'financial_group',
        header: 'Financial Performance',
        columns: [
          {
            id: 'revenueM',
            accessorKey: 'revenueM',
            header: 'Revenue (PKR B)',
            cell: ({ row }) => (
              <button
                type="button"
                onClick={() => inspectMetric(row.original, 'revenue')}
                className="w-full text-right font-mono text-[13px] tabular-nums text-[#0F172A] hover:underline"
                title="Inspect source & provenance"
              >
                {formatPkrB(row.original.revenueM)}
              </button>
            ),
          },
          {
            id: 'netProfitM',
            accessorKey: 'netProfitM',
            header: 'Net Profit/(Loss)',
            cell: ({ row }) => {
              const v = row.original.netProfitM;
              const cls = v < 0 ? 'text-[#B91C1C] font-semibold' : 'text-[#15803D] font-semibold';
              return (
                <button
                  type="button"
                  onClick={() => inspectMetric(row.original, 'net_profit')}
                  className={`w-full text-right font-mono text-[13px] tabular-nums hover:underline ${cls}`}
                  title="Inspect source & provenance"
                >
                  {formatPkrB(v)}
                </button>
              );
            },
          },
          {
            id: 'trajectory',
            header: '3Y Trend',
            enableSorting: false,
            cell: ({ row }) => (
              <div className="flex justify-center">
                <InlineSparkline points={row.original.trajectory} />
              </div>
            ),
          },
        ],
      },
      {
        id: 'fiscal_group',
        header: 'Fiscal & Contingent Exposure',
        columns: [
          {
            id: 'netFiscalSupportM',
            accessorKey: 'netFiscalSupportM',
            header: 'Net Fiscal (PKR B)',
            cell: ({ row }) => {
              const v = row.original.netFiscalSupportM;
              const cls = v > 0 ? 'text-[#B45309]' : 'text-[#15803D]';
              return (
                <button
                  type="button"
                  onClick={() => inspectMetric(row.original, 'fiscal_support')}
                  className={`w-full text-right font-mono text-[13px] tabular-nums hover:underline ${cls}`}
                  title="Inspect source & provenance"
                >
                  {formatPkrB(v)}
                </button>
              );
            },
          },
          {
            id: 'totalDebtM',
            accessorKey: 'totalDebtM',
            header: 'Debt / Exp. (PKR B)',
            cell: ({ row }) => (
              <button
                type="button"
                onClick={() => inspectMetric(row.original, 'debt')}
                className="w-full text-right font-mono text-[13px] tabular-nums text-[#0F172A] hover:underline"
                title="Inspect source & provenance"
              >
                {formatPkrB(row.original.totalDebtM)}
              </button>
            ),
          },
        ],
      },
      {
        id: 'governance_group',
        header: 'Governance & Compliance',
        columns: [
          {
            id: 'triage',
            accessorFn: (row) => row.soe.cmu_triage_tier,
            header: 'Triage',
            cell: ({ row }) => (
              <span
                className={`inline-block rounded-sm border px-1.5 py-0.5 font-mono text-[11px] font-medium ${getTriageBadgeClass(
                  row.original.soe.cmu_triage_tier,
                )}`}
              >
                {row.original.soe.cmu_triage_tier}
              </span>
            ),
          },
          {
            id: 'ifrs',
            accessorFn: (row) => row.soe.ifrs_regime,
            header: 'IFRS (Oct 2026)',
            cell: ({ row }) => (
              <span className="font-mono text-[11px] text-[#475569]">
                {formatIfrsRegimeLabel(row.original.soe.ifrs_regime)}
              </span>
            ),
          },
          {
            id: 'provenance',
            accessorFn: (row) => row.provenance,
            header: 'Source',
            cell: ({ row }) => {
              const badge = getProvenanceBadge(row.original.provenance);
              return (
                <span
                  className={`inline-block rounded-sm border px-1.5 py-0.5 font-mono text-[10px] ${badge.className}`}
                >
                  {badge.label}
                </span>
              );
            },
          },
        ],
      },
    ],
    [activeYear, selectedSoeId, onSelectSoe, onInspect],
  );

  const table = useReactTable({
    data,
    columns,
    state: { sorting, globalFilter },
    onSortingChange: setSorting,
    onGlobalFilterChange: setGlobalFilter,
    globalFilterFn: (row, _columnId, filterValue: string) => {
      const q = filterValue.trim().toLowerCase();
      if (!q) return true;
      const s = row.original.soe;
      return (
        s.short_name.toLowerCase().includes(q) ||
        s.name.toLowerCase().includes(q) ||
        s.sector.toLowerCase().includes(q) ||
        s.cf_desk.toLowerCase().includes(q) ||
        s.administrative_ministry.toLowerCase().includes(q)
      );
    },
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const exportHeaders = [
    'SOE_ID',
    'Short_Name',
    'Entity_Name',
    'CF_Desk',
    'Sector',
    'Fiscal_Year',
    'Revenue_PKR_B',
    'Net_Profit_Loss_PKR_B',
    'Net_Fiscal_Support_PKR_B',
    'Total_Debt_PKR_B',
    'CMU_Triage',
    'IFRS_Regime_Oct2026',
    'Provenance',
  ] as const;

  const buildExportMatrix = (): readonly (readonly unknown[])[] =>
    table.getRowModel().rows.map((r) => [
      r.original.soe.soe_id,
      r.original.soe.short_name,
      r.original.soe.name,
      r.original.soe.cf_desk,
      r.original.soe.sector,
      activeYear,
      Number((r.original.revenueM / 1000).toFixed(2)),
      Number((r.original.netProfitM / 1000).toFixed(2)),
      Number((r.original.netFiscalSupportM / 1000).toFixed(2)),
      Number((r.original.totalDebtM / 1000).toFixed(2)),
      r.original.soe.cmu_triage_tier,
      formatIfrsRegimeLabel(r.original.soe.ifrs_regime),
      r.original.provenance,
    ]);

  const numericColumnIds = new Set(['revenueM', 'netProfitM', 'netFiscalSupportM', 'totalDebtM']);

  return (
    <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF]">
      {/* Grid Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] px-3 py-2">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#475569]" />
          <input
            type="text"
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Filter SOEs by name, desk, sector, ministry..."
            className="w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] py-1 pl-8 pr-2.5 text-[12px] text-[#0F172A] placeholder:text-[#475569] focus:border-[#0F294A] focus:bg-[#FFFFFF] focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeBucket && (
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-[#065F46]/40 bg-[#F0FDF4] px-2 py-0.5 text-[11px] font-medium text-[#065F46]">
              Linked to Waterfall: {WATERFALL_BUCKET_LABELS[activeBucket]}
              {onClearBucket && (
                <button
                  type="button"
                  onClick={onClearBucket}
                  className="ml-0.5 rounded-sm border border-[#065F46]/40 bg-[#FFFFFF] px-1 py-0 text-[10px] hover:bg-[#F8FAFC]"
                >
                  Clear
                </button>
              )}
            </span>
          )}
          <span className="mr-1 font-mono text-[11px] text-[#475569]">
            {table.getRowModel().rows.length} entities · FY{activeYear}
          </span>
          <button
            type="button"
            onClick={() =>
              exportRowsToCsv(
                `CF_${deskLabel}_FY${activeYear}_Portfolio.csv`,
                exportHeaders,
                buildExportMatrix(),
              )
            }
            className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
          >
            <Download className="h-3 w-3 text-[#475569]" />
            CSV
          </button>
          <button
            type="button"
            onClick={() =>
              exportRowsToXlsx(
                `CF_${deskLabel}_FY${activeYear}_Portfolio.xlsx`,
                'Portfolio',
                exportHeaders,
                buildExportMatrix(),
              )
            }
            className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
          >
            <Download className="h-3 w-3 text-[#065F46]" />
            XLSX
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:bg-[#F1F5F9]"
          >
            <Printer className="h-3 w-3 text-[#0F294A]" />
            Print Brief
          </button>
        </div>
      </div>

      {/* Scrollable Quantitative Table with Sticky Headers & Sticky Left Entity Column */}
      <div className="ledger-scroll max-h-[430px] overflow-auto">
        <table className="w-full border-collapse text-[13px]">
          <thead className="sticky top-0 z-20 bg-[#F8FAFC]">
            {table.getHeaderGroups().map((headerGroup, groupIdx) => (
              <tr
                key={headerGroup.id}
                className={
                  groupIdx === 0
                    ? 'border-b border-[#E2E8F0] bg-[#F1F5F9]'
                    : 'border-b border-[#CBD5E1] bg-[#F8FAFC]'
                }
              >
                {headerGroup.headers.map((header) => {
                  const isStickyLeft =
                    header.column.id === 'soeName' || header.column.id === 'entity_group';
                  const isNumeric = numericColumnIds.has(header.column.id);
                  const canSort = header.column.getCanSort() && !header.isPlaceholder && groupIdx > 0;
                  const sorted = header.column.getIsSorted();

                  return (
                    <th
                      key={header.id}
                      colSpan={header.colSpan}
                      className={`whitespace-nowrap px-2.5 py-1.5 text-[11px] font-semibold ${
                        groupIdx === 0
                          ? 'border-r border-[#E2E8F0] text-left text-[#0F294A] last:border-r-0'
                          : 'text-[#475569]'
                      } ${isNumeric ? 'text-right' : header.column.id === 'trajectory' ? 'text-center' : 'text-left'} ${
                        isStickyLeft
                          ? `sticky left-0 z-30 border-r border-[#E2E8F0] ${
                              groupIdx === 0 ? 'bg-[#F1F5F9]' : 'bg-[#F8FAFC]'
                            }`
                          : ''
                      }`}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`inline-flex items-center gap-1 hover:text-[#0F172A] ${
                            isNumeric ? 'flex-row-reverse' : ''
                          }`}
                        >
                          <span>
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </span>
                          {sorted === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#065F46]" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown className="h-3 w-3 text-[#065F46]" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 opacity-40" />
                          )}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-[#E2E8F0]">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length * 3}
                  className="px-3 py-6 text-center text-[12px] text-[#475569]"
                >
                  No SOEs match the current filter.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => {
                const isSelected = selectedSoeId === row.original.soe.soe_id;
                const isLinked = activeBucket
                  ? rowContributesToBucket
                    ? rowContributesToBucket(row.original, activeBucket)
                    : true
                  : false;
                const isDimmed = Boolean(activeBucket && rowContributesToBucket && !isLinked);
                return (
                  <tr
                    key={row.id}
                    onMouseEnter={() => onHoverSoe?.(row.original.soe.soe_id)}
                    onMouseLeave={() => onHoverSoe?.(null)}
                    className={`transition-opacity ${
                      isDimmed ? 'opacity-45' : 'opacity-100'
                    } ${
                      isSelected
                        ? 'bg-[#F0FDF4]'
                        : 'even:bg-[#F8FAFC]/60 hover:bg-[#F1F5F9]'
                    }`}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const isStickyLeft = cell.column.id === 'soeName';
                      return (
                        <td
                          key={cell.id}
                          className={`whitespace-nowrap px-2.5 py-1.5 ${
                            isStickyLeft
                              ? `sticky left-0 z-10 min-w-[175px] border-r border-[#E2E8F0] ${
                                  isLinked ? 'border-l-2 border-l-[#065F46]' : ''
                                } ${
                                  isSelected ? 'bg-[#F0FDF4]' : 'bg-[#FFFFFF]'
                                }`
                              : ''
                          }`}
                        >
                          {flexRender(cell.column.columnDef.cell, cell.getContext())}
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
