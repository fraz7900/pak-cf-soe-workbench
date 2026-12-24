import { evaluateFrdlaHeadroom, type FrdlaHeadroomResult, type ProposedGuaranteeInput } from './frdla.js';
import type { CustomComplianceRule } from './merge.js';
import type {
  GovernanceCompliance,
  InternalCircular,
  MacroFrdlaParams,
  SensitivityLevel,
  SoeMaster,
} from './schema.js';

export type ComplianceActionType =
  | 'Sovereign_Guarantee'
  | 'PSO_Subsidy'
  | 'Equity_Injection'
  | 'CDL_Restructuring'
  | 'Board_Agenda'
  | 'Portfolio_Review';

export type BoardAgendaItem =
  | 'CEO_Appointment_Removal'
  | 'SCI_Business_Plan'
  | 'Annual_Budget'
  | 'Sale_Sizeable_Assets'
  | 'Routine_Operations';

export type ComplianceGateStatus = 'PASS' | 'WARNING' | 'FAIL' | 'ESCALATE_VETO';

export interface ComplianceGateCheck {
  readonly gateId: string;
  readonly statute: string;
  readonly sectionRef: string;
  readonly status: ComplianceGateStatus;
  readonly title: string;
  readonly finding: string;
  readonly requiredAction: string | null;
  readonly sourceLayer: 'public_statute' | 'internal_om';
  readonly sensitivity: 'Public' | SensitivityLevel;
}

export interface MatchedInternalCircular {
  readonly circular_id: string;
  readonly om_reference: string;
  readonly title: string;
  readonly issue_date: string;
  readonly sensitivity: SensitivityLevel;
  readonly matchReason: string;
  readonly precedenceBoost: number;
}

export interface ComplianceGateInput {
  readonly actionType: ComplianceActionType;
  readonly soe?: SoeMaster | null;
  readonly governance?: GovernanceCompliance | null;
  readonly macro?: MacroFrdlaParams | null;
  readonly proposedGuarantee?: ProposedGuaranteeInput;
  readonly boardAgendaItems?: readonly BoardAgendaItem[];
  readonly isUncompensatedMandate?: boolean;
  readonly internalCirculars?: readonly InternalCircular[];
  readonly customRules?: readonly CustomComplianceRule[];
  readonly keywords?: readonly string[];
}

export interface ComplianceGateResult {
  readonly overallStatus: ComplianceGateStatus;
  readonly requiresNomineeVetoCheck: boolean;
  readonly hasRestrictedInternalCircular: boolean;
  readonly gates: readonly ComplianceGateCheck[];
  readonly matchedCirculars: readonly MatchedInternalCircular[];
  readonly frdlaEvaluation: FrdlaHeadroomResult | null;
  readonly requiredActions: readonly string[];
}

const RESERVED_AGENDA_ITEMS: ReadonlySet<BoardAgendaItem> = new Set([
  'CEO_Appointment_Removal',
  'SCI_Business_Plan',
  'Annual_Budget',
  'Sale_Sizeable_Assets',
]);

function worstGateStatus(statuses: readonly ComplianceGateStatus[]): ComplianceGateStatus {
  if (statuses.includes('ESCALATE_VETO')) return 'ESCALATE_VETO';
  if (statuses.includes('FAIL')) return 'FAIL';
  if (statuses.includes('WARNING')) return 'WARNING';
  return 'PASS';
}

function matchInternalCirculars(
  input: ComplianceGateInput,
): readonly MatchedInternalCircular[] {
  const circulars = input.internalCirculars ?? [];
  const targetDesk = input.soe?.cf_desk;
  const targetSoeId = input.soe?.soe_id;
  const keywords = (input.keywords ?? []).map((k) => k.trim().toLowerCase()).filter(Boolean);
  const actionKeyword = input.actionType.replace(/_/g, ' ').toLowerCase();

  const matches: MatchedInternalCircular[] = [];
  for (const circ of circulars) {
    const reasons: string[] = [];
    let boost = 1;

    if (targetDesk && circ.applicable_desks.includes(targetDesk)) {
      reasons.push(`Applies to desk ${targetDesk}`);
      boost += 1;
    }
    if (targetSoeId && circ.applicable_soes.includes(targetSoeId)) {
      reasons.push(`Explicitly references SOE ${targetSoeId}`);
      boost += 2;
    }

    const haystack = `${circ.title} ${circ.body_text} ${circ.om_reference}`.toLowerCase();
    const matchedKws = keywords.filter((kw) => haystack.includes(kw));
    if (matchedKws.length > 0) {
      reasons.push(`Keyword match: ${matchedKws.join(', ')}`);
      boost += matchedKws.length;
    } else if (haystack.includes(actionKeyword)) {
      reasons.push(`Matches action "${input.actionType}"`);
      boost += 1;
    }

    if (reasons.length > 0) {
      matches.push({
        circular_id: circ.circular_id,
        om_reference: circ.om_reference,
        title: circ.title,
        issue_date: circ.issue_date,
        sensitivity: circ.sensitivity,
        matchReason: reasons.join('; '),
        precedenceBoost: boost,
      });
    }
  }

  return matches.sort((a, b) => b.precedenceBoost - a.precedenceBoost || b.issue_date.localeCompare(a.issue_date));
}

