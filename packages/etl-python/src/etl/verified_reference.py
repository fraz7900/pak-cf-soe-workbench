"""Values transcribed by hand from primary documents, each with its PDF page."""

from __future__ import annotations

BUILD_DATE = "2026-12-24T00:00:00Z"

DOCUMENTS = {
    "CMU-AAR-FY25": "CMU, Federal SOEs Annual Aggregate Report FY2025 (fed_soes_ann_agg_report_2025.pdf)",
    "CMU-BAR-H1FY26": "CMU, SOE Biannual Report Jul-Dec 2025 (FY_2026_SOE_Biannual_Report _6 Months.pdf)",
    "DMO-ADR-FY26": "Finance Division, Annual Debt Review FY-26 (Annual_Debt_Review_FY26.pdf)",
    "DMO-DB-1HFY26": "Finance Division, Debt Bulletin 1HFY-26 (debt_bulletin_1hy_2026.pdf)",
    "BUDGET-ABS": "Finance Division, Annual Budget Statement (Annual_Budget_Statement.pdf)",
    "P3A-FRF-2025": "PPP Fiscal Risk Framework, 31 Dec 2025 (fiscal_risk_framework_ppp_31122025.pdf)",
    "GAZETTE-FRDLA-2022": "Gazette of Pakistan, FRDLA (Amendment) Act 2022 (frdla2005_amended_2022.pdf)",
    "FRDL-ACT-2005": "Gazette of Pakistan, FRDL Act 2005 (FRDL_Act_2005_gazette.pdf)",
    "SWF-ACT-2023": "Gazette of Pakistan, Sovereign Wealth Fund Act 2023 (SWF_Act_2023_gazette.pdf)",
}

NAMES = {
    "qesco": ("Quetta Electric Supply Company", "QESCO"),
    "pesco": ("Peshawar Electric Supply Company", "PESCO"),
    "sepco": ("Sukkur Electric Power Company", "SEPCO"),
    "hesco": ("Hyderabad Electric Supply Company", "HESCO"),
    "lesco": ("Lahore Electric Supply Company", "LESCO"),
    "iesco": ("Islamabad Electric Supply Company", "IESCO"),
    "wapda": ("Water and Power Development Authority", "WAPDA"),
    "phl": ("Power Holding (Private) Limited", "PHPL"),
    "ogdcl": ("Oil & Gas Development Company Limited", "OGDCL"),
    "ppl": ("Pakistan Petroleum Limited", "PPL"),
    "pso": ("Pakistan State Oil Company Limited", "PSO"),
    "sngpl": ("Sui Northern Gas Pipelines Limited", "SNGPL"),
    "ssgc": ("Sui Southern Gas Company Limited", "SSGC"),
    "nha": ("National Highway Authority", "NHA"),
    "pak-railways": ("Pakistan Railways", "PR"),
    "piahcla": ("PIA Holding Company Limited", "PIAHCL"),
    "pnsc": ("Pakistan National Shipping Corporation", "PNSC"),
    "tcp": ("Trading Corporation of Pakistan", "TCP"),
    "passco": ("Pakistan Agricultural Storage & Services Corp.", "PASSCO"),
    "usc": ("Utility Stores Corporation of Pakistan", "USC"),
    "psm": ("Pakistan Steel Mills Corporation", "PSM"),
    "pak-post": ("Pakistan Post Office Department", "Pak Post"),
    "nbp": ("National Bank of Pakistan", "NBP"),
    "ztbl": ("Zarai Taraqiati Bank Limited", "ZTBL"),
    "pswf": ("Pakistan Sovereign Wealth Fund", "PSWF"),
}

# Sovereign Wealth Fund Act 2023, Schedule I (Gazette PDF page 25): the entities named here.
# The Schedule also lists companies that are not in this workbench.
PSWF_SCHEDULE_I = {"ogdcl", "ppl", "nbp"}

LEGAL_FORMS = {
    "Listed Public Limited": "CompaniesAct2017",
    "Unlisted Public Limited": "CompaniesAct2017",
    "Private Limited Company": "CompaniesAct2017",
    "Federal Authority": "StatutoryCorporation",
}

# Part-year periods. SNGPL FY2024: "Nine Months", FY2024 report PDF page 378. SSGC FY2025: "Nine Months" box, PDF page 823 (its FY2024 column is a full year;
# the nine-month FY2024 comparatives on page 208 differ from it). USC: page 827. PIA: page 811.
PERIODS = {("sngpl", 2024): "9M", ("ssgc", 2025): "9M", ("usc", 2025): "6M", ("piahcla", 2025): "6M"}

