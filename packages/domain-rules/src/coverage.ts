/** What a yearly total covers, and why each company left out of it is missing. */
import type { MergedWorkbenchDataset } from './merge.js';
import type { FinancialAnnual, FiscalFlow, SoeMaster } from './schema.js';

/** The build starts the note of every withheld row with these words. */
const WITHHELD_PREFIX = 'Figures withheld';

export function isWithheld(row: { readonly source_note?: string | null } | null | undefined): boolean {
  return row?.source_note?.startsWith(WITHHELD_PREFIX) ?? false;
}

export function withheldNames(
  financials: readonly FinancialAnnual[],
  soes: readonly SoeMaster[],
  fiscalYear: number,
): readonly string[] {
  const ids = new Set(
    financials.filter((f) => f.fiscal_year === fiscalYear && isWithheld(f)).map((f) => f.soe_id),
  );
  return soes.filter((s) => ids.has(s.soe_id)).map((s) => s.short_name);
}

/** Flows that can be added up: a full year with a reported net figure. */
export function fullYearFlows(flows: readonly FiscalFlow[], fiscalYear: number): readonly FiscalFlow[] {
  return flows.filter(
    (f) => f.fiscal_year === fiscalYear && f.period_type === 'FY' && f.net_fiscal_support_pkr_m !== null,
  );
}

export interface CoverageGaps {
  readonly withheld: readonly string[];
  readonly partYear: readonly string[];
  readonly other: readonly string[];
}

/** Splits the companies not in `included` by the reason they are not. */
export function describeGaps(
  dataset: Pick<MergedWorkbenchDataset, 'financials_annual' | 'fiscal_flows'>,
  soes: readonly SoeMaster[],
  fiscalYear: number,
  included: ReadonlySet<string>,
): CoverageGaps {
  const missing = soes.filter((s) => !included.has(s.soe_id));
  const withheld = new Set(withheldNames(dataset.financials_annual, soes, fiscalYear));
  const partYear = new Set(
    [...dataset.financials_annual, ...dataset.fiscal_flows]
      .filter((r) => r.fiscal_year === fiscalYear && r.period_type !== 'FY')
      .map((r) => r.soe_id),
  );
  const names = (keep: (soe: SoeMaster) => boolean) => missing.filter(keep).map((s) => s.short_name);
  return {
    withheld: names((s) => withheld.has(s.short_name)),
    partYear: names((s) => !withheld.has(s.short_name) && partYear.has(s.soe_id)),
    other: names((s) => !withheld.has(s.short_name) && !partYear.has(s.soe_id)),
  };
}

export function gapSentence(gaps: CoverageGaps): string | null {
  const parts = [
    gaps.partYear.length ? `part-year figures only, left out: ${gaps.partYear.join(', ')}` : null,
    gaps.withheld.length ? `figures withheld: ${gaps.withheld.join(', ')}` : null,
    gaps.other.length ? `no figure reported: ${gaps.other.join(', ')}` : null,
  ].filter((part): part is string => part !== null);
  return parts.length ? `Not in this total (${parts.join('; ')}).` : null;
}
