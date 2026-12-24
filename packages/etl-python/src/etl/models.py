"""Canonical Pydantic v2 models for the Pakistan CF-I–IV & CMU Governance Workbench.

All monetary fields are strictly suffixed `_pkr_m` (PKR millions) or `_pkr_b` (PKR billions).
All models are immutable (`frozen=True`) and reject unknown fields (`extra="forbid"`).
"""

from __future__ import annotations

from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field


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


class AuditOpinion(StrEnum):
    UNQUALIFIED = "Unqualified"
    QUALIFIED = "Qualified"
    ADVERSE = "Adverse"
    DISCLAIMER = "Disclaimer"
    UNAUDITED = "Unaudited"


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
    PFM_ACT_2019 = "PFM_Act_2019"
    FRDLA_2005 = "FRDLA_2005"
    PSWF_ACT_2023 = "PSWF_Act_2023"
    P3A_FCCL = "P3A_FCCL"


class SensitivityLevel(StrEnum):
    INTERNAL = "Internal"
    RESTRICTED = "Restricted"


class _StrictModel(BaseModel):
    model_config = ConfigDict(frozen=True, extra="forbid")


class SoeMaster(_StrictModel):
    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    name: str = Field(..., min_length=2)
    short_name: str = Field(..., min_length=2)
    sector: str = Field(..., min_length=2)
    administrative_ministry: str = Field(..., min_length=2)
    cf_desk: CfDesk
    legal_form: LegalForm
    ifrs_regime: IfrsRegime
    soe_category: SoeCategory
    is_psx_listed: bool
    psx_symbol: str | None = None
    in_pswf_schedule_i: bool
    federal_ownership_pct: float = Field(..., ge=0.0, le=100.0)
    cmu_triage_tier: CmuTriageTier


class FinancialAnnual(_StrictModel):
    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    fiscal_year: int = Field(..., ge=2015, le=2035)
    period_type: PeriodType
    revenue_pkr_m: float
    operating_expenses_pkr_m: float
    payroll_expense_pkr_m: float | None = None
    ebitda_pkr_m: float
    ebit_pkr_m: float
    finance_cost_pkr_m: float
    net_profit_pkr_m: float
    total_assets_pkr_m: float = Field(..., ge=0.0)
    current_assets_pkr_m: float = Field(..., ge=0.0)
    cash_equiv_pkr_m: float = Field(..., ge=0.0)
    total_liabilities_pkr_m: float
    current_liabilities_pkr_m: float
    total_debt_pkr_m: float = Field(..., ge=0.0)
    total_equity_pkr_m: float
    accumulated_losses_pkr_m: float
    unfunded_pension_pkr_m: float = Field(..., ge=0.0)
    audit_opinion: AuditOpinion
    data_status: DataStatus
    source_doc_id: str = Field(..., min_length=1)
    source_note: str


class FiscalFlow(_StrictModel):
    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    fiscal_year: int = Field(..., ge=2015, le=2035)
    subsidy_tds_pkr_m: float = Field(..., ge=0.0)
    subsidy_commodity_pkr_m: float = Field(..., ge=0.0)
    subsidy_other_pkr_m: float = Field(..., ge=0.0)
    grants_pkr_m: float = Field(..., ge=0.0)
    equity_injection_pkr_m: float = Field(..., ge=0.0)
    cdl_disbursed_pkr_m: float = Field(..., ge=0.0)
    guarantee_called_pkr_m: float = Field(..., ge=0.0)
    dividends_paid_pkr_m: float = Field(..., ge=0.0)
    taxes_paid_pkr_m: float = Field(..., ge=0.0)
    cdl_principal_repaid_pkr_m: float = Field(..., ge=0.0)
    cdl_markup_paid_pkr_m: float = Field(..., ge=0.0)
    guarantee_fee_paid_pkr_m: float = Field(..., ge=0.0)
    net_fiscal_support_pkr_m: float
    data_status: DataStatus
    source_doc_id: str = Field(..., min_length=1)


class DebtGuaranteeRecord(_StrictModel):
    facility_id: str = Field(..., min_length=1)
    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    instrument_type: InstrumentType
    currency: Currency
    principal_orig_ccy_m: float = Field(..., ge=0.0)
    principal_pkr_m: float = Field(..., ge=0.0)
    accrued_markup_pkr_m: float = Field(..., ge=0.0)
    rate_type: RateType
    effective_rate_pct: float = Field(..., ge=0.0, le=100.0)
    issue_fy: int = Field(..., ge=1990, le=2035)
    maturity_year: int = Field(..., ge=2000, le=2075)
    frdla_risk_weight_pct: float = Field(..., ge=0.0, le=100.0)
    dmo_credit_band: DmoCreditBand
    is_in_arrears: bool
    status: FacilityStatus
    data_status: DataStatus
    source_doc_id: str = Field(..., min_length=1)


class GovernanceCompliance(_StrictModel):
    soe_id: str = Field(..., pattern=r"^[a-z0-9-]+$")
    fiscal_year: int = Field(..., ge=2015, le=2035)
    board_size: int = Field(..., ge=0, le=30)
    independent_directors: int = Field(..., ge=0, le=30)
    ex_officio_directors: int = Field(..., ge=0, le=30)
    has_independent_majority: bool
    sci_published: bool
    business_plan_3yr_approved: bool
    pso_agreement_signed: PsoAgreementStatus
    internal_audit_sec19_20_compliant: bool
    ifrs_oct2026_compliant: bool
    cmu_governance_score: float = Field(..., ge=0.0, le=100.0)
    data_status: DataStatus
    source_doc_id: str = Field(..., min_length=1)


class MacroFrdlaParams(_StrictModel):
    fiscal_year: int = Field(..., ge=2015, le=2035)
    nominal_gdp_pkr_b: float = Field(..., gt=0.0)
    usd_pkr_avg: float = Field(..., gt=0.0)
    usd_pkr_eop: float = Field(..., gt=0.0)
    sbp_policy_rate_pct: float = Field(..., ge=0.0, le=100.0)
    kibor_6m_pct: float = Field(..., ge=0.0, le=100.0)
    sofr_6m_pct: float = Field(..., ge=0.0, le=50.0)
    frdla_annual_flow_cap_pct: float = Field(..., gt=0.0, le=100.0)
    frdla_stock_cap_pct: float = Field(..., gt=0.0, le=100.0)
    public_debt_to_gdp_pct: float = Field(..., gt=0.0, le=300.0)
    total_new_guarantees_flow_pkr_b: float = Field(..., ge=0.0)
    total_risk_weighted_guarantee_stock_pkr_b: float = Field(..., ge=0.0)
    ppp_contingent_exposure_pkr_b: float = Field(..., ge=0.0)
    source_doc_id: str = Field(..., min_length=1)


class StatutoryClause(_StrictModel):
    clause_id: str = Field(..., min_length=1)
    instrument: StatutoryInstrument
    section_ref: str = Field(..., min_length=1)
    title: str = Field(..., min_length=1)
    text: str = Field(..., min_length=1)
    effective_date: str = Field(..., pattern=r"^\d{4}-\d{2}-\d{2}$")
    amendment_note: str | None = None
    trigger_tags: tuple[str, ...]
    precedence_rank: int = Field(..., ge=1)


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
