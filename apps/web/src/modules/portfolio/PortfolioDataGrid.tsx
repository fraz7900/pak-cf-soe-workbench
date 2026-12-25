import { useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type Column,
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
import { auditLabel, disagreesWithReview, isWithheld } from '@cf-workbench/domain-rules';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Printer, Search } from 'lucide-react';
import {
  formatIfrsRegimeLabel,
  formatPkrB,
  formatSourceRef,
  getProvenanceBadge,
  NOT_REPORTED,
  getTriageBadgeClass,
} from '../../components/Formatters';
import type { InspectionRecord, WaterfallBucketKey } from '../../types/workbench';
import { buildMetricInspection, type PortfolioMetric } from './portfolioInspect';
import { WATERFALL_BUCKET_LABELS } from './fiscalBuckets';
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
  /** null = the source does not report the figure. */
  readonly revenueM: number | null;
  readonly netProfitM: number | null;
  readonly netFiscalSupportM: number | null;
  readonly totalDebtM: number | null;
  /** Reported years only. */
  readonly trajectory: readonly TrajectoryPoint[];
  readonly provenance: RecordProvenance;
  readonly dataStatus: DataStatus | null;
  /** Set when the year has only a part-year (9M / 6M / H1) statement. */
  readonly partYear: FinancialAnnual | null;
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

/** True for the first column of each group after the frozen one: it gets a rule on its left. */
function startsGroup(column: Column<PortfolioGridRow>): boolean {
  const siblings = column.parent?.columns;
  return column.id !== 'soeName' && siblings?.[0]?.id === column.id;
}

