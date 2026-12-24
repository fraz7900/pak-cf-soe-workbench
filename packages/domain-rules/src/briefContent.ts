/** Text and table composition for analyst briefs. Missing data is always stated, never filled. */
import { MIN_PAYROLL_PEERS } from './anomalies.js';
import type { DebtGuaranteeRecord } from './schema.js';
import { frdlaReading } from './fiscalGates.js';
import type { ComplianceActionType, ComplianceGateResult } from './compliance.js';
import type { FrdlaHeadroomResult, FrdlaMetricCheck } from './frdla.js';
import type { AnomalyFlag } from './anomalies.js';
import type { FinancialRatios, RatioKey, SectorPeerBenchmarks } from './ratios.js';
import type { FinancialAnnual, FiscalFlow, MacroFrdlaParams } from './schema.js';
import { formatSourceRef, isReported, periodLabel, type MaybeNumber } from './values.js';
import type { AnalystVerdict, BriefSection, BriefTable, ComposedBrief } from './analyst.js';

const NOT_REPORTED = 'Not reported';

export function fmtRatio(val: MaybeNumber, suffix = '', decimals = 2): string {
  return isReported(val) ? `${val.toFixed(decimals)}${suffix}` : NOT_REPORTED;
}

export function fmtPkrM(val: MaybeNumber): string {
  return isReported(val) ? `PKR ${val.toLocaleString('en-US', { maximumFractionDigits: 1 })}M` : NOT_REPORTED;
}

export interface DiagnosticsState {
  readonly anomalies: readonly AnomalyFlag[];
  readonly unchecked: readonly string[];
  readonly anyTestRun?: boolean;
  readonly omittedFlags?: number;
}

export function diagnosticsBody(diagnostics: DiagnosticsState): string {
  const { anomalies, unchecked } = diagnostics;
  const flags =
    anomalies.length > 0
      ? anomalies.map((a) => `- **[${a.severity.toUpperCase()}] ${a.title}:** ${a.detail}`)
      : [flagSentence(diagnostics, false)];
  const skipped =
    unchecked.length > 0 ? ['', '**Not checked:**', ...unchecked.map((u) => `- ${u}`)] : [];
  return [...flags, ...skipped].join('\n');
}

export function complianceBody(compliance: ComplianceGateResult): string {
  return compliance.gates
    .map((g) => `- **[${g.status}] ${g.statute} (${g.sectionRef}):** ${g.finding}${g.clauseIds.length > 0 ? ` Clauses: ${g.clauseIds.join(', ')}.` : ''}`)
    .join('\n');
}

export function recommendationBody(
  verdict: AnalystVerdict,
  compliance: ComplianceGateResult,
): string {
  const lead =
    verdict === 'NOT_DETERMINED'
      ? 'No determination can be made until the checks listed as not checked above are completed.'
      : null;
  const actions = compliance.requiredActions.map((r, i) => `${i + 1}. ${r}`);
  const fallback =
    verdict === 'SUPPORTED'
      ? ['No action is raised by the gates that were run.']
      : [];
  return [`**Verdict: ${verdict}**`, '', ...(lead ? [lead, ''] : []), ...(actions.length > 0 ? actions : fallback)].join('\n');
}

export function buildSections(
  verdict: AnalystVerdict,
  compliance: ComplianceGateResult,
  diagnostics: DiagnosticsState,
  scopeNotes: readonly string[],
): readonly BriefSection[] {
  return [
    ...(scopeNotes.length > 0
      ? [{ heading: '0. Data Scope & Limitations', body: scopeNotes.map((n) => `- ${n}`).join('\n') }]
      : []),
    { heading: '1. Statutory & Regulatory Compliance Assessment', body: complianceBody(compliance) },
    { heading: '2. Financial Diagnostics & Risk Indicators', body: diagnosticsBody(diagnostics) },
    { heading: '3. Recommendation & Required Actions', body: recommendationBody(verdict, compliance) },
  ];
}

function ratioNote(ratios: FinancialRatios, key: RatioKey, formula: string): string {
  const reason = ratios.unavailable[key];
  return reason ? `${formula}: ${reason}` : formula;
}

