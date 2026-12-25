import {
  detectFinancialAnomalies,
  listUncheckedDiagnostics,
  type AnomalyFlag,
} from './anomalies.js';
import {
  findFlow,
  findFullYear,
  latestFinancialYear,
  periodNotes,
  offRecordNotes,
  scanPortfolio,
  scopeToDesk,
  selectMacro,
} from './analystData.js';
import {
  buildSections,
  caseSection,
  passagesSection,
  executiveSummary,
  fmtRatio,
  facilityTable,
  frdlaTable,
  ratioTable,
  renderMarkdown,
  sourceCitations,
  type CaseDetails,
} from './briefContent.js';
import { coverageStatement } from './coverage.js';
import { concernsEntity, DOCUMENT_TYPE_LABELS } from './documents.js';
import {
  evaluateComplianceGate,
  type BoardAgendaItem,
  type ComplianceActionType,
  type ComplianceGateResult,
  type FundAssetUse,
} from './compliance.js';
import type { ProposedGuaranteeInput } from './frdla.js';
import type { MergedWorkbenchDataset, RecordProvenance } from './merge.js';
import {
  computeFinancialRatios,
  computeSectorPeerBenchmarks,
  type FinancialRatios,
  type SectorPeerBenchmarks,
} from './ratios.js';
import type { CfDesk, FinancialAnnual, FiscalFlow, MacroFrdlaParams, SoeMaster } from './schema.js';
import { buildLegalSearchIndex, searchLegalCorpus, type SearchHit } from './search.js';
import { changesTo, type Change } from './revisions.js';
import { periodLabel } from './values.js';

export { CASE_HEADING, PASSAGES_HEADING, parseAmountPkrB, type CaseDetails } from './briefContent.js';

export type MissionType = 'ecc_summary' | 'board_brief' | 'statement_audit' | 'desk_brief';

export type AnalystVerdict =
  | 'SUPPORTED'
  | 'CONDITIONALLY_SUPPORTED'
  | 'NOT_SUPPORTED'
  | 'ESCALATE_SPECIAL_MAJORITY'
  | 'NOT_DETERMINED';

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
  /** Year of the financial statements. Defaults to the latest full year on record. */
  readonly fiscalYear?: number;
  /** Year of the FRDLA figures. Defaults to the latest year with GDP, flow and stock. */
  readonly macroFiscalYear?: number;
  readonly date?: string;
  readonly actionType?: ComplianceActionType;
  readonly boardAgendaItems?: readonly BoardAgendaItem[];
  readonly proposedGuarantee?: ProposedGuaranteeInput;
  readonly isUncompensatedMandate?: boolean;
  readonly fundAssetUse?: FundAssetUse;
  readonly customFinancial?: FinancialAnnual;
  readonly queryKeywords?: readonly string[];
  /** Used only for the company it was typed for. */
  readonly caseDetails?: CaseDetails;
  /** Limits of the data that the host knows of, listed with the brief's own. */
  readonly dataNotes?: readonly string[];
}

export interface AnalystResult {
  readonly missionType: MissionType;
  readonly verdict: AnalystVerdict;
  readonly auditTrail: readonly AuditStep[];
  readonly ratios: FinancialRatios | null;
  readonly peerBenchmarks: SectorPeerBenchmarks | null;
  readonly anomalies: readonly AnomalyFlag[];
  /** Diagnostics that could not be run on the available data. */
  readonly uncheckedDiagnostics: readonly string[];
  readonly compliance: ComplianceGateResult;
  readonly legalHits: readonly SearchHit[];
  readonly brief: ComposedBrief;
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
  unchecked: readonly string[],
): AnalystVerdict {
  if (compliance.overallStatus === 'FAIL') {
    return 'NOT_SUPPORTED';
  }
  if (compliance.requiresSpecialMajority) {
    return 'ESCALATE_SPECIAL_MAJORITY';
  }
  // Rules that were all switched off decide nothing.
  const assessed = compliance.gates.some((g) => g.sourceLayer === 'public_statute' && g.status !== 'NOT_APPLICABLE');
  if (!assessed) return 'NOT_DETERMINED';
  // A rule set aside with a point still open (e.g. the voting rule) decides nothing.
  if (compliance.gates.some((g) => g.status === 'NOT_APPLICABLE' && g.missingInputs.length > 0)) {
    return 'NOT_DETERMINED';
  }
  // Skipped checks never produce a supportive verdict, conditional or otherwise.
  if (!compliance.isComplete || compliance.overallStatus === 'NOT_CHECKED' || unchecked.length > 0) {
    return 'NOT_DETERMINED';
  }
  const hasCriticalAnomaly = anomalies.some((a) => a.severity === 'critical');
  if (compliance.overallStatus === 'WARNING' || hasCriticalAnomaly || compliance.requiredActions.length > 0) {
    return 'CONDITIONALLY_SUPPORTED';
  }
  return 'SUPPORTED';
}

