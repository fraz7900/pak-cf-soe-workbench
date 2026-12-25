import { evaluateFrdlaHeadroom, type ProposedGuaranteeInput } from './frdla.js';
import type { FrdlaHeadroomResult } from './frdla.js';
import {
  evaluateFrdlaGate,
  evaluateFundAssetGate,
  evaluatePfmGate,
  type FundAssetUse,
} from './fiscalGates.js';
import {
  soeActDoubt,
  soeActExempt,
  withinSoeActScope,
  type ComplianceActionType,
  type ComplianceGateCheck,
  type ComplianceGateStatus,
} from './gates.js';
import {
  evaluateIfrsGate,
  evaluateCeoPolicyGate,
  evaluatePsoGate,
  evaluatePsoPolicyGate,
  evaluateReservedMattersGate,
  type BoardAgendaItem,
} from './soeActGates.js';
import { concernsEntity, DOCUMENT_TYPE_LABELS, documentTypeOf, mentions } from './documents.js';
import type { CustomComplianceRule } from './merge.js';
import { changeLabel, changesTo, type Change } from './revisions.js';
import type {
  CfDesk,
  DocumentType,
  GovernanceCompliance,
  InternalCircular,
  MacroFrdlaParams,
  SensitivityLevel,
  SoeMaster,
} from './schema.js';

export type { ComplianceActionType, ComplianceGateCheck, ComplianceGateStatus } from './gates.js';
export type { BoardAgendaItem } from './soeActGates.js';
export type { FundAssetUse } from './fiscalGates.js';

export interface MatchedInternalCircular {
  readonly circular_id: string;
  readonly om_reference: string;
  readonly title: string;
  readonly issue_date: string;
  readonly sensitivity: SensitivityLevel;
  readonly matchReason: string;
  readonly precedenceBoost: number;
  readonly documentType: DocumentType;
  /** Other uploads that change this one, or use words that may. */
  readonly changes?: readonly Change[];
}

/** A portfolio brief covers every entity; `desk` is the desk it was requested for, if any. */
export interface PortfolioScope {
  readonly desk?: CfDesk;
}

export interface ComplianceGateInput {
  readonly portfolio?: PortfolioScope;
  readonly actionType: ComplianceActionType;
  readonly soe?: SoeMaster | null;
  readonly governance?: GovernanceCompliance | null;
  readonly macro?: MacroFrdlaParams | null;
  readonly proposedGuarantee?: ProposedGuaranteeInput;
  readonly boardAgendaItems?: readonly BoardAgendaItem[];
  readonly isUncompensatedMandate?: boolean;
  /** Set only when the action would put Sovereign Wealth Fund assets up. */
  readonly fundAssetUse?: FundAssetUse;
  /** The date the action would be taken; defaults to today. */
  readonly asOf?: Date;
  readonly internalCirculars?: readonly InternalCircular[];
  readonly customRules?: readonly CustomComplianceRule[];
  readonly keywords?: readonly string[];
}

export interface ComplianceGateResult {
  readonly overallStatus: ComplianceGateStatus;
  readonly requiresSpecialMajority: boolean;
  readonly hasRestrictedInternalCircular: boolean;
  readonly gates: readonly ComplianceGateCheck[];
  /** Gates that could not be checked. A non-empty list means the result is incomplete. */
  readonly uncheckedGateIds: readonly string[];
  readonly isComplete: boolean;
  readonly matchedCirculars: readonly MatchedInternalCircular[];
  readonly frdlaEvaluation: FrdlaHeadroomResult | null;
  readonly requiredActions: readonly string[];
}

const STATUS_PRECEDENCE: readonly ComplianceGateStatus[] = [
  'FAIL',
  'ESCALATE_SPECIAL_MAJORITY',
  'WARNING',
  'NOT_CHECKED',
  'PASS',
];

function worstGateStatus(statuses: readonly ComplianceGateStatus[]): ComplianceGateStatus {
  return STATUS_PRECEDENCE.find((s) => statuses.includes(s)) ?? 'NOT_CHECKED';
}

