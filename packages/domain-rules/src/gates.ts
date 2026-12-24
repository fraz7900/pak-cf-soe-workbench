/**
 * Shared gate types. Two rules hold for every gate:
 * 1. A gate whose data is missing is NOT_CHECKED and names what is missing.
 * 2. A statutory gate names the clause ids it applies, and says no more than they do.
 */
import type { SensitivityLevel, SoeMaster } from './schema.js';

export type ComplianceActionType =
  | 'Sovereign_Guarantee'
  | 'PSO_Subsidy'
  | 'Equity_Injection'
  | 'CDL_Restructuring'
  | 'Board_Agenda'
  | 'Portfolio_Review';

export type ComplianceGateStatus =
  | 'PASS'
  | 'WARNING'
  | 'FAIL'
  | 'ESCALATE_SPECIAL_MAJORITY'
  | 'NOT_CHECKED'
  | 'NOT_APPLICABLE';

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
  /** Ids of the clauses in the statutory corpus that this gate applies. Empty for internal gates. */
  readonly clauseIds: readonly string[];
  readonly missingInputs: readonly string[];
}

export type StatutoryGateDraft = Omit<
  ComplianceGateCheck,
  'sourceLayer' | 'sensitivity' | 'missingInputs'
> & { readonly missingInputs?: readonly string[] };

export function statutoryGate(draft: StatutoryGateDraft): ComplianceGateCheck {
  return {
    ...draft,
    requiredAction:
      draft.requiredAction ??
      (draft.status === 'NOT_CHECKED'
        ? `Check ${draft.statute} ${draft.sectionRef} manually before relying on this brief.`
        : null),
    sourceLayer: 'public_statute',
    sensitivity: 'Public',
    missingInputs: draft.missingInputs ?? [],
  };
}

/** The Fund's own record in the entity list. */
export const PSWF_SOE_ID = 'pswf';

const EXEMPTION_CLAUSE_IDS = [
  'PSWF-ACT-S49-50-EXEMPTIONS',
  'PSWF-ACT-S9-2-TRANSFER',
  'PSWF-ACT-SCHED1',
] as const;

export const POLICY_STATUTE = 'SOE Policy 2023';

const SCOPE_CLAUSE_IDS = ['SOE-ACT-S3-SCOPE', 'SOE-ACT-SCHED1'] as const;

/** Entities named in SOE Act Schedule I, to which the Act is extended under s.3(2). */
const SOE_ACT_SCHEDULE_I: readonly string[] = ['pak-railways', 'pak-post', 'passco', 'pso'];

interface ScopeDoubt {
  readonly reason: string;
  readonly missing: string;
  readonly clauseIds: readonly string[];
}

/** Why it is not established that the SOE Act applies, or null when the record shows it does. */
export function soeActDoubt(soe: SoeMaster | null | undefined): ScopeDoubt | null {
  if (!soe) return { reason: 'No entity was identified.', missing: 'entity', clauseIds: [] };
  if (SOE_ACT_SCHEDULE_I.includes(soe.soe_id)) {
    return {
      reason: `${soe.short_name} is named in SOE Act Schedule I, where the Act may be extended completely or partly; the column for the applicable provisions is blank.`,
      missing: 'which SOE Act provisions apply to this Schedule I entity',
      clauseIds: SCOPE_CLAUSE_IDS,
    };
  }
  if (soe.in_pswf_schedule_i === false) return null;
  if (soe.in_pswf_schedule_i === null) {
    return {
      reason: `No primary document states whether ${soe.short_name} is in Sovereign Wealth Fund Act Schedule I, so the s.50 exemption from the SOE Act cannot be ruled out.`,
      missing: 'SWF Act Schedule I status',
      clauseIds: [],
    };
  }
  // Schedule I entities are exempt, not doubtful: see soeActExempt.
  return null;
}

/**
 * SWF Act s.9(2) and Schedule I moved federal ownership to the Fund, and s.50 exempts
 * Fund-majority enterprises from the SOE Act. The transfer is treated as standing, as
 * confirmed by the Finance Division officer on 24 December 2026.
 */
export function soeActExempt(soe: SoeMaster | null | undefined): boolean {
  return soe?.in_pswf_schedule_i === true || soe?.soe_id === PSWF_SOE_ID;
}

function notApplied(
  gate: ComplianceGateCheck,
  finding: string,
  requiredAction: string | null,
  openPoints: readonly string[] = [],
): ComplianceGateCheck {
  return {
    ...gate,
    status: 'NOT_APPLICABLE',
    finding,
    requiredAction,
    clauseIds: [...EXEMPTION_CLAUSE_IDS],
    missingInputs: openPoints,
  };
}