ENTITY_NOTES = {
    "nbp": "Calendar-year bank. The FY2023 column equals audited calendar 2023.",
    "ztbl": "Calendar-year bank.",
    "passco": "Report gives the reporting period end as 31 March.",
    "ppl": "CMU accumulated profit is total revenue reserves, wider than the company unappropriated profit.",
    "sngpl": (
        "CMU accumulated profit is total revenue reserves, wider than the company unappropriated profit. "
        "The report's FY2024 column covers nine months (FY2024 report PDF page 378); the company's "
        "six-year summary shows full-year FY2024 revenue of PKR 1,532,911m and profit after tax of "
        "PKR 18,977m, and FY2023 revenue of PKR 1,365,759m (accounts PDF page 121). For FY2023 the "
        "accounts also give finance cost PKR 27,236m, operating profit PKR 43,008m and total assets "
        "PKR 1,467,191m (PDF pages 121 and 127), and for full-year FY2024 finance cost PKR 38,041m and "
        "total assets PKR 1,642,408m (PDF page 126). Ratios and charts here use the CMU figures. The "
        "FY2026 cash and bank balances include restricted funds of PKR 7,188m (accounts PDF page 215)."
    ),
    "pak-post": (
        "The report prints a dash for operating expenses and carries the costs in cost of sales, "
        "unlike the department's own report."
    ),
    "ssgc": "The CMU report's FY2025 column covers nine months, which applies to its flows and balances.",
    "usc": "The basis of the years before FY2025 is not stated.",
    "pak-railways": (
        "The CMU report says of these accounts (PDF page 802): \"Financials are non compliant, not "
        "following IFRS , only cash based and pension liability is much more as reported, needs to "
        "follow IAS 19\"."
    ),
}

# Where a later primary source disagrees with the ministry the CMU report prints, both are shown.
MINISTRY_NOTES = {
    "piahcla": (
        "per CMU; the Rules of Business of 24 April 2026 put PIA Corporation under the Defence "
        "Division, PDF page 41"
    ),
}

# The user's rule is real figures only. These columns are pro-rated by the report, or it contradicts
# itself about them, so no statement line, flow or balance is shown from them.
UNRELIABLE = {
    **dict.fromkeys(
        (("nbp", 2024), ("nbp", 2025)),
        "Figures withheld: the CMU report pro-rates this calendar-year bank to July-June (PDF page 772), "
        "so they are estimates. NBP's audited consolidated profit after tax was PKR 26,503m for calendar "
        "2024 and PKR 85,878m for calendar 2025 (NBP 2025 accounts, PDF page 39).",
    ),
    ("ztbl", 2023): (
        "Figures withheld: this is a calendar-year bank, and no ZTBL accounts are on file to show which "
        "twelve months the report's FY2023 column covers. The FY2023 report (PDF page 108) prints the "
        "same values and labels them audited."
    ),
    **dict.fromkeys(
        (("ztbl", 2024), ("ztbl", 2025)),
        "Figures withheld: the CMU report pro-rates this calendar-year bank to July-June (PDF page 829), "
        "so they are estimates.",
    ),
    ("usc", 2025): (
        "Figures withheld: the report says only six months of data were used (PDF page 827) but also "
        "that FY2025 data were not provided and FY2024 accounts were pro-rated (PDF page 41). It also "
        "states that subsidies of PKR 12,992m were provided on a cash basis, against 1,679m in its table."
    ),
    ("piahcla", 2025): (
        "Figures withheld: the report marks these accounts pro-rated (PDF page 811), so they are "
        "estimates; it gives the period as July-December 2024 there and March-December 2024 on page 244."
    ),
}

# Notes that belong to one year only, including rows taken from company accounts.
YEAR_NOTES = {
    ("wapda", 2023): (
        "These are the figures of WAPDA Hydroelectric, the NEPRA-regulated business, not the whole "
        "Authority (WAPDA FY2023 report, PDF page 14). Total debt here leaves out short-term borrowings "
        "of PKR 182,470m; with them it is PKR 718,411m (PDF page 18)."
    ),
    ("sngpl", 2026): "Cash and bank balances include restricted funds of PKR 7,188m (accounts PDF page 215).",
}

