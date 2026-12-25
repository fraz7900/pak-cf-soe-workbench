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
    # The other 53 companies, named as each CMU FY2025 sheet heads them (PDF pages 753-826).
    "cppa": ("Central Power Purchase Agency (Guarantee) Limited", "CPPA-G"),
    "exim": ("Exim Bank of Pakistan Limited", "EBPL"),
    "fesco": ("Faisalabad Electric Supply Company Limited", "FESCO"),
    "fwbl": ("First Women Bank Limited", "FWBL"),
    "gpa": ("Gawadar Port Authority", "GPA"),
    "ghcl": ("GENCO Holding Company Limited", "GHCL"),
    "jpcl": ("GENCO-I: Jamshoro Power Company Limited", "GENCO-I"),
    "cpgcl": ("GENCO-II: Central Power Generation Company Limited", "GENCO-II"),
    "npgcl": ("GENCO-III: Northern Power Generation Company Limited", "GENCO-III"),
    "ghpl": ("Government Holdings (Private) Limited", "GHPL"),
    "gepco": ("Gujranwala Electric Power Company Limited", "GEPCO"),
    "hazeco": ("Hazara Electric Supply Company Limited", "HAZECO"),
    "hbfc": ("House Building Finance Company Limited", "HBFC"),
    "irada": ("Indigenous Research and Development Agency (Private) Limited", "IRADA"),
    "kpt": ("Karachi Port Trust", "KPT"),
    "mepco": ("Multan Electric Power Company Limited", "MEPCO"),
    "ncl": ("National Construction Limited", "NCL"),
    "nespak": ("National Engineering Services Pakistan (Private) Limited", "NESPAK"),
    "nfc": ("National Fertilizer Corporation of Pakistan (Private) Limited", "NFC"),
    "nicl": ("National Insurance Company Limited", "NICL"),
    "nppmcl": ("National Power Parks Management", "NPPMCL"),
    "nspc": ("National Security Printing Company (Private) Limited", "NSPC"),
    "ntc": ("National Telecommunication Corporation", "NTC"),
    "ntdc": ("National Transmission and Despatch Company", "NTDC"),
    "njhpc": ("Neelum Jhelum Hydro Power Company", "NJHPC"),
    "oecl": ("Overseas Employment Corporation (Private) Limited", "OECL"),
    "parco": ("Pak Arab Refinery Company", "PARCO"),
    "pbic": ("Pak Brunei Investment Company", "PBIC"),
    "pcic": ("Pak China Investment Company Limited", "PCICL"),
    "pair": ("Pak Iran Investment Company", "PAIR"),
    "pkic": ("Pak Kuwait Investment Company (Private) Limited", "PKIC"),
    "plhc": ("Pak Libya Holding Company (Private) Limited", "PLHC"),
    "poic": ("Pak Oman Investment Company", "POIC"),
    "pbc": ("Pakistan Broadcasting Corporation", "PBC"),
    "pec": ("Pakistan Expo Centers (Pvt) Ltd", "PEC"),
    "pidc": ("Pakistan Industrial Development Corporation (Private) Limited", "PIDC"),
    "pidcl": ("Pakistan Infrastructure Development Company Limited", "PIDCL"),
    "pia": ("Pakistan International Airlines Corporation Limited", "PIA"),
    "pmdc": ("Pakistan Mineral Development Corporation (Private) Limited", "PMDC"),
    "prcl": ("Pakistan Reinsurance Company Limited", "PRCL"),
    "pral": ("Pakistan Revenue Automation (Private) Limited", "PRAL"),
    "ptcl": ("Pakistan Telecommunication Company Limited", "PTCL"),
    "ptvc": ("Pakistan Television Corporation Limited", "PTVC"),
    "ptdc": ("Pakistan Tourism Development Corporation", "PTDC"),
    "pqa": ("Port Qasim Authority", "PQA"),
    "plicl": ("Postal Life Insurance Company Limited", "PLICL"),
    "ppmc": ("Power Planning and Monitoring Company (Private) Limited", "PPMC"),
    "ppib": ("Private Power & Infrastructure Board", "PPIB"),
    "redamco": ("Railway Estate Development and Marketing Company", "REDAMCO"),
    "sml": ("Saindak Metals Limited", "SML"),
    "spiaicl": ("Saudi Pak Industrial and Agricultural Investment Company Limited", "SPIAICL"),
    "slic": ("State Life Insurance Corporation", "SLIC"),
    "tesco": ("Tribal Electric Supply Company Limited", "TESCO"),
    "pswf": ("Pakistan Sovereign Wealth Fund", "PSWF"),
}

# Sovereign Wealth Fund Act 2023, Schedule I (Gazette PDF page 25): the entities named here.
# The Schedule also names Pakistan Development Fund and Mari Petroleum, which the CMU report does not list.
PSWF_SCHEDULE_I = {"ogdcl", "ppl", "nbp", "ghpl", "njhpc"}

