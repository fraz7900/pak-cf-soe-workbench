import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildExcelTemplateWorkbook,
  parseSpreadsheetOverlay,
  parseUploadedStatementCsv,
} from '../docParsers';

/** Test input only: round numbers for an entity that does not exist. */
const SAMPLE_UPLOAD_STATEMENT_CSV = [
  'soe_id,fiscal_year,period_type,revenue_pkr_m,operating_expenses_pkr_m,payroll_expense_pkr_m,ebitda_pkr_m,ebit_pkr_m,finance_cost_pkr_m,net_profit_pkr_m,total_assets_pkr_m,current_assets_pkr_m,cash_equiv_pkr_m,total_liabilities_pkr_m,current_liabilities_pkr_m,total_debt_pkr_m,total_equity_pkr_m,accumulated_profit_pkr_m,unfunded_pension_pkr_m,audit_opinion,source_note',
  'example-fictitious-co,2026,H1,1000,1200,,,-200,100,-300,5000,1000,,6000,2000,3000,-1000,-2000,,Unaudited,Fictitious example. Not a real entity.',
].join('\n');

function workbookToArrayBuffer(wb: XLSX.WorkBook): ArrayBuffer {
  const bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array | ArrayBuffer;
  if (bytes instanceof ArrayBuffer) return bytes;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

describe('docParsers', () => {
  const tables = [
    'financials_annual',
    'fiscal_flows',
    'debt_and_guarantees',
    'governance_compliance',
  ] as const;

  it.each(tables)('leaves every value cell of the %s template blank', (table) => {
    const wb = buildExcelTemplateWorkbook(table);
    const [row] = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[table]!, {
      defval: '',
    });
    const filled = Object.entries(row ?? {}).filter(([, value]) => value !== '');

    expect(wb.SheetNames).toEqual([table]);
    expect(Object.fromEntries(filled)).toEqual({
      soe_id: 'example-fictitious-co',
      ...('data_status' in (row ?? {}) ? { data_status: 'internal_overlay' } : {}),
    });
    const parsed = parseSpreadsheetOverlay(workbookToArrayBuffer(wb), `${table}.xlsx`, table);
    expect(parsed.validRows).toHaveLength(0);
  });

  it('reads only what was typed into a partly filled flow template', () => {
    const wb = buildExcelTemplateWorkbook('fiscal_flows');
    const [row] = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets['fiscal_flows']!, {
      defval: '',
    });
    const filled = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(
      filled,
      XLSX.utils.json_to_sheet([{ ...row, fiscal_year: 2026, period_type: '6M', grants_pkr_m: 5 }]),
      'fiscal_flows',
    );

    const parsed = parseSpreadsheetOverlay(workbookToArrayBuffer(filled), 'f.xlsx', 'fiscal_flows');

    expect(parsed.errors).toEqual([]);
    expect(parsed.validRows[0]).toMatchObject({
      period_type: '6M',
      grants_pkr_m: 5,
      subsidies_pkr_m: null,
      net_fiscal_support_pkr_m: null,
    });
  });

  it('coerces booleans/numbers and defaults data_status & source_doc_id for CSV overlays', () => {
    const csv = [
      'soe_id,fiscal_year,board_size,independent_directors,ex_officio_directors,has_independent_majority,sci_published,business_plan_3yr_approved,pso_agreement_signed,internal_audit_sec19_20_compliant,ifrs_oct2026_compliant,cmu_governance_score',
      'pesco,2026,9,5,2,yes,TRUE,1,No,false,0,61.5',
    ].join('\n');

    const wb = XLSX.read(csv, { type: 'string' });
    const buf = workbookToArrayBuffer(wb);
    const parsed = parseSpreadsheetOverlay(buf, 'gov_upload.csv', 'governance_compliance');

    expect(parsed.errors).toEqual([]);
    expect(parsed.validRows).toHaveLength(1);
    expect(parsed.validRows[0]).toMatchObject({
      soe_id: 'pesco',
      fiscal_year: 2026,
      has_independent_majority: true,
      sci_published: true,
      business_plan_3yr_approved: true,
      internal_audit_sec19_20_compliant: false,
      ifrs_oct2026_compliant: false,
      cmu_governance_score: 61.5,
      data_status: 'internal_overlay',
      source_doc_id: 'gov_upload.csv',
    });
  });

  it('reports row-level errors for invalid rows while retaining valid ones', () => {
    const csv = [
      'soe_id,fiscal_year,board_size,independent_directors,ex_officio_directors,has_independent_majority,sci_published,business_plan_3yr_approved,pso_agreement_signed,internal_audit_sec19_20_compliant,ifrs_oct2026_compliant,cmu_governance_score',
      'pesco,2026,9,5,2,true,true,true,Yes,true,false,72',
      'BAD_ID!,2026,9,5,2,true,true,true,Maybe,true,false,150',
    ].join('\n');

    const wb = XLSX.read(csv, { type: 'string' });
    const buf = workbookToArrayBuffer(wb);
    const parsed = parseSpreadsheetOverlay(buf, 'mixed.csv', 'governance_compliance');

    expect(parsed.validRows).toHaveLength(1);
    expect(parsed.errors).toHaveLength(1);
    expect(parsed.errors[0]?.rowNumber).toBe(3);
  });

  it('parses SAMPLE_UPLOAD_STATEMENT_CSV into a valid FinancialAnnual record', () => {
    const { financial, error } = parseUploadedStatementCsv(SAMPLE_UPLOAD_STATEMENT_CSV, 'fallback');
    expect(error).toBeNull();
    expect(financial).not.toBeNull();
    expect(financial?.soe_id).toBe('example-fictitious-co');
    expect(financial?.fiscal_year).toBe(2026);
    expect(financial?.period_type).toBe('H1');
    expect(financial?.audit_opinion).toBe('Unaudited');
    expect(financial?.data_status).toBe('internal_overlay');
    expect(financial?.payroll_expense_pkr_m).toBeNull();
    expect(financial?.cash_equiv_pkr_m).toBeNull();
  });

  it('reads blank and missing cells as null, never as zero or false', () => {
    const csv = [
      'facility_id,soe_id,instrument_type,as_of_date,currency,principal_pkr_m,is_in_arrears,status,guarantee_limit_pkr_m',
      'F-1,example-fictitious-co,CDL,2025-06-30,,100,,,',
    ].join('\n');
    const bytes = new TextEncoder().encode(csv);

    const parsed = parseSpreadsheetOverlay(bytes.slice().buffer, 'debt.csv', 'debt_and_guarantees');

    expect(parsed.errors).toEqual([]);
    expect(parsed.validRows[0]).toMatchObject({
      as_of_date: '2025-06-30',
      currency: null,
      is_in_arrears: null,
      status: null,
      guarantee_limit_pkr_m: null,
      accrued_markup_pkr_m: null,
      frdla_risk_weight_pct: null,
      source_page: null,
    });
  });
  it('reads a blank governance answer as unknown, never as false', () => {
    const csv = [
      'soe_id,fiscal_year,board_size,independent_directors,ex_officio_directors,has_independent_majority,sci_published,business_plan_3yr_approved,pso_agreement_signed,internal_audit_sec19_20_compliant,ifrs_oct2026_compliant,cmu_governance_score',
      'example-fictitious-co,2026,9,5,2,,true,true,Yes,true,false,',
    ].join('\n');
    const bytes = new TextEncoder().encode(csv);

    const parsed = parseSpreadsheetOverlay(bytes.slice().buffer, 'gov.csv', 'governance_compliance');

    expect(parsed.errors).toEqual([]);
    expect(parsed.validRows[0]).toMatchObject({
      has_independent_majority: null,
      cmu_governance_score: null,
    });
  });
});
