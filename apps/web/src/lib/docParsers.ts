import mammoth from 'mammoth';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import * as XLSX from 'xlsx';
import {
  DebtGuaranteeRecordSchema,
  FinancialAnnualSchema,
  FiscalFlowSchema,
  GovernanceComplianceSchema,
  type DebtGuaranteeRecord,
  type FinancialAnnual,
  type FiscalFlow,
  type GovernanceCompliance,
} from '@cf-workbench/domain-rules';

// Bundle PDF.js worker same-origin for offline PWA (`connect-src 'self'`).
// Guarded so Node/Vitest environments without a browser worker context remain safe.
if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl.length > 0 && pdfjsLib.GlobalWorkerOptions) {
  pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
}

const SCANNED_CHARS_PER_PAGE_THRESHOLD = 50;

export type OverlaySpreadsheetTable =
  | 'financials_annual'
  | 'fiscal_flows'
  | 'debt_and_guarantees'
  | 'governance_compliance';

export interface SpreadsheetRowMap {
  readonly financials_annual: FinancialAnnual;
  readonly fiscal_flows: FiscalFlow;
  readonly debt_and_guarantees: DebtGuaranteeRecord;
  readonly governance_compliance: GovernanceCompliance;
}

export interface ExtractedDocumentText {
  readonly text: string;
  readonly pageCount: number;
  readonly isLikelyScanned: boolean;
  readonly warning: string | null;
}

export interface SpreadsheetParseError {
  readonly rowNumber: number;
  readonly message: string;
}

export interface SpreadsheetParseResult<T> {
  readonly validRows: readonly T[];
  readonly errors: readonly SpreadsheetParseError[];
}

export const SAMPLE_UPLOAD_STATEMENT_CSV = [
  'soe_id,fiscal_year,period_type,revenue_pkr_m,operating_expenses_pkr_m,payroll_expense_pkr_m,ebitda_pkr_m,ebit_pkr_m,finance_cost_pkr_m,net_profit_pkr_m,total_assets_pkr_m,current_assets_pkr_m,cash_equiv_pkr_m,total_liabilities_pkr_m,current_liabilities_pkr_m,total_debt_pkr_m,total_equity_pkr_m,accumulated_losses_pkr_m,unfunded_pension_pkr_m,audit_opinion,source_note',
  'pesco,2026,H1,168400,204850,19200,-24900,-36450,14800,-51250,412600,148900,8200,598400,342100,265400,-185800,-241200,28900,Unaudited,FY2026 H1 management accounts (DISCO unaudited sample)',
].join('\n');

const TABLE_SCHEMAS = {
  financials_annual: FinancialAnnualSchema,
  fiscal_flows: FiscalFlowSchema,
  debt_and_guarantees: DebtGuaranteeRecordSchema,
  governance_compliance: GovernanceComplianceSchema,
} as const;

const TEMPLATE_SPECS: Record<
  OverlaySpreadsheetTable,
  { readonly sheetName: string; readonly exampleRow: Record<string, string | number | boolean> }
