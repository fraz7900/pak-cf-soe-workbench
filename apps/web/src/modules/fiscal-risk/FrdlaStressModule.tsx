import { useMemo, useState } from 'react';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type SortingState,
} from '@tanstack/react-table';
import {
  evaluateFrdlaHeadroom,
  simulateMacroStress,
  type DebtGuaranteeRecord,
  type MergedWorkbenchDataset,
  type ProposedGuaranteeInput,
} from '@cf-workbench/domain-rules';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, ArrowDown, ArrowUp, ArrowUpDown, Download, FileText, Printer, Search } from 'lucide-react';
import {
  formatPkrBDirect,
  getFrdlaStatusStyle,
  getProvenanceBadge,
} from '../../components/Formatters';
import type { InspectionRecord } from '../../types/workbench';
import { exportRowsToCsv, exportRowsToXlsx } from '../../utils/tableExport';
import { FrdlaBulletChart, type BulletThresholdMetric } from './FrdlaBulletChart';

interface FrdlaStressModuleProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeYear: number;
  readonly onApplyProposalToBrief: (proposal: ProposedGuaranteeInput) => void;
  readonly onInspect: (record: InspectionRecord) => void;
}

interface FacilityRow {
  readonly record: DebtGuaranteeRecord;
  readonly soeShortName: string;
  readonly cfDesk: string;
}

interface ScenarioPreset {
  readonly id: string;
  readonly label: string;
  readonly amountPkrB: number;
  readonly riskWeightPct: number;
  readonly fxDepreciationPct: number;
  readonly kiborShockBps: number;
  readonly sofrShockBps: number;
  readonly cdlDefaultRatePct: number;
}

const SCENARIO_PRESETS: readonly ScenarioPreset[] = [
  {
    id: 'baseline',
    label: 'Baseline',
    amountPkrB: 0,
    riskWeightPct: 100,
    fxDepreciationPct: 0,
    kiborShockBps: 0,
    sofrShockBps: 0,
    cdlDefaultRatePct: 0,
  },
  {
    id: 'imf_fx',
    label: 'IMF FX Stress (+15% FX)',
    amountPkrB: 120,
    riskWeightPct: 100,
    fxDepreciationPct: 15,
    kiborShockBps: 200,
    sofrShockBps: 100,
    cdlDefaultRatePct: 10,
  },
  {
    id: 'severe',
    label: 'Severe Shock (+25% FX / +300 bps)',
    amountPkrB: 200,
    riskWeightPct: 100,
    fxDepreciationPct: 25,
    kiborShockBps: 300,
    sofrShockBps: 150,
    cdlDefaultRatePct: 20,
  },
  {
    id: 'phl_rollover',
    label: 'PHL Rollover (+PKR 50B @ 100% RW)',
    amountPkrB: 50,
    riskWeightPct: 100,
    fxDepreciationPct: 10,
    kiborShockBps: 150,
    sofrShockBps: 50,
    cdlDefaultRatePct: 5,
  },
  {
    id: 'rw_relief',
    label: '50% Risk-Weight Relief (+PKR 50B @ 50% RW)',
    amountPkrB: 50,
    riskWeightPct: 50,
    fxDepreciationPct: 10,
    kiborShockBps: 100,
    sofrShockBps: 50,
    cdlDefaultRatePct: 5,
  },
];

const facilityCol = createColumnHelper<FacilityRow>();