interface MissionData {
  readonly isPortfolio: boolean;
  readonly fiscalYear: number | null;
  readonly periodType: FinancialAnnual['period_type'];
  readonly macro: MacroFrdlaParams | null;
  readonly soe: SoeMaster | null;
  readonly financial: FinancialAnnual | null;
  readonly flow: FiscalFlow | null;
  readonly customFinancial: FinancialAnnual | undefined;
  readonly proposedGuarantee: ProposedGuaranteeInput | undefined;
  /** Inputs that belong to another entity and were not used. */
  readonly rejected: readonly string[];
}

/** Entity-specific inputs are used only for the entity they belong to. */
function acceptEntityInputs(
  request: AnalystMissionRequest,
  soe: SoeMaster | null,
  isPortfolio: boolean,
): Pick<MissionData, 'customFinancial' | 'proposedGuarantee' | 'rejected'> {
  if (isPortfolio) return { customFinancial: undefined, proposedGuarantee: undefined, rejected: [] };
  const custom = request.customFinancial;
  const proposal = request.proposedGuarantee;
  const customOk = custom !== undefined && custom.soe_id === soe?.soe_id;
  const proposalOk = proposal !== undefined && (!proposal.soeId || proposal.soeId === soe?.soe_id);
  const target = soe?.short_name ?? 'this brief';
  return {
    customFinancial: customOk ? custom : undefined,
    proposedGuarantee: proposalOk ? proposal : undefined,
    rejected: [
      ...(custom && !customOk ? [`Uploaded statement for "${custom.soe_id}" not used: it does not belong to ${target}`] : []),
      ...(proposal && !proposalOk ? [`Proposed guarantee for "${proposal.soeId}" not used: it does not belong to ${target}`] : []),
    ],
  };
}

/** An amount typed in the case form is the guarantee under consideration. */
function proposalFrom(
  request: AnalystMissionRequest,
  actionType: ComplianceActionType,
): ProposedGuaranteeInput | undefined {
  const details = request.caseDetails;
  if (actionType !== 'Sovereign_Guarantee' || !details || details.soeId !== request.soeId) {
    return request.proposedGuarantee;
  }
  // Testing some other figure than the one on screen would mislead.
  if (details.unreadAmount) return undefined;
  const amount = details.amountPkrB;
  if (!amount || amount <= 0) return request.proposedGuarantee;
  // A relief weighting applied to another amount does not carry over to this one.
  const carried =
    request.proposedGuarantee?.amountPkrB === amount ? request.proposedGuarantee.riskWeightPct : undefined;
  return {
    ...request.proposedGuarantee,
    soeId: details.soeId,
    amountPkrB: amount,
    riskWeightPct: details.riskWeightPct ?? carried,
  };
}

function selectMissionData(
  request: AnalystMissionRequest,
  dataset: MergedWorkbenchDataset,
): MissionData {
  const isPortfolio = request.missionType === 'desk_brief';
  const soe =
    !isPortfolio && request.soeId
      ? (dataset.soes_master.find((s) => s.soe_id === request.soeId) ?? null)
      : null;
  const inputs = acceptEntityInputs(request, soe, isPortfolio);
  const custom = inputs.customFinancial;
  const fiscalYear =
    custom?.fiscal_year ??
    request.fiscalYear ??
    latestFinancialYear(dataset.financials_annual, soe?.soe_id);
  const periodType = custom?.period_type ?? 'FY';
  const onRecord = soe && fiscalYear !== null;
  return {
    ...inputs,
    isPortfolio,
    fiscalYear,
    periodType,
    macro: selectMacro(dataset, request.macroFiscalYear),
    soe,
    financial: custom ?? (onRecord ? findFullYear(dataset, soe.soe_id, fiscalYear) : null),
    flow: onRecord ? findFlow(dataset, soe.soe_id, fiscalYear, periodType) : null,
  };
}

