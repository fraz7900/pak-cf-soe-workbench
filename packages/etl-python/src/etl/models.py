"""Canonical Pydantic v2 models for the Pakistan CF-I–IV & CMU Governance Workbench.

All monetary fields are strictly suffixed `_pkr_m` (PKR millions) or `_pkr_b` (PKR billions).
All models are immutable (`frozen=True`) and reject unknown fields (`extra="forbid"`).
"""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field


class DocumentType(StrEnum):
    LAW = "law"
    OM = "om"
    CASE_PAPER = "case_paper"


class CfDesk(StrEnum):
    CF_I = "CF-I"
    CF_II = "CF-II"
    CF_III = "CF-III"
    CF_IV = "CF-IV"


class LegalForm(StrEnum):
    COMPANIES_ACT_2017 = "CompaniesAct2017"
    STATUTORY_CORPORATION = "StatutoryCorporation"
    BANKING_ORDINANCE_1962 = "BankingOrdinance1962"


class IfrsRegime(StrEnum):
    SECP_IFRS = "SECP_IFRS"
    SBP_BCO1962 = "SBP_BCO1962"
    AGP_STATUTORY = "AGP_Statutory"


class SoeCategory(StrEnum):
    STRATEGIC = "Strategic"
    ESSENTIAL = "Essential"
    COMMERCIAL = "Commercial"
    PRIVATIZATION = "Privatization"


class CmuTriageTier(StrEnum):
    GREEN = "Green"
    AMBER = "Amber"
    RED = "Red"


class PeriodType(StrEnum):
    FY = "FY"
    H1 = "H1"
    M9 = "9M"
    M6 = "6M"


class AuditOpinion(StrEnum):
    UNQUALIFIED = "Unqualified"
    QUALIFIED = "Qualified"
    ADVERSE = "Adverse"
    DISCLAIMER = "Disclaimer"
    UNAUDITED = "Unaudited"


class AuditStatus(StrEnum):
    """The source says the accounts are audited but does not give the auditor's opinion."""

    AUDITED = "Audited"


class DataStatus(StrEnum):
    VERIFIED_PUBLIC = "verified_public"
    INDICATIVE_ESTIMATE = "indicative_estimate"
    INTERNAL_OVERLAY = "internal_overlay"


class InstrumentType(StrEnum):
    SOVEREIGN_GUARANTEE = "Sovereign_Guarantee"
    CDL = "CDL"
    FOREIGN_RELENT_LOAN = "Foreign_Relent_Loan"
    PHL_FACILITY = "PHL_Facility"
    COMMODITY_CREDIT = "Commodity_Credit"
    COMMERCIAL_BANK_PSE = "Commercial_Bank_PSE"
    PPP_CONTINGENT = "PPP_Contingent"
    OTHER_LOAN = "Other_Loan"


class Currency(StrEnum):
    PKR = "PKR"
    USD = "USD"
    CNY = "CNY"
    JPY = "JPY"
    EUR = "EUR"
    SDR = "SDR"


class RateType(StrEnum):
    FIXED = "Fixed"
    KIBOR_SPREAD = "KIBOR_Spread"
    SOFR_SPREAD = "SOFR_Spread"


class DmoCreditBand(StrEnum):
    LOW = "Low"
    MODERATE = "Moderate"
    HIGH = "High"
    CRITICAL = "Critical"


class FacilityStatus(StrEnum):
    ACTIVE = "Active"
    ROLLED_OVER = "Rolled_Over"
    CALLED = "Called"
    SETTLED = "Settled"


class PsoAgreementStatus(StrEnum):
    YES = "Yes"
    NO = "No"
    NOT_APPLICABLE = "Not_Applicable"


class StatutoryInstrument(StrEnum):
    SOE_ACT_2023 = "SOE_Act_2023"
    SOE_POLICY_2023 = "SOE_Policy_2023"
    SOE_REGULATIONS_2024 = "SOE_Regulations_2024"
    PFM_ACT_2019 = "PFM_Act_2019"
    FRDLA_2005 = "FRDLA_2005"
    PSWF_ACT_2023 = "PSWF_Act_2023"
    P3A_FCCL = "P3A_FCCL"
    FD_NOTIFICATION = "FD_Notification"


class SensitivityLevel(StrEnum):
    INTERNAL = "Internal"
    RESTRICTED = "Restricted"


