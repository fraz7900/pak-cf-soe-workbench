import { z } from 'zod';

/**
 * Canonical Zod schemas mirroring packages/etl-python/src/etl/models.py.
 * All monetary fields are strictly suffixed `_pkr_m` (PKR millions) or `_pkr_b` (PKR billions).
 */

export const CfDeskSchema = z.enum(['CF-I', 'CF-II', 'CF-III', 'CF-IV']);
export const LegalFormSchema = z.enum([
  'CompaniesAct2017',
  'StatutoryCorporation',
  'BankingOrdinance1962',
]);
export const IfrsRegimeSchema = z.enum(['SECP_IFRS', 'SBP_BCO1962', 'AGP_Statutory']);
export const SoeCategorySchema = z.enum([
  'Strategic',
  'Essential',
  'Commercial',
  'Privatization',
]);
export const CmuTriageTierSchema = z.enum(['Green', 'Amber', 'Red']);
export const PeriodTypeSchema = z.enum(['FY', 'H1', '9M', '6M']);
export const AuditOpinionSchema = z.enum([
  'Unqualified',
  'Qualified',
  'Adverse',
  'Disclaimer',
  'Unaudited',
]);
/** Audited per the source, which does not give the opinion. */
export const AuditStatusSchema = z.enum(['Audited']);
export const DataStatusSchema = z.enum([
  'verified_public',
  'indicative_estimate',
  'internal_overlay',
]);
export const InstrumentTypeSchema = z.enum([
  'Sovereign_Guarantee',
  'CDL',
  'Foreign_Relent_Loan',
  'PHL_Facility',
  'Commodity_Credit',
  'Commercial_Bank_PSE',
  'PPP_Contingent',
  'Other_Loan',
]);
export const CurrencySchema = z.enum(['PKR', 'USD', 'CNY', 'JPY', 'EUR', 'SDR']);
export const RateTypeSchema = z.enum(['Fixed', 'KIBOR_Spread', 'SOFR_Spread']);
export const DmoCreditBandSchema = z.enum(['Low', 'Moderate', 'High', 'Critical']);
export const FacilityStatusSchema = z.enum(['Active', 'Rolled_Over', 'Called', 'Settled']);
export const PsoAgreementStatusSchema = z.enum(['Yes', 'No', 'Not_Applicable']);
export const StatutoryInstrumentSchema = z.enum([
  'SOE_Act_2023',
  'SOE_Policy_2023',
  'SOE_Regulations_2024',
  'PFM_Act_2019',
  'FRDLA_2005',
  'PSWF_Act_2023',
  'P3A_FCCL',
  'FD_Notification',
]);
export const SensitivityLevelSchema = z.enum(['Internal', 'Restricted']);

const slugRegex = /^[a-z0-9-]+$/;
const isoDateRegex = /^\d{4}-\d{2}-\d{2}$/;

export const SoeMasterSchema = z
  .object({
    soe_id: z.string().regex(slugRegex),
    name: z.string().min(2),
    short_name: z.string().min(2),
    sector: z.string().min(2),
    administrative_ministry: z.string().nullable(),
    cf_desk: CfDeskSchema.nullable(),
    incorporation: z.string().nullable(),
    legal_form: LegalFormSchema.nullable(),
    ifrs_regime: IfrsRegimeSchema.nullable(),
    soe_category: SoeCategorySchema.nullable(),
    /** As printed in the CMU report; not a finding under the Act or the Policy. */
    cmu_company_type: z.string().nullable().optional(),
    is_psx_listed: z.boolean().nullable(),
    psx_symbol: z.string().nullable(),
    in_pswf_schedule_i: z.boolean().nullable(),
    federal_ownership_pct: z.number().min(0).max(100).nullable(),
    cmu_triage_tier: CmuTriageTierSchema.nullable(),
    source_doc_id: z.string().nullable(),
    source_page: z.number().int().nullable(),
  })
  .strict();

