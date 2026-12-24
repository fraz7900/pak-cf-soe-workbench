"""Generate curated, accounting-identity-consistent public baseline seed JSON files."""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from etl.models import (
    AuditOpinion,
    CfDesk,
    CmuTriageTier,
    Currency,
    DataStatus,
    DebtGuaranteeRecord,
    DmoCreditBand,
    FacilityStatus,
    FinancialAnnual,
    FiscalFlow,
    GovernanceCompliance,
    IfrsRegime,
    InstrumentType,
    LegalForm,
    PeriodType,
    PsoAgreementStatus,
    RateType,
    SoeCategory,
    SoeMaster,
)
from etl.validate_dataset import DEFAULT_DATA_DIR, validate_dataset_dir
from etl.validators import compute_net_fiscal_support_pkr_m

FISCAL_YEARS = (2023, 2024, 2025)


@dataclass(frozen=True)
class SoeSeedSpec:
    soe_id: str
    name: str
    short_name: str
    sector: str
    ministry: str
    desk: CfDesk
    legal_form: LegalForm
    ifrs_regime: IfrsRegime
    category: SoeCategory
    psx_symbol: str | None
    pswf_sched_i: bool
    ownership_pct: float
    tier: CmuTriageTier
    # Baseline FY25 financials (PKR M)
    rev_25: float
    net_25: float
    assets_25: float
    debt_25: float
    equity_25: float
    pension_25: float
    audit: AuditOpinion
    # Fiscal flows FY25 (PKR M)
    tds_25: float = 0.0
    comm_sub_25: float = 0.0
    other_sub_25: float = 0.0
    grants_25: float = 0.0
    eq_inj_25: float = 0.0
    cdl_disb_25: float = 0.0
    guar_call_25: float = 0.0
    div_25: float = 0.0
    tax_25: float = 0.0
    cdl_prin_25: float = 0.0
    cdl_mkp_25: float = 0.0
    guar_fee_25: float = 0.0
    # Override exact FY24 net profit if published headline exists
    net_24_override: float | None = None
    verified_flag: bool = False
    payroll_ratio: float | None = 0.14
    gov_score_25: float = 62.0
    board_size: int = 11
    ind_dirs: int = 6
    ex_off_dirs: int = 3
    sci_pub: bool = True
    bp_3yr: bool = True
    pso_status: PsoAgreementStatus = PsoAgreementStatus.NOT_APPLICABLE
    int_audit: bool = True
    ifrs_ok: bool = True