interface Diagnostics {
  readonly ratios: FinancialRatios | null;
  readonly peerBenchmarks: SectorPeerBenchmarks | null;
  readonly anomalies: readonly AnomalyFlag[];
  readonly unchecked: readonly string[];
  readonly scopeNotes: readonly string[];
  readonly anyTestRun?: boolean;
  readonly omittedFlags?: number;
  readonly audit: Omit<AuditStep, 'step'> | null;
}

const NO_DIAGNOSTICS: Diagnostics = {
  ratios: null,
  peerBenchmarks: null,
  anomalies: [],
  unchecked: [],
  scopeNotes: [],
  audit: null,
};

function entityDiagnostics(
  dataset: MergedWorkbenchDataset,
  data: MissionData,
): Diagnostics {
  const { financial, flow, soe } = data;
  if (!financial) {
    const year = data.fiscalYear === null ? 'any year' : `FY${data.fiscalYear}`;
    return {
      ...NO_DIAGNOSTICS,
      unchecked: [`All financial diagnostics: no full-year statement for ${year}`],
      scopeNotes: soe ? offRecordNotes(dataset, soe.soe_id, data.fiscalYear) : [],
    };
  }
  const ratios = computeFinancialRatios(financial, flow);
  const peerBenchmarks = soe
    ? computeSectorPeerBenchmarks(soe.sector, financial.fiscal_year, dataset.soes_master, dataset.financials_annual, dataset.fiscal_flows, soe.soe_id)
    : null;
  const anomalies = soe ? detectFinancialAnomalies(soe, financial, flow, peerBenchmarks) : [];
  const provenance: RecordProvenance =
    data.customFinancial || financial.data_status === 'internal_overlay' ? 'internal_overlay' : 'public';
  return {
    ratios,
    peerBenchmarks,
    anomalies,
    unchecked: listUncheckedDiagnostics(financial, flow, peerBenchmarks),
    scopeNotes: [
      ...(soe ? periodNotes(dataset, soe.soe_id, financial.fiscal_year, financial.period_type) : []),
      ...(financial.source_note ? [`Note on the FY${financial.fiscal_year} statement: ${financial.source_note}`] : []),
    ],
    anyTestRun:
      Boolean(financial.audit_opinion) ||
      Object.entries(ratios).some(([key, value]) => typeof value === 'number' && key !== 'fiscal_year'),
    audit: {
      tool: 'ratios.computeFinancialRatios & detectFinancialAnomalies',
      inputsSummary: `${financial.soe_id} FY${financial.fiscal_year}${data.customFinancial ? ' (custom upload)' : ''}`,
      outputsSummary: `DSCR=${fmtRatio(ratios.dscr, 'x')}, ICR=${fmtRatio(ratios.interestCoverage, 'x')}, CR=${fmtRatio(ratios.currentRatio, 'x')}, anomalies=${anomalies.length}`,
      provenance: [provenance],
    },
  };
}

function deskDiagnostics(
  request: AnalystMissionRequest,
  dataset: MergedWorkbenchDataset,
  fiscalYear: number | null,
): Diagnostics {
  if (fiscalYear === null) {
    return { ...NO_DIAGNOSTICS, unchecked: ['Portfolio scan: no full-year statement on record'] };
  }
  const scope = scopeToDesk(dataset.soes_master, request.desk);
  const scan = scanPortfolio(dataset, scope.soes, fiscalYear);
  return {
    ...NO_DIAGNOSTICS,
    ...scan,
    scopeNotes: [
      coverageStatement(dataset.soes_master, fiscalYear),
      ...(scope.note ? [scope.note] : []),
      ...scan.notes,
    ],
    anyTestRun: scan.scanned > 0,
    omittedFlags: scan.omitted,
    audit: {
      tool: 'ratios.portfolioAnomalyScan',
      inputsSummary: `Desk=${request.desk ?? 'all'}, SOEs=${scope.soes.length}, FY${fiscalYear}`,
      outputsSummary: `Critical anomaly flags across the portfolio scanned: ${scan.anomalies.length}`,
      provenance: ['public'],
    },
  };
}