class _StrictModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class SoeMaster(_StrictModel):
    """Attributes are None when no primary document supplies them."""

    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    name: str = Field(..., min_length=2)
    short_name: str = Field(..., min_length=2)
    sector: str = Field(..., min_length=2)
    administrative_ministry: str | None = None
    cf_desk: CfDesk | None = None
    incorporation: str | None = None
    legal_form: LegalForm | None = None
    ifrs_regime: IfrsRegime | None = None
    soe_category: SoeCategory | None = None
    # As printed in the CMU report; not a finding under the Act or the Policy.
    cmu_company_type: str | None = None
    is_psx_listed: bool | None = None
    psx_symbol: str | None = None
    in_pswf_schedule_i: bool | None = None
    federal_ownership_pct: float | None = Field(None, ge=0.0, le=100.0)
    cmu_triage_tier: CmuTriageTier | None = None
    source_doc_id: str | None = None
    source_page: int | None = None


class FinancialAnnual(_StrictModel):
    """Statement lines as reported. None means the source does not give the figure."""

    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    fiscal_year: int = Field(..., ge=2015, le=2035)
    period_type: PeriodType
    revenue_pkr_m: float | None = None
    cost_of_sales_pkr_m: float | None = None
    operating_expenses_pkr_m: float | None = None
    payroll_expense_pkr_m: float | None = None
    operating_profit_pkr_m: float | None = None
    other_expenses_pkr_m: float | None = None
    other_income_pkr_m: float | None = None
    ebitda_pkr_m: float | None = None
    ebit_pkr_m: float | None = None
    finance_cost_pkr_m: float | None = None
    profit_before_tax_pkr_m: float | None = None
    tax_expense_pkr_m: float | None = None
    net_profit_pkr_m: float | None = None
    total_assets_pkr_m: float | None = Field(None, ge=0.0)
    current_assets_pkr_m: float | None = Field(None, ge=0.0)
    cash_equiv_pkr_m: float | None = Field(None, ge=0.0)
    total_liabilities_pkr_m: float | None = None
    current_liabilities_pkr_m: float | None = None
    total_debt_pkr_m: float | None = Field(None, ge=0.0)
    total_equity_pkr_m: float | None = None
    accumulated_profit_pkr_m: float | None = None
    unfunded_pension_pkr_m: float | None = Field(None, ge=0.0)
    accrued_interest_pkr_m: float | None = Field(None, ge=0.0)
    audit_opinion: AuditOpinion | None = None
    audit_status: AuditStatus | None = None
    data_status: DataStatus
    source_doc_id: str = Field(..., min_length=1)
    source_page: int | None = None
    source_note: str
    field_sources: dict[str, str] = Field(default_factory=dict)


class FiscalFlow(_StrictModel):
    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    fiscal_year: int = Field(..., ge=2015, le=2035)
    period_type: PeriodType
    subsidies_pkr_m: float | None = None
    grants_pkr_m: float | None = None
    equity_injection_pkr_m: float | None = None
    govt_loans_pkr_m: float | None = None
    guarantee_called_pkr_m: float | None = None
    dividends_paid_pkr_m: float | None = None
    taxes_paid_pkr_m: float | None = None
    other_tax_contribution_pkr_m: float | None = None
    markup_accrued_pkr_m: float | None = None
    cdl_principal_repaid_pkr_m: float | None = None
    cdl_markup_paid_pkr_m: float | None = None
    guarantee_fee_paid_pkr_m: float | None = None
    net_fiscal_support_pkr_m: float | None = None
    data_status: DataStatus
    source_doc_id: str = Field(..., min_length=1)
    source_page: int | None = None


class DebtGuaranteeRecord(_StrictModel):
    facility_id: str = Field(..., min_length=1)
    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    instrument_type: InstrumentType
    as_of_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    currency: Currency | None = None
    principal_orig_ccy_m: float | None = Field(None, ge=0.0)
    principal_pkr_m: float = Field(..., ge=0.0)
    guarantee_limit_pkr_m: float | None = Field(None, ge=0.0)
    accrued_markup_pkr_m: float | None = Field(None, ge=0.0)
    rate_type: RateType | None = None
    effective_rate_pct: float | None = Field(None, ge=0.0, le=100.0)
    issue_fy: int | None = Field(None, ge=1990, le=2035)
    maturity_year: int | None = Field(None, ge=2000, le=2075)
    frdla_risk_weight_pct: float | None = Field(None, ge=0.0, le=100.0)
    dmo_credit_band: DmoCreditBand | None = None
    is_in_arrears: bool | None = None
    status: FacilityStatus | None = None
    data_status: DataStatus
    source_doc_id: str = Field(..., min_length=1)
    source_page: int | None = None
    source_note: str = ""


