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

/** Deliberately artificial round numbers for an entity that does not exist. */
export const SAMPLE_UPLOAD_STATEMENT_CSV = [
  'soe_id,fiscal_year,period_type,revenue_pkr_m,operating_expenses_pkr_m,payroll_expense_pkr_m,ebitda_pkr_m,ebit_pkr_m,finance_cost_pkr_m,net_profit_pkr_m,total_assets_pkr_m,current_assets_pkr_m,cash_equiv_pkr_m,total_liabilities_pkr_m,current_liabilities_pkr_m,total_debt_pkr_m,total_equity_pkr_m,accumulated_profit_pkr_m,unfunded_pension_pkr_m,audit_opinion,source_note',
  'example-fictitious-co,2026,H1,1000,1200,,,-200,100,-300,5000,1000,,6000,2000,3000,-1000,-2000,,Unaudited,Fictitious example. Not a real entity.',
].join('\n');

const EXAMPLE_SOE_ID = 'example-fictitious-co';

const TABLE_SCHEMAS = {
  financials_annual: FinancialAnnualSchema,
  fiscal_flows: FiscalFlowSchema,
  debt_and_guarantees: DebtGuaranteeRecordSchema,
  governance_compliance: GovernanceComplianceSchema,
} as const;

/** Header columns per table. Only the fictitious entity and the upload status are pre-filled. */
const TEMPLATE_COLUMNS: Readonly<Record<OverlaySpreadsheetTable, readonly string[]>> = {
  financials_annual: [
    'soe_id', 'fiscal_year', 'period_type', 'revenue_pkr_m', 'cost_of_sales_pkr_m',
    'operating_expenses_pkr_m', 'payroll_expense_pkr_m', 'operating_profit_pkr_m',
    'other_expenses_pkr_m', 'other_income_pkr_m', 'ebitda_pkr_m', 'ebit_pkr_m',
    'finance_cost_pkr_m', 'profit_before_tax_pkr_m', 'tax_expense_pkr_m', 'net_profit_pkr_m',
    'total_assets_pkr_m', 'current_assets_pkr_m', 'cash_equiv_pkr_m', 'total_liabilities_pkr_m',
    'current_liabilities_pkr_m', 'total_debt_pkr_m', 'total_equity_pkr_m',
    'accumulated_profit_pkr_m', 'unfunded_pension_pkr_m', 'accrued_interest_pkr_m',
    'audit_opinion', 'data_status', 'source_doc_id', 'source_page', 'source_note',
  ],
  fiscal_flows: [
    'soe_id', 'fiscal_year', 'period_type', 'subsidies_pkr_m', 'grants_pkr_m',
    'equity_injection_pkr_m', 'govt_loans_pkr_m', 'guarantee_called_pkr_m',
    'dividends_paid_pkr_m', 'taxes_paid_pkr_m', 'other_tax_contribution_pkr_m',
    'markup_accrued_pkr_m', 'cdl_principal_repaid_pkr_m', 'cdl_markup_paid_pkr_m',
    'guarantee_fee_paid_pkr_m', 'net_fiscal_support_pkr_m', 'data_status', 'source_doc_id',
    'source_page',
  ],
  debt_and_guarantees: [
    'facility_id', 'soe_id', 'instrument_type', 'as_of_date', 'currency', 'principal_orig_ccy_m',
    'principal_pkr_m', 'guarantee_limit_pkr_m', 'accrued_markup_pkr_m', 'rate_type',
    'effective_rate_pct', 'issue_fy', 'maturity_year', 'frdla_risk_weight_pct', 'dmo_credit_band',
    'is_in_arrears', 'status', 'data_status', 'source_doc_id', 'source_page', 'source_note',
  ],
  governance_compliance: [
    'soe_id', 'fiscal_year', 'board_size', 'independent_directors', 'ex_officio_directors',
    'has_independent_majority', 'sci_published', 'business_plan_3yr_approved',
    'pso_agreement_signed', 'internal_audit_sec19_20_compliant', 'ifrs_oct2026_compliant',
    'cmu_governance_score', 'data_status', 'source_doc_id',
  ],
};

const PREFILLED_CELLS: Readonly<Record<string, string>> = {
  soe_id: EXAMPLE_SOE_ID,
  data_status: 'internal_overlay',
};

const BOOLEAN_FIELDS = new Set([
  'is_in_arrears',
  'has_independent_majority',
  'sci_published',
  'business_plan_3yr_approved',
  'internal_audit_sec19_20_compliant',
  'ifrs_oct2026_compliant',
]);