export function ratioTable(
  financial: FinancialAnnual,
  ratios: FinancialRatios,
  peers: SectorPeerBenchmarks | null,
): BriefTable {
  const enoughPeers = (peers?.payrollToRevenuePct.count ?? 0) >= MIN_PAYROLL_PEERS;
  const p75 = enoughPeers ? (peers?.payrollToRevenuePct.p75 ?? null) : null;
  const rows: readonly (readonly [string, RatioKey, string, string])[] = [
    ['DSCR', 'dscr', 'x', ratios.dscrFormula],
    ['Interest Coverage', 'interestCoverage', 'x', 'EBIT / Finance Cost'],
    ['Current Ratio', 'currentRatio', 'x', 'Current Assets / Current Liabilities'],
    ['Debt / Equity', 'debtToEquity', 'x', 'Total Debt / Equity'],
    ['ROE', 'roePct', '%', 'Net Profit / Equity'],
    ['Net Margin', 'netMarginPct', '%', 'Net Profit / Revenue'],
    ['Payroll / Revenue', 'payrollToRevenuePct', '%', p75 === null ? 'Payroll / Revenue' : `Sector P75: ${p75.toFixed(1)}% (n=${peers?.payrollToRevenuePct.count})`],
    ['Subsidy Dependence', 'subsidyDependencePct', '%', 'Subsidies + Grants / Revenue'],
  ];
  return {
    title: `Key Financial Ratios (${periodLabel(financial.fiscal_year, financial.period_type)}; source ${formatSourceRef(financial.source_doc_id, financial.source_page)})`,
    headers: ['Metric', 'Value', 'Note'],
    rows: rows.map(([label, key, suffix, formula]) => [
      label,
      fmtRatio(ratios[key], suffix),
      ratioNote(ratios, key, formula),
    ]),
  };
}

function frdlaRow(label: string, m: FrdlaMetricCheck, f: FrdlaHeadroomResult, asOf: Date): readonly string[] {
  const { hasProposal } = f;
  const reading = frdlaReading(m.status, f.fiscalYear, asOf).label;
  return [
    label,
    fmtRatio(m.baselinePctOfGdp, '%'),
    hasProposal ? fmtRatio(m.postProposalPctOfGdp, '%') : 'No proposal',
    `${m.capPctOfGdp.toFixed(1)}%`,
    isReported(m.headroomRemainingPkrB) ? `PKR ${m.headroomRemainingPkrB.toFixed(1)}B` : NOT_REPORTED,
    hasProposal || m.status === 'UNAVAILABLE' ? reading : `${reading} (baseline only)`,
  ];
}

export function frdlaTable(f: FrdlaHeadroomResult, asOf: Date = new Date()): BriefTable {
  const basis = f.stockBasis === 'nominal' ? 'nominal, not risk-weighted' : 'risk-weighted';
  return {
    title: `FRDLA 2005 Guarantee Headroom Check (FY${f.fiscalYear}${f.hasProposal ? '' : '; baseline only, no proposal amount'})`,
    headers: ['Metric', 'Baseline', 'Post-Proposal', 'Cap', `Headroom Left (FY${f.fiscalYear})`, 'Status'],
    rows: [
      frdlaRow('Annual Flow (% GDP)', f.flow, f, asOf),
      frdlaRow(`Outstanding Stock (% GDP; ${basis})`, f.stock, f, asOf),
    ],
  };
}

function facilityStatus(r: DebtGuaranteeRecord): string {
  const arrears = r.is_in_arrears === null ? 'arrears not reported' : r.is_in_arrears ? 'IN ARREARS' : 'not in arrears';
  return r.status ? `${r.status.replace(/_/g, ' ')}; ${arrears}` : arrears;
}

/** Listed, never totalled: a bank loan may be the same debt that a guarantee covers. */
export function facilityTable(records: readonly DebtGuaranteeRecord[]): BriefTable {
  return {
    title: 'Existing Borrowing and Guarantees on Record (not totalled; entries may overlap)',
    headers: ['Instrument', 'As of', 'Principal', 'Guarantee limit', 'Status', 'Source', 'Note'],
    rows: records.map((r) => [
      r.instrument_type.replace(/_/g, ' '),
      r.as_of_date,
      fmtPkrM(r.principal_pkr_m),
      fmtPkrM(r.guarantee_limit_pkr_m),
      facilityStatus(r),
      formatSourceRef(r.source_doc_id, r.source_page),
      `${r.data_status === 'internal_overlay' ? 'INTERNAL OVERLAY. ' : ''}${r.source_note}`,
    ]),
  };
}

export function sourceCitations(
  financial: FinancialAnnual | null,
  flow: FiscalFlow | null,
  macro: MacroFrdlaParams | null,
): readonly string[] {
  const macroSources = macro
    ? [...new Set(Object.values(macro.field_sources ?? {}))].map(
        (ref) => `[source document] FY${macro.fiscal_year} macro figure: ${ref}`,
      )
    : [];
  return [
    ...(financial ? [`[source document] Financial statement: ${formatSourceRef(financial.source_doc_id, financial.source_page)}`] : []),
    ...Object.entries(financial?.field_sources ?? {}).map(
      ([field, ref]) => `[source document] ${field.replace(/_pkr_m$/, '').replace(/_/g, ' ')}: ${ref}`,
    ),
    ...(flow ? [`[source document] Fiscal flows FY${flow.fiscal_year}: ${formatSourceRef(flow.source_doc_id, flow.source_page)}`] : []),
    ...macroSources,
  ];
}