export const FinancialAnnualSchema = z
  .object({
    soe_id: z.string().regex(slugRegex),
    fiscal_year: z.number().int().min(2015).max(2035),
    period_type: PeriodTypeSchema,
    revenue_pkr_m: z.number().nullable(),
    cost_of_sales_pkr_m: z.number().nullable(),
    operating_expenses_pkr_m: z.number().nullable(),
    payroll_expense_pkr_m: z.number().nullable(),
    operating_profit_pkr_m: z.number().nullable(),
    other_expenses_pkr_m: z.number().nullable(),
    other_income_pkr_m: z.number().nullable(),
    ebitda_pkr_m: z.number().nullable(),
    ebit_pkr_m: z.number().nullable(),
    finance_cost_pkr_m: z.number().nullable(),
    profit_before_tax_pkr_m: z.number().nullable(),
    tax_expense_pkr_m: z.number().nullable(),
    net_profit_pkr_m: z.number().nullable(),
    total_assets_pkr_m: z.number().min(0).nullable(),
    current_assets_pkr_m: z.number().min(0).nullable(),
    cash_equiv_pkr_m: z.number().min(0).nullable(),
    total_liabilities_pkr_m: z.number().nullable(),
    current_liabilities_pkr_m: z.number().nullable(),
    total_debt_pkr_m: z.number().min(0).nullable(),
    total_equity_pkr_m: z.number().nullable(),
    accumulated_profit_pkr_m: z.number().nullable(),
    unfunded_pension_pkr_m: z.number().min(0).nullable(),
    accrued_interest_pkr_m: z.number().min(0).nullable(),
    audit_opinion: AuditOpinionSchema.nullable(),
    audit_status: AuditStatusSchema.nullable().optional(),
    data_status: DataStatusSchema,
    source_doc_id: z.string().min(1),
    source_page: z.number().int().nullable(),
    source_note: z.string(),
    field_sources: z.record(z.string(), z.string()).optional(),
  })
  .strict();

export const FiscalFlowSchema = z
  .object({
    soe_id: z.string().regex(slugRegex),
    fiscal_year: z.number().int().min(2015).max(2035),
    period_type: PeriodTypeSchema,
    subsidies_pkr_m: z.number().nullable(),
    grants_pkr_m: z.number().nullable(),
    equity_injection_pkr_m: z.number().nullable(),
    govt_loans_pkr_m: z.number().nullable(),
    guarantee_called_pkr_m: z.number().nullable(),
    dividends_paid_pkr_m: z.number().nullable(),
    taxes_paid_pkr_m: z.number().nullable(),
    other_tax_contribution_pkr_m: z.number().nullable(),
    markup_accrued_pkr_m: z.number().nullable(),
    cdl_principal_repaid_pkr_m: z.number().nullable(),
    cdl_markup_paid_pkr_m: z.number().nullable(),
    guarantee_fee_paid_pkr_m: z.number().nullable(),
    net_fiscal_support_pkr_m: z.number().nullable(),
    data_status: DataStatusSchema,
    source_doc_id: z.string().min(1),
    source_page: z.number().int().nullable(),
  })
  .strict();

export const DebtGuaranteeRecordSchema = z
  .object({
    facility_id: z.string().min(1),
    soe_id: z.string().regex(slugRegex),
    instrument_type: InstrumentTypeSchema,
    as_of_date: z.string().regex(isoDateRegex),
    currency: CurrencySchema.nullable(),
    principal_orig_ccy_m: z.number().min(0).nullable(),
    principal_pkr_m: z.number().min(0),
    guarantee_limit_pkr_m: z.number().min(0).nullable(),
    accrued_markup_pkr_m: z.number().min(0).nullable(),
    rate_type: RateTypeSchema.nullable(),
    effective_rate_pct: z.number().min(0).max(100).nullable(),
    issue_fy: z.number().int().min(1990).max(2035).nullable(),
    maturity_year: z.number().int().min(2000).max(2075).nullable(),
    frdla_risk_weight_pct: z.number().min(0).max(100).nullable(),
    dmo_credit_band: DmoCreditBandSchema.nullable(),
    is_in_arrears: z.boolean().nullable(),
    status: FacilityStatusSchema.nullable(),
    data_status: DataStatusSchema,
    source_doc_id: z.string().min(1),
    source_page: z.number().int().nullable(),
    source_note: z.string(),
  })
  .strict();

export const GovernanceComplianceSchema = z
  .object({
    soe_id: z.string().regex(slugRegex),
    fiscal_year: z.number().int().min(2015).max(2035),
    board_size: z.number().int().min(0).max(30).nullable(),
    independent_directors: z.number().int().min(0).max(30).nullable(),
    ex_officio_directors: z.number().int().min(0).max(30).nullable(),
    has_independent_majority: z.boolean().nullable(),
    sci_published: z.boolean().nullable(),
    business_plan_3yr_approved: z.boolean().nullable(),
    pso_agreement_signed: PsoAgreementStatusSchema.nullable(),
    internal_audit_sec19_20_compliant: z.boolean().nullable(),
    ifrs_oct2026_compliant: z.boolean().nullable(),
    cmu_governance_score: z.number().min(0).max(100).nullable(),
    data_status: DataStatusSchema,
    source_doc_id: z.string().min(1),
  })
  .strict();