LEGAL_FORMS = {
    "Listed Public Limited": "CompaniesAct2017",
    "Unlisted Public Limited": "CompaniesAct2017",
    "Private Limited Company": "CompaniesAct2017",
    "Federal Authority": "StatutoryCorporation",
}

# Part-year periods. SNGPL FY2024: "Nine Months", FY2024 report PDF page 378. SSGC FY2025: "Nine Months" box, PDF page 823 (its FY2024 column is a full year;
# the nine-month FY2024 comparatives on page 208 differ from it). USC: page 827. PIA: page 811.
# PIA (the airline): January to June 2025, PDF pages 797 and 240.
PERIODS = {
    ("sngpl", 2024): "9M", ("ssgc", 2025): "9M", ("usc", 2025): "6M", ("piahcla", 2025): "6M",
    ("pia", 2025): "6M",
}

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

ENTITY_NOTES = {
    **ENTITY_NOTES,
    "pia": "FY2025 covers January to June 2025 only (PDF pages 797 and 240).",
    "ptcl": "The CMU report notes on this company's page (PDF page 807): \"Not an SOE only used for reporting since GOP holds substantial holding\".",
    "gpa": "The CMU report notes on this company's page (PDF page 757): \"Financials are unaudited and need improvement in presentation. Very weak Financial Reporting\".",
    "kpt": "The CMU report notes on this company's page (PDF page 769): \"Needs improvement in Financial reporting\".",
    "ntc": "The CMU report notes on this company's page (PDF page 780): \"Financial reporting is very poor\".",
    "pbc": "The CMU report notes on this company's page (PDF page 793): \"Very weak Financial Reporting\".",
    "ptvc": "The CMU report notes on this company's page (PDF page 808): \"Financials are unaudited and need improvement in presentation\".",
    "pbic": "The CMU report notes on this company's page (PDF page 786): \"Joint Investment Company for reporting purposes only\".",
    "pcic": "The CMU report notes on this company's page (PDF page 787): \"Joint Investment Company for reporting purposes only\".",
    "pair": "The CMU report notes on this company's page (PDF page 788): \"Joint Investment Company for reporting purposes only\".",
    "pkic": "The CMU report notes on this company's page (PDF page 789): \"Joint Investment Company for reporting purposes only\".",
    "plhc": "The CMU report notes on this company's page (PDF page 790): \"Joint Investment Company for reporting purposes only\".",
    "poic": "The CMU report notes on this company's page (PDF page 791): \"Joint Investment Company for reporting purposes only\".",
    "spiaicl": "The CMU report notes on this company's page (PDF page 820): \"Joint Investment Company for reporting purposes only\".",
}

# Caveats that must survive when a company's figures are withheld.
KEPT_WHEN_WITHHELD = {"ptcl", "pbic", "pcic", "pair", "pkic", "plhc", "poic", "spiaicl"}

ENTITY_NOTES = {
    **ENTITY_NOTES,
    "pbc": (
        "Total debt withheld: the report's debt column is larger than the total liabilities on the same "
        "page (PDF page 793)."
    ),
}

# Companies whose debt figure contradicts their own balance sheet, so no total debt is shown.
DEBT_WITHHELD = {"pbc"}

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

# Calendar-year companies the FY2025 report pro-rates to July-June: (company, PDF page).
PRO_RATED = (
    ("exim", 754), ("fwbl", 756), ("hbfc", 765), ("nicl", 777), ("pbic", 786), ("pcic", 787),
    ("pair", 788), ("pkic", 789), ("plhc", 790), ("poic", 791), ("prcl", 803), ("ptcl", 807),
    ("spiaicl", 820), ("slic", 821),
)
UNRELIABLE = {
    **UNRELIABLE,
    **{
        (sid, year): (
            f"Figures withheld: the CMU report pro-rates this calendar-year company to July-June (PDF page "
            f"{page}), so FY2024 and FY2025 are estimates, and no accounts are on file to show which twelve "
            "months its FY2023 column covers."
        )
        for sid, page in PRO_RATED for year in (2023, 2024, 2025)
    },
    **dict.fromkeys(
        (("plicl", 2023), ("plicl", 2024), ("plicl", 2025)),
        "Figures withheld: the CMU report marks this company's financials as not provided and pro-rated "
        "(PDF page 813).",
    ),
    **dict.fromkeys(
        (("pia", 2023), ("pia", 2024)),
        "Figures withheld: for FY2024 the CMU report's table shows a net loss of PKR 73,594m (PDF page 797) "
        "while its own review shows a net profit of PKR 26.7 billion (PDF page 240), and it is not stated "
        "which months the FY2023 and FY2024 columns cover.",
    ),
}

# Opens the note on a row where the report's table and its written review differ; the app tags such rows.
DISAGREES = "Report disagrees with itself"