const NUMERIC_FIELDS = new Set([
  'fiscal_year',
  'revenue_pkr_m',
  'cost_of_sales_pkr_m',
  'operating_expenses_pkr_m',
  'payroll_expense_pkr_m',
  'operating_profit_pkr_m',
  'other_expenses_pkr_m',
  'other_income_pkr_m',
  'ebitda_pkr_m',
  'ebit_pkr_m',
  'finance_cost_pkr_m',
  'profit_before_tax_pkr_m',
  'tax_expense_pkr_m',
  'net_profit_pkr_m',
  'total_assets_pkr_m',
  'current_assets_pkr_m',
  'cash_equiv_pkr_m',
  'total_liabilities_pkr_m',
  'current_liabilities_pkr_m',
  'total_debt_pkr_m',
  'total_equity_pkr_m',
  'accumulated_profit_pkr_m',
  'unfunded_pension_pkr_m',
  'accrued_interest_pkr_m',
  'subsidies_pkr_m',
  'grants_pkr_m',
  'equity_injection_pkr_m',
  'govt_loans_pkr_m',
  'guarantee_called_pkr_m',
  'dividends_paid_pkr_m',
  'taxes_paid_pkr_m',
  'other_tax_contribution_pkr_m',
  'markup_accrued_pkr_m',
  'cdl_principal_repaid_pkr_m',
  'cdl_markup_paid_pkr_m',
  'guarantee_fee_paid_pkr_m',
  'net_fiscal_support_pkr_m',
  'principal_orig_ccy_m',
  'principal_pkr_m',
  'guarantee_limit_pkr_m',
  'accrued_markup_pkr_m',
  'effective_rate_pct',
  'issue_fy',
  'maturity_year',
  'frdla_risk_weight_pct',
  'board_size',
  'independent_directors',
  'ex_officio_directors',
  'cmu_governance_score',
  'source_page',
]);

/** Columns whose schema accepts null: a blank or missing cell means "not reported". */
function nullableFields(targetTable: OverlaySpreadsheetTable): ReadonlySet<string> {
  const shape = TABLE_SCHEMAS[targetTable].shape as Record<
    string,
    { safeParse: (value: unknown) => { success: boolean } }
  >;
  return new Set(Object.keys(shape).filter((key) => shape[key]?.safeParse(null).success));
}

function isBlank(value: unknown): boolean {
  return value === null || value === undefined || (typeof value === 'string' && value.trim() === '');
}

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

function coerceNumber(value: unknown): unknown {
  if (isBlank(value)) return undefined;
  if (typeof value === 'string') {
    const parsed = Number(value.trim().replace(/,/g, ''));
    return Number.isFinite(parsed) ? parsed : value;
  }
  return value;
}

/** Excel stores typed dates as serial numbers. */
function coerceDate(value: unknown): unknown {
  if (typeof value === 'number') return XLSX.SSF.format('yyyy-mm-dd', value);
  return typeof value === 'string' ? value.trim() : value;
}

function coerceCell(key: string, value: unknown): unknown {
  if (BOOLEAN_FIELDS.has(key)) return coerceBoolean(value);
  if (NUMERIC_FIELDS.has(key)) return coerceNumber(value);
  if (key === 'as_of_date') return coerceDate(value);
  return typeof value === 'string' ? value.trim() : value;
}

function normalizeRow(
  rawRow: Record<string, unknown>,
  filename: string,
  targetTable: OverlaySpreadsheetTable,
): Record<string, unknown> {
  const nullable = nullableFields(targetTable);
  const out: Record<string, unknown> = Object.fromEntries([...nullable].map((key) => [key, null]));

  for (const [rawKey, rawVal] of Object.entries(rawRow)) {
    const key = rawKey.trim();
    if (!key) continue;
    out[key] = nullable.has(key) && isBlank(rawVal) ? null : coerceCell(key, rawVal);
  }

  const hasSourceNote = targetTable === 'financials_annual' || targetTable === 'debt_and_guarantees';
  return {
    ...out,
    data_status: out['data_status'] || 'internal_overlay',
    source_doc_id: out['source_doc_id'] || filename,
    ...(hasSourceNote && out['source_note'] === undefined
      ? { source_note: `Uploaded via ${filename}` }
      : {}),
  };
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
    // raw: keep CSV cells as text so dates and blanks are not reinterpreted.
    workbook = XLSX.read(new Uint8Array(buffer), { type: 'array', raw: true });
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
 * Builds an Excel template workbook with canonical headers and 1 blank row for the fictitious entity.
 */
export function buildExcelTemplateWorkbook(targetTable: OverlaySpreadsheetTable): XLSX.WorkBook {
  const headers = [...TEMPLATE_COLUMNS[targetTable]];
  // Value cells stay blank so that a partly edited row cannot carry a placeholder as a finding.
  const row = Object.fromEntries(headers.map((h) => [h, PREFILLED_CELLS[h] ?? '']));
  const sheet = XLSX.utils.json_to_sheet([row], { header: headers });
  sheet['!cols'] = headers.map((h) => ({ wch: Math.max(h.length + 2, 16) }));

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, targetTable);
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

  const parsed = FinancialAnnualSchema.safeParse({
    ...normalized,
    soe_id: normalized['soe_id'] || fallbackSoeId,
  });
  if (!parsed.success) {
    const msg = parsed.error.issues
      .slice(0, 5)
      .map((issue) => `${issue.path.map(String).join('.') || '<row>'}: ${issue.message}`)
      .join('; ');
    return { financial: null, error: `Statement validation failed: ${msg}` };
  }

  return { financial: parsed.data, error: null };
}