function evaluateIfrsGate(soe: SoeMaster, governance?: GovernanceCompliance | null): ComplianceGateCheck {
  const auditNote =
    governance && !governance.internal_audit_sec19_20_compliant
      ? ' Internal audit function (SOE Act Sec. 19–20) is flagged NON-COMPLIANT.'
      : ' SOE Act Sec. 19–20 internal audit mandate remains applicable.';

  const compliant = governance ? governance.ifrs_oct2026_compliant : true;

  if (soe.ifrs_regime === 'SBP_BCO1962') {
    return {
      gateId: 'SOE-POL-P31-SBP',
      statute: 'SOE Policy 2023 (Amended Oct 2, 2026)',
      sectionRef: 'Amended Para 31 — SBP Proviso',
      status: compliant && (governance?.internal_audit_sec19_20_compliant ?? true) ? 'PASS' : 'WARNING',
      title: 'SBP Banking Companies Ordinance 1962 Precedence',
      finding: `${soe.short_name} is subject to SBP/BCO 1962 prudential reporting precedence over conflicting general IFRS standards.${auditNote}`,
      requiredAction: compliant
        ? null
        : 'Confirm statutory reporting alignment with SBP prudential regulations and Sec. 19–20 internal audit.',
      sourceLayer: 'public_statute',
      sensitivity: 'Public',
    };
  }

  if (soe.ifrs_regime === 'AGP_Statutory') {
    return {
      gateId: 'SOE-POL-P31-AGP',
      statute: 'SOE Policy 2023 (Amended Oct 2, 2026)',
      sectionRef: 'Amended Para 31 — Statutory Proviso',
      status: compliant && (governance?.internal_audit_sec19_20_compliant ?? true) ? 'PASS' : 'WARNING',
      title: 'AGP Statutory SOE Financial Management Framework',
      finding: `${soe.short_name} follows the jointly prescribed Finance Division / AGP Financial Management Framework.${auditNote}`,
      requiredAction: compliant
        ? null
        : 'Verify AGP statutory framework compliance and enforce SOE Act Sec. 19–20 internal audit committee reporting.',
      sourceLayer: 'public_statute',
      sensitivity: 'Public',
    };
  }

  return {
    gateId: 'SOE-POL-P31-SECP',
    statute: 'SOE Policy 2023 (Amended Oct 2, 2026)',
    sectionRef: 'Amended Para 31 / Companies Act Sec. 225',
    status: compliant && (governance?.internal_audit_sec19_20_compliant ?? true) ? 'PASS' : 'WARNING',
    title: 'SECP IFRS Regime (Sec. 225 Companies Act 2017)',
    finding: `${soe.short_name} must apply IFRS standards as notified by SECP under Section 225 of the Companies Act, 2017.${auditNote}`,
    requiredAction: compliant
      ? null
      : 'Require updated SECP Sec. 225 IFRS compliance confirmation and Sec. 19–20 internal audit sign-off.',
    sourceLayer: 'public_statute',
    sensitivity: 'Public',
  };
}

/**
 * Evaluates all 7 statutory & internal OM compliance gates deterministically.
 */
