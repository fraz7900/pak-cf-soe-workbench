import { describe, expect, it } from 'vitest';
import { evaluateComplianceGate } from '../src/compliance.js';
import type {
  GovernanceCompliance,
  InternalCircular,
  MacroFrdlaParams,
  SoeMaster,
} from '../src/schema.js';

const baseSoe: SoeMaster = {
  soe_id: 'nbp',
  name: 'National Bank of Pakistan',
  short_name: 'NBP',
  sector: 'Banking',
  administrative_ministry: 'Finance Division',
  cf_desk: 'CF-IV',
  legal_form: 'BankingOrdinance1962',
  ifrs_regime: 'SBP_BCO1962',
  soe_category: 'Commercial',
  is_psx_listed: true,
  psx_symbol: 'NBP',
  in_pswf_schedule_i: true,
  federal_ownership_pct: 75.6,
  cmu_triage_tier: 'Green',
  incorporation: null,
  source_doc_id: 'TEST',
  source_page: 1,
};

const baseGov: GovernanceCompliance = {
  soe_id: 'nbp',
  fiscal_year: 2025,
  board_size: 9,
  independent_directors: 6,
  ex_officio_directors: 2,
  has_independent_majority: true,
  sci_published: true,
  business_plan_3yr_approved: true,
  pso_agreement_signed: 'No',
  internal_audit_sec19_20_compliant: true,
  ifrs_oct2026_compliant: true,
  cmu_governance_score: 82,
  data_status: 'verified_public',
  source_doc_id: 'TEST',
};

const baseMacro: MacroFrdlaParams = {
  fiscal_year: 2025,
  nominal_gdp_pkr_b: 100000,
  usd_pkr_avg: 280,
  usd_pkr_eop: 285,
  sbp_policy_rate_pct: 11,
  kibor_6m_pct: 11.5,
  sofr_6m_pct: 4.2,
  frdla_annual_flow_cap_pct: 2.0,
  frdla_stock_cap_pct: 10.0,
  public_debt_to_gdp_pct: 69,
  total_new_guarantees_flow_pkr_b: 1200,
  total_risk_weighted_guarantee_stock_pkr_b: 4500,
  ppp_contingent_exposure_pkr_b: 400,
  source_doc_id: 'TEST',
  total_public_debt_pkr_b: null,
  total_guarantee_stock_pkr_b: 4500,
  field_sources: {},
};

describe('evaluateComplianceGate', () => {
  it('escalates the Sec. 22(2) special majority when reserved board agenda items are present', () => {
    const res = evaluateComplianceGate({
      actionType: 'Board_Agenda',
      soe: { ...baseSoe, in_pswf_schedule_i: false },
      governance: baseGov,
      boardAgendaItems: ['CEO_Appointment_Removal', 'Annual_Budget'],
    });
    expect(res.requiresSpecialMajority).toBe(true);
    expect(res.overallStatus).toBe('ESCALATE_SPECIAL_MAJORITY');
    const gate = res.gates.find((g) => g.gateId === 'SOE-ACT-S22-2');
    expect(gate?.status).toBe('ESCALATE_SPECIAL_MAJORITY');
  });

  it('warns on the Sec. 7 & Schedule II gate when PSO subsidy lacks signed agreement', () => {
    const res = evaluateComplianceGate({
      actionType: 'PSO_Subsidy',
      soe: { ...baseSoe, in_pswf_schedule_i: false, ifrs_regime: 'SECP_IFRS' },
      governance: { ...baseGov, pso_agreement_signed: 'No' },
    });
    const psoGate = res.gates.find((g) => g.gateId === 'SOE-ACT-S7-PSO');
    expect(psoGate?.status).toBe('WARNING');
  });

  it('applies exact Oct 2, 2026 IFRS regime carve-outs (SBP_BCO1962, AGP_Statutory, SECP_IFRS)', () => {
    const sbp = evaluateComplianceGate({
      actionType: 'Portfolio_Review',
      soe: { ...baseSoe, ifrs_regime: 'SBP_BCO1962', in_pswf_schedule_i: false },
      governance: baseGov,
    });
    expect(sbp.gates.some((g) => g.gateId === 'SOE-POL-P31-SBP')).toBe(true);

    const agp = evaluateComplianceGate({
      actionType: 'Portfolio_Review',
      soe: { ...baseSoe, ifrs_regime: 'AGP_Statutory', in_pswf_schedule_i: false },
      governance: { ...baseGov, internal_audit_sec19_20_compliant: false },
    });
    const agpGate = agp.gates.find((g) => g.gateId === 'SOE-POL-P31-AGP');
    expect(agpGate?.status).toBe('WARNING');
    expect(agpGate?.finding).toContain('NON-COMPLIANT');

    const secp = evaluateComplianceGate({
      actionType: 'Portfolio_Review',
      soe: { ...baseSoe, ifrs_regime: 'SECP_IFRS', in_pswf_schedule_i: false },
      governance: baseGov,
    });
    expect(secp.gates.some((g) => g.gateId === 'SOE-POL-P31-SECP')).toBe(true);
  });

  it('matches internal Finance Division circulars, boosts precedence, and flags Restricted sensitivity', () => {
    const circular: InternalCircular = {
      circular_id: 'OM-2026-09',
      om_reference: 'F.No. 4(2)-CF-IV/2026',
      title: 'Restricted Guidance on NBP Guarantee Proposals',
      issue_date: '2026-10-15',
      issuing_wing: 'Corporate Finance Wing',
      applicable_desks: ['CF-IV'],
      applicable_soes: ['nbp'],
      sensitivity: 'Restricted',
      supersedes_ref: null,
      body_text: 'Requires prior Additional Secretary Finance clearance for any sovereign guarantee or board matter.',
      source_filename: 'om-2026-09.pdf',
      ocr_used: false,
      created_at: '2026-10-15T00:00:00Z',
    };

    const res = evaluateComplianceGate({
      actionType: 'Portfolio_Review',
      soe: baseSoe,
      governance: baseGov,
      internalCirculars: [circular],
      keywords: ['guarantee'],
    });
    expect(res.hasRestrictedInternalCircular).toBe(true);
    expect(res.matchedCirculars).toHaveLength(1);
    expect(res.matchedCirculars[0]?.precedenceBoost).toBeGreaterThanOrEqual(4);
    expect(res.gates.some((g) => g.sourceLayer === 'internal_om' && g.sensitivity === 'Restricted')).toBe(true);
  });
});