> = {
  financials_annual: {
    sheetName: 'financials_annual',
    exampleRow: {
      soe_id: 'pesco',
      fiscal_year: 2026,
      period_type: 'FY',
      revenue_pkr_m: 342000,
      operating_expenses_pkr_m: 398000,
      payroll_expense_pkr_m: 38500,
      ebitda_pkr_m: -34000,
      ebit_pkr_m: -56000,
      finance_cost_pkr_m: 26500,
      net_profit_pkr_m: -82500,
      total_assets_pkr_m: 425000,
      current_assets_pkr_m: 155000,
      cash_equiv_pkr_m: 9100,
      total_liabilities_pkr_m: 620000,
      current_liabilities_pkr_m: 358000,
      total_debt_pkr_m: 274000,
      total_equity_pkr_m: -195000,
      accumulated_losses_pkr_m: -268000,
      unfunded_pension_pkr_m: 31000,
      audit_opinion: 'Unaudited',
      data_status: 'internal_overlay',
      source_doc_id: 'internal_upload_fy26.xlsx',
      source_note: 'Replace with verified entity figures (all monetary values in PKR millions).',
    },
  },
  fiscal_flows: {
    sheetName: 'fiscal_flows',
    exampleRow: {
      soe_id: 'pesco',
      fiscal_year: 2026,
      subsidy_tds_pkr_m: 48000,
      subsidy_commodity_pkr_m: 0,
      subsidy_other_pkr_m: 2500,
      grants_pkr_m: 1200,
      equity_injection_pkr_m: 0,
      cdl_disbursed_pkr_m: 15000,
      guarantee_called_pkr_m: 0,
      dividends_paid_pkr_m: 0,
      taxes_paid_pkr_m: 8400,
      cdl_principal_repaid_pkr_m: 2100,
      cdl_markup_paid_pkr_m: 3800,
      guarantee_fee_paid_pkr_m: 450,
      net_fiscal_support_pkr_m: 51950,
      data_status: 'internal_overlay',
      source_doc_id: 'internal_fiscal_flows_fy26.xlsx',
    },
  },
  debt_and_guarantees: {
    sheetName: 'debt_and_guarantees',
    exampleRow: {
      facility_id: 'PESCO-SG-2026-01',
      soe_id: 'pesco',
      instrument_type: 'Sovereign_Guarantee',
      currency: 'PKR',
      principal_orig_ccy_m: 25000,
      principal_pkr_m: 25000,
      accrued_markup_pkr_m: 1850,
      rate_type: 'KIBOR_Spread',
      effective_rate_pct: 14.5,
      issue_fy: 2026,
      maturity_year: 2031,
      frdla_risk_weight_pct: 100,
      dmo_credit_band: 'High',
      is_in_arrears: false,
      status: 'Active',
      data_status: 'internal_overlay',
      source_doc_id: 'internal_dmo_register_fy26.xlsx',
    },
  },
  governance_compliance: {
    sheetName: 'governance_compliance',
    exampleRow: {
      soe_id: 'pesco',
      fiscal_year: 2026,
      board_size: 9,
      independent_directors: 5,
      ex_officio_directors: 2,
      has_independent_majority: true,
      sci_published: true,
      business_plan_3yr_approved: true,
      pso_agreement_signed: 'No',
      internal_audit_sec19_20_compliant: false,
      ifrs_oct2026_compliant: false,
      cmu_governance_score: 54,
      data_status: 'internal_overlay',
      source_doc_id: 'internal_cmu_gov_fy26.xlsx',
    },
  },
};

const BOOLEAN_FIELDS = new Set([
  'is_in_arrears',
  'has_independent_majority',
  'sci_published',
  'business_plan_3yr_approved',
  'internal_audit_sec19_20_compliant',
  'ifrs_oct2026_compliant',
]);

const NULLABLE_NUMERIC_FIELDS = new Set(['payroll_expense_pkr_m']);

const NUMERIC_FIELDS = new Set([
  'fiscal_year',
  'revenue_pkr_m',
  'operating_expenses_pkr_m',
  'payroll_expense_pkr_m',
  'ebitda_pkr_m',
  'ebit_pkr_m',
  'finance_cost_pkr_m',
  'net_profit_pkr_m',
  'total_assets_pkr_m',
  'current_assets_pkr_m',
  'cash_equiv_pkr_m',
  'total_liabilities_pkr_m',
  'current_liabilities_pkr_m',
  'total_debt_pkr_m',
  'total_equity_pkr_m',
  'accumulated_losses_pkr_m',
  'unfunded_pension_pkr_m',
  'subsidy_tds_pkr_m',
  'subsidy_commodity_pkr_m',
  'subsidy_other_pkr_m',
  'grants_pkr_m',
  'equity_injection_pkr_m',
  'cdl_disbursed_pkr_m',
  'guarantee_called_pkr_m',
  'dividends_paid_pkr_m',
  'taxes_paid_pkr_m',
  'cdl_principal_repaid_pkr_m',
  'cdl_markup_paid_pkr_m',
  'guarantee_fee_paid_pkr_m',
  'net_fiscal_support_pkr_m',
  'principal_orig_ccy_m',
  'principal_pkr_m',
  'accrued_markup_pkr_m',
  'effective_rate_pct',
  'issue_fy',
  'maturity_year',
  'frdla_risk_weight_pct',
  'board_size',
  'independent_directors',
  'ex_officio_directors',
  'cmu_governance_score',
]);

