import {
  evaluateComplianceGate,
  type BoardAgendaItem,
  type ComplianceActionType,
  type ComplianceGateResult,
} from './compliance.js';
import type { ProposedGuaranteeInput } from './frdla.js';
import type { MergedWorkbenchDataset, RecordProvenance } from './merge.js';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  detectFinancialAnomalies,
  type AnomalyFlag,
  type FinancialRatios,
  type SectorPeerBenchmarks,
} from './ratios.js';
import type { CfDesk, FinancialAnnual, FiscalFlow, GovernanceCompliance, SoeMaster } from './schema.js';
import { buildLegalSearchIndex, searchLegalCorpus, type SearchHit } from './search.js';

export type MissionType = 'ecc_summary' | 'board_brief' | 'statement_audit' | 'desk_brief';

export type AnalystVerdict =
  | 'SUPPORTED'
  | 'CONDITIONALLY_SUPPORTED'
  | 'NOT_SUPPORTED'
  | 'ESCALATE_NOMINEE_VETO';

export interface AuditStep {
  readonly step: number;
  readonly tool: string;
  readonly inputsSummary: string;
  readonly outputsSummary: string;
  readonly provenance: readonly (RecordProvenance | 'public_statute')[];
}

export interface BriefTable {
  readonly title: string;
  readonly headers: readonly string[];
  readonly rows: readonly (readonly string[])[];
}

export interface BriefSection {
  readonly heading: string;
  readonly body: string;
}

export interface ComposedBrief {
  readonly title: string;
  readonly fileRef: string;
  readonly date: string;
  readonly desk: CfDesk | 'CMU';
  readonly subject: string;
  readonly executiveSummary: string;
  readonly sections: readonly BriefSection[];
  readonly tables: readonly BriefTable[];
  readonly citations: readonly string[];
  readonly markdown: string;
}

export interface AnalystMissionRequest {
  readonly missionType: MissionType;
  readonly soeId?: string;
  readonly desk?: CfDesk;
  readonly fiscalYear?: number;
  readonly date?: string;
  readonly actionType?: ComplianceActionType;
  readonly boardAgendaItems?: readonly BoardAgendaItem[];
  readonly proposedGuarantee?: ProposedGuaranteeInput;
  readonly isUncompensatedMandate?: boolean;
  readonly customFinancial?: FinancialAnnual;
  readonly queryKeywords?: readonly string[];
}

export interface AnalystResult {
  readonly missionType: MissionType;
  readonly verdict: AnalystVerdict;
  readonly auditTrail: readonly AuditStep[];
  readonly ratios: FinancialRatios | null;
  readonly peerBenchmarks: SectorPeerBenchmarks | null;
  readonly anomalies: readonly AnomalyFlag[];
  readonly compliance: ComplianceGateResult;
  readonly legalHits: readonly SearchHit[];
  readonly brief: ComposedBrief;
}

function fmtNum(val: number | null, suffix = '', decimals = 2): string {
  if (val === null || !Number.isFinite(val)) return 'N/A';
  return `${val.toFixed(decimals)}${suffix}`;
}

function fmtPkrM(val: number): string {
  if (!Number.isFinite(val)) return 'N/A';
  return `PKR ${val.toLocaleString('en-US', { maximumFractionDigits: 1 })}M`;
}

function defaultActionForMission(mission: MissionType, reqAction?: ComplianceActionType): ComplianceActionType {
  if (reqAction) return reqAction;
  switch (mission) {
    case 'ecc_summary':
      return 'Sovereign_Guarantee';
    case 'board_brief':
      return 'Board_Agenda';
    case 'statement_audit':
      return 'Portfolio_Review';
    case 'desk_brief':
      return 'Portfolio_Review';
  }
}

