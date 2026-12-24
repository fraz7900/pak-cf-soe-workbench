import { sumReported, type FiscalFlow, type ReportedSum } from '@cf-workbench/domain-rules';
import type { WaterfallBucketKey } from '../../types/workbench';

export const WATERFALL_BUCKET_LABELS: Readonly<Record<WaterfallBucketKey, string>> = {
  subsidies: 'Subsidies',
  grants: 'Grants',
  equity: 'Equity Injections',
  govt_loans: 'Government Loans',
  inflows: 'Less: Taxes, Dividends & Markup',
  net_support: 'Net Fiscal Support',
};

type FlowValue = (flow: FiscalFlow) => readonly (number | null)[];

export const BUCKET_VALUES: Readonly<Record<WaterfallBucketKey, FlowValue>> = {
  subsidies: (f) => [f.subsidies_pkr_m],
  grants: (f) => [f.grants_pkr_m],
  equity: (f) => [f.equity_injection_pkr_m],
  govt_loans: (f) => [f.govt_loans_pkr_m],
  inflows: (f) => [
    f.taxes_paid_pkr_m,
    f.other_tax_contribution_pkr_m,
    f.dividends_paid_pkr_m,
    f.markup_accrued_pkr_m,
  ],
  net_support: (f) => [f.net_fiscal_support_pkr_m],
};

/** Sums the reported values only; `reported` / `of` expose the coverage. */
export function sumBucket(flows: readonly FiscalFlow[], bucket: WaterfallBucketKey): ReportedSum {
  return sumReported(flows.flatMap(BUCKET_VALUES[bucket]));
}

export function flowContributes(flow: FiscalFlow | null, bucket: WaterfallBucketKey): boolean {
  if (!flow) return false;
  const { total } = sumBucket([flow], bucket);
  return total !== null && total !== 0;
}