function searchTermsFor(
  request: AnalystMissionRequest,
  actionType: ComplianceActionType,
  soe: SoeMaster | null,
): readonly string[] {
  return [
    ...(request.queryKeywords ?? []),
    actionType === 'Portfolio_Review' ? 'SOE Act governance fiscal risk CMU CCoSOE' : actionType.replace(/_/g, ' '),
    ...(request.missionType === 'desk_brief' ? [] : (request.boardAgendaItems ?? [])).map((i) => i.replace(/_/g, ' ')),
    ...(soe?.in_pswf_schedule_i ? ['pswf'] : []),
    ...(soe?.ifrs_regime ? [soe.ifrs_regime] : []),
  ];
}

function runSearch(
  dataset: MergedWorkbenchDataset,
  searchTerms: readonly string[],
  changes: ReadonlyMap<string, readonly Change[]>,
) {
  const searchIndex = buildLegalSearchIndex(dataset.statutory_corpus, dataset.internal_circulars, changes);
  const query = searchTerms.join(' ').trim() || 'SOE Act FRDLA PFM compliance';
  const hits = searchLegalCorpus(searchIndex, query, { limit: 6 });
  const internal = hits.filter((h) => h.sourceLayer === 'internal_om').length;
  const audit: Omit<AuditStep, 'step'> = {
    tool: 'search.searchLegalCorpus',
    inputsSummary: `query="${query}"`,
    outputsSummary: `${hits.length} ranked hits (${internal} internal OM)`,
    provenance: internal > 0 ? ['public_statute', 'internal_overlay'] : ['public_statute'],
  };
  return { hits, audit };
}

/**
 * Deterministic in-browser analyst engine & Finance Division brief composer.
 * Zero network calls, zero LLM calls, full tool audit trail.
 */