function coerceBoolean(value: unknown): unknown {
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') {
    if (value === 1) return true;
    if (value === 0) return false;
    return value;
  }
  if (typeof value === 'string') {
    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === 'yes' || normalized === 'y' || normalized === '1') {
      return true;
    }
    if (normalized === 'false' || normalized === 'no' || normalized === 'n' || normalized === '0') {
      return false;
    }
  }
  return value;
}

function coerceNumber(value: unknown, nullable: boolean): unknown {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
    return nullable ? null : undefined;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : value;
  }
  if (typeof value === 'string') {
    const cleaned = value.trim().replace(/,/g, '');
    const parsed = Number(cleaned);
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

function normalizeRow(
  rawRow: Record<string, unknown>,
  filename: string,
  targetTable: OverlaySpreadsheetTable,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  for (const [rawKey, rawVal] of Object.entries(rawRow)) {
    const key = rawKey.trim();
    if (!key) continue;

    if (BOOLEAN_FIELDS.has(key)) {
      out[key] = coerceBoolean(rawVal);
    } else if (NUMERIC_FIELDS.has(key)) {
      out[key] = coerceNumber(rawVal, NULLABLE_NUMERIC_FIELDS.has(key));
    } else if (typeof rawVal === 'string') {
      out[key] = rawVal.trim();
    } else {
      out[key] = rawVal;
    }
  }

  if (!out['data_status']) {
    out['data_status'] = 'internal_overlay';
  }
  if (!out['source_doc_id']) {
    out['source_doc_id'] = filename;
  }
  if (targetTable === 'financials_annual' && out['source_note'] === undefined) {
    out['source_note'] = `Uploaded via ${filename}`;
  }

  return out;
}

function isRowEmpty(row: Record<string, unknown>): boolean {
  return Object.values(row).every(
    (v) => v === null || v === undefined || (typeof v === 'string' && v.trim() === ''),
  );
}

/**
 * Extracts text from `.pdf`, `.docx`, `.txt`, or `.md` files entirely in the browser.
 * Flags PDFs with fewer than 50 characters per page as likely scanned.
 */
export async function extractDocumentText(file: File): Promise<ExtractedDocumentText> {
  const lowerName = file.name.toLowerCase();

  if (lowerName.endsWith('.pdf')) {
    const buffer = await file.arrayBuffer();
    const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
    const pdf = await loadingTask.promise;
    const pageTexts: string[] = [];

    for (let pageNum = 1; pageNum <= pdf.numPages; pageNum += 1) {
      const page = await pdf.getPage(pageNum);
      const content = await page.getTextContent();
      const lines = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean)
        .join(' ');
      pageTexts.push(lines);
    }

    const combined = pageTexts.join('\n\n');
    const pageCount = pdf.numPages;
    const avgChars = combined.trim().length / Math.max(pageCount, 1);
    const isLikelyScanned = avgChars < SCANNED_CHARS_PER_PAGE_THRESHOLD;

    return {
      text: combined,
      pageCount,
      isLikelyScanned,
      warning: isLikelyScanned
        ? `This PDF appears to be scanned or image-based (${Math.round(avgChars)} chars/page). Please paste OCR text or enter key clauses manually.`
        : null,
    };
  }

  if (lowerName.endsWith('.docx')) {
    const buffer = await file.arrayBuffer();
    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
    const text = result.value ?? '';
    return {
      text,
      pageCount: 1,
      isLikelyScanned: false,
      warning:
        result.messages.length > 0
          ? `Extracted with ${result.messages.length} formatting notice(s).`
          : null,
    };
  }

  if (lowerName.endsWith('.txt') || lowerName.endsWith('.md')) {
    const text = await file.text();
    return {
      text,
      pageCount: 1,
      isLikelyScanned: false,
      warning: null,
    };
  }

  throw new Error(
    `Unsupported document format "${file.name}". Please upload a .pdf, .docx, .txt, or .md file.`,
  );
}

/**
 * Parses an `.xlsx` or `.csv` ArrayBuffer into Zod-validated overlay records.
 * Coerces booleans and numbers cleanly and defaults `data_status` / `source_doc_id`.
 */