/** s.50 names the Act only, so a Policy rule stays, to be read with the newer law. */
function readWithNewerLaw(gate: ComplianceGateCheck, name: string): ComplianceGateCheck {
  const passed = gate.status === 'PASS';
  return {
    ...gate,
    status: passed ? 'NOT_CHECKED' : gate.status,
    finding: `${gate.finding} The SOE Act is not applied to ${name} (Sovereign Wealth Fund Act 2023 s.50); s.50 does not mention the SOE Policy.`,
    requiredAction: `${gate.requiredAction ? `${gate.requiredAction} ` : ''}Consult the newer legislation, the Sovereign Wealth Fund Act 2023 and any later amendment, before applying the SOE Policy to ${name}.`,
    clauseIds: [...gate.clauseIds, ...EXEMPTION_CLAUSE_IDS],
    missingInputs: passed ? [...gate.missingInputs, 'review against the newer legislation'] : gate.missingInputs,
  };
}

/** Says which reserved matters are on the agenda even though s.22(2) is not applied. */
function withAgenda(finding: string, gate: ComplianceGateCheck, open: boolean): string {
  if (gate.status !== 'ESCALATE_SPECIAL_MAJORITY') return finding;
  const rest = open
    ? 'That section is not applied, and no other voting rule has been checked for any matter not dealt with under the SOE Policy.'
    : 'That section is not applied; see the SOE Policy para 26 rule.';
  return `${finding} ${gate.finding.split('. ')[0]}. ${rest}`;
}

/** Policy para 26 already states the majority when the only reserved matter is the CEO. */
function votingRuleOpen(gate: ComplianceGateCheck, soe: SoeMaster | null | undefined): boolean {
  if (gate.status !== 'ESCALATE_SPECIAL_MAJORITY') return false;
  const matters = gate.finding.split('. ')[0] ?? '';
  return !(soe?.in_pswf_schedule_i && !matters.includes(';') && matters.includes('chief executive'));
}

const OTHER_VOTING_RULE =
  'Confirm the voting rule for these matters under the Sovereign Wealth Fund Act 2023, the Companies Act and the company’s own statute or articles.';

/**
 * Limits an SOE Act gate to what is established: where the Act may not apply, the gate
 * never passes and an adverse outcome is shown as provisional.
 */
export function withinSoeActScope(
  gate: ComplianceGateCheck,
  soe: SoeMaster | null | undefined,
): ComplianceGateCheck {
  if (soe && soeActExempt(soe) && gate.statute === POLICY_STATUTE) return readWithNewerLaw(gate, soe.short_name);
  if (soe?.soe_id === PSWF_SOE_ID) {
    return notApplied(
      gate,
      withAgenda('Not applied: Sovereign Wealth Fund Act 2023 s.50 exempts the Fund from the SOE Act.', gate, true),
      'Apply the Sovereign Wealth Fund Act 2023 to the Fund, not the SOE Act.',
    );
  }
  if (soe && soeActExempt(soe)) {
    return notApplied(
      gate,
      withAgenda(`Not applied: Sovereign Wealth Fund Act 2023 s.50 exempts enterprises majority-owned by the Fund from the SOE Act, and ${soe.short_name} passed to the Fund under s.9(2) and Schedule I (treated as standing, as confirmed by the Finance Division officer).`, gate, votingRuleOpen(gate, soe)),
      votingRuleOpen(gate, soe) ? OTHER_VOTING_RULE : null,
      votingRuleOpen(gate, soe) ? ['voting rule for the reserved matters'] : [],
    );
  }
  const doubt = soeActDoubt(soe);
  // With no entity and nothing decided, there is no applicability question to add.
  if (!doubt || (!soe && gate.status === 'NOT_CHECKED')) return gate;
  const status: ComplianceGateStatus = gate.status === 'PASS' ? 'NOT_CHECKED' : gate.status;
  const suffix = status === 'NOT_CHECKED' ? '' : ' This outcome is provisional.';
  return {
    ...gate,
    status,
    finding: `${gate.finding} ${doubt.reason}${suffix}`,
    requiredAction:
      gate.requiredAction ?? 'Establish whether the SOE Act applies to this entity before relying on this gate.',
    clauseIds: [...gate.clauseIds, ...doubt.clauseIds],
    missingInputs: [...gate.missingInputs, doubt.missing],
  };
}
