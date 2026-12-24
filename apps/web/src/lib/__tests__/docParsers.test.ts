import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import {
  buildExcelTemplateWorkbook,
  parseSpreadsheetOverlay,
  parseUploadedStatementCsv,
  SAMPLE_UPLOAD_STATEMENT_CSV,
} from '../docParsers';

function workbookToArrayBuffer(wb: XLSX.WorkBook): ArrayBuffer {
  const bytes = XLSX.write(wb, { bookType: 'xlsx', type: 'array' }) as Uint8Array | ArrayBuffer;
  if (bytes instanceof ArrayBuffer) return bytes;
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return copy.buffer;
}

describe('docParsers', () => {
  it('builds a valid Excel template workbook for each overlay table', () => {
    const tables = [
      'financials_annual',
      'fiscal_flows',
      'debt_and_guarantees',
      'governance_compliance',
    ] as const;

    for (const table of tables) {
      const wb = buildExcelTemplateWorkbook(table);
      expect(wb.SheetNames).toEqual([table]);
      const buf = workbookToArrayBuffer(wb);
      const parsed = parseSpreadsheetOverlay(buf, `${table}.xlsx`, table);
      expect(parsed.errors).toEqual([]);
      expect(parsed.validRows).toHaveLength(1);
    }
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
    expect(financial?.soe_id).toBe('pesco');
    expect(financial?.fiscal_year).toBe(2026);
    expect(financial?.period_type).toBe('H1');
    expect(financial?.audit_opinion).toBe('Unaudited');
    expect(financial?.data_status).toBe('internal_overlay');
  });
});