/** Why a desk- or entity-scoped item falls within a portfolio brief, or null. */
function portfolioReason(
  portfolio: PortfolioScope | undefined,
  desks: readonly CfDesk[],
  soeIds: readonly string[],
): string | null {
  if (!portfolio) return null;
  if (desks.length > 0 && (!portfolio.desk || desks.includes(portfolio.desk))) {
    return `Desk-scoped (${desks.join(', ')}) and within this portfolio brief`;
  }
  return soeIds.length > 0 ? `Names entities within this portfolio brief: ${soeIds.join(', ')}` : null;
}

function circularMatch(
  circ: InternalCircular,
  input: ComplianceGateInput,
): MatchedInternalCircular | null {
  const desk = input.soe?.cf_desk;
  const soeId = input.soe?.soe_id;
  if (!concernsEntity(circ, soeId)) return null;
  const keywords = (input.keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean);
  const actionKeyword = input.actionType.replace(/_/g, ' ').toLowerCase();
  const haystack = `${circ.title} ${circ.body_text} ${circ.om_reference}`;
  const matchedKws = keywords.filter((kw) => mentions(haystack, kw));

  const scoped = portfolioReason(input.portfolio, circ.applicable_desks, circ.applicable_soes);
  const hits: readonly (readonly [string, number])[] = [
    ...(scoped ? [[scoped, 1] as const] : []),
    ...(desk && circ.applicable_desks.includes(desk) ? [[`Applies to desk ${desk}`, 1] as const] : []),
    ...(soeId && circ.applicable_soes.includes(soeId) ? [[`Explicitly references SOE ${soeId}`, 2] as const] : []),
    ...(matchedKws.length > 0
      ? [[`Keyword match: ${matchedKws.join(', ')}`, matchedKws.length] as const]
      : mentions(haystack, actionKeyword)
        ? [[`Matches action "${input.actionType}"`, 1] as const]
        : []),
  ];
  if (hits.length === 0) return null;

  return {
    circular_id: circ.circular_id,
    om_reference: circ.om_reference,
    title: circ.title,
    issue_date: circ.issue_date,
    sensitivity: circ.sensitivity,
    matchReason: hits.map(([reason]) => reason).join('; '),
    documentType: documentTypeOf(circ),
    precedenceBoost: hits.reduce((acc, [, boost]) => acc + boost, 1),
  };
}

function matchInternalCirculars(input: ComplianceGateInput): readonly MatchedInternalCircular[] {
  const changed = changesTo(input.internalCirculars ?? [], { soeId: input.soe?.soe_id });
  return (input.internalCirculars ?? [])
    .map((circ) => circularMatch(circ, input))
    .filter((m): m is MatchedInternalCircular => m !== null)
    .map((m) => {
      const changes = changed.get(m.circular_id);
      return changes ? { ...m, changes } : m;
    })
    .sort((a, b) => b.precedenceBoost - a.precedenceBoost || b.issue_date.localeCompare(a.issue_date));
}

function internalGate(
  gate: Omit<ComplianceGateCheck, 'sourceLayer' | 'clauseIds' | 'missingInputs'>,
  missingInputs: readonly string[] = [],
): ComplianceGateCheck {
  return { ...gate, sourceLayer: 'internal_om', clauseIds: [], missingInputs };
}

const DOCUMENT_STATUTE: Readonly<Record<DocumentType, string>> = {
  law: `${DOCUMENT_TYPE_LABELS.law} (not checked against an official text)`,
  om: 'Internal Finance Division OM / Circular',
  case_paper: `${DOCUMENT_TYPE_LABELS.case_paper} (facts, not authority)`,
};

const APPLICABILITY_REFERRAL =
  'If it is unclear whether the SOEs Act 2023 applies, the question may be referred to the Finance Division committee set up by Notification F. No. 2(16)CF-IV/2024/56 of 12 February 2024; whether that committee still sits has not been checked.';