export function FrdlaStressModule({
  dataset,
  activeYear,
  onApplyProposalToBrief,
  onInspect,
}: FrdlaStressModuleProps) {
  const macro = useMemo(
    () =>
      dataset.macro_frdla_params.find((m) => m.fiscal_year === activeYear) ??
      dataset.macro_frdla_params[dataset.macro_frdla_params.length - 1] ??
      null,
    [dataset.macro_frdla_params, activeYear],
  );

  const [targetSoeId, setTargetSoeId] = useState(dataset.soes_master[0]?.soe_id ?? 'pesco');
  const [amountPkrB, setAmountPkrB] = useState<string>('120');
  const [riskWeightPct, setRiskWeightPct] = useState<string>('100');
  const [currency, setCurrency] = useState<'PKR' | 'USD' | 'CNY'>('PKR');

  const [fxDepreciationPct, setFxDepreciationPct] = useState(15);
  const [kiborShockBps, setKiborShockBps] = useState(200);
  const [sofrShockBps, setSofrShockBps] = useState(100);
  const [cdlDefaultRatePct, setCdlDefaultRatePct] = useState(10);
  const [activePresetId, setActivePresetId] = useState<string>('imf_fx');
  const [previewPresetId, setPreviewPresetId] = useState<string | null>(null);

  const [ledgerFilter, setLedgerFilter] = useState('');
  const [ledgerSorting, setLedgerSorting] = useState<SortingState>([
    { id: 'principalPkrM', desc: true },
  ]);

  const parsedAmount = Math.max(0, Number(amountPkrB) || 0);
  const parsedWeight = Math.min(100, Math.max(0, Number(riskWeightPct) || 0));

  const frdlaResult = useMemo(() => {
    if (!macro) return null;
    return evaluateFrdlaHeadroom(macro, {
      soeId: targetSoeId,
      amountPkrB: parsedAmount,
      riskWeightPct: parsedWeight,
      description: `Proposed ${currency} guarantee for ${targetSoeId.toUpperCase()}`,
    });
  }, [macro, targetSoeId, parsedAmount, parsedWeight, currency]);

  const stressResult = useMemo(() => {
    if (!macro) return null;
    return simulateMacroStress(dataset.debt_and_guarantees, dataset.soes_master, macro, {
      fxDepreciationPct,
      kiborShockBps,
      sofrShockBps,
      cdlDefaultRatePct,
    });
  }, [
    dataset.debt_and_guarantees,
    dataset.soes_master,
    macro,
    fxDepreciationPct,
    kiborShockBps,
    sofrShockBps,
    cdlDefaultRatePct,
  ]);

  const soeMap = useMemo(() => {
    const map = new Map<string, { shortName: string; desk: string }>();
    for (const s of dataset.soes_master) {
      map.set(s.soe_id, { shortName: s.short_name, desk: s.cf_desk });
    }
    return map;
  }, [dataset.soes_master]);

  const cdlExposure = useMemo(() => {
    const cdls = dataset.debt_and_guarantees.filter(
      (f) => f.instrument_type.toUpperCase().includes('CDL') || f.is_in_arrears,
    );
    const totalPkrB = cdls.reduce((acc, f) => acc + f.principal_pkr_m + f.accrued_markup_pkr_m, 0) / 1000;
    const arrearsPkrB =
      dataset.debt_and_guarantees
        .filter((f) => f.is_in_arrears)
        .reduce((acc, f) => acc + f.principal_pkr_m + f.accrued_markup_pkr_m, 0) / 1000;
    const pctGdp = macro && macro.nominal_gdp_pkr_b > 0 ? (totalPkrB / macro.nominal_gdp_pkr_b) * 100 : 0;
    const capPctGdp = 5.0; // Internal watch benchmark for CDL & arrears stock
    return { totalPkrB, arrearsPkrB, pctGdp, capPctGdp };
  }, [dataset.debt_and_guarantees, macro]);

  const previewPreset = useMemo(
    () =>
      previewPresetId && previewPresetId !== activePresetId
        ? SCENARIO_PRESETS.find((p) => p.id === previewPresetId) ?? null
        : null,
    [previewPresetId, activePresetId],
  );

  const previewFrdlaResult = useMemo(() => {
    if (!macro || !previewPreset) return null;
    return evaluateFrdlaHeadroom(macro, {
      soeId: targetSoeId,
      amountPkrB: previewPreset.amountPkrB,
      riskWeightPct: previewPreset.riskWeightPct,
      description: previewPreset.label,
    });
  }, [macro, previewPreset, targetSoeId]);

  const bulletMetrics = useMemo<readonly BulletThresholdMetric[]>(() => {
    if (!frdlaResult || !macro) return [];
    const cdlCapPkrB = (macro.nominal_gdp_pkr_b * cdlExposure.capPctGdp) / 100;
    const cdlRatio = cdlExposure.pctGdp / cdlExposure.capPctGdp;
    const cdlStatus = cdlRatio >= 1 ? 'BREACH' : cdlRatio >= 0.85 ? 'WARNING' : 'PASS';
    return [
      {
        id: 'frdla-flow',
        label: 'Annual New Guarantee Flow',
        sublabel: 'FRDLA 2005 Sec. 3(3) · 2.0% GDP Statutory Cap',
        baselineValue: frdlaResult.flow.baselinePctOfGdp,
        proposedValue: frdlaResult.flow.postProposalPctOfGdp,
        capValue: frdlaResult.flow.capPctOfGdp,
        domainMax: 2.5,
        valueUnit: '% GDP',
        baselinePkrB: frdlaResult.flow.baselinePkrB,
        proposedAdditionPkrB: frdlaResult.flow.proposedAdditionPkrB,
        headroomPkrB: frdlaResult.flow.headroomRemainingPkrB,
        status: frdlaResult.flow.status,
        previewValuePct: previewFrdlaResult ? previewFrdlaResult.flow.postProposalPctOfGdp : null,
        previewLabel: previewPreset?.label ?? null,
        previewStatus: previewFrdlaResult ? previewFrdlaResult.flow.status : null,
      },
      {
        id: 'frdla-stock',
        label: 'Risk-Weighted Guarantee Stock',
        sublabel: 'FRDLA 2005 · 10.0% GDP Statutory Cap',
        baselineValue: frdlaResult.stock.baselinePctOfGdp,
        proposedValue: frdlaResult.stock.postProposalPctOfGdp,
        capValue: frdlaResult.stock.capPctOfGdp,
        domainMax: 12.0,
        valueUnit: '% GDP',
        baselinePkrB: frdlaResult.stock.baselinePkrB,
        proposedAdditionPkrB: frdlaResult.stock.proposedAdditionPkrB,
        headroomPkrB: frdlaResult.stock.headroomRemainingPkrB,
        status: frdlaResult.stock.status,
        previewValuePct: previewFrdlaResult ? previewFrdlaResult.stock.postProposalPctOfGdp : null,
        previewLabel: previewPreset?.label ?? null,
        previewStatus: previewFrdlaResult ? previewFrdlaResult.stock.status : null,
      },
      {
        id: 'cdl-arrears',
        label: 'CDL Stock & Arrears Exposure',
        sublabel: `Internal Watch Benchmark (${cdlExposure.capPctGdp.toFixed(1)}% GDP) · Arrears ${formatPkrBDirect(cdlExposure.arrearsPkrB)}`,
        baselineValue: cdlExposure.pctGdp,
        proposedValue: cdlExposure.pctGdp,
        capValue: cdlExposure.capPctGdp,
        domainMax: 6.0,
        valueUnit: '% GDP',
        baselinePkrB: cdlExposure.totalPkrB,
        proposedAdditionPkrB: 0,
        headroomPkrB: cdlCapPkrB - cdlExposure.totalPkrB,
        status: cdlStatus,
      },
    ];
  }, [frdlaResult, macro, cdlExposure, previewFrdlaResult, previewPreset]);

  const facilityRows = useMemo<FacilityRow[]>(() => {
    const q = ledgerFilter.trim().toLowerCase();
    return dataset.debt_and_guarantees
      .map((rec) => {
        const meta = soeMap.get(rec.soe_id);
        return {
          record: rec,
          soeShortName: meta?.shortName ?? rec.soe_id.toUpperCase(),
          cfDesk: meta?.desk ?? '—',
        };
      })
      .filter((r) => {
        if (!q) return true;
        return (
          r.record.facility_id.toLowerCase().includes(q) ||
          r.soeShortName.toLowerCase().includes(q) ||
          r.record.instrument_type.toLowerCase().includes(q) ||
          r.record.currency.toLowerCase().includes(q) ||
          r.record.status.toLowerCase().includes(q)
        );
      });
  }, [dataset.debt_and_guarantees, soeMap, ledgerFilter]);

  const columns = useMemo<ColumnDef<FacilityRow, any>[]>(
    () => [
      facilityCol.accessor((r) => r.record.facility_id, {
        id: 'facilityId',
        header: 'Facility ID',
        cell: (info) => (
          <span className="font-mono text-[11px] font-medium text-[#0F294A]">
            {info.getValue()}
          </span>
        ),
      }),
      facilityCol.accessor('soeShortName', {
        id: 'soe',
        header: 'SOE',
        cell: (info) => (
          <span className="font-semibold text-[#0F172A]">
            {info.getValue()}{' '}
            <span className="font-mono text-[10px] font-normal text-[#64748B]">
              {info.row.original.cfDesk}
            </span>
          </span>
        ),
      }),
      facilityCol.accessor((r) => r.record.instrument_type, {
        id: 'instrument',
        header: 'Instrument',
        cell: (info) => (
          <span className="text-[12px] text-[#475569]">
            {String(info.getValue()).replace(/_/g, ' ')}
          </span>
        ),
      }),
      facilityCol.accessor((r) => r.record.currency, {
        id: 'ccy',
        header: 'CCY',
        cell: (info) => (
          <span className="rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-1 py-0.5 font-mono text-[10px] text-[#0F172A]">
            {info.getValue()}
          </span>
        ),
      }),
      facilityCol.accessor((r) => r.record.principal_pkr_m, {
        id: 'principalPkrM',
        header: 'Principal (PKR B)',
        cell: (info) => (
          <span className="block text-right font-mono text-[12px] font-medium tabular-nums text-[#0F172A]">
            {(Number(info.getValue()) / 1000).toFixed(1)}
          </span>
        ),
      }),
      facilityCol.accessor((r) => r.record.frdla_risk_weight_pct, {
        id: 'weight',
        header: 'Risk Wt.',
        cell: (info) => (
          <span className="block text-right font-mono text-[11px] tabular-nums text-[#475569]">
            {info.getValue()}%
          </span>
        ),
      }),
      facilityCol.accessor((r) => r.record.effective_rate_pct, {
        id: 'rate',
        header: 'Rate %',
        cell: (info) => (
          <span className="block text-right font-mono text-[11px] tabular-nums text-[#475569]">
            {Number(info.getValue()).toFixed(2)}%
          </span>
        ),
      }),
      facilityCol.accessor((r) => r.record.maturity_year, {
        id: 'maturity',
        header: 'Mat.',
        cell: (info) => (
          <span className="block text-right font-mono text-[11px] tabular-nums text-[#475569]">
            {info.getValue()}
          </span>
        ),
      }),
      facilityCol.accessor((r) => r.record.status, {
        id: 'status',
        header: 'Status',
        cell: (info) => {
          const rec = info.row.original.record;
          const badgeCls = rec.is_in_arrears
            ? 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]'
            : rec.status === 'Rolled_Over'
              ? 'border-[#B45309]/35 bg-[#FFFBEB] text-[#B45309]'
              : 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]';
          return (
            <span className={`inline-block whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${badgeCls}`}>
              {rec.is_in_arrears ? 'In Arrears' : rec.status.replace(/_/g, ' ')}
            </span>
          );
        },
      }),
      facilityCol.accessor((r) => r.record.data_status, {
        id: 'source',
        header: 'Source',
        cell: (info) => {
          const b = getProvenanceBadge(info.getValue());
          return (
            <span className={`inline-block whitespace-nowrap rounded-sm border px-1.5 py-0.5 text-[10px] font-medium ${b.className}`}>
              {b.label}
            </span>
          );
        },
      }),
    ],
    [],
  );

  const ledgerTable = useReactTable({
    data: facilityRows,
    columns,
    state: { sorting: ledgerSorting },
    onSortingChange: setLedgerSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  if (!macro || !frdlaResult || !stressResult) {
    return (
      <div className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-6 text-[13px] text-[#475569]">
        Macro FRDLA parameters unavailable for FY{activeYear}.
      </div>
    );
  }

  const handleApplyProposal = () => {
    const soe = dataset.soes_master.find((s) => s.soe_id === targetSoeId);
    onApplyProposalToBrief({
      soeId: targetSoeId,
      amountPkrB: parsedAmount,
      riskWeightPct: parsedWeight,
      description: `Proposed ${currency} ${parsedAmount.toFixed(1)}B sovereign guarantee (${parsedWeight}% risk weight) for ${soe?.short_name ?? targetSoeId}`,
    });
  };

  const inspectFacility = (row: FacilityRow) => {
    const r = row.record;
    const principalB = (r.principal_pkr_m / 1000).toFixed(1);
    const markupB = (r.accrued_markup_pkr_m / 1000).toFixed(1);
    onInspect({
      id: `facility-${r.facility_id}`,
      category: 'Facility',
      title: `${r.facility_id} — ${row.soeShortName}`,
      subtitle: `${r.instrument_type.replace(/_/g, ' ')} · ${r.currency} · Maturity ${r.maturity_year}`,
      valueFormatted: `PKR ${principalB}B`,
      sourceDocId: r.source_doc_id,
      dataStatus: r.data_status,
      formulaOrNote: `Principal PKR ${principalB}B + Accrued Markup PKR ${markupB}B · Rate: ${r.effective_rate_pct.toFixed(2)}% (${r.rate_type.replace(/_/g, ' ')}) · FRDLA Risk Weight: ${r.frdla_risk_weight_pct}% · DMO Credit Band: ${r.dmo_credit_band}.`,
      statutoryTriggers: [
        'FRDLA 2005 Risk-Weighted Guarantee Cap (10% GDP)',
        r.is_in_arrears ? 'Arrears Escalation — Mandatory DMO Review' : 'PFM Act 2019 Contingent Liability Reporting',
      ],
      formattedCitation: `[Facility ${r.facility_id} (${row.soeShortName}, ${r.instrument_type.replace(/_/g, ' ')}): PKR ${principalB}B, ${r.frdla_risk_weight_pct}% RW, ${r.is_in_arrears ? 'IN ARREARS' : r.status}; Source: ${r.source_doc_id}]`,
      tone: r.is_in_arrears ? 'critical' : r.status === 'Rolled_Over' ? 'warning' : 'positive',
    });
  };

  const buildLedgerExport = () => {
    const headers = [
      'Facility ID',
      'SOE',
      'Desk',
      'Instrument',
      'Currency',
      'Principal (PKR B)',
      'Accrued Markup (PKR B)',
      'Risk Weight (%)',
      'Effective Rate (%)',
      'Maturity Year',
      'Status',
      'In Arrears',
      'Source Doc',
    ];
    const rows = ledgerTable.getRowModel().rows.map((r) => {
      const rec = r.original.record;
      return [
        rec.facility_id,
        r.original.soeShortName,
        r.original.cfDesk,
        rec.instrument_type,
        rec.currency,
        Number((rec.principal_pkr_m / 1000).toFixed(2)),
        Number((rec.accrued_markup_pkr_m / 1000).toFixed(2)),
        rec.frdla_risk_weight_pct,
        rec.effective_rate_pct,
        rec.maturity_year,
        rec.status,
        rec.is_in_arrears ? 'Yes' : 'No',
        rec.source_doc_id,
      ];
    });
    return { headers, rows, baseName: `frdla-facility-ledger-fy${macro.fiscal_year}` };
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[15px] font-semibold tracking-tight text-[#0F294A]">
          FRDLA Guarantee Ledger &amp; Fiscal Stress Simulator (FY{macro.fiscal_year})
        </h1>
        <span className="font-mono text-[11px] text-[#475569]">
          GDP {formatPkrBDirect(macro.nominal_gdp_pkr_b, 0)} · PPP Ref{' '}
          {formatPkrBDirect(macro.ppp_contingent_exposure_pkr_b, 0)}
        </span>
      </div>

      {/* Bullet / Threshold Charts */}
      <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
        <div className="mb-2.5 flex items-center justify-between border-b border-[#E2E8F0] pb-2">
          <h2 className="text-[12px] font-semibold text-[#0F172A]">
            Statutory Ceiling Bullet Charts
          </h2>
          <span
            className={`rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-semibold ${getFrdlaStatusStyle(frdlaResult.status).badgeClass}`}
          >
            Verdict: {frdlaResult.status}
          </span>
        </div>

        {/* Quick Scenario / Policy Preset Chips with Hover-to-Preview */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Scenario presets">
          <span className="mr-1 text-[10.5px] font-semibold uppercase tracking-wide text-[#475569]">
            Presets:
          </span>
          {SCENARIO_PRESETS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            const isPreviewed = previewPresetId === preset.id && !isSelected;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                onMouseEnter={() => {
                  if (!isSelected) setPreviewPresetId(preset.id);
                }}
                onMouseLeave={() => setPreviewPresetId(null)}
                onFocus={() => {
                  if (!isSelected) setPreviewPresetId(preset.id);
                }}
                onBlur={() => setPreviewPresetId(null)}
                onClick={() => {
                  setActivePresetId(preset.id);
                  setPreviewPresetId(null);
                  setAmountPkrB(String(preset.amountPkrB));
                  setRiskWeightPct(String(preset.riskWeightPct));
                  setFxDepreciationPct(preset.fxDepreciationPct);
                  setKiborShockBps(preset.kiborShockBps);
                  setSofrShockBps(preset.sofrShockBps);
                  setCdlDefaultRatePct(preset.cdlDefaultRatePct);
                }}
                className={`rounded-sm border px-2 py-1 text-[11px] font-medium transition-colors ${
                  isSelected
                    ? 'border-[#065F46] bg-[#065F46] text-white'
                    : isPreviewed
                      ? 'border-[#0F294A] bg-[#F1F5F9] text-[#0F294A]'
                      : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:border-[#0F294A] hover:text-[#0F172A]'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        <FrdlaBulletChart metrics={bulletMetrics} />

        {/* Compact What-If Guarantee Proposal */}
        <div className="mt-3 border-t border-[#E2E8F0] pt-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block text-[10px] font-medium uppercase text-[#475569]">
              Target SOE
              <select
                value={targetSoeId}
                onChange={(e) => setTargetSoeId(e.target.value)}
                className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[12px] font-normal normal-case text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              >
                {dataset.soes_master.map((s) => (
                  <option key={s.soe_id} value={s.soe_id}>
                    {s.short_name} ({s.cf_desk})
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[10px] font-medium uppercase text-[#475569]">
              Amount (PKR B)
              <input
                type="number"
                min={0}
                step={10}
                value={amountPkrB}
                onChange={(e) => setAmountPkrB(e.target.value)}
                className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[12px] font-normal normal-case tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              />
            </label>

            <label className="block text-[10px] font-medium uppercase text-[#475569]">
              Risk Wt. (%)
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                value={riskWeightPct}
                onChange={(e) => setRiskWeightPct(e.target.value)}
                className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[12px] font-normal normal-case tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              />
            </label>

            <label className="block text-[10px] font-medium uppercase text-[#475569]">
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'PKR' | 'USD' | 'CNY')}
                className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[12px] font-normal normal-case text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              >
                <option value="PKR">PKR</option>
                <option value="USD">USD</option>
                <option value="CNY">CNY</option>
              </select>
            </label>

            <div className="flex items-end">
              <button
                type="button"
                onClick={handleApplyProposal}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-[#065F46] bg-[#065F46] px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-[#054d39]"
              >
                <FileText className="h-3.5 w-3.5" />
                Apply proposal to ECC brief
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Macro Stress Simulator */}
      <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
        <div className="mb-2.5 flex flex-wrap items-baseline justify-between gap-2 border-b border-[#E2E8F0] pb-2">
          <div>
            <h2 className="text-[12px] font-semibold text-[#0F172A]">
              Macro Fiscal-Risk Stress Simulator
            </h2>
            <p className="text-[11px] text-[#475569]">
              {stressResult.activeFacilityCount} active &amp; rolled-over facilities shocked
            </p>
          </div>
          <div className="text-right">
            <span className="font-mono text-[14px] font-semibold tabular-nums text-[#B91C1C]">
              +{formatPkrBDirect(stressResult.totalIncrementalCostPkrB)}
            </span>
            <span className="ml-2 font-mono text-[11px] text-[#475569]">
              ({stressResult.pctOfGdpImpact.toFixed(2)}% GDP)
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-[11px] text-[#475569]">
            <div className="flex justify-between">
              <span>USD/PKR dep.</span>
              <span className="font-mono font-semibold text-[#0F172A]">{fxDepreciationPct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={40}
              step={1}
              value={fxDepreciationPct}
              onChange={(e) => setFxDepreciationPct(Number(e.target.value))}
              className="ledger-slider mt-1.5 w-full"
            />
          </label>
          <label className="block text-[11px] text-[#475569]">
            <div className="flex justify-between">
              <span>KIBOR shock</span>
              <span className="font-mono font-semibold text-[#0F172A]">{kiborShockBps} bps</span>
            </div>
            <input
              type="range"
              min={0}
              max={600}
              step={25}
              value={kiborShockBps}
              onChange={(e) => setKiborShockBps(Number(e.target.value))}
              className="ledger-slider mt-1.5 w-full"
            />
          </label>
          <label className="block text-[11px] text-[#475569]">
            <div className="flex justify-between">
              <span>SOFR shock</span>
              <span className="font-mono font-semibold text-[#0F172A]">{sofrShockBps} bps</span>
            </div>
            <input
              type="range"
              min={0}
              max={300}
              step={25}
              value={sofrShockBps}
              onChange={(e) => setSofrShockBps(Number(e.target.value))}
              className="ledger-slider mt-1.5 w-full"
            />
          </label>
          <label className="block text-[11px] text-[#475569]">
            <div className="flex justify-between">
              <span>CDL default rate</span>
              <span className="font-mono font-semibold text-[#0F172A]">{cdlDefaultRatePct}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={50}
              step={1}
              value={cdlDefaultRatePct}
              onChange={(e) => setCdlDefaultRatePct(Number(e.target.value))}
              className="ledger-slider mt-1.5 w-full"
            />
          </label>
        </div>

        <div className="mt-3 grid grid-cols-1 gap-3 border-t border-[#E2E8F0] pt-3 xl:grid-cols-12">
          <div className="xl:col-span-6">
            <h3 className="mb-1.5 text-[11px] font-semibold text-[#0F172A]">
              Incremental Burden by Instrument (PKR B)
            </h3>
            <div className="ledger-scroll overflow-x-auto rounded-sm border border-[#E2E8F0]">
              <table className="w-full border-collapse text-left text-[12px]">
                <thead>
                  <tr className="border-b border-[#E2E8F0] bg-[#F8FAFC] text-[10.5px] font-semibold uppercase text-[#475569]">
                    <th className="px-2 py-1.5">Instrument</th>
                    <th className="px-2 py-1.5 text-right">FX</th>
                    <th className="px-2 py-1.5 text-right">Rate</th>
                    <th className="px-2 py-1.5 text-right">CDL</th>
                    <th className="px-2 py-1.5 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E2E8F0]">
                  {stressResult.byInstrumentType.map((row) => (
                    <tr key={row.instrumentType} className="even:bg-[#F8FAFC]/60">
                      <td className="px-2 py-1.5 text-[#0F172A]">
                        {row.instrumentType.replace(/_/g, ' ')}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                        {row.fxRevaluationPkrB.toFixed(1)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                        {row.interestRateShockPkrB.toFixed(1)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums">
                        {row.cdlDefaultBurdenPkrB.toFixed(1)}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono font-semibold tabular-nums text-[#B91C1C]">
                        {row.totalIncrementalPkrB.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="xl:col-span-6">
            <h3 className="mb-1.5 text-[11px] font-semibold text-[#0F172A]">
              Top 10 Risk-Contributing SOEs (PKR B)
            </h3>
            <div className="h-[205px] w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] p-2">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={[...stressResult.top10Soes]}
                  layout="vertical"
                  margin={{ top: 2, right: 14, left: 6, bottom: 2 }}
                >
                  <CartesianGrid strokeDasharray="2 2" stroke="#E2E8F0" horizontal={false} />
                  <XAxis
                    type="number"
                    tick={{ fill: '#475569', fontSize: 10 }}
                    axisLine={{ stroke: '#E2E8F0' }}
                    tickLine={false}
                  />
                  <YAxis
                    type="category"
                    dataKey="short_name"
                    width={62}
                    tick={{ fill: '#0F172A', fontSize: 10 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    formatter={(val: unknown) => [`PKR ${Number(val).toFixed(1)}B`, 'Incremental burden']}
                    contentStyle={{
                      border: '1px solid #E2E8F0',
                      borderRadius: 2,
                      background: '#FFFFFF',
                      fontSize: '11px',
                    }}
                  />
                  <Bar dataKey="totalIncrementalPkrB" fill="#B91C1C" radius={[0, 2, 2, 0]} maxBarSize={14} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
        <div className="mt-3 flex items-start gap-2 rounded-sm border border-[#B45309]/40 bg-[#FFFBEB] px-3 py-2 text-[11.5px] leading-snug text-[#B45309]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B45309]" />
          <div>
            <span className="font-semibold">Verification &amp; Scope Caveat:</span> Stress outputs
            reflect modeled exposures across the {dataset.debt_and_guarantees.length} baseline
            facilities; upload internal DMO facility schedules in Private Vault for contract-level
            precision.
          </div>
        </div>
      </section>

      {/* Facility Guarantee & CDL Ledger (@tanstack/react-table) */}
      <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2">
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <div className="relative w-full max-w-xs">
              <Search className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]" />
              <input
                type="text"
                value={ledgerFilter}
                onChange={(e) => setLedgerFilter(e.target.value)}
                placeholder="Filter facility ID, SOE, instrument..."
                className="w-full rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] py-1 pl-7 pr-2 text-[12px] text-[#0F172A] placeholder:text-[#64748B] focus:border-[#065F46] focus:outline-none"
              />
            </div>
            <span className="hidden whitespace-nowrap font-mono text-[11px] text-[#475569] sm:inline">
              {facilityRows.length} facilities · Click row for provenance
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const { headers, rows, baseName } = buildLedgerExport();
                exportRowsToCsv(`${baseName}.csv`, headers, rows);
              }}
              className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46] hover:text-[#065F46]"
            >
              <Download className="h-3 w-3" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => {
                const { headers, rows, baseName } = buildLedgerExport();
                exportRowsToXlsx(`${baseName}.xlsx`, 'Facility Ledger', headers, rows);
              }}
              className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-1 text-[11px] font-medium text-[#0F172A] hover:border-[#065F46] hover:text-[#065F46]"
            >
              <Download className="h-3 w-3" />
              XLSX
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-sm border border-[#0F294A] bg-[#0F294A] px-2 py-1 text-[11px] font-medium text-white hover:bg-[#173964]"
            >
              <Printer className="h-3 w-3" />
              Print Brief
            </button>
          </div>
        </div>

        <div className="ledger-scroll max-h-[340px] overflow-auto">
          <table className="w-full border-collapse text-left text-[12px]">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC]">
              {ledgerTable.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-[#E2E8F0]">
                  {hg.headers.map((header) => {
                    const sorted = header.column.getIsSorted();
                    const isNum = ['principalPkrM', 'weight', 'rate', 'maturity'].includes(header.id);
                    return (
                      <th
                        key={header.id}
                        className={`whitespace-nowrap border-r border-[#E2E8F0] px-2.5 py-1.5 text-[10.5px] font-semibold uppercase text-[#475569] last:border-r-0 ${
                          isNum ? 'text-right' : 'text-left'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`inline-flex items-center gap-1 hover:text-[#0F172A] ${
                            isNum ? 'ml-auto flex-row-reverse' : ''
                          }`}
                        >
                          <span>{flexRender(header.column.columnDef.header, header.getContext())}</span>
                          {sorted === 'asc' ? (
                            <ArrowUp className="h-3 w-3 text-[#065F46]" />
                          ) : sorted === 'desc' ? (
                            <ArrowDown className="h-3 w-3 text-[#065F46]" />
                          ) : (
                            <ArrowUpDown className="h-3 w-3 text-[#94A3B8]" />
                          )}
                        </button>
                      </th>
                    );
                  })}
                </tr>
              ))}
            </thead>
            <tbody className="divide-y divide-[#E2E8F0]">
              {ledgerTable.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => inspectFacility(row.original)}
                  className="cursor-pointer bg-[#FFFFFF] even:bg-[#F8FAFC]/60 hover:bg-[#F1F5F9]"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td
                      key={cell.id}
                      className="border-r border-[#E2E8F0]/70 px-2.5 py-1.5 last:border-r-0"
                    >
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
