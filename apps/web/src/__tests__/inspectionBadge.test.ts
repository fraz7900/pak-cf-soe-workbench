import type { DebtGuaranteeRecord, FiscalFlow } from '@cf-workbench/domain-rules';
import { describe, expect, it } from 'vitest';
import { NOT_REPORTED } from '../components/Formatters';
import { buildFacilityInspection } from '../modules/fiscal-risk/facilityLedger';
import type { PortfolioGridRow } from '../modules/portfolio/PortfolioDataGrid';
import { buildMetricInspection } from '../modules/portfolio/portfolioInspect';
import { unregisteredEntity } from '../modules/statement-eval/statementDraft';

const flow = {
  soe_id: 'example-co',
  fiscal_year: 2025,
  period_type: 'FY',
  subsidies_pkr_m: 100,
  guarantee_called_pkr_m: null,
  net_fiscal_support_pkr_m: 100,
  data_status: 'verified_public',
  source_doc_id: 'DOC',
  source_page: 1,
} as unknown as FiscalFlow;

function row(overrides: Partial<PortfolioGridRow>): PortfolioGridRow {
  return {
    soe: { ...unregisteredEntity('example-co'), sector: 'Power' },
    fin: null,
    prevFin: null,
    flow,
    prevFlow: null,
    gov: null,
    revenueM: null,
    netProfitM: null,
    netFiscalSupportM: 100,
    totalDebtM: null,
    trajectory: [],
    provenance: 'public',
    dataStatus: 'verified_public',
    partYear: null,
    ...overrides,
  };
}

describe('a figure that is not reported is never badged as verified', () => {
  it('leaves the status off a breakdown line with no figure, and keeps it on a line with one', () => {
    const record = buildMetricInspection(row({}), 'fiscal_support', 2025);
    const byLabel = new Map(record.components?.map((c) => [c.label, c]));

    expect(byLabel.get('Called Guarantees')?.valueFormatted).toBe(NOT_REPORTED);
    expect(byLabel.get('Called Guarantees')?.dataStatus).toBeUndefined();
    expect(byLabel.get('Subsidies')?.dataStatus).toBe('verified_public');
    expect(record.dataStatus).toBe('verified_public');
  });

  it('leaves the status off the panel when the headline figure is not reported', () => {
    const record = buildMetricInspection(row({ netFiscalSupportM: null }), 'fiscal_support', 2025);

    expect(record.valueFormatted).toBe(NOT_REPORTED);
    expect(record.dataStatus).toBeUndefined();
  });

  it('does the same for a loan record with no principal', () => {
    const facility = {
      facility_id: 'F-1',
      instrument_type: 'CDL',
      as_of_date: '2025-06-30',
      principal_pkr_m: null,
      data_status: 'verified_public',
      source_doc_id: 'DOC',
      source_page: 1,
    } as unknown as DebtGuaranteeRecord;

    const record = buildFacilityInspection({ record: facility, soeShortName: 'EX' } as never);

    expect(record.valueFormatted).toBe(NOT_REPORTED);
    expect(record.dataStatus).toBeUndefined();
  });
});
