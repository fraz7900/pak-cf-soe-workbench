import type { FinancialRatios, SectorPeerBenchmarks } from '@cf-workbench/domain-rules';
import { formatPct, formatRatio, NOT_REPORTED } from '../../components/Formatters';

type ComparedRatio = 'dscr' | 'interestCoverage' | 'currentRatio' | 'payrollToRevenuePct' | 'netMarginPct';

const COMPARED: readonly {
  readonly key: ComparedRatio;
  readonly label: string;
  readonly format: (value: number | null) => string;
}[] = [
  { key: 'dscr', label: 'DSCR', format: formatRatio },
  { key: 'interestCoverage', label: 'Interest coverage (EBIT / finance cost)', format: formatRatio },
  { key: 'currentRatio', label: 'Current ratio', format: formatRatio },
  { key: 'payrollToRevenuePct', label: 'Payroll / revenue', format: formatPct },
  { key: 'netMarginPct', label: 'Net margin', format: formatPct },
];

export interface RatioRow {
  readonly label: string;
  readonly value: string;
  readonly median: string;
  readonly p75: string;
  readonly peerCount: number;
  readonly unavailableReason: string | null;
}

export function buildRatioRows(
  ratios: FinancialRatios,
  peers: SectorPeerBenchmarks,
): readonly RatioRow[] {
  const show = (format: (v: number | null) => string, value: number | null) =>
    value === null ? NOT_REPORTED : format(value);
  return COMPARED.map(({ key, label, format }) => ({
    label,
    value: show(format, ratios[key]),
    median: show(format, peers[key].median),
    p75: show(format, peers[key].p75),
    peerCount: peers[key].count,
    unavailableReason: ratios.unavailable[key] ?? null,
  }));
}

export function ratioExportTable(rows: readonly RatioRow[]) {
  return {
    headers: ['Ratio', 'Statement', 'Median of companies held', 'P75 of companies held', 'Peers (n)', 'Why unavailable'],
    rows: rows.map((r) => [r.label, r.value, r.median, r.p75, r.peerCount, r.unavailableReason ?? '']),
  };
}
