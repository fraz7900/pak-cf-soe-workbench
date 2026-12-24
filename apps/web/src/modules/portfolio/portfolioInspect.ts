/** Builds inspector records for portfolio metrics. Unreported values stay unreported. */
import { isReported, periodLabel, type FinancialAnnual, type FiscalFlow, type MaybeNumber } from '@cf-workbench/domain-rules';
import { formatPkrBLabeled, formatSourceRef, formatYoyPct } from '../../components/Formatters';
import type { InspectionComponentLine, InspectionRecord } from '../../types/workbench';
import type { PortfolioGridRow } from './PortfolioDataGrid';

export type PortfolioMetric = 'revenue' | 'net_profit' | 'fiscal_support' | 'debt';

type LineSpec = readonly [label: string, value: MaybeNumber];

const NO_STATEMENT = 'No full-year statement on record';
const NO_FLOW = 'No fiscal flow record';

export function entitySubtitle(row: PortfolioGridRow): string {
  return row.soe.cf_desk ? `${row.soe.name} (${row.soe.cf_desk})` : `${row.soe.name} · ${row.soe.sector}`;
}

function statusFor(row: PortfolioGridRow, record: FinancialAnnual | FiscalFlow | null) {
  return row.provenance === 'internal_overlay' ? ('internal_overlay' as const) : record?.data_status;
}

function toComponents(
  lines: readonly LineSpec[],
  sourceDocId: string,
  dataStatus: InspectionComponentLine['dataStatus'] | undefined,
): readonly InspectionComponentLine[] | undefined {
  if (!dataStatus) return undefined;
  return lines.map(([label, value]) => ({
    label,
    valueFormatted: formatPkrBLabeled(value),
    sourceDocId,
    dataStatus: isReported(value) ? dataStatus : undefined,
  }));
}

function missingNote(lines: readonly LineSpec[]): string | null {
  const missing = lines.filter(([, value]) => !isReported(value)).map(([label]) => label);
  return missing.length > 0
    ? `Not reported in the source document: ${missing.join(', ')}. No value has been estimated.`
    : null;
}

interface MetricSpec {
  readonly idPart: string;
  readonly label: string;
  readonly record: FinancialAnnual | FiscalFlow | null;
  readonly value: MaybeNumber;
  readonly prior: MaybeNumber;
  readonly lines: readonly LineSpec[];
  readonly formulaOrNote: string;
  readonly tone: InspectionRecord['tone'];
  readonly statutoryTriggers?: readonly string[];
  readonly absentNote: string;
}

function buildRecord(row: PortfolioGridRow, year: number, spec: MetricSpec): InspectionRecord {
  const value = formatPkrBLabeled(spec.value);
  const source = formatSourceRef(spec.record?.source_doc_id, spec.record?.source_page);
  const status = statusFor(row, spec.record);
  const tag = periodLabel(year, spec.record?.period_type ?? 'FY');
  return {
    id: `${row.soe.soe_id}-${spec.idPart}-${year}`,
    category: 'SOE Metric',
    title: `${row.soe.short_name} — ${spec.label} (${tag})`,
    subtitle: entitySubtitle(row),
    valueFormatted: value,
    sourceDocId: source,
    dataStatus: isReported(spec.value) ? status : undefined,
    yoyVariancePct: formatYoyPct(spec.value, spec.prior),
    priorValueFormatted: isReported(spec.prior) ? formatPkrBLabeled(spec.prior) : null,
    formulaOrNote: spec.record ? spec.formulaOrNote : spec.absentNote,
    statutoryTriggers: spec.statutoryTriggers,
    formattedCitation: `[${row.soe.short_name} ${tag} ${spec.label}: ${value}; Source: ${source}]`,
    tone: isReported(spec.value) ? spec.tone : 'neutral',
    components: toComponents(spec.lines, source, status),
    missingEvidenceNote: spec.record ? missingNote(spec.lines) : spec.absentNote,
  };
}

function revenueSpec(row: PortfolioGridRow): MetricSpec {
  return {
    idPart: 'rev',
    label: 'Operating Revenue',
    record: row.fin,
    value: row.revenueM,
    prior: row.prevFin?.revenue_pkr_m,
    lines: [],
    formulaOrNote: row.fin?.source_note || 'Reported operating revenue from the annual financial statement.',
    tone: 'neutral',
    absentNote: NO_STATEMENT,
  };
}