SPECS: tuple[SoeSeedSpec, ...] = (
    # --- CF-I (13): Power, Energy & Petroleum ---
    SoeSeedSpec(
        "qesco", "Quetta Electric Supply Company", "QESCO", "Power", "Ministry of Energy (Power Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.RED, rev_25=148000, net_25=-112700, assets_25=392000, debt_25=185000, equity_25=-265000,
        pension_25=38000, audit=AuditOpinion.QUALIFIED, tds_25=92000, tax_25=6500, verified_flag=True,
        payroll_ratio=0.16, gov_score_25=44.0, board_size=11, ind_dirs=6, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=False,
    ),
    SoeSeedSpec(
        "pesco", "Peshawar Electric Supply Company", "PESCO", "Power", "Ministry of Energy (Power Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.RED, rev_25=365000, net_25=-92700, assets_25=540000, debt_25=215000, equity_25=-310000,
        pension_25=62000, audit=AuditOpinion.QUALIFIED, tds_25=78000, tax_25=14500, verified_flag=True,
        payroll_ratio=0.15, gov_score_25=46.0, board_size=11, ind_dirs=6, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=False,
    ),
    SoeSeedSpec(
        "sepco", "Sukkur Electric Power Company", "SEPCO", "Power", "Ministry of Energy (Power Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.RED, rev_25=112000, net_25=-25300, assets_25=260000, debt_25=98000, equity_25=-148000,
        pension_25=29000, audit=AuditOpinion.QUALIFIED, tds_25=36000, tax_25=4200, verified_flag=True,
        payroll_ratio=0.18, gov_score_25=45.0, board_size=11, ind_dirs=6, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=False,
    ),
    SoeSeedSpec(
        "hesco", "Hyderabad Electric Supply Company", "HESCO", "Power", "Ministry of Energy (Power Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.RED, rev_25=165000, net_25=-21400, assets_25=298000, debt_25=104000, equity_25=-112000,
        pension_25=34000, audit=AuditOpinion.QUALIFIED, tds_25=31000, tax_25=6800,
        payroll_ratio=0.15, gov_score_25=48.0, board_size=11, ind_dirs=6, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "lesco", "Lahore Electric Supply Company", "LESCO", "Power", "Ministry of Energy (Power Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.PRIVATIZATION, None, False, 100.0,
        CmuTriageTier.AMBER, rev_25=895000, net_25=-18500, assets_25=760000, debt_25=142000, equity_25=45000,
        pension_25=78000, audit=AuditOpinion.UNQUALIFIED, tds_25=42000, tax_25=58000,
        payroll_ratio=0.07, gov_score_25=66.0, board_size=11, ind_dirs=7, ex_off_dirs=3,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "iesco", "Islamabad Electric Supply Company", "IESCO", "Power", "Ministry of Energy (Power Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.PRIVATIZATION, None, False, 100.0,
        CmuTriageTier.AMBER, rev_25=462000, net_25=6200, assets_25=415000, debt_25=68000, equity_25=92000,
        pension_25=42000, audit=AuditOpinion.UNQUALIFIED, tds_25=24000, tax_25=36000,
        payroll_ratio=0.06, gov_score_25=74.0, board_size=11, ind_dirs=7, ex_off_dirs=3,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "wapda", "Water and Power Development Authority", "WAPDA", "Power", "Ministry of Water Resources",
        CfDesk.CF_I, LegalForm.STATUTORY_CORPORATION, IfrsRegime.AGP_STATUTORY, SoeCategory.STRATEGIC, None, False, 100.0,
        CmuTriageTier.AMBER, rev_25=320000, net_25=28500, assets_25=3850000, debt_25=1420000, equity_25=1650000,
        pension_25=145000, audit=AuditOpinion.QUALIFIED, grants_25=22000, cdl_disb_25=65000, tax_25=18000, cdl_mkp_25=12000,
        payroll_ratio=0.11, gov_score_25=63.0, board_size=9, ind_dirs=3, ex_off_dirs=5,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "phl", "Power Holding Limited", "PHL", "Power", "Ministry of Energy (Power Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.RED, rev_25=18500, net_25=-42000, assets_25=925000, debt_25=740000, equity_25=-85000,
        pension_25=0, audit=AuditOpinion.UNQUALIFIED, other_sub_25=58000, guar_call_25=0, guar_fee_25=1200,
        payroll_ratio=0.01, gov_score_25=58.0, board_size=7, ind_dirs=4, ex_off_dirs=3,
        sci_pub=True, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "ogdcl", "Oil & Gas Development Company Limited", "OGDCL", "Oil_Gas", "Ministry of Energy (Petroleum Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.STRATEGIC, "OGDC", True, 67.5,
        CmuTriageTier.GREEN, rev_25=435000, net_25=172000, assets_25=1580000, debt_25=24000, equity_25=1240000,
        pension_25=18000, audit=AuditOpinion.UNQUALIFIED, div_25=38000, tax_25=142000,
        payroll_ratio=0.08, gov_score_25=86.0, board_size=11, ind_dirs=6, ex_off_dirs=3,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "ppl", "Pakistan Petroleum Limited", "PPL", "Oil_Gas", "Ministry of Energy (Petroleum Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.STRATEGIC, "PPL", True, 67.5,
        CmuTriageTier.GREEN, rev_25=268000, net_25=96500, assets_25=895000, debt_25=16000, equity_25=668000,
        pension_25=14000, audit=AuditOpinion.UNQUALIFIED, div_25=18500, tax_25=78000,
        payroll_ratio=0.09, gov_score_25=84.0, board_size=11, ind_dirs=6, ex_off_dirs=3,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "pso", "Pakistan State Oil Company Limited", "PSO", "Oil_Gas", "Ministry of Energy (Petroleum Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.COMMERCIAL, "PSO", False, 22.5,
        CmuTriageTier.GREEN, rev_25=3380000, net_25=24800, assets_25=1120000, debt_25=385000, equity_25=248000,
        pension_25=12000, audit=AuditOpinion.UNQUALIFIED, div_25=1800, tax_25=95000,
        payroll_ratio=0.01, gov_score_25=81.0, board_size=9, ind_dirs=5, ex_off_dirs=2,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "sngpl", "Sui Northern Gas Pipelines Limited", "SNGPL", "Oil_Gas", "Ministry of Energy (Petroleum Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, "SNGP", False, 31.8,
        CmuTriageTier.AMBER, rev_25=1180000, net_25=16500, assets_25=1090000, debt_25=198000, equity_25=72000,
        pension_25=22000, audit=AuditOpinion.UNQUALIFIED, other_sub_25=18000, div_25=2200, tax_25=42000,
        payroll_ratio=0.03, gov_score_25=73.0, board_size=14, ind_dirs=8, ex_off_dirs=3,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.YES, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "ssgc", "Sui Southern Gas Company Limited", "SSGC", "Oil_Gas", "Ministry of Energy (Petroleum Division)",
        CfDesk.CF_I, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, "SSGC", False, 53.3,
        CmuTriageTier.RED, rev_25=442000, net_25=-14800, assets_25=740000, debt_25=168000, equity_25=-42000,
        pension_25=28000, audit=AuditOpinion.QUALIFIED, other_sub_25=14000, tax_25=16000,
        payroll_ratio=0.05, gov_score_25=54.0, board_size=14, ind_dirs=8, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    # --- CF-II (4): Transport, Aviation, Highways & Maritime ---
    SoeSeedSpec(
        "nha", "National Highway Authority", "NHA", "Infrastructure", "Ministry of Communications",
        CfDesk.CF_II, LegalForm.STATUTORY_CORPORATION, IfrsRegime.AGP_STATUTORY, SoeCategory.STRATEGIC, None, False, 100.0,
        CmuTriageTier.RED, rev_25=86000, net_25=-294900, assets_25=2150000, debt_25=2380000, equity_25=-680000,
        pension_25=48000, audit=AuditOpinion.QUALIFIED, grants_25=42000, cdl_disb_25=135000, tax_25=4500,
        net_24_override=-296000, verified_flag=True, payroll_ratio=0.14, gov_score_25=47.0,
        board_size=11, ind_dirs=3, ex_off_dirs=7, sci_pub=False, bp_3yr=False,
        pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "pak-railways", "Pakistan Railways", "PR", "Transport_Logistics", "Ministry of Railways",
        CfDesk.CF_II, LegalForm.STATUTORY_CORPORATION, IfrsRegime.AGP_STATUTORY, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.RED, rev_25=89500, net_25=-60300, assets_25=1180000, debt_25=245000, equity_25=420000,
        pension_25=540000, audit=AuditOpinion.QUALIFIED, grants_25=56000, cdl_disb_25=12000, tax_25=2800,
        verified_flag=True, payroll_ratio=0.58, gov_score_25=43.0, board_size=9, ind_dirs=2, ex_off_dirs=6,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "piahcla", "PIA Holding Company Limited", "PIAHCLA", "Transport_Logistics", "Ministry of Aviation",
        CfDesk.CF_II, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.PRIVATIZATION, "PIAHCLA", False, 96.0,
        CmuTriageTier.RED, rev_25=12500, net_25=-28400, assets_25=215000, debt_25=625000, equity_25=-468000,
        pension_25=36000, audit=AuditOpinion.QUALIFIED, other_sub_25=18000, eq_inj_25=8500, guar_call_25=14000,
        payroll_ratio=0.04, gov_score_25=52.0, board_size=9, ind_dirs=5, ex_off_dirs=3,
        sci_pub=True, bp_3yr=False, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "pnsc", "Pakistan National Shipping Corporation", "PNSC", "Transport_Logistics", "Ministry of Maritime Affairs",
        CfDesk.CF_II, LegalForm.STATUTORY_CORPORATION, IfrsRegime.SECP_IFRS, SoeCategory.COMMERCIAL, "PNSC", False, 89.1,
        CmuTriageTier.GREEN, rev_25=49500, net_25=18200, assets_25=148000, debt_25=14500, equity_25=112000,
        pension_25=4500, audit=AuditOpinion.UNQUALIFIED, div_25=4200, tax_25=5400,
        payroll_ratio=0.10, gov_score_25=79.0, board_size=7, ind_dirs=4, ex_off_dirs=2,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=True, ifrs_ok=True,
    ),
    # --- CF-III (4): Commerce, Food Security, Trading & Industrial ---
    SoeSeedSpec(
        "tcp", "Trading Corporation of Pakistan", "TCP", "Trading", "Ministry of Commerce",
        CfDesk.CF_III, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.AMBER, rev_25=118000, net_25=-6800, assets_25=420000, debt_25=320000, equity_25=12000,
        pension_25=3200, audit=AuditOpinion.QUALIFIED, comm_sub_25=28500, tax_25=3200,
        payroll_ratio=0.02, gov_score_25=56.0, board_size=9, ind_dirs=5, ex_off_dirs=3,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "passco", "Pakistan Agricultural Storage & Services Corp.", "PASSCO", "Trading", "Ministry of National Food Security",
        CfDesk.CF_III, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.ESSENTIAL, None, False, 98.4,
        CmuTriageTier.AMBER, rev_25=96000, net_25=-4200, assets_25=465000, debt_25=365000, equity_25=28000,
        pension_25=8500, audit=AuditOpinion.UNQUALIFIED, comm_sub_25=24000, tax_25=2800,
        payroll_ratio=0.04, gov_score_25=59.0, board_size=11, ind_dirs=6, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "usc", "Utility Stores Corporation of Pakistan", "USC", "Trading", "Ministry of Industries & Production",
        CfDesk.CF_III, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.PRIVATIZATION, None, False, 100.0,
        CmuTriageTier.RED, rev_25=124000, net_25=-15600, assets_25=52000, debt_25=38000, equity_25=-28000,
        pension_25=19500, audit=AuditOpinion.QUALIFIED, comm_sub_25=32000, grants_25=6500, tax_25=1900,
        payroll_ratio=0.14, gov_score_25=41.0, board_size=9, ind_dirs=4, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=False, ifrs_ok=False,
    ),
    SoeSeedSpec(
        "psm", "Pakistan Steel Mills Corporation", "PSM", "Manufacturing", "Ministry of Industries & Production",
        CfDesk.CF_III, LegalForm.COMPANIES_ACT_2017, IfrsRegime.SECP_IFRS, SoeCategory.PRIVATIZATION, None, False, 100.0,
        CmuTriageTier.RED, rev_25=850, net_25=-22500, assets_25=245000, debt_25=198000, equity_25=-248000,
        pension_25=42000, audit=AuditOpinion.ADVERSE, grants_25=12500, eq_inj_25=0, tax_25=150,
        payroll_ratio=None, gov_score_25=35.0, board_size=9, ind_dirs=4, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=False, ifrs_ok=False,
    ),
    # --- CF-IV (4): Postal, Financial/Statutory & SWF ---
    SoeSeedSpec(
        "pak-post", "Pakistan Post Office Department", "Pak Post", "Other", "Ministry of Communications",
        CfDesk.CF_IV, LegalForm.STATUTORY_CORPORATION, IfrsRegime.AGP_STATUTORY, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.RED, rev_25=24500, net_25=-18900, assets_25=68000, debt_25=12000, equity_25=-42000,
        pension_25=245000, audit=AuditOpinion.QUALIFIED, grants_25=17500, tax_25=600,
        payroll_ratio=0.72, gov_score_25=42.0, board_size=7, ind_dirs=2, ex_off_dirs=4,
        sci_pub=False, bp_3yr=False, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "nbp", "National Bank of Pakistan", "NBP", "Finance", "Finance Division",
        CfDesk.CF_IV, LegalForm.BANKING_ORDINANCE_1962, IfrsRegime.SBP_BCO1962, SoeCategory.STRATEGIC, "NBP", True, 75.6,
        CmuTriageTier.GREEN, rev_25=415000, net_25=54200, assets_25=7420000, debt_25=890000, equity_25=468000,
        pension_25=68000, audit=AuditOpinion.UNQUALIFIED, div_25=12500, tax_25=62000,
        payroll_ratio=0.14, gov_score_25=83.0, board_size=11, ind_dirs=6, ex_off_dirs=3,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "ztbl", "Zarai Taraqiati Bank Limited", "ZTBL", "Finance", "Finance Division",
        CfDesk.CF_IV, LegalForm.BANKING_ORDINANCE_1962, IfrsRegime.SBP_BCO1962, SoeCategory.ESSENTIAL, None, False, 100.0,
        CmuTriageTier.AMBER, rev_25=58500, net_25=4200, assets_25=365000, debt_25=95000, equity_25=72000,
        pension_25=28000, audit=AuditOpinion.UNQUALIFIED, eq_inj_25=0, tax_25=3800,
        payroll_ratio=0.31, gov_score_25=64.0, board_size=9, ind_dirs=5, ex_off_dirs=3,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NO, int_audit=True, ifrs_ok=True,
    ),
    SoeSeedSpec(
        "pswf", "Pakistan Sovereign Wealth Fund", "PSWF", "Finance", "Finance Division",
        CfDesk.CF_IV, LegalForm.STATUTORY_CORPORATION, IfrsRegime.AGP_STATUTORY, SoeCategory.STRATEGIC, None, True, 100.0,
        CmuTriageTier.GREEN, rev_25=69500, net_25=68200, assets_25=2480000, debt_25=0, equity_25=2475000,
        pension_25=0, audit=AuditOpinion.UNQUALIFIED, div_25=0, tax_25=800,
        payroll_ratio=0.01, gov_score_25=76.0, board_size=9, ind_dirs=5, ex_off_dirs=3,
        sci_pub=True, bp_3yr=True, pso_status=PsoAgreementStatus.NOT_APPLICABLE, int_audit=True, ifrs_ok=True,
    ),
)


def _scale_year(base: float, fy: int, growth: float = 0.08) -> float:
    years_back = 2025 - fy
    return round(base / ((1.0 + growth) ** years_back), 2)


def _build_soes() -> list[SoeMaster]:
    return [
        SoeMaster(
            soe_id=s.soe_id,
            name=s.name,
            short_name=s.short_name,
            sector=s.sector,
            administrative_ministry=s.ministry,
            cf_desk=s.desk,
            legal_form=s.legal_form,
            ifrs_regime=s.ifrs_regime,
            soe_category=s.category,
            is_psx_listed=s.psx_symbol is not None,
            psx_symbol=s.psx_symbol,
            in_pswf_schedule_i=s.pswf_sched_i,
            federal_ownership_pct=s.ownership_pct,
            cmu_triage_tier=s.tier,
        )
        for s in SPECS
    ]


def _build_financials() -> list[FinancialAnnual]:
    rows: list[FinancialAnnual] = []
    for s in SPECS:
        for fy in FISCAL_YEARS:
            rev = _scale_year(s.rev_25, fy, 0.07)
            if fy == 2025:
                net = s.net_25
            elif fy == 2024 and s.net_24_override is not None:
                net = s.net_24_override
            else:
                # Slight deterministic trend
                mult = 1.04 if fy == 2024 else 0.96
                net = round(s.net_25 * mult, 2)

            fin_cost = round(max(_scale_year(s.debt_25, fy, 0.05) * (0.12 if fy == 2025 else 0.16), 0.0), 2)
            ebit = round(net + fin_cost, 2)
            opex = round(rev - ebit, 2)
            depr = round(_scale_year(s.assets_25 * 0.025, fy, 0.04), 2)
            ebitda = round(ebit + depr, 2)
            payroll = round(rev * s.payroll_ratio, 2) if s.payroll_ratio is not None else None

            assets = _scale_year(s.assets_25, fy, 0.05)
            equity = _scale_year(s.equity_25, fy, 0.03)
            # Enforce strict accounting identity: Liabilities = Assets - Equity
            liabilities = round(assets - equity, 2)
            debt = min(_scale_year(s.debt_25, fy, 0.05), max(liabilities, 0.0))
            curr_assets = round(assets * 0.22, 2)
            cash = round(assets * (0.06 if s.net_25 > 0 else 0.02), 2)
            curr_liab = round(max(liabilities * 0.35, 0.0), 2)
            acc_loss = round(min(equity - max(assets * 0.05, 0.0), 0.0), 2)
            pension = _scale_year(s.pension_25, fy, 0.06)

            is_headline = s.verified_flag and (fy == 2025 or (fy == 2024 and s.net_24_override is not None))
            status = DataStatus.VERIFIED_PUBLIC if is_headline else DataStatus.INDICATIVE_ESTIMATE
            note = (
                f"Headline net profit/loss anchored to published CMU FY{fy} report; "
                "granular balance-sheet line items reconstructed to preserve Assets = Liabilities + Equity."
                if is_headline
                else "Indicative baseline reconstruction aligned with CMU/SOE sector magnitudes; "
                "replace with audited statements via Private Local Vault overlay."
            )
            rows.append(
                FinancialAnnual(
                    soe_id=s.soe_id,
                    fiscal_year=fy,
                    period_type=PeriodType.FY,
                    revenue_pkr_m=rev,
                    operating_expenses_pkr_m=opex,
                    payroll_expense_pkr_m=payroll,
                    ebitda_pkr_m=ebitda,
                    ebit_pkr_m=ebit,
                    finance_cost_pkr_m=fin_cost,
                    net_profit_pkr_m=net,
                    total_assets_pkr_m=assets,
                    current_assets_pkr_m=curr_assets,
                    cash_equiv_pkr_m=cash,
                    total_liabilities_pkr_m=liabilities,
                    current_liabilities_pkr_m=curr_liab,
                    total_debt_pkr_m=debt,
                    total_equity_pkr_m=equity,
                    accumulated_losses_pkr_m=acc_loss,
                    unfunded_pension_pkr_m=pension,
                    audit_opinion=s.audit,
                    data_status=status,
                    source_doc_id=f"CMU-AR-FY{str(fy)[2:]}",
                    source_note=note,
                )
            )
    return rows


def _build_fiscal_flows() -> list[FiscalFlow]:
    rows: list[FiscalFlow] = []
    for s in SPECS:
        for fy in FISCAL_YEARS:
            draft = FiscalFlow(
                soe_id=s.soe_id,
                fiscal_year=fy,
                subsidy_tds_pkr_m=_scale_year(s.tds_25, fy, 0.06),
                subsidy_commodity_pkr_m=_scale_year(s.comm_sub_25, fy, 0.06),
                subsidy_other_pkr_m=_scale_year(s.other_sub_25, fy, 0.05),
                grants_pkr_m=_scale_year(s.grants_25, fy, 0.05),
                equity_injection_pkr_m=_scale_year(s.eq_inj_25, fy, 0.0),
                cdl_disbursed_pkr_m=_scale_year(s.cdl_disb_25, fy, 0.06),
                guarantee_called_pkr_m=_scale_year(s.guar_call_25, fy, 0.0),
                dividends_paid_pkr_m=_scale_year(s.div_25, fy, 0.08),
                taxes_paid_pkr_m=_scale_year(s.tax_25, fy, 0.07),
                cdl_principal_repaid_pkr_m=_scale_year(s.cdl_prin_25, fy, 0.05),
                cdl_markup_paid_pkr_m=_scale_year(s.cdl_mkp_25, fy, 0.05),
                guarantee_fee_paid_pkr_m=_scale_year(s.guar_fee_25, fy, 0.04),
                net_fiscal_support_pkr_m=0.0,
                data_status=DataStatus.INDICATIVE_ESTIMATE,
                source_doc_id=f"CMU-AR-FY{str(fy)[2:]}",
            )
            net_support = compute_net_fiscal_support_pkr_m(draft)
            rows.append(draft.model_copy(update={"net_fiscal_support_pkr_m": net_support}))
    return rows


def _build_debt_and_guarantees() -> list[DebtGuaranteeRecord]:
    raw_specs: list[tuple[Any, ...]] = [
        ("FAC-PHL-001", "phl", InstrumentType.PHL_FACILITY, Currency.PKR, 420000, 420000, 48000, RateType.KIBOR_SPREAD, 12.15, 2020, 2029, 100.0, DmoCreditBand.CRITICAL, False, FacilityStatus.ROLLED_OVER),
        ("FAC-PHL-002", "phl", InstrumentType.SOVEREIGN_GUARANTEE, Currency.PKR, 320000, 320000, 32000, RateType.KIBOR_SPREAD, 11.90, 2022, 2030, 100.0, DmoCreditBand.CRITICAL, False, FacilityStatus.ACTIVE),
        ("FAC-NHA-001", "nha", InstrumentType.CDL, Currency.PKR, 1650000, 1650000, 485000, RateType.FIXED, 13.50, 2016, 2038, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.ACTIVE),
        ("FAC-NHA-002", "nha", InstrumentType.FOREIGN_RELENT_LOAN, Currency.USD, 1850, 525030, 24000, RateType.SOFR_SPREAD, 5.85, 2018, 2036, 100.0, DmoCreditBand.HIGH, True, FacilityStatus.ACTIVE),
        ("FAC-NHA-003", "nha", InstrumentType.PPP_CONTINGENT, Currency.PKR, 195000, 195000, 0, RateType.FIXED, 0.0, 2021, 2041, 50.0, DmoCreditBand.MODERATE, False, FacilityStatus.ACTIVE),
        ("FAC-WAP-001", "wapda", InstrumentType.FOREIGN_RELENT_LOAN, Currency.USD, 2100, 595980, 18500, RateType.SOFR_SPREAD, 5.40, 2019, 2039, 75.0, DmoCreditBand.HIGH, False, FacilityStatus.ACTIVE),
        ("FAC-WAP-002", "wapda", InstrumentType.FOREIGN_RELENT_LOAN, Currency.CNY, 9500, 372400, 11200, RateType.FIXED, 4.20, 2020, 2035, 75.0, DmoCreditBand.MODERATE, False, FacilityStatus.ACTIVE),
        ("FAC-WAP-003", "wapda", InstrumentType.SOVEREIGN_GUARANTEE, Currency.EUR, 420, 128520, 4800, RateType.FIXED, 3.80, 2021, 2031, 60.0, DmoCreditBand.MODERATE, False, FacilityStatus.ACTIVE),
        ("FAC-WAP-004", "wapda", InstrumentType.CDL, Currency.PKR, 285000, 285000, 32000, RateType.FIXED, 12.75, 2017, 2037, 75.0, DmoCreditBand.HIGH, False, FacilityStatus.ACTIVE),
        ("FAC-PR-001", "pak-railways", InstrumentType.CDL, Currency.PKR, 138000, 138000, 42000, RateType.FIXED, 12.50, 2015, 2035, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.ACTIVE),
        ("FAC-PR-002", "pak-railways", InstrumentType.FOREIGN_RELENT_LOAN, Currency.JPY, 42000, 81900, 4200, RateType.FIXED, 1.90, 2017, 2037, 100.0, DmoCreditBand.HIGH, True, FacilityStatus.ACTIVE),
        ("FAC-PIA-001", "piahcla", InstrumentType.SOVEREIGN_GUARANTEE, Currency.PKR, 345000, 345000, 62000, RateType.KIBOR_SPREAD, 12.40, 2018, 2029, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.ROLLED_OVER),
        ("FAC-PIA-002", "piahcla", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 260000, 260000, 48000, RateType.KIBOR_SPREAD, 12.60, 2019, 2034, 100.0, DmoCreditBand.CRITICAL, False, FacilityStatus.ROLLED_OVER),
        ("FAC-TCP-001", "tcp", InstrumentType.COMMODITY_CREDIT, Currency.PKR, 240000, 240000, 38000, RateType.KIBOR_SPREAD, 11.75, 2023, 2026, 50.0, DmoCreditBand.HIGH, False, FacilityStatus.ROLLED_OVER),
        ("FAC-TCP-002", "tcp", InstrumentType.SOVEREIGN_GUARANTEE, Currency.USD, 280, 79464, 3400, RateType.SOFR_SPREAD, 6.20, 2024, 2026, 75.0, DmoCreditBand.HIGH, False, FacilityStatus.ACTIVE),
        ("FAC-PAS-001", "passco", InstrumentType.COMMODITY_CREDIT, Currency.PKR, 345000, 345000, 29000, RateType.KIBOR_SPREAD, 11.50, 2024, 2026, 50.0, DmoCreditBand.HIGH, False, FacilityStatus.ROLLED_OVER),
        ("FAC-USC-001", "usc", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 32000, 32000, 5600, RateType.KIBOR_SPREAD, 12.80, 2022, 2026, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.ACTIVE),
        ("FAC-PSM-001", "psm", InstrumentType.SOVEREIGN_GUARANTEE, Currency.PKR, 128000, 128000, 64000, RateType.FIXED, 11.00, 2013, 2027, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.CALLED),
        ("FAC-PSM-002", "psm", InstrumentType.CDL, Currency.PKR, 68000, 68000, 34000, RateType.FIXED, 12.00, 2015, 2030, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.ACTIVE),
        ("FAC-QES-001", "qesco", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 95000, 95000, 18500, RateType.KIBOR_SPREAD, 12.50, 2021, 2027, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.ACTIVE),
        ("FAC-PES-001", "pesco", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 115000, 115000, 14200, RateType.KIBOR_SPREAD, 12.25, 2021, 2027, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.ACTIVE),
        ("FAC-SEP-001", "sepco", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 58000, 58000, 9800, RateType.KIBOR_SPREAD, 12.35, 2021, 2027, 100.0, DmoCreditBand.CRITICAL, True, FacilityStatus.ACTIVE),
        ("FAC-HES-001", "hesco", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 62000, 62000, 8400, RateType.KIBOR_SPREAD, 12.20, 2022, 2027, 100.0, DmoCreditBand.HIGH, True, FacilityStatus.ACTIVE),
        ("FAC-LES-001", "lesco", InstrumentType.FOREIGN_RELENT_LOAN, Currency.USD, 195, 55341, 1800, RateType.SOFR_SPREAD, 5.10, 2020, 2032, 50.0, DmoCreditBand.MODERATE, False, FacilityStatus.ACTIVE),
        ("FAC-IES-001", "iesco", InstrumentType.FOREIGN_RELENT_LOAN, Currency.SDR, 92, 34960, 950, RateType.FIXED, 2.75, 2019, 2034, 40.0, DmoCreditBand.LOW, False, FacilityStatus.ACTIVE),
        ("FAC-PSO-001", "pso", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 285000, 285000, 12400, RateType.KIBOR_SPREAD, 11.65, 2024, 2026, 25.0, DmoCreditBand.LOW, False, FacilityStatus.ACTIVE),
        ("FAC-SNG-001", "sngpl", InstrumentType.SOVEREIGN_GUARANTEE, Currency.PKR, 145000, 145000, 9500, RateType.KIBOR_SPREAD, 11.95, 2021, 2029, 50.0, DmoCreditBand.MODERATE, False, FacilityStatus.ACTIVE),
        ("FAC-SSG-001", "ssgc", InstrumentType.SOVEREIGN_GUARANTEE, Currency.PKR, 112000, 112000, 14000, RateType.KIBOR_SPREAD, 12.10, 2021, 2028, 75.0, DmoCreditBand.HIGH, False, FacilityStatus.ACTIVE),
        ("FAC-OGD-001", "ogdcl", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 18000, 18000, 400, RateType.KIBOR_SPREAD, 11.40, 2023, 2027, 10.0, DmoCreditBand.LOW, False, FacilityStatus.ACTIVE),
        ("FAC-PPL-001", "ppl", InstrumentType.COMMERCIAL_BANK_PSE, Currency.PKR, 12500, 12500, 250, RateType.KIBOR_SPREAD, 11.40, 2023, 2027, 10.0, DmoCreditBand.LOW, False, FacilityStatus.ACTIVE),
        ("FAC-PNS-001", "pnsc", InstrumentType.FOREIGN_RELENT_LOAN, Currency.USD, 48, 13622, 320, RateType.SOFR_SPREAD, 5.25, 2022, 2030, 25.0, DmoCreditBand.LOW, False, FacilityStatus.ACTIVE),
        ("FAC-ZTB-001", "ztbl", InstrumentType.SOVEREIGN_GUARANTEE, Currency.PKR, 45000, 45000, 3200, RateType.FIXED, 10.50, 2020, 2029, 50.0, DmoCreditBand.MODERATE, False, FacilityStatus.ACTIVE),
    ]
    return [
        DebtGuaranteeRecord(
            facility_id=r[0],
            soe_id=r[1],
            instrument_type=r[2],
            currency=r[3],
            principal_orig_ccy_m=float(r[4]),
            principal_pkr_m=float(r[5]),
            accrued_markup_pkr_m=float(r[6]),
            rate_type=r[7],
            effective_rate_pct=float(r[8]),
            issue_fy=r[9],
            maturity_year=r[10],
            frdla_risk_weight_pct=float(r[11]),
            dmo_credit_band=r[12],
            is_in_arrears=bool(r[13]),
            status=r[14],
            data_status=DataStatus.INDICATIVE_ESTIMATE,
            source_doc_id="DMO-ADR-FY25",
        )
        for r in raw_specs
    ]


def _build_governance() -> list[GovernanceCompliance]:
    rows: list[GovernanceCompliance] = []
    for s in SPECS:
        for fy in FISCAL_YEARS:
            score_delta = (2025 - fy) * 3.0
            rows.append(
                GovernanceCompliance(
                    soe_id=s.soe_id,
                    fiscal_year=fy,
                    board_size=s.board_size,
                    independent_directors=s.ind_dirs,
                    ex_officio_directors=s.ex_off_dirs,
                    has_independent_majority=s.ind_dirs > (s.board_size / 2.0),
                    sci_published=s.sci_pub if fy == 2025 else (s.sci_pub and fy == 2024),
                    business_plan_3yr_approved=s.bp_3yr,
                    pso_agreement_signed=s.pso_status,
                    internal_audit_sec19_20_compliant=s.int_audit,
                    ifrs_oct2026_compliant=s.ifrs_ok,
                    cmu_governance_score=round(max(s.gov_score_25 - score_delta, 10.0), 1),
                    data_status=DataStatus.INDICATIVE_ESTIMATE,
                    source_doc_id=f"CMU-AR-FY{str(fy)[2:]}",
                )
            )
    return rows


def _write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def main() -> None:
    out_dir = DEFAULT_DATA_DIR
    soes = _build_soes()
    financials = _build_financials()
    flows = _build_fiscal_flows()
    debts = _build_debt_and_guarantees()
    gov = _build_governance()

    _write_json(out_dir / "soes_master.json", [x.model_dump(mode="json") for x in soes])
    _write_json(out_dir / "financials_annual.json", [x.model_dump(mode="json") for x in financials])
    _write_json(out_dir / "fiscal_flows.json", [x.model_dump(mode="json") for x in flows])
    _write_json(out_dir / "debt_and_guarantees.json", [x.model_dump(mode="json") for x in debts])
    _write_json(out_dir / "governance_compliance.json", [x.model_dump(mode="json") for x in gov])

    macro_count = len(json.loads((out_dir / "macro_frdla_params.json").read_text(encoding="utf-8")))
    stat_count = len(json.loads((out_dir / "statutory_corpus.json").read_text(encoding="utf-8")))

    provenance = {
        "schema_version": "0.1.0",
        "generated_at": "2026-12-24T00:00:00Z",
        "cutoff_date": "2026-10-02",
        "notes": (
            "Public baseline dataset covering 25 fiscally critical federal SOEs across CF-I to CF-IV "
            "(FY2023–FY2025). Flagship FY2024/FY2025 losses (NHA, QESCO, PESCO, Pakistan Railways, SEPCO) "
            "are tagged verified_public; reconstructed sub-line items are explicitly tagged indicative_estimate."
        ),
        "datasets": {
            "soes_master": {
                "filename": "soes_master.json",
                "record_count": len(soes),
                "cutoff_date": "2026-10-02",
                "sources": ["MoF CMU Federal SOE Reports (FY2023–FY2025)", "PSWF Act 2023 Schedule I"],
                "verification_status": "verified_public",
            },
            "financials_annual": {
                "filename": "financials_annual.json",
                "record_count": len(financials),
                "cutoff_date": "2025-06-30",
                "sources": ["MoF CMU Annual Federal SOE Reports (FY2023–FY2025)"],
                "verification_status": "mixed_verified_and_indicative",
            },
            "fiscal_flows": {
                "filename": "fiscal_flows.json",
                "record_count": len(flows),
                "cutoff_date": "2025-06-30",
                "sources": ["MoF CMU Aggregate Reports", "Federal Budget Statements"],
                "verification_status": "indicative_estimate",
            },
            "debt_and_guarantees": {
                "filename": "debt_and_guarantees.json",
                "record_count": len(debts),
                "cutoff_date": "2025-06-30",
                "sources": ["MoF DMO Annual Debt Reviews (FY2023–FY2025)"],
                "verification_status": "indicative_estimate",
            },
            "governance_compliance": {
                "filename": "governance_compliance.json",
                "record_count": len(gov),
                "cutoff_date": "2026-10-02",
                "sources": ["MoF CMU Governance Scorecards", "SOE Policy 2023 (Oct 2, 2026 Amendment)"],
                "verification_status": "indicative_estimate",
            },
            "macro_frdla_params": {
                "filename": "macro_frdla_params.json",
                "record_count": macro_count,
                "cutoff_date": "2025-06-30",
                "sources": ["MoF DMO Annual Debt Reviews", "Pakistan Economic Survey", "SBP"],
                "verification_status": "verified_public",
            },
            "statutory_corpus": {
                "filename": "statutory_corpus.json",
                "record_count": stat_count,
                "cutoff_date": "2026-10-02",
                "sources": [
                    "SOE Act 2023",
                    "SOE Policy 2023 + Oct 2, 2026 IFRS Amendment SRO",
                    "FRDLA 2005 (amended)",
                    "PFM Act 2019 (amended through 2024)",
                    "PSWF Act 2023 & 2026 Amendment Bill",
                    "P3A Act Art. 12A & RMU FCCL Framework",
                ],
                "verification_status": "verified_public",
            },
        },
    }
    _write_json(out_dir / "provenance.json", provenance)

    ok, errors, counts = validate_dataset_dir(out_dir)
    if not ok:
        raise SystemExit(f"Seed data failed validation:\n" + "\n".join(errors))
    print("Generated and validated seed dataset:", counts)


if __name__ == "__main__":
    main()