# What the FY2023 report (SOEs_Annual_Report_FY2023.pdf) said about each set of FY2023 figures it
# did not call audited: (PDF page, label, figures as printed there, PKR million).
FY2023_LABELS = {
    "sepco": (168, "Un-Audited", {"revenue": 83470.0, "net_profit": -30667.0, "total_assets": 188965.0, "total_equity": -271631.0}),
    "lesco": (164, "Un-Audited", {"revenue": 572382.0, "net_profit": -30839.0, "total_assets": 569594.0, "total_equity": -125789.0}),
    "sngpl": (158, "Un-Audited", {"revenue": 1037741.0, "net_profit": 8399.0, "total_assets": 1650318.0, "total_equity": 43290.0}),
    "pak-railways": (130, "Un-Audited", {"revenue": 63286.0, "net_profit": -48534.0, "total_assets": 409493.0, "total_equity": 305322.0}),
    "pak-post": (136, "Un-Audited", {"revenue": 15463.0, "net_profit": -3234.0, "total_assets": 235145.0, "total_equity": 461.0}),
    "hesco": (160, "Nine Months", {"revenue": 87009.0, "net_profit": -15640.0, "total_assets": 172256.0, "total_equity": -264600.0}),
    "ssgc": (155, "Nine Months", {"revenue": 329056.0, "net_profit": -17350.0, "total_assets": 992361.0, "total_equity": -21836.0}),
    "usc": (185, "Not Provided", {}),
}

# Opinions the FY2025 report states in its review of a company, not on the company's one-page sheet.
# (company, year): (opinion, citation, note)
STATED_OPINIONS = {
    ("sngpl", 2025): (
        "Qualified",
        "CMU-AAR-FY25 pp.203, 205",
        "The report's review of the company (PDF pages 203 and 205) says the auditors issued a qualified "
        "opinion because IFRS 14 presentation requirements were not followed, not because profit was misstated.",
    ),
}

FACILITY_TYPES = (
    ("GUAR", "Sovereign_Guarantee", "guarantees_outstanding", "Guarantees outstanding."),
    ("CDL", "CDL", "cdl", "Cash development loans outstanding."),
    ("FRL", "Foreign_Relent_Loan", "foreign_relent", "Foreign re-lent loans outstanding."),
    ("BANK", "Commercial_Bank_PSE", "bank_loan", "Bank loans; may be the same debt a guarantee covers."),
    ("OTHER", "Other_Loan", "other_loan", "Other loans."),
)

# Values the report prints in a way that would mislead, so they are left blank: (fields, reason).
BALANCE_FIELDS = (
    "total_assets_pkr_m", "current_assets_pkr_m", "total_liabilities_pkr_m",
    "current_liabilities_pkr_m", "total_equity_pkr_m", "accumulated_profit_pkr_m",
)
PAK_POST_BALANCE_NOTE = (
    "Balance sheet withheld: the FY2024 report marks these accounts profit-and-loss only (PDF page "
    "411) and repeats one balance sheet for FY2022 to FY2024."
)
WITHHELD = {
    ("pak-post", 2023): (BALANCE_FIELDS, PAK_POST_BALANCE_NOTE),
    ("pak-post", 2024): (BALANCE_FIELDS, PAK_POST_BALANCE_NOTE),
    ("phl", 2025): (
        ("finance_cost_pkr_m", "ebit_pkr_m"),
        "Finance cost and EBIT withheld: the report shows no finance cost and a cost of sales equal "
        "to revenue, so the charge appears to sit in cost of sales.",
    ),
    ("usc", 2025): (
        BALANCE_FIELDS,
        "Balance sheet withheld: the report repeats the FY2024 balance sheet (PDF page 827).",
    ),
}

# NBP operates under its own statute; the supplied documents do not establish its legal form.
LEGAL_FORM_UNKNOWN = {"nbp"}

# PIA guarantee: PDF pages 559-561 show this 306bn as the June 2025 position, after the Jan 2025 move.
PIA_GUARANTEE_NOTE = (
    "Guarantees outstanding at June 2025: PIA Holding PKR 269bn plus PIAIL (Roosevelt Hotel) "
    "PKR 37bn (PDF pages 559-561)."
)

# CMU annual report PDF pages 559-561, limits at June 2025.
GUARANTEE_LIMITS_PKR_M = {
    "phl": 660_000.0, "wapda": 100_000.0, "sngpl": 58_000.0, "ssgc": 6_000.0,
    "tcp": 359_000.0, "passco": 551_000.0, "psm": 40_000.0,
}