/** A portfolio note leaves out documents tied to a company, and must say so. */
function companyDocumentsGate(input: ComplianceGateInput): ComplianceGateCheck | null {
  const tied = input.portfolio
    ? (input.internalCirculars ?? []).filter((c) => c.applicable_soes.length > 0).length
    : 0;
  if (tied === 0) return null;
  return internalGate({
    gateId: 'INTERNAL-COMPANY-DOCS',
    statute: 'Uploaded documents tied to a company',
    sectionRef: 'Portfolio scope',
    status: 'NOT_CHECKED',
    title: 'Company documents are not part of a portfolio note',
    finding: `${tied} uploaded document(s) tied to one company are left out of this portfolio note.`,
    requiredAction: "Read them with that company's own brief.",
    sensitivity: 'Internal',
  });
}

function changeWarnings(changes: readonly Change[] = []): string {
  return changes
    .map((c) => (c.stated ? ` It was entered as superseded by ${c.by}.` : ` ${changeLabel(c)}.`))
    .join('');
}

/** A matched document is a reference to read; the tool does not evaluate its content. */
function circularGate(circ: MatchedInternalCircular): ComplianceGateCheck {
  const restricted = circ.sensitivity === 'Restricted';
  const read =
    circ.documentType === 'case_paper'
      ? `Read ${circ.om_reference} and confirm the facts it states.`
      : `Read ${circ.om_reference} and confirm alignment.`;
  const next = circ.changes
    ? `First check whether ${circ.om_reference} is still in force: an upload raises a warning about it. ${read}`
    : read;
  return internalGate({
    gateId: `INTERNAL-OM-${circ.circular_id}`,
    statute: DOCUMENT_STATUTE[circ.documentType],
    sectionRef: circ.om_reference,
    // Nothing has read it, whatever its sensitivity, so it can never count as cleared.
    status: 'NOT_CHECKED',
    title: circ.title,
    finding: `Matched uploaded document (${circ.sensitivity}, dated ${circ.issue_date}): ${circ.matchReason}. Its requirements are not evaluated automatically.${changeWarnings(circ.changes)}`,
    requiredAction: restricted ? `Apply Restricted handling controls. ${next}` : next,
    sensitivity: circ.sensitivity,
  });
}

function ruleApplies(rule: CustomComplianceRule, input: ComplianceGateInput): boolean {
  const lowerKeywords = (input.keywords ?? []).map((k) => k.trim().toLowerCase());
  const desk = input.soe?.cf_desk;
  return (
    portfolioReason(input.portfolio, rule.applicable_desks, rule.applicable_soes) !== null ||
    (desk ? rule.applicable_desks.includes(desk) : false) ||
    (input.soe ? rule.applicable_soes.includes(input.soe.soe_id) : false) ||
    (rule.action_types ? rule.action_types.includes(input.actionType) : false) ||
    (rule.keywords ?? []).some((rk) => lowerKeywords.includes(rk.toLowerCase()))
  );
}

const RULE_STATUS: Readonly<Record<CustomComplianceRule['severity'], ComplianceGateStatus>> = {
  fail: 'FAIL',
  warning: 'WARNING',
  // The tool does not evaluate the rule, so a 'pass' severity cannot clear anything.
  pass: 'NOT_CHECKED',
};

function customRuleGate(rule: CustomComplianceRule): ComplianceGateCheck {
  return internalGate({
    gateId: `CUSTOM-RULE-${rule.rule_id}`,
    statute: 'Internal Custom Compliance Rule',
    sectionRef: rule.om_reference ?? rule.rule_id,
    status: RULE_STATUS[rule.severity],
    title: rule.title,
    finding: rule.description,
    requiredAction: `Address custom rule requirement: ${rule.title}.`,
    sensitivity: rule.sensitivity,
  });
}

