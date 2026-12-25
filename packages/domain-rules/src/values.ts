/**
 * Null-safe helpers. A value the source does not report is never read as zero.
 * `undefined` is treated like `null` (older vault records may lack newer keys).
 */

export type MaybeNumber = number | null | undefined;

export function isReported(value: MaybeNumber): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function roundTo(value: number, decimals = 4): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

export interface ReportedSum {
  /** Sum of the reported values; null when none is reported. */
  readonly total: number | null;
  readonly reported: number;
  readonly of: number;
}

export function sumReported(values: readonly MaybeNumber[]): ReportedSum {
  const known = values.filter(isReported);
  return {
    total: known.length > 0 ? known.reduce((acc, v) => acc + v, 0) : null,
    reported: known.length,
    of: values.length,
  };
}

export function periodLabel(fiscalYear: number, periodType: string): string {
  return periodType === 'FY' ? `FY${fiscalYear}` : `FY${fiscalYear} (${periodType}, part-year)`;
}

export function formatSourceRef(docId: string | null | undefined, page: MaybeNumber): string {
  if (!docId) return 'No source document';
  return isReported(page) ? `${docId} p.${page}` : docId;
}

/** What the source says about the audit: the opinion, or that the accounts are audited, or nothing. */
export function auditLabel(statement: {
  readonly audit_opinion: string | null;
  readonly audit_status?: string | null | undefined;
}): string | null {
  if (statement.audit_opinion) return statement.audit_opinion;
  return statement.audit_status ? `${statement.audit_status}, opinion not stated` : null;
}