export const MacroFrdlaParamsSchema = z
  .object({
    fiscal_year: z.number().int().min(2015).max(2035),
    nominal_gdp_pkr_b: z.number().gt(0).nullable(),
    usd_pkr_avg: z.number().gt(0).nullable(),
    usd_pkr_eop: z.number().gt(0).nullable(),
    sbp_policy_rate_pct: z.number().min(0).max(100).nullable(),
    kibor_6m_pct: z.number().min(0).max(100).nullable(),
    sofr_6m_pct: z.number().min(0).max(50).nullable(),
    frdla_annual_flow_cap_pct: z.number().gt(0).max(100),
    frdla_stock_cap_pct: z.number().gt(0).max(100),
    total_public_debt_pkr_b: z.number().min(0).nullable(),
    public_debt_to_gdp_pct: z.number().gt(0).max(300).nullable(),
    total_new_guarantees_flow_pkr_b: z.number().min(0).nullable(),
    total_guarantee_stock_pkr_b: z.number().min(0).nullable(),
    total_risk_weighted_guarantee_stock_pkr_b: z.number().min(0).nullable(),
    ppp_contingent_exposure_pkr_b: z.number().min(0).nullable(),
    source_doc_id: z.string().min(1),
    field_sources: z.record(z.string(), z.string()),
  })
  .strict();

export const StatutoryClauseSchema = z
  .object({
    clause_id: z.string().min(1),
    instrument: StatutoryInstrumentSchema,
    section_ref: z.string().min(1),
    title: z.string().min(1),
    text: z.string().min(1),
    effective_date: z.string().regex(isoDateRegex).nullable(),
    amendment_note: z.string().nullable(),
    trigger_tags: z.array(z.string()),
    precedence_rank: z.number().int().min(1),
    source_doc_id: z.string().nullable(),
    source_page: z.number().int().nullable(),
  })
  .strict();

export const DocumentTypeSchema = z.enum(['law', 'om', 'case_paper']);

export const InternalCircularSchema = z
  .object({
    circular_id: z.string().min(1),
    om_reference: z.string().min(1),
    title: z.string().min(1),
    issue_date: z.string().regex(isoDateRegex),
    issuing_wing: z.string().min(1),
    applicable_desks: z.array(CfDeskSchema),
    applicable_soes: z.array(z.string()),
    sensitivity: SensitivityLevelSchema,
    supersedes_ref: z.string().nullable(),
    body_text: z.string().min(1),
    source_filename: z.string().min(1),
    ocr_used: z.boolean(),
    created_at: z.string().min(1),
    /** Absent on documents saved before types existed: read as 'om'. */
    document_type: DocumentTypeSchema.optional(),
  })
  .strict();

export const ProvenanceDatasetEntrySchema = z
  .object({
    filename: z.string().min(1),
    record_count: z.number().int().min(0),
    cutoff_date: z.string().regex(isoDateRegex),
    sources: z.array(z.string().min(1)).min(1),
    verification_status: z.string().min(1),
  })
  .strict();

export const ProvenanceManifestSchema = z
  .object({
    schema_version: z.string().min(1),
    generated_at: z.string().min(1),
    cutoff_date: z.string().regex(isoDateRegex),
    notes: z.string(),
    datasets: z.record(z.string(), ProvenanceDatasetEntrySchema),
  })
  .strict();

export type CfDesk = z.infer<typeof CfDeskSchema>;
export type LegalForm = z.infer<typeof LegalFormSchema>;
export type IfrsRegime = z.infer<typeof IfrsRegimeSchema>;
export type SoeCategory = z.infer<typeof SoeCategorySchema>;
export type CmuTriageTier = z.infer<typeof CmuTriageTierSchema>;
export type PeriodType = z.infer<typeof PeriodTypeSchema>;
export type AuditOpinion = z.infer<typeof AuditOpinionSchema>;
export type DataStatus = z.infer<typeof DataStatusSchema>;
export type InstrumentType = z.infer<typeof InstrumentTypeSchema>;
export type Currency = z.infer<typeof CurrencySchema>;
export type RateType = z.infer<typeof RateTypeSchema>;
export type DmoCreditBand = z.infer<typeof DmoCreditBandSchema>;
export type FacilityStatus = z.infer<typeof FacilityStatusSchema>;
export type PsoAgreementStatus = z.infer<typeof PsoAgreementStatusSchema>;
export type StatutoryInstrument = z.infer<typeof StatutoryInstrumentSchema>;
export type SensitivityLevel = z.infer<typeof SensitivityLevelSchema>;

export type SoeMaster = z.infer<typeof SoeMasterSchema>;
export type FinancialAnnual = z.infer<typeof FinancialAnnualSchema>;
export type FiscalFlow = z.infer<typeof FiscalFlowSchema>;
export type DebtGuaranteeRecord = z.infer<typeof DebtGuaranteeRecordSchema>;
export type GovernanceCompliance = z.infer<typeof GovernanceComplianceSchema>;
export type MacroFrdlaParams = z.infer<typeof MacroFrdlaParamsSchema>;
export type StatutoryClause = z.infer<typeof StatutoryClauseSchema>;
export type DocumentType = z.infer<typeof DocumentTypeSchema>;
export type InternalCircular = z.infer<typeof InternalCircularSchema>;
export type ProvenanceManifest = z.infer<typeof ProvenanceManifestSchema>;
