/** Gates under the SOE Act 2023 and SOE Policy 2023. */
import { formatSourceRef } from './values.js';
import { POLICY_STATUTE, soeActExempt, statutoryGate, type ComplianceGateCheck } from './gates.js';
import type { GovernanceCompliance, SoeMaster } from './schema.js';

export type BoardAgendaItem =
  | 'CEO_Appointment_Removal'
  | 'SCI_Business_Plan'
  | 'Annual_Budget'
  | 'Sale_Sizeable_Assets'
  | 'Sale_Company_Assets'
  | 'Routine_Operations';

/** The matters listed in SOE Act s.22(2)(a)-(e). */
const RESERVED_MATTERS: Readonly<Partial<Record<BoardAgendaItem, string>>> = {
  CEO_Appointment_Removal: '(a) appointment or removal of the chief executive officer',
  SCI_Business_Plan: '(b) approval of the statement of corporate intent and business plan',
  Sale_Sizeable_Assets: '(c) proposals for sale of sizeable assets',
  Annual_Budget: '(d) approval of the annual budget statement',
  Sale_Company_Assets: '(e) sale of assets of the company',
};

export function reservedAgendaItems(items: readonly BoardAgendaItem[]): readonly BoardAgendaItem[] {
  return items.filter((item) => RESERVED_MATTERS[item] !== undefined);
}

export function evaluateReservedMattersGate(items: readonly BoardAgendaItem[]): ComplianceGateCheck {
  const reserved = reservedAgendaItems(items);
  const base = {
    gateId: 'SOE-ACT-S22-2',
    statute: 'SOE Act 2023',
    sectionRef: 'Section 22(2)',
    title: 'Matters Requiring a Three-Fourths Board Majority',
    clauseIds: ['SOE-ACT-S22-2', ...(reserved.includes('CEO_Appointment_Removal') ? ['SOE-POL-P26-CEO'] : [])],
  };
  if (reserved.length > 0) {
    const matters = reserved.map((item) => RESERVED_MATTERS[item]).join('; ');
    return statutoryGate({
      ...base,
      status: 'ESCALATE_SPECIAL_MAJORITY',
      finding: `The agenda includes s.22(2) matter(s): ${matters}. The decision requires a three-fourths majority, which includes the vote of the nominee director representing the Federal or Provincial Government.`,
      requiredAction: 'Confirm the decision is taken by a three-fourths majority that includes the nominee director’s vote.',
    });
  }
  if (items.length === 0) {
    return statutoryGate({
      ...base,
      status: 'NOT_CHECKED',
      finding: 'Could not be checked: no board agenda items were supplied.',
      requiredAction: null,
      missingInputs: ['board agenda items'],
    });
  }
  return statutoryGate({
    ...base,
    status: 'PASS',
    finding: 'None of the agenda items, as classified, is listed in s.22(2)(a)-(e). Other Board decisions are taken by majority.',
    requiredAction: null,
  });
}

const PSO_BASE = {
  gateId: 'SOE-ACT-S7-PSO',
  statute: 'SOE Act 2023 & SOE Policy 2023',
  sectionRef: 'Act s.7(3)-(4) & Schedule II; Policy paras 17 and 32',
  title: 'Written PSO Agreement (Commercial SOEs)',
  clauseIds: [
    'SOE-ACT-S2-PSO',
    'SOE-ACT-S7-PSO',
    'SOE-ACT-SCHED2-P1-3',
    'SOE-ACT-S7-SCHED2',
    'SOE-POL-P17-PSO-APPROVAL',
    'SOE-POL-P32-PSO-COMPENSATION',
  ],
} as const;

const PSO_RULE =
  'For a commercial SOE, arrangements for a public service obligation that is inconsistent with its primary objective must be in a written agreement approved by the Federal Government and the Board (Schedule II paras 2-4), with written agreement to compensate so that commercial viability is maintained (Policy para 32). No Ministry may direct a PSO without Federal Government approval; in emergencies a line Ministry may act as a sectoral policy allows and must then submit the step for ratification (Policy para 17).';

/** Only a record of "Commercial" establishes that the commercial-SOE duty applies. */
function commercialNote(soe: SoeMaster | null | undefined): string {
  if (soe?.soe_category === 'Commercial') return '';
  const reported = soe?.cmu_company_type
    ? ` The Central Monitoring Unit's FY2025 report lists its company type as "${soe.cmu_company_type}" (${formatSourceRef(soe.source_doc_id, soe.source_page)}).`
    : '';
  return `${reported} Whether this entity is a commercial SOE is not established under s.2(e) of the Act, and the duty applies to commercial SOEs only.`;
}