function netProfitSpec(row: PortfolioGridRow): MetricSpec {
  const fin = row.fin;
  return {
    idPart: 'np',
    label: 'Net Profit / (Loss)',
    record: fin,
    value: row.netProfitM,
    prior: row.prevFin?.net_profit_pkr_m,
    lines: fin
      ? [
          ['Operating Revenue', fin.revenue_pkr_m],
          ['Cost of Sales', fin.cost_of_sales_pkr_m],
          ['Operating Profit (EBIT)', fin.ebit_pkr_m],
          ['EBITDA', fin.ebitda_pkr_m],
          ['Finance Cost', fin.finance_cost_pkr_m],
          ['Profit Before Tax', fin.profit_before_tax_pkr_m],
          ['Tax Expense', fin.tax_expense_pkr_m],
          ['Payroll Expense', fin.payroll_expense_pkr_m],
          ['Net Profit / (Loss)', fin.net_profit_pkr_m],
        ]
      : [],
    formulaOrNote: fin?.source_note || 'Net profit/(loss) as reported.',
    tone: !isReported(row.netProfitM) ? 'neutral' : row.netProfitM < 0 ? 'critical' : 'positive',
    absentNote: NO_STATEMENT,
  };
}

function fiscalSupportSpec(row: PortfolioGridRow): MetricSpec {
  const flow = row.flow;
  return {
    idPart: 'flow',
    label: 'Net Fiscal Support',
    record: flow,
    value: row.netFiscalSupportM,
    prior: row.prevFlow?.net_fiscal_support_pkr_m,
    lines: flow
      ? [
          ['Subsidies', flow.subsidies_pkr_m],
          ['Grants', flow.grants_pkr_m],
          ['Equity Injections', flow.equity_injection_pkr_m],
          ['Government Loans', flow.govt_loans_pkr_m],
          ['Inflow: Other Tax Contribution', flow.other_tax_contribution_pkr_m],
          ['Inflow: Taxes Paid', flow.taxes_paid_pkr_m],
          ['Inflow: Dividends', flow.dividends_paid_pkr_m],
          ['Inflow: Markup Accrued', flow.markup_accrued_pkr_m],
          ['Called Guarantees', flow.guarantee_called_pkr_m],
        ]
      : [],
    formulaOrNote:
      '(Subsidies + Grants + Equity + Government Loans) minus (Other Tax Contribution + Taxes + Dividends + Markup Accrued).',
    tone: !isReported(row.netFiscalSupportM) ? 'neutral' : row.netFiscalSupportM > 0 ? 'warning' : 'positive',
    absentNote: NO_FLOW,
  };
}

function debtSpec(row: PortfolioGridRow): MetricSpec {
  const fin = row.fin;
  return {
    idPart: 'debt',
    label: 'Total Debt',
    record: fin,
    value: row.totalDebtM,
    prior: row.prevFin?.total_debt_pkr_m,
    lines: fin
      ? [
          ['Total Debt', fin.total_debt_pkr_m],
          ['Total Equity', fin.total_equity_pkr_m],
          ['Total Assets', fin.total_assets_pkr_m],
          ['Current Assets', fin.current_assets_pkr_m],
          ['Current Liabilities', fin.current_liabilities_pkr_m],
          ['Cash & Bank Balances', fin.cash_equiv_pkr_m],
          ['Accrued Interest', fin.accrued_interest_pkr_m],
          ['Unfunded Pension Liability', fin.unfunded_pension_pkr_m],
        ]
      : [],
    formulaOrNote: fin?.source_note || 'Total debt as reported in the source document.',
    tone: 'neutral',
    statutoryTriggers: ['FRDLA 2005 2% Flow / 10% Stock Cap'],
    absentNote: NO_STATEMENT,
  };
}

const SPEC_BUILDERS: Readonly<Record<PortfolioMetric, (row: PortfolioGridRow) => MetricSpec>> = {
  revenue: revenueSpec,
  net_profit: netProfitSpec,
  fiscal_support: fiscalSupportSpec,
  debt: debtSpec,
};

export function buildMetricInspection(
  row: PortfolioGridRow,
  metric: PortfolioMetric,
  year: number,
): InspectionRecord {
  return buildRecord(row, year, SPEC_BUILDERS[metric](row));
}