function missionDisplayTitle(mission: MissionType): string {
  switch (mission) {
    case 'ecc_summary':
      return 'ECC / CCoSOE Summary — Finance Division Views';
    case 'board_brief':
      return 'Ex-Officio Nominee Director Board Meeting Risk Brief';
    case 'statement_audit':
      return 'Financial Statement & Subsidy Anomaly Review';
    case 'desk_brief':
      return 'Corporate Finance / CMU Desk Portfolio Briefing Note';
  }
}

function deriveVerdict(
  compliance: ComplianceGateResult,
  anomalies: readonly AnomalyFlag[],
): AnalystVerdict {
  if (compliance.requiresNomineeVetoCheck || compliance.overallStatus === 'ESCALATE_VETO') {
    return 'ESCALATE_NOMINEE_VETO';
  }
  if (compliance.overallStatus === 'FAIL') {
    return 'NOT_SUPPORTED';
  }
  const hasCriticalAnomaly = anomalies.some((a) => a.severity === 'critical');
  if (compliance.overallStatus === 'WARNING' || hasCriticalAnomaly || compliance.requiredActions.length > 0) {
    return 'CONDITIONALLY_SUPPORTED';
  }
  return 'SUPPORTED';
}

function renderMarkdown(brief: Omit<ComposedBrief, 'markdown'>): string {
  const lines: string[] = [
    `**GOVERNMENT OF PAKISTAN**`,
    `**FINANCE DIVISION (CORPORATE FINANCE WING)**`,
    '',
    `# ${brief.title}`,
    `- **File Ref:** ${brief.fileRef}`,
    `- **Date:** ${brief.date}`,
    `- **Desk:** ${brief.desk}`,
    `- **Subject:** ${brief.subject}`,
    '',
    `## Executive Summary`,
    brief.executiveSummary,
    '',
  ];

  for (const sec of brief.sections) {
    lines.push(`## ${sec.heading}`);
    lines.push(sec.body);
    lines.push('');
  }

  for (const tbl of brief.tables) {
    lines.push(`### ${tbl.title}`);
    lines.push(`| ${tbl.headers.join(' | ')} |`);
    lines.push(`| ${tbl.headers.map(() => '---').join(' | ')} |`);
    for (const row of tbl.rows) {
      lines.push(`| ${row.join(' | ')} |`);
    }
    lines.push('');
  }

  if (brief.citations.length > 0) {
    lines.push(`## Statutory & Circular Citations`);
    for (const cite of brief.citations) {
      lines.push(`- ${cite}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

function pickLatestYear(dataset: MergedWorkbenchDataset, requested?: number): number {
  if (requested !== undefined) return requested;
  const years = dataset.macro_frdla_params.map((m) => m.fiscal_year);
  return years.length > 0 ? Math.max(...years) : 2025;
}

/**
 * Deterministic in-browser analyst engine & Finance Division brief composer.
 * Zero network calls, zero LLM calls, full tool audit trail.
 */
export function runAnalystMission(
  request: AnalystMissionRequest,
  dataset: MergedWorkbenchDataset,
): AnalystResult {
  const auditTrail: AuditStep[] = [];
  const fiscalYear = pickLatestYear(dataset, request.fiscalYear);
  const dateStr = request.date ?? new Date().toISOString().slice(0, 10);
  const actionType = defaultActionForMission(request.missionType, request.actionType);

  const macro =
    dataset.macro_frdla_params.find((m) => m.fiscal_year === fiscalYear) ??
    dataset.macro_frdla_params[dataset.macro_frdla_params.length - 1] ??
    null;

  const targetSoe: SoeMaster | null = request.soeId
    ? dataset.soes_master.find((s) => s.soe_id === request.soeId) ?? null
    : null;

  const desk: CfDesk | 'CMU' = request.desk ?? targetSoe?.cf_desk ?? 'CMU';

  const financial: FinancialAnnual | null = request.customFinancial
    ? request.customFinancial
    : targetSoe
      ? dataset.financials_annual.find(
          (f) => f.soe_id === targetSoe.soe_id && f.fiscal_year === fiscalYear && f.period_type === 'FY',
        ) ?? null
      : null;

  const fiscalFlow: FiscalFlow | null = targetSoe
    ? dataset.fiscal_flows.find((f) => f.soe_id === targetSoe.soe_id && f.fiscal_year === fiscalYear) ?? null
    : null;

  const governance: GovernanceCompliance | null = targetSoe
    ? dataset.governance_compliance.find(
        (g) => g.soe_id === targetSoe.soe_id && g.fiscal_year === fiscalYear,
      ) ?? null
    : null;

  // Step 1: Ratios, Peer Benchmarks & Anomaly Detection
  let ratios: FinancialRatios | null = null;
  let peerBenchmarks: SectorPeerBenchmarks | null = null;
  let anomalies: readonly AnomalyFlag[] = [];

  if (financial) {
    ratios = computeFinancialRatios(financial, fiscalFlow);
    if (targetSoe) {
      peerBenchmarks = computeSectorPeerBenchmarks(
        targetSoe.sector,
        fiscalYear,
        dataset.soes_master,
        dataset.financials_annual,
        dataset.fiscal_flows,
      );
      anomalies = detectFinancialAnomalies(targetSoe, financial, fiscalFlow, peerBenchmarks);
    }

    const finProv: RecordProvenance =
      request.customFinancial || financial.data_status === 'internal_overlay'
        ? 'internal_overlay'
        : 'public';
    auditTrail.push({
      step: auditTrail.length + 1,
      tool: 'ratios.computeFinancialRatios & detectFinancialAnomalies',
      inputsSummary: `${financial.soe_id} FY${financial.fiscal_year}${request.customFinancial ? ' (custom upload)' : ''}`,
      outputsSummary: `DSCR=${fmtNum(ratios.dscr, 'x')}, ICR=${fmtNum(ratios.interestCoverage, 'x')}, CR=${fmtNum(ratios.currentRatio, 'x')}, anomalies=${anomalies.length}`,
      provenance: [finProv],
    });
  } else if (request.missionType === 'desk_brief') {
    const deskSoeIds = new Set(
      dataset.soes_master
        .filter((s) => (request.desk ? s.cf_desk === request.desk : true))
        .map((s) => s.soe_id),
    );
    const deskAnomalies: AnomalyFlag[] = [];
    for (const s of dataset.soes_master) {
      if (!deskSoeIds.has(s.soe_id)) continue;
      const fin = dataset.financials_annual.find(
        (f) => f.soe_id === s.soe_id && f.fiscal_year === fiscalYear && f.period_type === 'FY',
      );
      const flow = dataset.fiscal_flows.find(
        (f) => f.soe_id === s.soe_id && f.fiscal_year === fiscalYear,
      );
      if (fin) {
        const flags = detectFinancialAnomalies(s, fin, flow, null);
        deskAnomalies.push(...flags.filter((fl) => fl.severity === 'critical'));
      }
    }
    anomalies = deskAnomalies;
    auditTrail.push({
      step: auditTrail.length + 1,
      tool: 'ratios.portfolioAnomalyScan',
      inputsSummary: `Desk=${desk}, SOEs=${deskSoeIds.size}, FY${fiscalYear}`,
      outputsSummary: `Critical anomaly flags across desk portfolio: ${anomalies.length}`,
      provenance: ['public'],
    });
  }

  // Step 2: Statutory & Internal OM Compliance Gate
  const searchTerms = [
    ...(request.queryKeywords ?? []),
    actionType === 'Portfolio_Review' ? 'SOE Act governance fiscal risk CMU CCoSOE' : actionType.replace(/_/g, ' '),
    ...(request.boardAgendaItems ?? []).map((i) => i.replace(/_/g, ' ')),
    ...(targetSoe?.in_pswf_schedule_i ? ['pswf'] : []),
    ...(targetSoe ? [targetSoe.ifrs_regime] : []),
  ];

  const compliance = evaluateComplianceGate({
    actionType,
    soe: targetSoe,
    governance,
    macro,
    proposedGuarantee: request.proposedGuarantee,
    boardAgendaItems: request.boardAgendaItems,
    isUncompensatedMandate: request.isUncompensatedMandate,
    internalCirculars: dataset.internal_circulars,
    customRules: dataset.custom_rules,
    keywords: searchTerms,
  });

  auditTrail.push({
    step: auditTrail.length + 1,
    tool: 'compliance.evaluateComplianceGate',
    inputsSummary: `action=${actionType}, soe=${targetSoe?.soe_id ?? 'portfolio'}, agenda=[${(request.boardAgendaItems ?? []).join(', ')}]`,
    outputsSummary: `overall=${compliance.overallStatus}, gates=${compliance.gates.length}, matchedOMs=${compliance.matchedCirculars.length}`,
    provenance: compliance.matchedCirculars.length > 0 ? ['public_statute', 'internal_overlay'] : ['public_statute'],
  });

  // Step 3: Orama Unified Legal + Internal OM Search
  const searchIndex = buildLegalSearchIndex(dataset.statutory_corpus, dataset.internal_circulars);
  const legalQuery = searchTerms.join(' ').trim() || 'SOE Act FRDLA PFM compliance';
  const legalHits = searchLegalCorpus(searchIndex, legalQuery, { limit: 6 });
  auditTrail.push({
    step: auditTrail.length + 1,
    tool: 'search.searchLegalCorpus',
    inputsSummary: `query="${legalQuery}"`,
    outputsSummary: `${legalHits.length} ranked hits (${legalHits.filter((h) => h.sourceLayer === 'internal_om').length} internal OM)`,
    provenance: legalHits.some((h) => h.sourceLayer === 'internal_om')
      ? ['public_statute', 'internal_overlay']
      : ['public_statute'],
  });

  // Step 4: Verdict & Brief Composition
  const verdict = deriveVerdict(compliance, anomalies);
  const subjectTarget = targetSoe ? `${targetSoe.name} (${targetSoe.short_name})` : `${desk} Portfolio`;
  const subject = `${missionDisplayTitle(request.missionType)} — ${subjectTarget} (FY${fiscalYear})`;
  const fileRef = `F.No. 1(1)-${desk}/CMU/${fiscalYear}/${request.missionType.toUpperCase()}`;

  const sections: BriefSection[] = [
    {
      heading: '1. Statutory & Regulatory Compliance Assessment',
      body: compliance.gates
        .map((g) => `- **[${g.status}] ${g.statute} (${g.sectionRef}):** ${g.finding}`)
        .join('\n'),
    },
    {
      heading: '2. Financial Diagnostics & Risk Indicators',
      body:
        anomalies.length > 0
          ? anomalies.map((a) => `- **[${a.severity.toUpperCase()}] ${a.title}:** ${a.detail}`).join('\n')
          : 'No critical or warning anomalies triggered for the selected scope.',
    },
    {
      heading: '3. Recommendation & Required Actions',
      body:
        compliance.requiredActions.length > 0
          ? `**Verdict: ${verdict}**\n\n${compliance.requiredActions.map((r, i) => `${i + 1}. ${r}`).join('\n')}`
          : `**Verdict: ${verdict}**\n\nProceed subject to routine PFM Act quarterly monitoring and CMU electronic database reporting.`,
    },
  ];

  const tables: BriefTable[] = [];
  if (ratios) {
    tables.push({
      title: `Key Financial Ratios (FY${fiscalYear})`,
      headers: ['Metric', 'Value', 'Note'],
      rows: [
        ['DSCR', fmtNum(ratios.dscr, 'x'), ratios.dscrFormula],
        ['Interest Coverage', fmtNum(ratios.interestCoverage, 'x'), 'EBITDA / Finance Cost'],
        ['Current Ratio', fmtNum(ratios.currentRatio, 'x'), 'Current Assets / Current Liabilities'],
        ['Debt / Equity', fmtNum(ratios.debtToEquity, 'x'), financial && financial.total_equity_pkr_m < 0 ? 'Negative equity' : 'Total Debt / Equity'],
        ['ROE', fmtNum(ratios.roePct, '%'), financial && financial.total_equity_pkr_m < 0 ? 'Negative equity' : 'Net Profit / Equity'],
        ['Net Margin', fmtNum(ratios.netMarginPct, '%'), 'Net Profit / Revenue'],
        ['Payroll / Revenue', fmtNum(ratios.payrollToRevenuePct, '%'), peerBenchmarks?.payrollToRevenuePct.p75 != null ? `Sector P75: ${peerBenchmarks.payrollToRevenuePct.p75.toFixed(1)}%` : '—'],
        ['Subsidy Dependence', fmtNum(ratios.subsidyDependencePct, '%'), 'Subsidies + Grants / Revenue'],
      ],
    });
  }

  if (compliance.frdlaEvaluation) {
    const f = compliance.frdlaEvaluation;
    tables.push({
      title: `FRDLA 2005 Guarantee Headroom Check (FY${f.fiscalYear})`,
      headers: ['Metric', 'Baseline', 'Post-Proposal', 'Cap', 'Headroom Left', 'Status'],
      rows: [
        [
          'Annual Flow (% GDP)',
          `${f.flow.baselinePctOfGdp.toFixed(2)}%`,
          `${f.flow.postProposalPctOfGdp.toFixed(2)}%`,
          `${f.flow.capPctOfGdp.toFixed(1)}%`,
          `PKR ${f.flow.headroomRemainingPkrB.toFixed(1)}B`,
          f.flow.status,
        ],
        [
          'Risk-Weighted Stock (% GDP)',
          `${f.stock.baselinePctOfGdp.toFixed(2)}%`,
          `${f.stock.postProposalPctOfGdp.toFixed(2)}%`,
          `${f.stock.capPctOfGdp.toFixed(1)}%`,
          `PKR ${f.stock.headroomRemainingPkrB.toFixed(1)}B`,
          f.stock.status,
        ],
      ],
    });
  }

  const executiveSummary = [
    `Finance Division recommends a determination of **${verdict}** for ${subjectTarget} (${actionType.replace(/_/g, ' ')}).`,
    anomalies.length > 0 ? `Detected ${anomalies.length} financial/governance risk flag(s).` : 'No material anomalies detected.',
    compliance.requiresNomineeVetoCheck ? 'SOE Act Sec. 22(2) 3/4 supermajority and Federal Nominee Director affirmative vote REQUIRED.' : '',
    compliance.matchedCirculars.length > 0 ? `${compliance.matchedCirculars.length} internal Finance Division OM(s) matched (restricted: ${compliance.hasRestrictedInternalCircular ? 'YES' : 'NO'}).` : '',
    financial ? `Revenue: ${fmtPkrM(financial.revenue_pkr_m)}; Net Profit: ${fmtPkrM(financial.net_profit_pkr_m)}.` : '',
  ]
    .filter(Boolean)
    .join(' ');

  const citations = [
    ...compliance.gates.map((g) => `[${g.sourceLayer}] ${g.statute} — ${g.sectionRef}`),
    ...legalHits.map((h) => `[${h.sourceLayer}] ${h.citationRef}: ${h.title}`),
  ];

  const briefBase: Omit<ComposedBrief, 'markdown'> = {
    title: missionDisplayTitle(request.missionType),
    fileRef,
    date: dateStr,
    desk,
    subject,
    executiveSummary,
    sections,
    tables,
    citations,
  };

  return {
    missionType: request.missionType,
    verdict,
    auditTrail,
    ratios,
    peerBenchmarks,
    anomalies,
    compliance,
    legalHits,
    brief: {
      ...briefBase,
      markdown: renderMarkdown(briefBase),
    },
  };
}
