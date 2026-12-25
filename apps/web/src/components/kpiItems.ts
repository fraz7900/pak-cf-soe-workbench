import { fiscalYearOf } from '@cf-workbench/domain-rules';
/** Top KPI strip values. Sums cover reported values only and state their coverage. */
import {
  describeGaps,
  formatSourceRef,
  fullYearFlows,
  gapSentence,
  isReported,
  sumReported,
  type CoverageGaps,
  type GovernanceCompliance,
  type MergedWorkbenchDataset,
  type ReportedSum,
  type SoeMaster,
} from '@cf-workbench/domain-rules';
import type { InspectionRecord, SemanticTone } from '../types/workbench';
import { likeForLike, type LikeForLike } from '../utils/likeForLike';
import { formatPct, formatPkrBLabeled, formatYoyPct, NOT_REPORTED } from './Formatters';

export interface KpiItem {
  readonly key: string;
  readonly label: string;
  readonly value: string;
  readonly sub: string;
  readonly valueColor: string;
  readonly record: InspectionRecord;
}

export interface KpiScope {
  readonly dataset: MergedWorkbenchDataset;
  readonly soes: readonly SoeMaster[];
  readonly label: string;
  readonly year: number;
  readonly frdlaYear: number;
}

function coverageText(sum: ReportedSum): string {
  return `${sum.reported} of ${sum.of} records report this figure`;
}

function documentList(records: readonly { readonly source_doc_id: string }[]): string {
  const ids = [...new Set(records.map((r) => r.source_doc_id))];
  return ids.length > 0 ? ids.join(', ') : 'No source document';
}

function scoped<T extends { readonly soe_id: string; readonly fiscal_year: number }>(
  rows: readonly T[],
  soes: readonly SoeMaster[],
  year: number,
): readonly T[] {
  const ids = new Set(soes.map((s) => s.soe_id));
  return rows.filter((r) => ids.has(r.soe_id) && r.fiscal_year === year);
}

interface SumItemSpec {
  readonly key: string;
  readonly label: string;
  readonly title: string;
  readonly curr: ReportedSum;
  /** Year-on-year basis: the same entities in both years. */
  readonly change: LikeForLike;
  /** Why each company not in the total is missing. */
  readonly gaps: CoverageGaps;
  readonly source: string;
  readonly formula: string;
  readonly valueColor: string;
  readonly tone: SemanticTone;
}

function priorText({ change }: SumItemSpec): string | null {
  if (change.prev === null || change.curr === null) return null;
  const money = (value: number) => formatPkrBLabeled(value, { accounting: true });
  return `${money(change.prev)} (same ${change.entities} entities; current year for them ${money(change.curr)})`;
}

function sumItem(scope: KpiScope, spec: SumItemSpec): KpiItem {
  const value = formatPkrBLabeled(spec.curr.total, { accounting: true });
  const { partYear, withheld, other } = spec.gaps;
  const left = [
    partYear.length ? `${partYear.length} part-year left out` : null,
    withheld.length ? `${withheld.length} withheld` : null,
    other.length ? `${other.length} with no figure` : null,
  ].filter(Boolean);
  const leftNote = left.length ? ` · ${left.join(' · ')}` : '';
  const basis = `Year-on-year covers only the ${spec.change.entities} entities with full-year figures in both years.`;
  return {
    key: spec.key,
    label: spec.label,
    value,
    sub: `FY${scope.year} · ${spec.curr.reported} of ${spec.curr.of} companies${leftNote}`,
    valueColor: spec.curr.total === null ? 'text-muted' : spec.valueColor,
    record: {
      id: `kpi-${spec.key}-${scope.label}-${scope.year}`,
      category: 'KPI',
      title: `${spec.title} (${scope.label})`,
      subtitle: `FY${scope.year} full-year figures only`,
      valueFormatted: value,
      priorValueFormatted: priorText(spec),
      yoyVariancePct: formatYoyPct(spec.change.curr, spec.change.prev),
      sourceDocId: spec.source,
      formulaOrNote: `${spec.formula} ${coverageText(spec.curr)}. ${basis}`,
      formattedCitation: `[${scope.label} FY${scope.year} ${spec.title}: ${value} (${spec.curr.reported} of ${spec.curr.of} companies); Source: ${spec.source}]`,
      tone: spec.curr.total === null ? 'neutral' : spec.tone,
      missingEvidenceNote: gapSentence(spec.gaps),
    },
  };
}

/** The Sovereign Wealth Fund is listed with the companies but is not one, so totals do not count it. */
function companiesOf<T extends { readonly soe_id: string }>(soes: readonly T[]): readonly T[] {
  return soes.filter((s) => s.soe_id !== 'pswf');
}

