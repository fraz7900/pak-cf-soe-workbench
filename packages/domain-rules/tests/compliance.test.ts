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
};

describe('evaluateComplianceGate', () => {
  it('escalates Sec. 22(2) veto check when reserved board agenda items are present', () => {
    const res = evaluateComplianceGate({
      actionType: 'Board_Agenda',
      soe: baseSoe,
      governance: baseGov,
      boardAgendaItems: ['CEO_Appointment_Removal', 'Annual_Budget'],
    });
    expect(res.requiresNomineeVetoCheck).toBe(true);
    expect(res.overallStatus).toBe('ESCALATE_VETO');
    const gate = res.gates.find((g) => g.gateId === 'SOE-ACT-S22-2');
    expect(gate?.status).toBe('ESCALATE_VETO');
  });

  it('fails Sec. 7 & Schedule II gate when PSO subsidy lacks signed agreement', () => {
    const res = evaluateComplianceGate({
      actionType: 'PSO_Subsidy',
      soe: { ...baseSoe, in_pswf_schedule_i: false, ifrs_regime: 'SECP_IFRS' },
      governance: { ...baseGov, pso_agreement_signed: 'No' },
    });
    const psoGate = res.gates.find((g) => g.gateId === 'SOE-ACT-S7-PSO');
    expect(psoGate?.status).toBe('FAIL');
    expect(res.overallStatus).toBe('FAIL');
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

  it('blocks PSWF Schedule-I guarantee actions under Sec. 5 of 2026 Amendment Bill', () => {
    const res = evaluateComplianceGate({
      actionType: 'Sovereign_Guarantee',
      soe: baseSoe, // in_pswf_schedule_i: true
      governance: baseGov,
      macro: baseMacro,
      proposedGuarantee: { amountPkrB: 100 },
    });
    const pswfGate = res.gates.find((g) => g.gateId === 'PSWF-2026-S5');
    expect(pswfGate?.status).toBe('FAIL');
    expect(res.overallStatus).toBe('FAIL');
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