def _macro(fiscal_year: int, source_doc_id: str, sources: dict[str, str], **values: float) -> dict:
    blank = {
        "nominal_gdp_pkr_b": None, "usd_pkr_avg": None, "usd_pkr_eop": None,
        "sbp_policy_rate_pct": None, "kibor_6m_pct": None, "sofr_6m_pct": None,
        "total_public_debt_pkr_b": None, "public_debt_to_gdp_pct": None,
        "total_new_guarantees_flow_pkr_b": None, "total_guarantee_stock_pkr_b": None,
        "total_risk_weighted_guarantee_stock_pkr_b": None, "ppp_contingent_exposure_pkr_b": None,
    }
    caps = {
        "frdla_annual_flow_cap_pct": "DMO-DB-1HFY26 p.17",
        "frdla_stock_cap_pct": "GAZETTE-FRDLA-2022 p.2",
    }
    return {
        "fiscal_year": fiscal_year,
        **blank,
        **values,
        "frdla_annual_flow_cap_pct": 2.0,
        "frdla_stock_cap_pct": 10.0,
        "source_doc_id": source_doc_id,
        "field_sources": {**caps, **sources},
    }


MACRO = [
    _macro(
        2023, "DMO-DB-1HFY26",
        {"usd_pkr_eop": "DMO-DB-1HFY26 p.6", "total_public_debt_pkr_b": "DMO-DB-1HFY26 p.6"},
        usd_pkr_eop=286.4, total_public_debt_pkr_b=62_881.0,
    ),
    _macro(
        2024, "DMO-ADR-FY26",
        {
            "nominal_gdp_pkr_b": "DMO-ADR-FY26 p.6", "usd_pkr_eop": "DMO-DB-1HFY26 p.6",
            "total_public_debt_pkr_b": "DMO-ADR-FY26 p.7", "public_debt_to_gdp_pct": "DMO-ADR-FY26 p.7",
            "total_guarantee_stock_pkr_b": "DMO-ADR-FY26 p.20",
        },
        nominal_gdp_pkr_b=105_290.0, usd_pkr_eop=278.3, total_public_debt_pkr_b=71_246.0,
        public_debt_to_gdp_pct=67.7, total_guarantee_stock_pkr_b=3_387.0,
    ),
    _macro(
        2025, "DMO-ADR-FY26",
        {
            "nominal_gdp_pkr_b": "DMO-ADR-FY26 p.6", "usd_pkr_eop": "DMO-DB-1HFY26 p.6",
            "total_public_debt_pkr_b": "DMO-ADR-FY26 p.7", "public_debt_to_gdp_pct": "DMO-ADR-FY26 p.7",
            "total_guarantee_stock_pkr_b": "DMO-ADR-FY26 p.20",
        },
        nominal_gdp_pkr_b=114_039.0, usd_pkr_eop=283.7, total_public_debt_pkr_b=80_517.0,
        public_debt_to_gdp_pct=70.6, total_guarantee_stock_pkr_b=4_256.0,
    ),
    _macro(
        2026, "DMO-ADR-FY26",
        {
            "nominal_gdp_pkr_b": "DMO-ADR-FY26 p.6",
            "total_public_debt_pkr_b": "DMO-ADR-FY26 p.7", "public_debt_to_gdp_pct": "DMO-ADR-FY26 p.7",
            "total_new_guarantees_flow_pkr_b": "DMO-ADR-FY26 p.20",
            "total_guarantee_stock_pkr_b": "DMO-ADR-FY26 p.20",
        },
        nominal_gdp_pkr_b=126_870.0, total_public_debt_pkr_b=86_715.0, public_debt_to_gdp_pct=68.3,
        total_new_guarantees_flow_pkr_b=812.8, total_guarantee_stock_pkr_b=4_283.0,
        ppp_contingent_exposure_pkr_b=None,
    ),
]


# Statute clauses are quoted in sources/verified/legal_clauses.json. These copies print no
# commencement date, so no date is shown for them.

# name -> (cutoff date, document ids, verification status)
DATASET_SOURCES = {
    "soes_master": ("2025-10-31", ["CMU-AAR-FY25", "SWF-ACT-2023"], "verified_with_blanks"),
    "financials_annual": ("2026-06-30", ["CMU-AAR-FY25"], "verified_with_blanks"),
    "fiscal_flows": ("2025-06-30", ["CMU-AAR-FY25"], "verified_with_blanks"),
    "debt_and_guarantees": ("2025-06-30", ["CMU-AAR-FY25"], "verified_with_blanks"),
    "governance_compliance": ("2025-06-30", ["CMU-AAR-FY25"], "no_verified_source"),
    "macro_frdla_params": (
        "2026-06-30",
        ["DMO-ADR-FY26", "DMO-DB-1HFY26", "P3A-FRF-2025", "GAZETTE-FRDLA-2022"],
        "verified_with_blanks",
    ),
}

PROVENANCE_NOTES = (
    "Every figure is taken from a primary document and carries its page. Blank means no supplied "
    "document gives the figure; nothing is estimated. Some accounts are unaudited, part-year or "
    "pro-rated, as noted on each record."
)