UNRELIABLE = {
    **UNRELIABLE,
    ("pqa", 2024): (
        "Figures withheld: every profit and loss line the CMU table prints for FY2024 is a round thousand "
        "(PDF page 812), and the report's own review gives other profit and asset figures (PDF pages 218-219)."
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
    ("pso", 2025): (
        "Profit before tax here is consolidated and before minimum and final taxes; PSO's accounts show PKR 33,275m "
        "after them (PSO annual report FY2026, PDF page 245)."
    ),
    ("ntc", 2024): 'The FY2024 report marks these accounts "P/L Only" (PDF page 410) and repeats the FY2023 balance sheet.',
    ("ghpl", 2024): 'The FY2024 report marks these accounts "UnConsolidated" (PDF page 373).',
    ("pidc", 2024): 'The FY2024 report marks these accounts "UnConsolidated" (PDF page 440).',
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
    "exim": (121, "Un-Audited", {"revenue": 2292.0, "net_profit": 1734.0, "total_assets": 14027.0, "total_equity": 13778.0}),
    "fwbl": (112, "Un-Audited", {"revenue": 2185.0, "net_profit": 524.0, "total_assets": 71378.0, "total_equity": 3558.0}),
    "gpa": (129, "Un-Audited", {"revenue": 16.0, "net_profit": 282.0, "total_assets": 34984.0, "total_equity": 31137.0}),
    "cpgcl": (170, "Un-Audited", {"revenue": 54233.0, "net_profit": -14170.0, "total_assets": 196480.0, "total_equity": -47667.0}),
    "kpt": (126, "Un-Audited", {"revenue": 29076.0, "net_profit": 2744.0, "total_assets": 194368.0, "total_equity": 172154.0}),
    "ncl": (181, "Un-Audited", {"revenue": 384.0, "net_profit": 6.0, "total_assets": 868.0, "total_equity": 137.0}),
    "nespak": (147, "Un-Audited", {"revenue": 10162.0, "net_profit": 2021.0, "total_assets": 17523.0, "total_equity": 11593.0}),
    "nicl": (124, "Not Provided", {}),
    "nspc": (149, "Un-Audited", {"revenue": 4746.0, "net_profit": 1699.0, "total_assets": 21695.0, "total_equity": 14310.0}),
    "ntc": (135, "Un-Audited", {"revenue": 5894.0, "net_profit": 596.0, "total_assets": 14706.0, "total_equity": 3391.0}),
    "pcic": (114, "Un-Audited", {"revenue": 4997.0, "net_profit": 2352.0, "total_assets": 45901.0, "total_equity": 21756.0}),
    "plhc": (116, "Nine Months", {"revenue": 761.0, "net_profit": 225.0, "total_assets": 411702.0, "total_equity": 7230.0}),
    "pbc": (188, "Un-Audited", {"revenue": 5531.0, "net_profit": -1617.0, "total_assets": 3339.0, "total_equity": 412.0}),
    "pec": (182, "Un-Audited", {"revenue": 336.0, "net_profit": -181.0, "total_assets": 10412.0, "total_equity": 9408.0}),
    "pia": (134, "Nine Months", {"revenue": 186449.0, "net_profit": -75755.0, "total_assets": 160383.0, "total_equity": -649447.0}),
    "pmdc": (145, "Un-Audited", {"revenue": 3662.0, "net_profit": 1772.0, "total_assets": 8155.0, "total_equity": 4442.0}),
    "ptvc": (189, "Un-Audited", {"revenue": 15663.0, "net_profit": 566.0, "total_assets": 25564.0, "total_equity": 7501.0}),
    "ptdc": (193, "Un-Audited", {"revenue": 1.0, "net_profit": 193.0, "total_assets": 1299.0, "total_equity": 539.0}),
    "pqa": (128, "Un-Audited", {"revenue": 66829.0, "net_profit": 28770.0, "total_assets": 194755.0, "total_equity": 137766.0}),
    "ppib": (194, "Un-Audited", {"revenue": 1570.0, "net_profit": 671.0, "total_assets": 4521.0, "total_equity": 2127.0}),
    "tesco": (162, "Un-Audited", {"revenue": 64412.0, "net_profit": 7080.0, "total_assets": 226561.0, "total_equity": 14344.0}),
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
    ("ncl", 2025): (
        BALANCE_FIELDS,
        "Balance sheet withheld: the page's total assets (PKR 707m) do not equal its equity plus "
        "liabilities (PKR 719m) (PDF page 773).",
    ),
    ("pral", 2025): (
        BALANCE_FIELDS,
        "Balance sheet withheld: the page's total assets (PKR 2,166m) do not equal its equity plus "
        "liabilities (PKR 2,112m) (PDF page 804).",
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
    "ghpl": 65_000.0, "hbfc": 11_000.0, "npgcl": 6_000.0, "nppmcl": 25_000.0, "ntdc": 72_000.0,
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
