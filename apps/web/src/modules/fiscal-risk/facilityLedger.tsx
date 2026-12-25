/** Columns, inspector record and export for the facility ledger. */
import { createColumnHelper, type ColumnDef } from '@tanstack/react-table';
import { isReported, type DebtGuaranteeRecord, type MaybeNumber } from '@cf-workbench/domain-rules';
import { formatSourceRef, getProvenanceBadge, NOT_REPORTED } from '../../components/Formatters';
import type { InspectionRecord } from '../../types/workbench';

export interface FacilityRow {
  readonly record: DebtGuaranteeRecord;
  readonly soeShortName: string;
  readonly cfDesk: string | null;
}

interface OptionalColumn {
  readonly id: string;
  readonly header: string;
  readonly value: (r: DebtGuaranteeRecord) => string | number | null;
  readonly format: (value: string | number) => string;
  readonly numeric: boolean;
}

const toBillions = (millions: string | number) => (Number(millions) / 1000).toFixed(1);
const asText = (value: string | number) => String(value).replace(/_/g, ' ');

/** Shown only when at least one record reports the field. */
const OPTIONAL_COLUMNS: readonly OptionalColumn[] = [
  { id: 'ccy', header: 'CCY', value: (r) => r.currency, format: asText, numeric: false },
  { id: 'limit', header: 'Limit (PKR B)', value: (r) => r.guarantee_limit_pkr_m, format: toBillions, numeric: true },
  { id: 'weight', header: 'Risk Wt.', value: (r) => r.frdla_risk_weight_pct, format: (v) => `${v}%`, numeric: true },
  { id: 'rate', header: 'Rate %', value: (r) => r.effective_rate_pct, format: (v) => `${Number(v).toFixed(2)}%`, numeric: true },
  { id: 'maturity', header: 'Mat.', value: (r) => r.maturity_year, format: asText, numeric: true },
  { id: 'status', header: 'Status', value: (r) => (r.is_in_arrears ? 'In Arrears' : r.status), format: asText, numeric: false },
];

export const NUMERIC_COLUMN_IDS: ReadonlySet<string> = new Set([
  'principalPkrM',
  ...OPTIONAL_COLUMNS.filter((c) => c.numeric).map((c) => c.id),
]);

/** Headers of the optional fields that no record reports. */
export function unreportedFields(records: readonly DebtGuaranteeRecord[]): readonly string[] {
  return OPTIONAL_COLUMNS.filter((c) => records.every((r) => c.value(r) === null)).map((c) => c.header);
}

const col = createColumnHelper<FacilityRow>();

function mutedCell(text: string, numeric: boolean) {
  return (
    <span className={`block whitespace-nowrap font-mono text-[13px] tabular-nums text-[#475569] ${numeric ? 'text-right' : ''}`}>
      {text}
    </span>
  );
}

function identityColumns(): ColumnDef<FacilityRow, any>[] {
  return [
    col.accessor((r) => r.record.facility_id, {
      id: 'facilityId',
      header: 'Facility ID',
      cell: (info) => (
        <span className="font-mono text-[13px] font-medium text-[#0F294A]">{info.getValue()}</span>
      ),
    }),
    col.accessor('soeShortName', {
      id: 'soe',
      header: 'SOE',
      cell: (info) => (
        <span className="font-semibold text-[#0F172A]">
          {info.getValue()}{' '}
          <span className="font-mono text-[12px] font-normal text-[#64748B]">
            {info.row.original.cfDesk}
          </span>
        </span>
      ),
    }),
    col.accessor((r) => r.record.instrument_type, {
      id: 'instrument',
      header: 'Instrument',
      cell: (info) => <span className="text-[14px] text-[#475569]">{asText(info.getValue())}</span>,
    }),
    col.accessor((r) => r.record.principal_pkr_m, {
      id: 'principalPkrM',
      header: 'Principal (PKR B)',
      cell: (info) => (
        <span className="block text-right font-mono text-[14px] font-medium tabular-nums text-[#0F172A]">
          {toBillions(info.getValue())}
        </span>
      ),
    }),
  ];
}