/** Companies with a reported value in `rows`, and why the others have none. */
function gapsFor<T extends { readonly soe_id: string }>(
  scope: KpiScope,
  rows: readonly T[],
  value: (row: T) => number | null | undefined,
): CoverageGaps {
  const included = new Set(rows.filter((r) => isReported(value(r))).map((r) => r.soe_id));
  return describeGaps(scope.dataset, companiesOf(scope.soes), scope.year, included);
}

function lossItem(scope: KpiScope): KpiItem {
  const { dataset, soes, year } = scope;
  const statements = (fy: number) =>
    scoped(dataset.financials_annual, soes, fy).filter((f) => f.period_type === 'FY');
  const lossSum = (fy: number): ReportedSum => {
    const profits = statements(fy).map((f) => f.net_profit_pkr_m);
    const reported = profits.filter(isReported);
    const total = reported.length > 0 ? reported.filter((v) => v < 0).reduce((a, v) => a + v, 0) : null;
    return { total, reported: reported.length, of: companiesOf(soes).length };
  };
  const lossCount = statements(year).filter((f) => (f.net_profit_pkr_m ?? 0) < 0).length;
  const curr = lossSum(year);
  return sumItem(scope, {
    key: 'losses',
    label: `Aggregate Losses (${lossCount}/${curr.reported})`,
    title: 'Aggregate Losses of Loss-Makers',
    curr,
    gaps: gapsFor(scope, statements(year), (f) => f.net_profit_pkr_m),
    change: likeForLike(
      statements(year),
      statements(year - 1),
      (f) => [f.net_profit_pkr_m],
      (v) => v < 0,
    ),
    source: documentList(statements(year)),
    formula: `Sum of net losses across ${lossCount} loss-making SOEs.`,
    valueColor: 'text-breach',
    tone: 'critical',
  });
}

function supportItem(scope: KpiScope): KpiItem {
  const flows = (fy: number) => scoped(fullYearFlows(scope.dataset.fiscal_flows, fy), scope.soes, fy);
  const current = flows(scope.year);
  return sumItem(scope, {
    key: 'support',
    label: 'Net Fiscal Support',
    title: 'Net Fiscal Support',
    curr: { ...sumReported(current.map((f) => f.net_fiscal_support_pkr_m)), of: companiesOf(scope.soes).length },
    gaps: gapsFor(scope, current, (f) => f.net_fiscal_support_pkr_m),
    change: likeForLike(current, flows(scope.year - 1), (f) => [f.net_fiscal_support_pkr_m]),
    source: documentList(current),
    formula:
      '(Subsidies + Grants + Equity + Government Loans) - (Other Tax Contribution + Taxes + Dividends + Markup Accrued).',
    valueColor: 'text-ink',
    tone: 'warning',
  });
}

function debtItem(scope: KpiScope): KpiItem {
  const statements = (fy: number) =>
    scoped(scope.dataset.financials_annual, scope.soes, fy).filter((f) => f.period_type === 'FY');
  const sum = (fy: number): ReportedSum => ({
    ...sumReported(statements(fy).map((f) => f.total_debt_pkr_m)),
    of: companiesOf(scope.soes).length,
  });
  return sumItem(scope, {
    key: 'debt',
    label: 'Reported Debt',
    title: 'Reported Total Debt',
    curr: sum(scope.year),
    gaps: gapsFor(scope, statements(scope.year), (f) => f.total_debt_pkr_m),
    change: likeForLike(statements(scope.year), statements(scope.year - 1), (f) => [f.total_debt_pkr_m]),
    source: documentList(statements(scope.year)),
    formula: 'Sum of total debt as reported in each full-year statement (not consolidated for intra-group debt).',
    valueColor: 'text-ink',
    tone: 'neutral',
  });
}

function frdlaFlowPct(dataset: MergedWorkbenchDataset, year: number): number | null {
  const macro = dataset.macro_frdla_params.find((m) => m.fiscal_year === year);
  const gdp = macro?.nominal_gdp_pkr_b;
  const flow = macro?.total_new_guarantees_flow_pkr_b;
  return isReported(gdp) && gdp > 0 && isReported(flow) ? (flow / gdp) * 100 : null;
}

function frdlaTone(pct: number | null, cap: number | null): SemanticTone {
  if (pct === null || cap === null) return 'neutral';
  if (pct >= cap) return 'critical';
  return pct >= cap * 0.85 ? 'warning' : 'positive';
}

const TONE_COLOR: Readonly<Record<SemanticTone, string>> = {
  critical: 'text-breach',
  warning: 'text-seal',
  positive: 'text-gain',
  neutral: 'text-muted',
};