class GovernanceCompliance(_StrictModel):
    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    fiscal_year: int = Field(..., ge=2015, le=2035)
    board_size: int | None = Field(None, ge=0, le=30)
    independent_directors: int | None = Field(None, ge=0, le=30)
    ex_officio_directors: int | None = Field(None, ge=0, le=30)
    has_independent_majority: bool | None = None
    sci_published: bool | None = None
    business_plan_3yr_approved: bool | None = None
    pso_agreement_signed: PsoAgreementStatus | None = None
    internal_audit_sec19_20_compliant: bool | None = None
    ifrs_oct2026_compliant: bool | None = None
    cmu_governance_score: float | None = Field(None, ge=0.0, le=100.0)
    data_status: DataStatus
    source_doc_id: str = Field(..., min_length=1)


class MacroFrdlaParams(_StrictModel):
    fiscal_year: int = Field(..., ge=2015, le=2035)
    nominal_gdp_pkr_b: float | None = Field(None, gt=0.0)
    usd_pkr_avg: float | None = Field(None, gt=0.0)
    usd_pkr_eop: float | None = Field(None, gt=0.0)
    sbp_policy_rate_pct: float | None = Field(None, ge=0.0, le=100.0)
    kibor_6m_pct: float | None = Field(None, ge=0.0, le=100.0)
    sofr_6m_pct: float | None = Field(None, ge=0.0, le=50.0)
    frdla_annual_flow_cap_pct: float = Field(..., gt=0.0, le=100.0)
    frdla_stock_cap_pct: float = Field(..., gt=0.0, le=100.0)
    total_public_debt_pkr_b: float | None = Field(None, ge=0.0)
    public_debt_to_gdp_pct: float | None = Field(None, gt=0.0, le=300.0)
    total_new_guarantees_flow_pkr_b: float | None = Field(None, ge=0.0)
    total_guarantee_stock_pkr_b: float | None = Field(None, ge=0.0)
    total_risk_weighted_guarantee_stock_pkr_b: float | None = Field(None, ge=0.0)
    ppp_contingent_exposure_pkr_b: float | None = Field(None, ge=0.0)
    source_doc_id: str = Field(..., min_length=1)
    field_sources: dict[str, str] = Field(default_factory=dict)


class StatutoryClause(_StrictModel):
    clause_id: str = Field(..., min_length=1)
    instrument: StatutoryInstrument
    section_ref: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    text: str = Field(..., min_length=1)
    effective_date: str | None = Field(None, pattern=r"^\d{4}-\d{2}-\d{2}$")
    amendment_note: str | None = None
    trigger_tags: tuple[str, ...]
    precedence_rank: int = Field(..., ge=1)
    source_doc_id: str | None = None
    source_page: int | None = None


class InternalCircular(_StrictModel):
    circular_id: str = Field(..., min_length=1)
    om_reference: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    issue_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    issuing_wing: str = Field(..., min_length=1)
    applicable_desks: tuple[CfDesk, ...]
    applicable_soes: tuple[str, ...]
    sensitivity: SensitivityLevel
    supersedes_ref: str | None = None
    body_text: str = Field(..., min_length=1)
    source_filename: str = Field(..., min_length=1)
    ocr_used: bool
    created_at: str = Field(..., min_length=1)
    document_type: DocumentType = DocumentType.OM


class CanonicalSchemaBundle(_StrictModel):
    """Top-level wrapper exported as canonical.schema.json for cross-language parity checks."""

    soes_master: tuple[SoeMaster, ...]
    financials_annual: tuple[FinancialAnnual, ...]
    fiscal_flows: tuple[FiscalFlow, ...]
    debt_and_guarantees: tuple[DebtGuaranteeRecord, ...]
    governance_compliance: tuple[GovernanceCompliance, ...]
    macro_frdla_params: tuple[MacroFrdlaParams, ...]
    statutory_corpus: tuple[StatutoryClause, ...]
    internal_circulars: tuple[InternalCircular, ...]