export function buildLedgerColumns(
  records: readonly DebtGuaranteeRecord[],
): ColumnDef<FacilityRow, any>[] {
  const hidden = new Set(unreportedFields(records));
  const optional = OPTIONAL_COLUMNS.filter((c) => !hidden.has(c.header)).map((c) =>
    col.accessor((r) => c.value(r.record) ?? undefined, {
      id: c.id,
      header: c.header,
      sortUndefined: 'last',
      cell: (info) => {
        const value = info.getValue();
        return mutedCell(value === undefined ? '—' : c.format(value), c.numeric);
      },
    }),
  );
  return [
    ...identityColumns(),
    ...optional,
    col.accessor((r) => r.record.as_of_date, {
      id: 'asOf',
      header: 'As of',
      cell: (info) => mutedCell(info.getValue(), false),
    }),
    col.accessor((r) => formatSourceRef(r.record.source_doc_id, r.record.source_page), {
      id: 'document',
      header: 'Document',
      cell: (info) => mutedCell(info.getValue(), false),
    }),
    col.accessor((r) => r.record.data_status, {
      id: 'source',
      header: 'Source',
      cell: (info) => {
        const b = getProvenanceBadge(info.getValue());
        return (
          <span className={`inline-block whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[12px] font-medium ${b.className}`}>
            {b.label}
          </span>
        );
      },
    }),
  ];
}

function billionsText(millions: MaybeNumber): string {
  return isReported(millions) ? `PKR ${(millions / 1000).toFixed(1)}B` : NOT_REPORTED;
}

function facilityFacts(r: DebtGuaranteeRecord): readonly string[] {
  return [
    `Principal ${billionsText(r.principal_pkr_m)} as of ${r.as_of_date}`,
    `Guarantee limit: ${billionsText(r.guarantee_limit_pkr_m)}`,
    `Accrued markup: ${billionsText(r.accrued_markup_pkr_m)}`,
    `Currency: ${r.currency ?? NOT_REPORTED}`,
    `Rate: ${isReported(r.effective_rate_pct) ? `${r.effective_rate_pct.toFixed(2)}%` : NOT_REPORTED}${r.rate_type ? ` (${asText(r.rate_type)})` : ''}`,
    `FRDLA risk weight: ${isReported(r.frdla_risk_weight_pct) ? `${r.frdla_risk_weight_pct}%` : NOT_REPORTED}`,
    `Status: ${r.status ? asText(r.status) : NOT_REPORTED}`,
    ...(r.source_note ? [r.source_note] : []),
  ];
}

export function buildFacilityInspection(row: FacilityRow): InspectionRecord {
  const r = row.record;
  const principal = billionsText(r.principal_pkr_m);
  const source = formatSourceRef(r.source_doc_id, r.source_page);
  return {
    id: `facility-${r.facility_id}`,
    category: 'Facility',
    title: `${r.facility_id} — ${row.soeShortName}`,
    subtitle: `${asText(r.instrument_type)} · as of ${r.as_of_date}`,
    valueFormatted: principal,
    sourceDocId: source,
    dataStatus: isReported(r.principal_pkr_m) ? r.data_status : undefined,
    formulaOrNote: facilityFacts(r).join('\n'),
    statutoryTriggers: [
      ...(r.instrument_type === 'Sovereign_Guarantee'
        ? ['FRDLA 2005 Risk-Weighted Guarantee Cap (10% GDP)']
        : []),
      ...(r.is_in_arrears ? ['Arrears reported'] : []),
    ],
    formattedCitation: `[Facility ${r.facility_id} (${row.soeShortName}, ${asText(r.instrument_type)}): ${principal} as of ${r.as_of_date}; Source: ${source}]`,
    tone: r.is_in_arrears ? 'critical' : r.status === 'Rolled_Over' ? 'warning' : 'neutral',
  };
}

export function buildLedgerExport(rows: readonly FacilityRow[]) {
  const headers = [
    'Facility ID',
    'SOE',
    'Desk',
    'Instrument',
    'As Of',
    'Currency',
    'Principal (PKR B)',
    'Guarantee Limit (PKR B)',
    'Accrued Markup (PKR B)',
    'Risk Weight (%)',
    'Effective Rate (%)',
    'Maturity Year',
    'Status',
    'In Arrears',
    'Source Doc',
    'Source Page',
  ];
  const billions = (v: MaybeNumber) => (isReported(v) ? Number((v / 1000).toFixed(2)) : NOT_REPORTED);
  const orBlank = (v: string | number | null) => v ?? NOT_REPORTED;
  const data = rows.map(({ record: r, soeShortName, cfDesk }) => [
    r.facility_id,
    soeShortName,
    orBlank(cfDesk),
    r.instrument_type,
    r.as_of_date,
    orBlank(r.currency),
    billions(r.principal_pkr_m),
    billions(r.guarantee_limit_pkr_m),
    billions(r.accrued_markup_pkr_m),
    orBlank(r.frdla_risk_weight_pct),
    orBlank(r.effective_rate_pct),
    orBlank(r.maturity_year),
    orBlank(r.status),
    r.is_in_arrears === null ? NOT_REPORTED : r.is_in_arrears ? 'Yes' : 'No',
    r.source_doc_id,
    orBlank(r.source_page),
  ]);
  return { headers, rows: data };
}