export function runAnalystMission(
  request: AnalystMissionRequest,
  dataset: MergedWorkbenchDataset,
): AnalystResult {
  const actionType = defaultActionForMission(request.missionType, request.actionType);
  const data = selectMissionData(
    { ...request, proposedGuarantee: proposalFrom(request, actionType) },
    dataset,
  );
  const { soe: targetSoe, financial, macro } = data;
  const base = data.isPortfolio
    ? deskDiagnostics(request, dataset, data.fiscalYear)
    : entityDiagnostics(dataset, data);
  const facilities = data.isPortfolio
    ? []
    : dataset.debt_and_guarantees.filter((r) => r.soe_id === targetSoe?.soe_id);
  const facilityNotes =
    targetSoe && !data.isPortfolio && facilities.length === 0
      ? [`No existing borrowing or guarantee record for ${targetSoe.short_name}; that is not evidence that there is none.`]
      : [];
  const diagnostics: Diagnostics = {
    ...base,
    unchecked: [...data.rejected, ...base.unchecked],
    scopeNotes: [...data.rejected, ...base.scopeNotes, ...facilityNotes],
  };
  // Agenda items belong to one company's board, so a portfolio brief has none.
  const agenda = data.isPortfolio ? [] : (request.boardAgendaItems ?? []);
  const searchTerms = searchTermsFor(request, actionType, targetSoe);

  const compliance = evaluateComplianceGate({
    actionType,
    soe: targetSoe,
    governance: targetSoe
      ? (dataset.governance_compliance.find(
          (g) => g.soe_id === targetSoe.soe_id && g.fiscal_year === data.fiscalYear,
        ) ?? null)
      : null,
    macro,
    proposedGuarantee: data.proposedGuarantee,
    boardAgendaItems: agenda,
    portfolio: data.isPortfolio ? { desk: request.desk } : undefined,
    isUncompensatedMandate: request.isUncompensatedMandate,
    // A portfolio brief proposes no transaction on any one asset.
    fundAssetUse: data.isPortfolio ? undefined : request.fundAssetUse,
    internalCirculars: dataset.internal_circulars,
    customRules: dataset.custom_rules,
    keywords: searchTerms,
  });
  // Documents tied to another company play no part in this one's brief.
  const documents = dataset.internal_circulars.filter((d) => concernsEntity(d, targetSoe?.soe_id));
  const search = runSearch(
    { ...dataset, internal_circulars: documents },
    searchTerms,
    changesTo(dataset.internal_circulars, { soeId: targetSoe?.soe_id }),
  );
  const matchedDocuments = compliance.matchedCirculars.flatMap((m) =>
    documents.filter((d) => d.circular_id === m.circular_id),
  );
  const caseInHand =
    targetSoe && request.caseDetails?.soeId === targetSoe.soe_id ? caseSection(request.caseDetails) : null;
  const passages = passagesSection(
    {
      matched: matchedDocuments,
      unmatched: documents.filter((d) => !matchedDocuments.includes(d)),
      leftOut: data.isPortfolio ? dataset.internal_circulars.filter((d) => d.applicable_soes.length > 0).length : 0,
      all: dataset.internal_circulars,
      soeId: targetSoe?.soe_id,
    },
    searchTerms,
  );

  const complianceAudit: Omit<AuditStep, 'step'> = {
    tool: 'compliance.evaluateComplianceGate',
    inputsSummary: `action=${actionType}, soe=${targetSoe?.soe_id ?? 'portfolio'}, agenda=[${agenda.join(', ')}]`,
    outputsSummary: `overall=${compliance.overallStatus}, gates=${compliance.gates.length}, notChecked=${compliance.uncheckedGateIds.length}, matchedOMs=${compliance.matchedCirculars.length}`,
    provenance: compliance.matchedCirculars.length > 0 ? ['public_statute', 'internal_overlay'] : ['public_statute'],
  };
  const auditTrail = [diagnostics.audit, complianceAudit, search.audit]
    .filter((a): a is Omit<AuditStep, 'step'> => a !== null)
    .map((a, i) => ({ step: i + 1, ...a }));

  const verdict = deriveVerdict(compliance, diagnostics.anomalies, diagnostics.unchecked);
  const desk: CfDesk | 'CMU' = request.desk ?? targetSoe?.cf_desk ?? 'CMU';
  const subjectTarget = targetSoe ? `${targetSoe.name} (${targetSoe.short_name})` : `${desk} Portfolio`;
  const yearLabel =
    data.fiscalYear === null ? 'year not reported' : periodLabel(data.fiscalYear, data.periodType);

  const tables = [
    ...(financial && diagnostics.ratios ? [ratioTable(financial, diagnostics.ratios, diagnostics.peerBenchmarks)] : []),
    ...(compliance.frdlaEvaluation ? [frdlaTable(compliance.frdlaEvaluation)] : []),
    ...(facilities.length > 0 ? [facilityTable(facilities)] : []),
  ];

  const briefBase: Omit<ComposedBrief, 'markdown'> = {
    title: missionDisplayTitle(request.missionType),
    fileRef: `F.No. [to be assigned] (${desk}/${data.fiscalYear ?? '-'}/${request.missionType.toUpperCase()})`,
    date: request.date ?? new Date().toISOString().slice(0, 10),
    desk,
    subject: `${missionDisplayTitle(request.missionType)} — ${subjectTarget} (${yearLabel})`,
    executiveSummary: executiveSummary({ verdict, subjectTarget, actionType, compliance, diagnostics, financial, isPortfolio: data.isPortfolio }),
    sections: [
      ...(caseInHand ? [caseInHand] : []),
      ...buildSections(verdict, compliance, diagnostics, [...diagnostics.scopeNotes, ...(request.dataNotes ?? [])]),
      ...(passages ? [passages] : []),
    ],
    tables,
    citations: [
      ...compliance.gates.map((g) => `[${g.sourceLayer}] ${g.statute} — ${g.sectionRef}${g.clauseIds.length > 0 ? ` (clauses: ${g.clauseIds.join(', ')})` : ''}`),
      ...search.hits.map((h) => `[${h.documentType ? DOCUMENT_TYPE_LABELS[h.documentType] : h.sourceLayer}] ${h.citationRef}: ${h.title}`),
      ...sourceCitations(financial, data.flow, compliance.frdlaEvaluation ? macro : null),
    ],
  };

  return {
    missionType: request.missionType,
    verdict,
    auditTrail,
    ratios: diagnostics.ratios,
    peerBenchmarks: diagnostics.peerBenchmarks,
    anomalies: diagnostics.anomalies,
    uncheckedDiagnostics: diagnostics.unchecked,
    compliance,
    legalHits: search.hits,
    brief: {
      ...briefBase,
      markdown: renderMarkdown(briefBase),
    },
  };
}