export function evaluatePsoGate(
  governance?: GovernanceCompliance | null,
  soe?: SoeMaster | null,
): ComplianceGateCheck {
  const signed = governance?.pso_agreement_signed ?? null;
  const unestablished = commercialNote(soe);
  const missingCategory = unestablished ? ['commercial SOE status'] : [];
  if (signed === null) {
    return statutoryGate({
      ...PSO_BASE,
      status: 'NOT_CHECKED',
      finding: `Could not be checked: no record states whether a written PSO agreement is signed. ${PSO_RULE}${unestablished}`,
      requiredAction: 'Obtain the written PSO agreement, or written confirmation that none exists.',
      missingInputs: ['PSO agreement status', ...missingCategory],
    });
  }
  if (signed === 'Yes') {
    return statutoryGate({
      ...PSO_BASE,
      status: 'NOT_CHECKED',
      finding: `A signed PSO agreement is recorded, but the record does not state that the Federal Government and the Board approved it (Schedule II para 4(b)).${unestablished}`,
      requiredAction: 'Confirm approval by the Federal Government and the Board, and check the agreement against Schedule II para 4.',
      missingInputs: ['Federal Government and Board approval of the PSO agreement', ...missingCategory],
    });
  }
  if (signed === 'Not_Applicable') {
    return statutoryGate({
      ...PSO_BASE,
      status: 'NOT_CHECKED',
      finding: `The record marks a PSO agreement as not applicable, but does not show whether any public service obligation inconsistent with the primary objective exists.${unestablished}`,
      requiredAction: 'Confirm that no public service obligation inconsistent with the primary objective has been placed on the entity.',
      missingInputs: ['whether an inconsistent public service obligation exists', ...missingCategory],
    });
  }
  return statutoryGate({
    ...PSO_BASE,
    status: 'WARNING',
    finding: `No written PSO agreement is recorded. An agreement is required only for a public service obligation inconsistent with the primary objective, and the record does not show whether one exists. ${PSO_RULE}${unestablished}${unestablished ? ' This outcome is provisional.' : ''}`,
    requiredAction: 'Confirm whether such an obligation exists. If it does, obtain a written agreement approved by the Federal Government and the Board.',
    missingInputs: ['whether an inconsistent public service obligation exists', ...missingCategory],
  });
}

const PSO_POLICY_RULE =
  'No Ministry may direct a public service obligation without Federal Government approval; in emergencies a line Ministry may act as a sectoral policy allows and must then submit the step for ratification (Policy para 17). Where a commercial SOE undertakes one that is not consistent with its primary objective, the Federal Government must agree in writing to compensate so that commercial viability is maintained (Policy para 32, which is framed under SOE Act s.7(4)).';

const PSO_RECORD: Readonly<Record<'none' | 'Yes' | 'No' | 'Not_Applicable', string>> = {
  none: 'Could not be checked: no record states whether a written PSO agreement is signed.',
  Yes: 'A signed PSO agreement is recorded, but the record does not show that the Federal Government approved the obligation.',
  No: 'No written PSO agreement is recorded, and the record does not show whether a public service obligation exists.',
  Not_Applicable:
    'The record marks a PSO agreement as not applicable, but does not show whether any public service obligation exists.',
};

/** The PSO rules of the Policy alone, for an enterprise outside the SOE Act. */
export function evaluatePsoPolicyGate(governance?: GovernanceCompliance | null): ComplianceGateCheck {
  const signed = governance?.pso_agreement_signed ?? null;
  return statutoryGate({
    gateId: 'SOE-POL-P32-PSO',
    statute: POLICY_STATUTE,
    sectionRef: 'Policy paras 17 and 32',
    title: 'PSO Approval and Compensation',
    clauseIds: ['SOE-POL-P17-PSO-APPROVAL', 'SOE-POL-P32-PSO-COMPENSATION'],
    status: signed === 'No' ? 'WARNING' : 'NOT_CHECKED',
    finding: `${PSO_RECORD[signed ?? 'none']} ${PSO_POLICY_RULE}`,
    requiredAction: 'Confirm Federal Government approval of the obligation and the written agreement to compensate.',
    missingInputs: ['Federal Government approval and written compensation agreement'],
  });
}

/** Policy para 26 requires the same majority for a CEO as SOE Act s.22(2)(a). */
export function evaluateCeoPolicyGate(): ComplianceGateCheck {
  return statutoryGate({
    gateId: 'SOE-POL-P26-CEO',
    statute: POLICY_STATUTE,
    sectionRef: 'Policy para 26',
    title: 'CEO Appointment or Removal: Three-Fourths Board Majority',
    clauseIds: ['SOE-POL-P26-CEO'],
    status: 'ESCALATE_SPECIAL_MAJORITY',
    finding:
      'The agenda includes the appointment or removal of the chief executive officer. Policy para 26 requires a three-fourths majority resolution of the Board, including the ex-officio nominee directors.',
    requiredAction: 'Confirm the resolution is passed by a three-fourths majority that includes the ex-officio nominee directors.',
  });
}