describe('missing data or unverified rule text never passes', () => {
  it('does not PASS when there is no governance record', () => {
    const res = evaluateComplianceGate({ actionType: 'PSO_Subsidy', soe: { ...baseSoe, in_pswf_schedule_i: false }, governance: null });
    const pso = res.gates.find((g) => g.gateId === 'SOE-ACT-S7-PSO');
    expect(pso?.status).toBe('NOT_CHECKED');
    expect(pso?.missingInputs).toContain('PSO agreement status');
    const ifrs = res.gates.find((g) => g.gateId === 'SOE-POL-P31-SBP');
    expect(ifrs?.status).toBe('NOT_CHECKED');
    expect(res.gates.some((g) => g.status === 'PASS')).toBe(false);
    expect(res.overallStatus).not.toBe('PASS');
    expect(res.isComplete).toBe(false);
  });

  it('names a missing IFRS regime and Schedule I status', () => {
    const res = evaluateComplianceGate({
      actionType: 'Portfolio_Review',
      soe: { ...baseSoe, ifrs_regime: null, in_pswf_schedule_i: null },
      governance: baseGov,
    });
    const ifrs = res.gates.find((g) => g.gateId === 'SOE-POL-P31');
    expect(ifrs?.status).toBe('NOT_CHECKED');
    expect(ifrs?.missingInputs).toContain('IFRS regime');
    expect(ifrs?.missingInputs).toContain('SWF Act Schedule I status');
    expect(res.overallStatus).toBe('NOT_CHECKED');
  });

  it('reports the FRDLA gate as not checked when GDP is missing', () => {
    const res = evaluateComplianceGate({
      actionType: 'Sovereign_Guarantee',
      soe: { ...baseSoe, in_pswf_schedule_i: false },
      macro: { ...baseMacro, nominal_gdp_pkr_b: null },
      proposedGuarantee: { amountPkrB: 10 },
    });
    const gate = res.gates.find((g) => g.gateId === 'FRDLA-2005-S3');
    expect(gate?.status).toBe('NOT_CHECKED');
    expect(gate?.finding).toContain('nominal GDP not reported');
  });

  it('keeps a FRDLA gate when no macro record exists at all', () => {
    const res = evaluateComplianceGate({ actionType: 'Sovereign_Guarantee', soe: baseSoe });
    expect(res.gates.find((g) => g.gateId === 'FRDLA-2005-S3')?.status).toBe('NOT_CHECKED');
  });

  it('says so when a desk-scoped rule cannot be matched for an unassigned entity', () => {
    const res = evaluateComplianceGate({
      actionType: 'Portfolio_Review',
      soe: { ...baseSoe, cf_desk: null },
      customRules: [
        {
          rule_id: 'R1',
          title: 'Desk rule',
          description: 'Desk scoped',
          severity: 'fail',
          applicable_desks: ['CF-IV'],
          applicable_soes: [],
          sensitivity: 'Internal',
        },
      ],
    });
    expect(res.gates.find((g) => g.gateId === 'INTERNAL-DESK-SCOPE')?.status).toBe('NOT_CHECKED');
  });
});
