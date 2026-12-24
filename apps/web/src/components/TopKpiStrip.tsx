import { useMemo } from 'react';
import type { CfDesk, MergedWorkbenchDataset } from '@cf-workbench/domain-rules';
import type { InspectionRecord } from '../types/workbench';
import { formatPct, formatPkrBLabeled, formatYoyPct } from './Formatters';

interface TopKpiStripProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeDesk: CfDesk | 'ALL';
  readonly activeYear: number;
  readonly onInspect: (record: InspectionRecord) => void;
}

export function TopKpiStrip({ dataset, activeDesk, activeYear, onInspect }: TopKpiStripProps) {
  const metrics = useMemo(() => {
    const deskSoes = dataset.soes_master.filter((s) =>
      activeDesk === 'ALL' ? true : s.cf_desk === activeDesk,
    );
    const deskIds = new Set(deskSoes.map((s) => s.soe_id));

    const finsCurr = dataset.financials_annual.filter(
      (f) => deskIds.has(f.soe_id) && f.fiscal_year === activeYear && f.period_type === 'FY',
    );
    const finsPrev = dataset.financials_annual.filter(
      (f) => deskIds.has(f.soe_id) && f.fiscal_year === activeYear - 1 && f.period_type === 'FY',
    );
    const flowsCurr = dataset.fiscal_flows.filter(
      (f) => deskIds.has(f.soe_id) && f.fiscal_year === activeYear,
    );
    const flowsPrev = dataset.fiscal_flows.filter(
      (f) => deskIds.has(f.soe_id) && f.fiscal_year === activeYear - 1,
    );
    const govsCurr = dataset.governance_compliance.filter(
      (g) => deskIds.has(g.soe_id) && g.fiscal_year === activeYear,
    );

    const lossCurrM = finsCurr
      .filter((f) => f.net_profit_pkr_m < 0)
      .reduce((acc, f) => acc + f.net_profit_pkr_m, 0);
    const lossPrevM = finsPrev
      .filter((f) => f.net_profit_pkr_m < 0)
      .reduce((acc, f) => acc + f.net_profit_pkr_m, 0);
    const lossCount = finsCurr.filter((f) => f.net_profit_pkr_m < 0).length;

    const netSupportCurrM = flowsCurr.reduce((acc, f) => acc + f.net_fiscal_support_pkr_m, 0);
    const netSupportPrevM = flowsPrev.reduce((acc, f) => acc + f.net_fiscal_support_pkr_m, 0);

    const debtCurrM = finsCurr.reduce((acc, f) => acc + f.total_debt_pkr_m, 0);
    const debtPrevM = finsPrev.reduce((acc, f) => acc + f.total_debt_pkr_m, 0);

    const macroCurr = dataset.macro_frdla_params.find((m) => m.fiscal_year === activeYear) ?? null;
    const macroPrev = dataset.macro_frdla_params.find((m) => m.fiscal_year === activeYear - 1) ?? null;

    const frdlaFlowPct =
      macroCurr && macroCurr.nominal_gdp_pkr_b > 0
        ? (macroCurr.total_new_guarantees_flow_pkr_b / macroCurr.nominal_gdp_pkr_b) * 100
        : null;
    const frdlaFlowCapPct = macroCurr?.frdla_annual_flow_cap_pct ?? 2.0;
    const frdlaPrevPct =
      macroPrev && macroPrev.nominal_gdp_pkr_b > 0
        ? (macroPrev.total_new_guarantees_flow_pkr_b / macroPrev.nominal_gdp_pkr_b) * 100
        : null;

    const compliantCount = govsCurr.filter(
      (g) => g.internal_audit_sec19_20_compliant && g.ifrs_oct2026_compliant,
    ).length;
    const compliancePct = deskSoes.length > 0 ? (compliantCount / deskSoes.length) * 100 : null;

    const scopeLabel = activeDesk === 'ALL' ? 'All 25 SOEs' : `${activeDesk} (${deskSoes.length} SOEs)`;

    return {
      scopeLabel,
      deskCount: deskSoes.length,
      lossCurrM,
      lossPrevM,
      lossCount,
      netSupportCurrM,
      netSupportPrevM,
      debtCurrM,
      debtPrevM,
      frdlaFlowPct,
      frdlaFlowCapPct,
      frdlaPrevPct,
      macroCurr,
      compliantCount,
      compliancePct,
    };
  }, [dataset, activeDesk, activeYear]);

  const items: {
    readonly key: string;
    readonly label: string;
    readonly value: string;
    readonly sub: string;
    readonly valueColor: string;
    readonly record: InspectionRecord;
  }[] = [
    {
      key: 'losses',
      label: `Aggregate Losses (${metrics.lossCount}/${metrics.deskCount})`,
      value: formatPkrBLabeled(metrics.lossCurrM, { accounting: true }),
      sub: `FY${activeYear}`,
      valueColor: 'text-[#B91C1C]',
      record: {
        id: `kpi-losses-${activeDesk}-${activeYear}`,
        category: 'KPI',
        title: `Aggregate Loss-Makers (${metrics.scopeLabel})`,
        subtitle: `FY${activeYear} Audited / Baseline Annual Statements`,
        valueFormatted: formatPkrBLabeled(metrics.lossCurrM, { accounting: true }),
        priorValueFormatted: metrics.lossPrevM !== 0 ? formatPkrBLabeled(metrics.lossPrevM, { accounting: true }) : null,
        yoyVariancePct: formatYoyPct(Math.abs(metrics.lossCurrM), Math.abs(metrics.lossPrevM)),
        sourceDocId: `CMU-FY${String(activeYear).slice(-2)}-AGG`,
        dataStatus: 'verified_public',
        formulaOrNote: `Sum of net_profit_pkr_m across ${metrics.lossCount} loss-making SOEs in ${metrics.scopeLabel}.`,
        statutoryTriggers: ['SOE Act 2023 Sec. 7 (PSO Compensation)', 'SOE Policy (Oct 2026) Restructuring Review'],
        formattedCitation: `[${metrics.scopeLabel} FY${activeYear} Aggregate Losses: ${formatPkrBLabeled(metrics.lossCurrM, { accounting: true })}; ${metrics.lossCount}/${metrics.deskCount} loss-makers; Source: CMU-FY${String(activeYear).slice(-2)}-AGG]`,
        tone: 'critical',
      },
    },
    {
      key: 'support',
      label: 'Net Fiscal Support',
      value: formatPkrBLabeled(metrics.netSupportCurrM),
      sub: 'Net outflow',
      valueColor: 'text-[#0F172A]',
      record: {
        id: `kpi-support-${activeDesk}-${activeYear}`,
        category: 'KPI',
        title: `Net Fiscal Support (${metrics.scopeLabel})`,
        subtitle: `FY${activeYear} Treasury Flows Bridge`,
        valueFormatted: formatPkrBLabeled(metrics.netSupportCurrM),
        priorValueFormatted: metrics.netSupportPrevM !== 0 ? formatPkrBLabeled(metrics.netSupportPrevM) : null,
        yoyVariancePct: formatYoyPct(metrics.netSupportCurrM, metrics.netSupportPrevM),
        sourceDocId: `CMU-AR-FY${String(activeYear).slice(-2)}`,
        dataStatus: 'indicative_estimate',
        formulaOrNote:
          '(TDS + Commodity + Other Subsidies + Grants + Equity + CDLs Disbursed + Called Guarantees) - (Dividends + Taxes + CDL Principal/Markup + Guarantee Fees).',
        statutoryTriggers: ['PFM Act 2019 Sec. 30-31', 'SOE Act 2023 Schedule II (Written PSO Agreement)'],
        formattedCitation: `[${metrics.scopeLabel} FY${activeYear} Net Fiscal Support: ${formatPkrBLabeled(metrics.netSupportCurrM)}; Source: CMU-AR-FY${String(activeYear).slice(-2)}]`,
        tone: 'warning',
      },
    },
    {
      key: 'debt',
      label: 'Consolidated Debt',
      value: formatPkrBLabeled(metrics.debtCurrM),
      sub: 'Balance sheet',
      valueColor: 'text-[#0F172A]',
      record: {
        id: `kpi-debt-${activeDesk}-${activeYear}`,
        category: 'KPI',
        title: `Consolidated Debt Stock (${metrics.scopeLabel})`,
        subtitle: `FY${activeYear} Closing Borrowings`,
        valueFormatted: formatPkrBLabeled(metrics.debtCurrM),
        priorValueFormatted: metrics.debtPrevM !== 0 ? formatPkrBLabeled(metrics.debtPrevM) : null,
        yoyVariancePct: formatYoyPct(metrics.debtCurrM, metrics.debtPrevM),
        sourceDocId: `DMO-ADR-FY${String(activeYear).slice(-2)}`,
        dataStatus: 'indicative_estimate',
        formulaOrNote: 'Sum of total_debt_pkr_m across active entities in the selected wing/desk scope.',
        statutoryTriggers: ['FRDLA 2005 Debt Sustainability Monitoring', 'DMO Credit Risk Assessment'],
        formattedCitation: `[${metrics.scopeLabel} FY${activeYear} Consolidated Debt: ${formatPkrBLabeled(metrics.debtCurrM)}; Source: DMO-ADR-FY${String(activeYear).slice(-2)}]`,
        tone: 'neutral',
      },
    },
    {
      key: 'frdla',
      label: 'FRDLA Flow % GDP',
      value: formatPct(metrics.frdlaFlowPct, 2),
      sub: `Cap ${metrics.frdlaFlowCapPct.toFixed(1)}%`,
      valueColor:
        metrics.frdlaFlowPct !== null && metrics.frdlaFlowPct >= metrics.frdlaFlowCapPct * 0.85
          ? 'text-[#B45309]'
          : 'text-[#15803D]',
      record: {
        id: `kpi-frdla-${activeYear}`,
        category: 'KPI',
        title: 'FRDLA 2005 Annual New Guarantee Flow',
        subtitle: `FY${activeYear} Federal Statutory Ceiling`,
        valueFormatted: `${formatPct(metrics.frdlaFlowPct, 2)} of GDP`,
        priorValueFormatted: metrics.frdlaPrevPct !== null ? `${formatPct(metrics.frdlaPrevPct, 2)} of GDP` : null,
        yoyVariancePct:
          metrics.frdlaFlowPct !== null && metrics.frdlaPrevPct !== null
            ? formatYoyPct(metrics.frdlaFlowPct, metrics.frdlaPrevPct)
            : null,
        sourceDocId: metrics.macroCurr?.source_doc_id ?? `DMO-ADR-FY${String(activeYear).slice(-2)}`,
        dataStatus: 'verified_public',
        formulaOrNote: `total_new_guarantees_flow_pkr_b (${metrics.macroCurr?.total_new_guarantees_flow_pkr_b.toFixed(1) ?? 'N/A'}B) / nominal_gdp_pkr_b (${metrics.macroCurr?.nominal_gdp_pkr_b.toLocaleString('en-US') ?? 'N/A'}B) vs. ${metrics.frdlaFlowCapPct.toFixed(1)}% statutory cap.`,
        statutoryTriggers: ['FRDLA 2005 Sec. 3(3) — 2.0% GDP annual new guarantee limit'],
        formattedCitation: `[FY${activeYear} FRDLA New Guarantee Flow: ${formatPct(metrics.frdlaFlowPct, 2)} of GDP vs ${metrics.frdlaFlowCapPct.toFixed(1)}% cap; Source: ${metrics.macroCurr?.source_doc_id ?? `DMO-ADR-FY${String(activeYear).slice(-2)}`}]`,
        tone:
          metrics.frdlaFlowPct !== null && metrics.frdlaFlowPct >= metrics.frdlaFlowCapPct
            ? 'critical'
            : metrics.frdlaFlowPct !== null && metrics.frdlaFlowPct >= metrics.frdlaFlowCapPct * 0.85
              ? 'warning'
              : 'positive',
      },
    },
    {
      key: 'gov',
      label: 'Governance Compliance',
      value: formatPct(metrics.compliancePct, 0),
      sub: `${metrics.compliantCount}/${metrics.deskCount} aligned`,
      valueColor:
        metrics.compliancePct !== null && metrics.compliancePct >= 70
          ? 'text-[#15803D]'
          : metrics.compliancePct !== null && metrics.compliancePct >= 40
            ? 'text-[#B45309]'
            : 'text-[#B91C1C]',
      record: {
        id: `kpi-gov-${activeDesk}-${activeYear}`,
        category: 'KPI',
        title: `Governance & IFRS Compliance (${metrics.scopeLabel})`,
        subtitle: `FY${activeYear} Sec. 19–20 Audit & Oct 2026 IFRS`,
        valueFormatted: `${formatPct(metrics.compliancePct, 0)} (${metrics.compliantCount}/${metrics.deskCount})`,
        sourceDocId: `CMU-GOV-FY${String(activeYear).slice(-2)}`,
        dataStatus: 'indicative_estimate',
        formulaOrNote:
          'Share of entities compliant with both SOE Act 2023 Sections 19–20 (internal audit committee) and the Oct 2, 2026 SOE Policy IFRS alignment.',
        statutoryTriggers: ['SOE Act 2023 Sec. 19–20 (Internal Audit)', 'SOE Policy (Oct 2, 2026) IFRS Alignment'],
        formattedCitation: `[${metrics.scopeLabel} FY${activeYear} Governance Compliance: ${formatPct(metrics.compliancePct, 0)} (${metrics.compliantCount}/${metrics.deskCount}); Source: CMU-GOV-FY${String(activeYear).slice(-2)}]`,
        tone:
          metrics.compliancePct !== null && metrics.compliancePct >= 70
            ? 'positive'
            : 'warning',
      },
    },
  ];

  return (
    <header
      aria-label="Top fiscal KPI strip"
      className="no-print flex h-12 shrink-0 items-stretch overflow-x-auto border-b border-[#E2E8F0] bg-[#FFFFFF]"
    >
      {items.map((item, idx) => (
        <button
          key={item.key}
          type="button"
          onClick={() => onInspect(item.record)}
          title={`Click to inspect ${item.label} provenance`}
          className={`flex min-w-[148px] flex-1 flex-col justify-center px-3 py-1 text-left transition-colors hover:bg-[#F1F5F9] focus:bg-[#F1F5F9] focus:outline-none ${
            idx > 0 ? 'border-l border-[#E2E8F0]' : ''
          }`}
        >
          <span className="truncate text-[10px] font-medium uppercase tracking-wide text-[#475569]">
            {item.label}
          </span>
          <span className="flex items-baseline gap-1.5 leading-tight">
            <span className={`font-mono text-[13px] font-semibold tabular-nums ${item.valueColor}`}>
              {item.value}
            </span>
            <span className="truncate font-mono text-[10px] text-[#64748B]">{item.sub}</span>
          </span>
        </button>
      ))}
    </header>
  );
}