function InlineSparkline({ points }: { readonly points: readonly TrajectoryPoint[] }) {
  if (points.length === 0) {
    return <span className="font-mono text-[13px] text-muted">—</span>;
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
  const stroke = last.val < 0 ? 'var(--color-breach)' : 'var(--color-gain)';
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
        stroke="var(--color-line-strong)"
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

/** Sort value for TanStack: undefined rows go last in both directions. */
function sortable(value: number | null): number | undefined {
  return value ?? undefined;
}

function exportBillions(millions: number | null): number | string {
  return millions === null ? NOT_REPORTED : Number((millions / 1000).toFixed(2));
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

  const inspectMetric = (row: PortfolioGridRow, metric: PortfolioMetric) => {
    onInspect(buildMetricInspection(row, metric, activeYear));
  };

  const hasTriage = rows.some((r) => r.soe.cmu_triage_tier !== null);
  // Columns with nothing to show are left out; sources are one click away.
  const hasIfrs = rows.some((r) => r.soe.ifrs_regime !== null);
  const [showSources, setShowSources] = useState(false);
  const [compact, setCompact] = useState(false);

  const columns = useMemo<ColumnDef<PortfolioGridRow>[]>(
    () => [
      {
        id: 'entity_group',
        header: 'Entity',
        columns: [
          {
            id: 'soeName',
            accessorFn: (row) => `${row.soe.short_name} ${row.soe.name}`,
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
                  <div className={compact ? 'flex min-w-0 items-center gap-2 whitespace-nowrap' : 'min-w-0'}>
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`truncate font-semibold ${
                          isSelected ? 'text-treasury' : 'text-ink group-hover:text-navy'
                        }`}
                      >
                        {item.soe.short_name}
                      </span>
                      {item.soe.in_pswf_schedule_i && (
                        <span className="rounded-sm border border-navy/25 bg-page px-1 py-0.2 font-mono text-[12px] text-navy">
                          PSWF
                        </span>
                      )}
                    </div>
                    {!compact && (
                      <div className="truncate text-[13px] text-muted">
                        {item.soe.cf_desk ? `${item.soe.cf_desk} · ` : ''}
                        {item.soe.sector}
                      </div>
                    )}
                    {item.fin?.audit_opinion && item.fin.audit_opinion !== 'Unqualified' && (
                      <div className="text-[12px] font-medium text-seal-dark" title={item.fin.source_note ?? undefined}>
                        {item.fin.audit_opinion} accounts
                      </div>
                    )}
                    {disagreesWithReview(item.fin) && (
                      <div className="text-[12px] font-medium text-seal-dark" title={item.fin?.source_note ?? undefined}>
                        Report gives two figures
                      </div>
                    )}
                    {(item.partYear || isWithheld(item.fin)) && (
                      <div
                        className="truncate text-[12px] text-muted"
                        title={
                          (item.partYear ?? item.fin)?.source_note ??
                          'Part-year figures are not shown or compared with full-year figures'
                        }
                      >
                        {isWithheld(item.partYear ?? item.fin)
                          ? 'Figures withheld'
                          : `${item.partYear?.period_type} part-year statement only`}
                      </div>
                    )}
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
            accessorFn: (row) => sortable(row.revenueM),
            sortUndefined: 'last',
            header: 'Revenue (PKR B)',
            cell: ({ row }) => (
              <button
                type="button"
                onClick={() => inspectMetric(row.original, 'revenue')}
                className="w-full text-right font-mono text-[14.5px] tabular-nums text-ink hover:underline"
                title="Inspect source & provenance"
              >
                {formatPkrB(row.original.revenueM)}
              </button>
            ),
          },
          {
            id: 'netProfitM',
            accessorFn: (row) => sortable(row.netProfitM),
            sortUndefined: 'last',
            header: 'Net Profit/(Loss)',
            cell: ({ row }) => {
              const v = row.original.netProfitM;
              const cls =
                v === null
                  ? 'text-muted'
                  : v < 0
                    ? 'text-breach font-semibold'
                    : 'text-gain font-semibold';
              return (
                <button
                  type="button"
                  onClick={() => inspectMetric(row.original, 'net_profit')}
                  className={`w-full text-right font-mono text-[14.5px] tabular-nums hover:underline ${cls}`}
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
            accessorFn: (row) => sortable(row.netFiscalSupportM),
            sortUndefined: 'last',
            header: 'Net Fiscal (PKR B)',
            cell: ({ row }) => {
              const v = row.original.netFiscalSupportM;
              const cls = v === null ? 'text-muted' : v > 0 ? 'text-seal' : 'text-gain';
              return (
                <button
                  type="button"
                  onClick={() => inspectMetric(row.original, 'fiscal_support')}
                  className={`w-full text-right font-mono text-[14.5px] tabular-nums hover:underline ${cls}`}
                  title="Inspect source & provenance"
                >
                  {formatPkrB(v)}
                  {v !== null && row.original.flow && row.original.flow.period_type !== 'FY' && (
                    <span className="ml-1 text-[12px] text-muted">({row.original.flow.period_type})</span>
                  )}
                </button>
              );
            },
          },
          {
            id: 'totalDebtM',
            accessorFn: (row) => sortable(row.totalDebtM),
            sortUndefined: 'last',
            header: 'Debt / Exp. (PKR B)',
            cell: ({ row }) => (
              <button
                type="button"
                onClick={() => inspectMetric(row.original, 'debt')}
                className="w-full text-right font-mono text-[14.5px] tabular-nums text-ink hover:underline"
                title="Inspect source & provenance"
              >
                {formatPkrB(row.original.totalDebtM)}
              </button>
            ),
          },
        ],
      },
      ...(hasTriage || hasIfrs || showSources
        ? [
          {
            id: 'governance_group',
            header: hasTriage || hasIfrs ? 'Governance & Compliance' : 'Source',
            columns: [
              ...(hasTriage
                ? [
                    {
                      id: 'triage',
                      accessorFn: (row: PortfolioGridRow) => row.soe.cmu_triage_tier ?? undefined,
                      header: 'Triage',
                      cell: ({ row }: { row: { original: PortfolioGridRow } }) => (
                        <span
                          className={`inline-block rounded-sm border px-1.5 py-0.5 font-mono text-[13px] font-medium ${getTriageBadgeClass(
                            row.original.soe.cmu_triage_tier,
                          )}`}
                        >
                          {row.original.soe.cmu_triage_tier ?? NOT_REPORTED}
                        </span>
                      ),
                    },
                  ]
                : []),
              ...(hasIfrs
                ? [
              {
                id: 'ifrs',
                accessorFn: (row: PortfolioGridRow) => row.soe.ifrs_regime,
                header: 'IFRS Regime',
                cell: ({ row }: { row: { original: PortfolioGridRow } }) => (
                  <span className="font-mono text-[13px] text-muted">
                    {formatIfrsRegimeLabel(row.original.soe.ifrs_regime)}
                  </span>
                ),
              },
                ]
                : []),
              ...(showSources
                ? [
              {
                id: 'provenance',
                accessorFn: (row: PortfolioGridRow) => row.provenance,
                header: 'Source',
                cell: ({ row }: { row: { original: PortfolioGridRow } }) => {
                  const badge = getProvenanceBadge(row.original.provenance);
                  const fin = row.original.fin ?? row.original.partYear;
                  return (
                    <span className="inline-flex items-center gap-1.5">
                      <span
                        className={`inline-block rounded-sm border px-1.5 py-0.5 font-mono text-[12px] ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                      <span className="font-mono text-[12px] text-muted">
                        {formatSourceRef(fin?.source_doc_id, fin?.source_page)}
                      </span>
                    </span>
                  );
                },
              },
                ]
                : []),
            ],
          },
          ]
        : []),
    ],
    [activeYear, selectedSoeId, onSelectSoe, onInspect, hasTriage, hasIfrs, showSources, compact],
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
        (s.cf_desk ?? '').toLowerCase().includes(q) ||
        (s.administrative_ministry ?? '').toLowerCase().includes(q)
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
    'Flow_Period',
    'Total_Debt_PKR_B',
    'CMU_Triage',
    'IFRS_Regime',
    'Provenance',
    'Source_Document',
    'Audit_Opinion',
    'Statement_Note',
  ] as const;

  const buildExportMatrix = (): readonly (readonly unknown[])[] =>
    table.getRowModel().rows.map((r) => [
      r.original.soe.soe_id,
      r.original.soe.short_name,
      r.original.soe.name,
      r.original.soe.cf_desk ?? NOT_REPORTED,
      r.original.soe.sector,
      activeYear,
      exportBillions(r.original.revenueM),
      exportBillions(r.original.netProfitM),
      exportBillions(r.original.netFiscalSupportM),
      r.original.flow?.period_type ?? NOT_REPORTED,
      exportBillions(r.original.totalDebtM),
      r.original.soe.cmu_triage_tier ?? NOT_REPORTED,
      formatIfrsRegimeLabel(r.original.soe.ifrs_regime),
      r.original.provenance,
      formatSourceRef(r.original.fin?.source_doc_id, r.original.fin?.source_page),
      (r.original.fin && auditLabel(r.original.fin)) ?? NOT_REPORTED,
      (r.original.fin ?? r.original.partYear)?.source_note ?? '',
    ]);

  const numericColumnIds = new Set(['revenueM', 'netProfitM', 'netFiscalSupportM', 'totalDebtM']);

  return (
    <section className="rounded-sm border border-line bg-surface">
      {/* Grid Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
        <div className="relative flex-1 min-w-[200px] max-w-xs">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted" />
          <input
            type="text"
            value={globalFilter}
            onChange={(e) => setGlobalFilter(e.target.value)}
            placeholder="Search by name, sector or ministry"
            className="w-full rounded-sm border border-line bg-page py-1 pl-8 pr-2.5 text-[14px] text-ink placeholder:text-muted focus:border-navy focus:bg-surface focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {activeBucket && (
            <span className="inline-flex items-center gap-1.5 rounded-sm border border-treasury/40 bg-gain-wash px-2 py-0.5 text-[13px] font-medium text-treasury">
              Linked to Waterfall: {WATERFALL_BUCKET_LABELS[activeBucket]}
              {onClearBucket && (
                <button
                  type="button"
                  onClick={onClearBucket}
                  className="ml-0.5 rounded-sm border border-treasury/40 bg-surface px-1 py-0 text-[12px] hover:bg-page"
                >
                  Clear
                </button>
              )}
            </span>
          )}
          <span className="mr-1 font-mono text-[13px] text-muted">
            {table.getRowModel().rows.length} entities listed · FY{activeYear} full-year figures where held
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
            className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface px-2 py-1 text-[13px] font-medium text-ink hover:bg-wash"
          >
            <Download className="h-3 w-3 text-muted" />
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
            className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface px-2 py-1 text-[13px] font-medium text-ink hover:bg-wash"
          >
            <Download className="h-3 w-3 text-treasury" />
            XLSX
          </button>
          <button
            type="button"
            aria-pressed={showSources}
            onClick={() => setShowSources((shown) => !shown)}
            className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface px-2 py-1 text-[13px] font-medium text-ink hover:bg-wash"
          >
            {showSources ? 'Hide sources' : 'Show sources'}
          </button>
          <button
            type="button"
            aria-pressed={compact}
            onClick={() => setCompact((on) => !on)}
            className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface px-2 py-1 text-[13px] font-medium text-ink hover:bg-wash aria-pressed:border-navy aria-pressed:bg-wash"
          >
            Compact rows
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1 rounded-sm border border-line bg-surface px-2 py-1 text-[13px] font-medium text-ink hover:bg-wash"
          >
            <Printer className="h-3 w-3 text-navy" />
            Print Brief
          </button>
        </div>
      </div>

      {/* Scrollable Quantitative Table with Sticky Headers & Sticky Left Entity Column */}
      <div className="ledger-scroll max-h-[62vh] overflow-auto">
        <table className={`data-table text-[14.5px] ${compact ? 'data-table-compact' : ''}`}>
          <thead className="sticky top-0 z-20 bg-page">
            {table.getHeaderGroups().map((headerGroup, groupIdx) => (
              <tr
                key={headerGroup.id}
                className={groupIdx === 0 ? 'bg-wash' : 'border-b-line-strong'}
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
                      className={`whitespace-nowrap ${
                        groupIdx === 0 ? 'border-r border-line text-navy last:border-r-0' : ''
                      } ${groupIdx > 0 && startsGroup(header.column) ? 'border-l border-line' : ''} ${isNumeric ? 'text-right' : header.column.id === 'trajectory' ? 'text-center' : 'text-left'} ${
                        isStickyLeft
                          ? `sticky left-0 z-30 border-r border-line ${
                              groupIdx === 0 ? 'bg-wash' : 'bg-page'
                            }`
                          : ''
                      }`}
                    >
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`inline-flex items-center gap-1 hover:text-ink ${
                            isNumeric ? 'flex-row-reverse' : ''
                          }`}
                        >
                          <span>
                            {flexRender(header.column.columnDef.header, header.getContext())}
                          </span>
                          {sorted === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-treasury" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown className="h-3 w-3 text-treasury" />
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
          <tbody>
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={table.getVisibleLeafColumns().length}
                  className="px-3 py-6 text-center text-[14px] text-muted"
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
                        ? 'bg-gain-wash'
                        : 'hover:bg-wash'
                    }`}
                  >
                    {row.getVisibleCells().map((cell) => {
                      const isStickyLeft = cell.column.id === 'soeName';
                      return (
                        <td
                          key={cell.id}
                          className={`whitespace-nowrap ${startsGroup(cell.column) ? 'border-l border-line' : ''} ${
                            isStickyLeft
                              ? `sticky left-0 z-10 min-w-[175px] border-r border-line ${
                                  isLinked ? 'border-l-2 border-l-treasury' : ''
                                } ${
                                  isSelected ? 'bg-gain-wash' : 'bg-surface'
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