export function evaluateComplianceGate(input: ComplianceGateInput): ComplianceGateResult {
  const gates: ComplianceGateCheck[] = [];
  const agendaItems = input.boardAgendaItems ?? [];
  const reservedSelected = agendaItems.filter((item) => RESERVED_AGENDA_ITEMS.has(item));

  // Gate 1: SOE Act Sec. 22(2) — 3/4 supermajority + nominee director affirmative vote
  const requiresNomineeVetoCheck = reservedSelected.length > 0;
  gates.push(
    requiresNomineeVetoCheck
      ? {
          gateId: 'SOE-ACT-S22-2',
          statute: 'SOE Act 2023',
          sectionRef: 'Section 22(2)',
          status: 'ESCALATE_VETO',
          title: 'Mandatory 3/4 Supermajority & Nominee Director Affirmative Vote',
          finding: `Reserved board agenda item(s) triggered: ${reservedSelected.join(', ')}. Requires 3/4 supermajority INCLUDING the Federal Government nominee director’s affirmative vote.`,
          requiredAction:
            'Obtain written briefing/clearance from Finance Division prior to voting; nominee director veto applies.',
          sourceLayer: 'public_statute',
          sensitivity: 'Public',
        }
      : {
          gateId: 'SOE-ACT-S22-2',
          statute: 'SOE Act 2023',
          sectionRef: 'Section 22(2)',
          status: 'PASS',
          title: 'Section 22(2) Reserved Matters Check',
          finding: 'No reserved board agenda items flagged under Section 22(2).',
          requiredAction: null,
          sourceLayer: 'public_statute',
          sensitivity: 'Public',
        },
  );

  // Gate 2: SOE Act Sec. 7 & Schedule II — Written PSO Agreement
  const psoTriggered = input.actionType === 'PSO_Subsidy' || Boolean(input.isUncompensatedMandate);
  if (psoTriggered) {
    const psoStatus = input.governance?.pso_agreement_signed ?? 'No';
    const isSigned = psoStatus === 'Yes';
    gates.push({
      gateId: 'SOE-ACT-S7-PSO',
      statute: 'SOE Act 2023',
      sectionRef: 'Section 7 & Schedule II',
      status: isSigned ? 'PASS' : 'FAIL',
      title: 'Mandatory Written PSO Agreement & Full Compensation',
      finding: isSigned
        ? 'Formal Schedule II written PSO Agreement is on record.'
        : `PSO subsidy or uncompensated mandate requested without a signed Schedule II written PSO Agreement (current status: ${psoStatus}).`,
      requiredAction: isSigned
        ? null
        : 'Execute a written Schedule II PSO Agreement defining objectives, cost basis, KPIs, and full federal compensation before disbursement.',
      sourceLayer: 'public_statute',
      sensitivity: 'Public',
    });
  }

  // Gate 3: SOE Policy Oct 2, 2026 Amended Para 31 (IFRS regime + Sec. 19–20 internal audit)
  if (input.soe) {
    gates.push(evaluateIfrsGate(input.soe, input.governance));
  }

  // Gate 4: FRDLA 2005 (2% flow / 10% stock)
  let frdlaEvaluation: FrdlaHeadroomResult | null = null;
  if (input.macro && (input.actionType === 'Sovereign_Guarantee' || input.proposedGuarantee)) {
    frdlaEvaluation = evaluateFrdlaHeadroom(input.macro, input.proposedGuarantee);
    const frdlaGateStatus: ComplianceGateStatus =
      frdlaEvaluation.status === 'BREACH'
        ? 'FAIL'
        : frdlaEvaluation.status === 'WARNING'
          ? 'WARNING'
          : 'PASS';
    gates.push({
      gateId: 'FRDLA-2005-S3',
      statute: 'FRDLA 2005 (Amended)',
      sectionRef: 'Section 3 (2% Flow / 10% Stock)',
      status: frdlaGateStatus,
      title: 'FRDLA Sovereign Guarantee Ceilings',
      finding:
        frdlaEvaluation.warnings.length > 0
          ? frdlaEvaluation.warnings.join(' ')
          : `Within statutory limits: flow ${frdlaEvaluation.flow.postProposalPctOfGdp.toFixed(2)}% (cap ${frdlaEvaluation.flow.capPctOfGdp.toFixed(1)}%), stock ${frdlaEvaluation.stock.postProposalPctOfGdp.toFixed(2)}% (cap ${frdlaEvaluation.stock.capPctOfGdp.toFixed(1)}%).`,
      requiredAction:
        frdlaGateStatus === 'FAIL'
          ? 'Reject or defer guarantee; breach requires National Assembly explanatory report under FRDLA Sections 3–5.'
          : frdlaGateStatus === 'WARNING'
            ? 'Highlight shrinking headroom (>85% utilization) to ECC / Debt Management Office.'
            : null,
      sourceLayer: 'public_statute',
      sensitivity: 'Public',
    });
  }

  // Gate 5: PFM Act 2019 Sec. 4(3) & Sec. 6
  const fiscalReleaseAction =
    input.actionType === 'Sovereign_Guarantee' ||
    input.actionType === 'PSO_Subsidy' ||
    input.actionType === 'Equity_Injection' ||
    input.actionType === 'CDL_Restructuring';
  gates.push({
    gateId: 'PFM-ACT-S4-S6',
    statute: 'PFM Act 2019',
    sectionRef: 'Section 4(3) & Section 6',
    status: fiscalReleaseAction ? 'WARNING' : 'PASS',
    title: 'Contingent Liability Disclosure & Case-by-Case Fiscal Space',
    finding: fiscalReleaseAction
      ? 'Requires case-by-case Finance Division fiscal space verification under Sec. 6 and disclosure in the Statement of Contingent Liabilities / Fiscal Risks under Sec. 4(3).'
      : 'Portfolio review action does not trigger a new Sec. 6 cash release.',
    requiredAction: fiscalReleaseAction
      ? 'Confirm budgeted allocation / fiscal space and log exposure for the Annual Budget Fiscal Risk Statement.'
      : null,
    sourceLayer: 'public_statute',
    sensitivity: 'Public',
  });

  // Gate 6: PSWF Act 2023 & 2026 Amendment Bill Sec. 5
  if (input.soe?.in_pswf_schedule_i) {
    const prohibitedAction = input.actionType === 'Sovereign_Guarantee' || input.actionType === 'CDL_Restructuring';
    gates.push({
      gateId: 'PSWF-2026-S5',
      statute: 'PSWF Act 2023 & 2026 Amendment Bill',
      sectionRef: 'Schedule I & Section 5',
      status: prohibitedAction ? 'FAIL' : 'WARNING',
      title: 'PSWF Schedule-I Entity & Sec. 5 Prohibitions',
      finding: prohibitedAction
        ? `${input.soe.short_name} is a PSWF Schedule-I entity. Section 5 of the 2026 Amendment Bill strictly prohibits PSWF borrowing, lending, guarantees, collateral pledges, and PPPs.`
        : `${input.soe.short_name} is listed in PSWF Schedule I; coordinate CF/CMU oversight with PSWF statutory governance.`,
      requiredAction: prohibitedAction
        ? 'Confirm the transaction is strictly at the operating SOE level with zero PSWF guarantee, pledge, or borrowing recourse.'
        : 'Flag dual CMU–PSWF governance coordination in the briefing note.',
      sourceLayer: 'public_statute',
      sensitivity: 'Public',
    });
  }

  // Gate 7: Internal Finance Division Circulars / OMs & Custom Rules
  const matchedCirculars = matchInternalCirculars(input);
  const hasRestrictedInternalCircular = matchedCirculars.some((c) => c.sensitivity === 'Restricted');

  for (const circ of matchedCirculars) {
    gates.push({
      gateId: `INTERNAL-OM-${circ.circular_id}`,
      statute: 'Internal Finance Division OM / Circular',
      sectionRef: circ.om_reference,
      status: circ.sensitivity === 'Restricted' ? 'WARNING' : 'PASS',
      title: circ.title,
      finding: `Matched internal circular (${circ.sensitivity}, issued ${circ.issue_date}): ${circ.matchReason}. Precedence boost +${circ.precedenceBoost}.`,
      requiredAction:
        circ.sensitivity === 'Restricted'
          ? `Apply Restricted handling controls and verify alignment with ${circ.om_reference}.`
          : null,
      sourceLayer: 'internal_om',
      sensitivity: circ.sensitivity,
    });
  }

  const customRules = input.customRules ?? [];
  const lowerKeywords = (input.keywords ?? []).map((k) => k.trim().toLowerCase());
  for (const rule of customRules) {
    const deskHit = input.soe ? rule.applicable_desks.includes(input.soe.cf_desk) : false;
    const soeHit = input.soe ? rule.applicable_soes.includes(input.soe.soe_id) : false;
    const actionHit = rule.action_types ? rule.action_types.includes(input.actionType) : false;
    const kwHit = (rule.keywords ?? []).some((rk) => lowerKeywords.includes(rk.toLowerCase()));
    if (!deskHit && !soeHit && !actionHit && !kwHit) {
      continue;
    }
    const status: ComplianceGateStatus =
      rule.severity === 'fail' ? 'FAIL' : rule.severity === 'warning' ? 'WARNING' : 'PASS';
    gates.push({
      gateId: `CUSTOM-RULE-${rule.rule_id}`,
      statute: 'Internal Custom Compliance Rule',
      sectionRef: rule.om_reference ?? rule.rule_id,
      status,
      title: rule.title,
      finding: rule.description,
      requiredAction: status === 'PASS' ? null : `Address custom rule requirement: ${rule.title}.`,
      sourceLayer: 'internal_om',
      sensitivity: rule.sensitivity,
    });
  }

  const overallStatus = worstGateStatus(gates.map((g) => g.status));
  const requiredActions = gates
    .map((g) => g.requiredAction)
    .filter((a): a is string => a !== null);

  return {
    overallStatus,
    requiresNomineeVetoCheck,
    hasRestrictedInternalCircular,
    gates,
    matchedCirculars,
    frdlaEvaluation,
    requiredActions,
  };
}