export function parseSpreadsheetOverlay<T extends OverlaySpreadsheetTable>(
  buffer: ArrayBuffer,
  filename: string,
  targetTable: T,
): SpreadsheetParseResult<SpreadsheetRowMap[T]> {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(new Uint8Array(buffer), { type: 'array' });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return {
      validRows: [],
      errors: [{ rowNumber: 0, message: `Unable to read workbook "${filename}": ${detail}` }],
    };
  }

  const firstSheetName = workbook.SheetNames[0];
  if (!firstSheetName) {
    return {
      validRows: [],
      errors: [{ rowNumber: 0, message: `Workbook "${filename}" contains no sheets.` }],
    };
  }

  const sheet = workbook.Sheets[firstSheetName];
  if (!sheet) {
    return {
      validRows: [],
      errors: [{ rowNumber: 0, message: `Sheet "${firstSheetName}" could not be loaded.` }],
    };
  }

  const rawRows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: true,
  });

  const schema = TABLE_SCHEMAS[targetTable];
  const validRows: SpreadsheetRowMap[T][] = [];
  const errors: SpreadsheetParseError[] = [];

  rawRows.forEach((rawRow, idx) => {
    const rowNumber = idx + 2; // Row 1 is the header row.
    if (isRowEmpty(rawRow)) return;

    const normalized = normalizeRow(rawRow, filename, targetTable);
    const parsed = schema.safeParse(normalized);
    if (parsed.success) {
      validRows.push(parsed.data as SpreadsheetRowMap[T]);
    } else {
      const msg = parsed.error.issues
        .slice(0, 4)
        .map((issue) => `${issue.path.map(String).join('.') || '<row>'}: ${issue.message}`)
        .join('; ');
      errors.push({ rowNumber, message: msg });
    }
  });

  return { validRows, errors };
}

/**
 * Builds an Excel template workbook with canonical headers and 1 annotated example row.
 */
export function buildExcelTemplateWorkbook(targetTable: OverlaySpreadsheetTable): XLSX.WorkBook {
  const spec = TEMPLATE_SPECS[targetTable];
  const headers = Object.keys(spec.exampleRow);
  const sheet = XLSX.utils.json_to_sheet([spec.exampleRow], { header: headers });
  sheet['!cols'] = headers.map((h) => ({ wch: Math.max(h.length + 2, 16) }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, spec.sheetName);
  return workbook;
}

/**
 * Generates and downloads an Excel template `.xlsx` file in the browser.
 */
export function downloadExcelTemplate(targetTable: OverlaySpreadsheetTable): void {
  const workbook = buildExcelTemplateWorkbook(targetTable);
  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer;
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `cf-workbench-template-${targetTable}.xlsx`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

/**
 * Parses a single uploaded financial statement CSV string into a validated `FinancialAnnual` record.
 */
export function parseUploadedStatementCsv(
  text: string,
  fallbackSoeId: string,
): { financial: FinancialAnnual | null; error: string | null } {
  const trimmed = text.trim();
  if (!trimmed) {
    return { financial: null, error: 'CSV input is empty.' };
  }

  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(trimmed, { type: 'string' });
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    return { financial: null, error: `Could not parse CSV: ${detail}` };
  }

  const sheetName = workbook.SheetNames[0];
  const sheet = sheetName ? workbook.Sheets[sheetName] : undefined;
  if (!sheet) {
    return { financial: null, error: 'No tabular data found in CSV.' };
  }

  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, {
    defval: '',
    raw: false,
  });
  const firstRow = rows.find((r) => !isRowEmpty(r));
  if (!firstRow) {
    return { financial: null, error: 'CSV contains headers but no data rows.' };
  }

  const normalized = normalizeRow(firstRow, 'statement_upload.csv', 'financials_annual');
  if (!normalized['soe_id']) {
    normalized['soe_id'] = fallbackSoeId;
  }

  const parsed = FinancialAnnualSchema.safeParse(normalized);
  if (!parsed.success) {
    const msg = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.map(String).join('.') || '<row>'}: ${issue.message}`)
      .join('; ');
    return { financial: null, error: `Statement validation failed: ${msg}` };
  }

  return { financial: parsed.data, error: null };
}