function frdlaItem({ dataset, frdlaYear }: KpiScope): KpiItem {
  const macro = dataset.macro_frdla_params.find((m) => m.fiscal_year === frdlaYear) ?? null;
  const pct = frdlaFlowPct(dataset, frdlaYear);
  const prior = frdlaFlowPct(dataset, frdlaYear - 1);
  const cap = macro?.frdla_annual_flow_cap_pct ?? null;
  const capText = cap === null ? NOT_REPORTED : `${cap.toFixed(1)}%`;
  const source =
    macro?.field_sources?.['total_new_guarantees_flow_pkr_b'] ?? formatSourceRef(macro?.source_doc_id, null);
  // Green would read as "within limits", which a past year cannot show.
  const reading = frdlaTone(pct, cap);
  const tone = reading === 'positive' && frdlaYear < fiscalYearOf(new Date()) ? 'neutral' : reading;
  return {
    key: 'frdla',
    label: 'FRDLA Flow % GDP',
    value: formatPct(pct, 2),
    sub: `FY${frdlaYear} · cap ${capText}`,
    valueColor: TONE_COLOR[tone],
    record: {
      id: `kpi-frdla-${frdlaYear}`,
      category: 'KPI',
      title: 'FRDLA 2005 Annual New Guarantee Flow',
      subtitle: `FY${frdlaYear} federal statutory ceiling`,
      valueFormatted: pct === null ? NOT_REPORTED : `${formatPct(pct, 2)} of GDP`,
      priorValueFormatted: prior === null ? null : `${formatPct(prior, 2)} of GDP`,
      yoyVariancePct: formatYoyPct(pct, prior),
      sourceDocId: source,
      formulaOrNote: `New guarantee flow (${formatPkrFromB(macro?.total_new_guarantees_flow_pkr_b)}) / nominal GDP (${formatPkrFromB(macro?.nominal_gdp_pkr_b)}) against a ${capText} cap.`,
      statutoryTriggers: ['FRDLA 2005 Sec. 3(3)(d): new guarantees in a financial year limited to 2% of estimated GDP; renewals count'],
      formattedCitation: `[FY${frdlaYear} FRDLA New Guarantee Flow: ${formatPct(pct, 2)} of GDP vs ${capText} cap; Source: ${source}]`,
      tone,
    },
  };
}

function formatPkrFromB(billions: number | null | undefined): string {
  return isReported(billions) ? `PKR ${billions.toLocaleString('en-US')}B` : NOT_REPORTED;
}

type GovernanceStanding = 'compliant' | 'nonCompliant' | 'unknown';

function standing(g: GovernanceCompliance): GovernanceStanding {
  const findings = [g.internal_audit_sec19_20_compliant, g.ifrs_oct2026_compliant];
  if (findings.includes(false)) return 'nonCompliant';
  return findings.every((f) => f === true) ? 'compliant' : 'unknown';
}

/** A headline percentage needs a known answer for every entity; silence is never compliance. */
function governanceItem({ dataset, soes, label, year }: KpiScope): KpiItem {
  const records = scoped(dataset.governance_compliance, soes, year);
  const standings = records.map(standing);
  const compliant = standings.filter((v) => v === 'compliant').length;
  const nonCompliant = standings.filter((v) => v === 'nonCompliant').length;
  const unknown = soes.length - compliant - nonCompliant;
  const complete = soes.length > 0 && unknown === 0;
  const pct = complete ? (compliant / soes.length) * 100 : null;
  const value = pct !== null ? formatPct(pct, 0) : records.length > 0 ? 'Incomplete' : NOT_REPORTED;
  const tone: SemanticTone =
    pct !== null && pct >= 70 ? 'positive' : nonCompliant > 0 ? 'warning' : 'neutral';
  const counts = `${compliant} compliant · ${nonCompliant} non-compliant · ${unknown} unknown of ${soes.length}`;
  const source = documentList(records);
  return {
    key: 'gov',
    label: 'Governance Compliance',
    value,
    sub: records.length > 0 ? counts : 'no verified records',
    valueColor: TONE_COLOR[tone],
    record: {
      id: `kpi-gov-${label}-${year}`,
      category: 'KPI',
      title: `Governance & IFRS Compliance (${label})`,
      subtitle: `FY${year} internal audit and IFRS compliance`,
      valueFormatted: value,
      sourceDocId: source,
      formulaOrNote: `Share of entities flagged compliant on both internal audit and IFRS, shown only when every entity has a known answer. ${counts}.`,
      formattedCitation: `[${label} FY${year} Governance Compliance: ${value} (${counts}); Source: ${source}]`,
      tone,
      missingEvidenceNote: complete
        ? null
        : records.length === 0
          ? 'No verified governance record exists for these entities, so compliance cannot be assessed.'
          : `Compliance cannot be stated: ${unknown} of ${soes.length} entities have no record or an unreported finding.`,
    },
  };
}

export function buildKpiItems(scope: KpiScope): readonly KpiItem[] {
  return [lossItem(scope), supportItem(scope), debtItem(scope), frdlaItem(scope), governanceItem(scope)];
}