/** Desk-scoped rules cannot be matched for an entity with no verified desk assignment. */
function unmatchedDeskGate(
  input: ComplianceGateInput,
  matched: ReadonlySet<string>,
): ComplianceGateCheck | null {
  if (!input.soe || input.soe.cf_desk) return null;
  const rules = (input.customRules ?? []).filter(
    (r) => r.applicable_desks.length > 0 && !matched.has(r.rule_id),
  );
  const documents = (input.internalCirculars ?? []).filter(
    (c) => !matched.has(c.circular_id) && concernsEntity(c, input.soe?.soe_id),
  );
  if (rules.length + documents.length === 0) return null;
  const unread =
    documents.length > 0
      ? ` The words looked for were not found in: ${documents.map((d) => d.om_reference).join(', ')}.`
      : '';
  return internalGate(
    {
      gateId: 'INTERNAL-DESK-SCOPE',
      statute: 'Uploaded documents and desk-scoped rules',
      sectionRef: 'Desk applicability',
      status: 'NOT_CHECKED',
      title: 'Internal items could not be matched',
      finding: `${rules.length + documents.length} item(s) could not be matched: no verified desk assignment exists for ${input.soe.short_name}.${unread}`,
      requiredAction: 'Read the unmatched documents and desk-scoped rules for this entity.',
      sensitivity: 'Internal',
    },
    ['CF desk assignment'],
  );
}

function statutoryGates(
  input: ComplianceGateInput,
  frdla: FrdlaHeadroomResult | null,
): readonly (ComplianceGateCheck | null)[] {
  const psoTriggered = input.actionType === 'PSO_Subsidy' || Boolean(input.isUncompensatedMandate);
  const guaranteeTriggered =
    input.actionType === 'Sovereign_Guarantee' || Boolean(input.proposedGuarantee);
  const exempt = soeActExempt(input.soe);
  const agenda = input.boardAgendaItems ?? [];
  const psoGate = () =>
    exempt ? evaluatePsoPolicyGate(input.governance) : evaluatePsoGate(input.governance, input.soe);
  const soeActGates = [
    evaluateReservedMattersGate(agenda),
    psoTriggered ? psoGate() : null,
    input.soe ? evaluateIfrsGate(input.soe, input.governance) : null,
    exempt && agenda.includes('CEO_Appointment_Removal') ? evaluateCeoPolicyGate() : null,
  ];
  return [
    ...soeActGates.map((gate) => (gate ? withinSoeActScope(gate, input.soe) : null)),
    guaranteeTriggered ? evaluateFrdlaGate(frdla, input.asOf) : null,
    evaluatePfmGate(input.actionType),
    evaluateFundAssetGate(input.fundAssetUse),
  ];
}

/**
 * Evaluates the statutory and internal compliance gates deterministically.
 */
export function evaluateComplianceGate(input: ComplianceGateInput): ComplianceGateResult {
  const guaranteeTriggered =
    input.actionType === 'Sovereign_Guarantee' || Boolean(input.proposedGuarantee);
  const frdlaEvaluation =
    input.macro && guaranteeTriggered
      ? evaluateFrdlaHeadroom(input.macro, input.proposedGuarantee)
      : null;

  const matchedCirculars = matchInternalCirculars(input);
  const appliedRules = (input.customRules ?? []).filter((rule) => ruleApplies(rule, input));
  const matchedIds = new Set([
    ...matchedCirculars.map((c) => c.circular_id),
    ...appliedRules.map((r) => r.rule_id),
  ]);

  const gates = [
    ...statutoryGates(input, frdlaEvaluation),
    ...matchedCirculars.map(circularGate),
    ...appliedRules.map(customRuleGate),
    unmatchedDeskGate(input, matchedIds),
    companyDocumentsGate(input),
  ].filter((g): g is ComplianceGateCheck => g !== null);

  const uncheckedGateIds = gates.filter((g) => g.status === 'NOT_CHECKED').map((g) => g.gateId);

  return {
    overallStatus: worstGateStatus(gates.map((g) => g.status)),
    requiresSpecialMajority: gates.some((g) => g.status === 'ESCALATE_SPECIAL_MAJORITY'),
    hasRestrictedInternalCircular: matchedCirculars.some((c) => c.sensitivity === 'Restricted'),
    gates,
    uncheckedGateIds,
    isComplete: uncheckedGateIds.length === 0,
    matchedCirculars,
    frdlaEvaluation,
    requiredActions: [
      ...new Set(gates.map((g) => g.requiredAction).filter((a): a is string => a !== null)),
      // Only where the record leaves it open; an exemption already established is not reopened.
      ...(input.soe && !soeActExempt(input.soe) && soeActDoubt(input.soe) ? [APPLICABILITY_REFERRAL] : []),
    ],
  };
}