function reservedMatterNote(compliance: ComplianceGateResult): string {
  const gate = compliance.gates.find((g) => g.status === 'ESCALATE_SPECIAL_MAJORITY');
  if (!gate) return '';
  if (gate.gateId === 'SOE-POL-P26-CEO') {
    return 'CEO appointment or removal on the agenda: SOE Policy para 26 requires a three-fourths majority including the ex-officio nominee directors; consult the Sovereign Wealth Fund Act 2023 first.';
  }
  const provisional = gate.missingInputs.length > 0 ? ' (provisional: that the SOE Act applies is not established)' : '';
  return `Reserved agenda item: SOE Act s.22(2) requires a three-fourths majority including the nominee director’s vote${provisional}.`;
}

export function executiveSummary(args: {
  readonly verdict: AnalystVerdict;
  readonly subjectTarget: string;
  readonly actionType: ComplianceActionType;
  readonly compliance: ComplianceGateResult;
  readonly diagnostics: DiagnosticsState;
  readonly financial: FinancialAnnual | null;
  readonly isPortfolio: boolean;
}): string {
  const { verdict, subjectTarget, compliance, diagnostics, financial } = args;
  const action = args.actionType.replace(/_/g, ' ');
  const unchecked = compliance.uncheckedGateIds.length;
  return [
    verdict === 'NOT_DETERMINED'
      ? `**NOT_DETERMINED** for ${subjectTarget} (${action}): a fact needed for a determination is missing or not established.`
      : `Indicated determination: **${verdict}** for ${subjectTarget} (${action}).`,
    unchecked > 0 ? `${unchecked} compliance gate(s) could not be checked.` : '',
    compliance.gates.some((g) => g.status === 'NOT_APPLICABLE')
      ? 'SOE Act 2023 rules are not applied to this entity (Sovereign Wealth Fund Act 2023 s.50).'
      : '',
    flagSentence(diagnostics, args.isPortfolio),
    diagnostics.unchecked.length > 0 ? `${diagnostics.unchecked.length} diagnostic(s) not checked.` : '',
    reservedMatterNote(compliance),
    compliance.matchedCirculars.length > 0
      ? `${compliance.matchedCirculars.length} internal Finance Division OM(s) matched (restricted: ${compliance.hasRestrictedInternalCircular ? 'YES' : 'NO'}).`
      : '',
    financial ? `Revenue: ${fmtPkrM(financial.revenue_pkr_m)}; Net Profit: ${fmtPkrM(financial.net_profit_pkr_m)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');
}

function flagSentence(diagnostics: DiagnosticsState, isPortfolio: boolean): string {
  const count = diagnostics.anomalies.length;
  if (count > 0) return `Detected ${count} ${isPortfolio ? 'critical ' : ''}financial risk flag(s).`;
  if (diagnostics.anyTestRun && diagnostics.omittedFlags) {
    return `No critical financial risk flags; ${diagnostics.omittedFlags} warning or information flag(s) are not listed.`;
  }
  return diagnostics.anyTestRun
    ? 'No flags from the diagnostics that could be run.'
    : 'No financial diagnostic could be run.';
}

export function renderMarkdown(brief: Omit<ComposedBrief, 'markdown'>): string {
  const sections = brief.sections.flatMap((sec) => [`## ${sec.heading}`, sec.body, '']);
  const tables = brief.tables.flatMap((tbl) => [
    `### ${tbl.title}`,
    `| ${tbl.headers.join(' | ')} |`,
    `| ${tbl.headers.map(() => '---').join(' | ')} |`,
    ...tbl.rows.map((row) => `| ${row.join(' | ')} |`),
    '',
  ]);
  const citations =
    brief.citations.length > 0
      ? ['## Statutory, Circular & Source Citations', ...brief.citations.map((c) => `- ${c}`), '']
      : [];
  return [
    '**GOVERNMENT OF PAKISTAN**',
    '**FINANCE DIVISION (CORPORATE FINANCE WING)**',
    '',
    `# ${brief.title}`,
    `- **File Ref:** ${brief.fileRef}`,
    `- **Date:** ${brief.date}`,
    `- **Desk:** ${brief.desk}`,
    `- **Subject:** ${brief.subject}`,
    '',
    '## Executive Summary',
    brief.executiveSummary,
    '',
    ...sections,
    ...tables,
    ...citations,
  ].join('\n');
}