const IFRS_GATES = {
  SBP_BCO1962: {
    gateId: 'SOE-POL-P31-SBP',
    title: 'SBP Reporting Framework Precedence',
    regimeClauseId: 'SOE-POL-P31-SBP',
    applies: (name: string) =>
      `${name} is recorded as SBP-regulated: the statutory financial reporting framework prescribed by the SBP takes precedence and prevails to the extent of any inconsistency (Policy para 31, provisos).`,
  },
  AGP_Statutory: {
    gateId: 'SOE-POL-P31-AGP',
    title: 'Statutory SOE: IFRS and Financial Management Framework',
    regimeClauseId: 'SOE-POL-P31-AGP',
    applies: (name: string) =>
      `${name} is recorded as a statutory SOE: the Policy para 31(a) IFRS definition applies to statutory SOEs not regulated by the SBP, and para 31(C) mandates the Finance Division, in consultation with the Auditor General, to issue a detailed financial management framework.`,
  },
  SECP_IFRS: {
    gateId: 'SOE-POL-P31-SECP',
    title: 'IFRS as Notified by SECP',
    regimeClauseId: 'SOE-POL-P31-SECP',
    applies: (name: string) =>
      `For ${name}, IFRS means the Financial Reporting Standards notified by SECP under section 225 of the Companies Act, 2017 (Policy para 31(a)).`,
  },
} as const;

const IFRS_TIMING =
  'The 2 October 2026 notification sets no compliance deadline; the SOE Act s.25(2) proviso gives an enterprise not following IFRS when the Act came into effect three years to comply; that period ended on 30 January 2026.';

function ifrsBase(regime: (typeof IFRS_GATES)[keyof typeof IFRS_GATES] | null, policyOnly: boolean) {
  return {
    gateId: regime?.gateId ?? 'SOE-POL-P31',
    statute: policyOnly ? POLICY_STATUTE : 'SOE Policy 2023 & SOE Act 2023',
    sectionRef: policyOnly ? 'Policy para 31 & Annexure 6' : 'Policy para 31 & Annexure 6; Act s.25(2)',
    title: regime?.title ?? 'IFRS Reporting and Internal Audit',
    clauseIds: [
      ...(policyOnly ? [] : ['SOE-ACT-S25-2-IFRS']),
      ...(regime ? [regime.regimeClauseId] : ['SOE-POL-P31']),
      ...(regime?.regimeClauseId === 'SOE-POL-P31-AGP' ? [] : ['SOE-POL-P31-AGP']),
      'SOE-POL-ANNEX6-INTERNAL-AUDIT',
    ],
  };
}

export function evaluateIfrsGate(
  soe: SoeMaster,
  governance?: GovernanceCompliance | null,
): ComplianceGateCheck {
  const regime = soe.ifrs_regime ? IFRS_GATES[soe.ifrs_regime] : null;
  const policyOnly = soeActExempt(soe);
  const base = ifrsBase(regime, policyOnly);
  const timing = policyOnly ? 'The 2 October 2026 notification sets no compliance deadline.' : IFRS_TIMING;
  const missingInputs = [
    ...(regime ? [] : ['IFRS regime']),
    ...(governance ? [] : ['governance record (IFRS and internal audit compliance)']),
  ];
  const applies = regime ? `${regime.applies(soe.short_name)} ` : '';
  if (!regime || !governance) {
    return statutoryGate({
      ...base,
      status: 'NOT_CHECKED',
      finding: `${applies}Could not be checked: missing ${missingInputs.join(' and ')}. ${timing}`,
      requiredAction: 'Obtain the entity’s reporting framework and its IFRS and internal audit confirmation.',
      missingInputs,
    });
  }
  const findings = [
    ['IFRS compliance', governance.ifrs_oct2026_compliant],
    ['internal audit procedures (Policy para 31(C))', governance.internal_audit_sec19_20_compliant],
  ] as const;
  const failures = findings.filter(([, ok]) => ok === false).map(([name]) => `${name} is flagged NON-COMPLIANT`);
  const unknown = findings.filter(([, ok]) => ok === null).map(([name]) => name);
  const status = failures.length > 0 ? 'WARNING' : unknown.length > 0 ? 'NOT_CHECKED' : 'PASS';
  const shown = [
    ...(failures.length > 0 ? [`Record shows: ${failures.join('; ')}.`] : []),
    ...(unknown.length > 0 ? [`Not reported in the record: ${unknown.join(', ')}.`] : []),
  ];
  return statutoryGate({
    ...base,
    status,
    finding: `${applies}${shown.length > 0 ? shown.join(' ') : 'Record shows IFRS and internal audit compliance.'} ${timing}`,
    requiredAction: status === 'PASS' ? null : 'Require an updated IFRS compliance and internal audit confirmation.',
    missingInputs: unknown,
  });
}
