import { useMemo, useState } from 'react';
import {
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table';
import {
  withheldNames,
  evaluateFrdlaHeadroom,
  fiscalYearOf,
  frdlaReading,
  simulateMacroStress,
  sumReported,
  type MergedWorkbenchDataset,
  type ProposedGuaranteeInput,
} from '@cf-workbench/domain-rules';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, FileText, Printer, Search } from 'lucide-react';
import { formatPkrBDirect, getFrdlaStatusStyle } from '../../components/Formatters';
import type { InspectionRecord } from '../../types/workbench';
import { exportRowsToCsv, exportRowsToXlsx } from '../../utils/tableExport';
import { buildBulletMetrics } from './bulletMetrics';
import {
  buildFacilityInspection,
  buildLedgerColumns,
  buildLedgerExport,
  NUMERIC_COLUMN_IDS,
  unreportedFields,
  type FacilityRow,
} from './facilityLedger';
import { FrdlaBulletChart } from './FrdlaBulletChart';
import { SCENARIO_PRESETS, type ScenarioPreset } from './scenarioPresets';
import { fieldName } from '../../components/fieldNames';
import { StressSimulator, type ShockControl } from './StressSimulator';

interface FrdlaStressModuleProps {
  readonly dataset: MergedWorkbenchDataset;
  readonly activeYear: number;
  readonly onApplyProposalToBrief: (proposal: ProposedGuaranteeInput) => void;
  readonly onInspect: (record: InspectionRecord) => void;
}

export function FrdlaStressModule({
  dataset,
  activeYear,
  onApplyProposalToBrief,
  onInspect,
}: FrdlaStressModuleProps) {
  const macro = useMemo(
    () =>
      dataset.macro_frdla_params.find((m) => m.fiscal_year === activeYear) ?? null,
    [dataset.macro_frdla_params, activeYear],
  );

  const [targetSoeId, setTargetSoeId] = useState('');
  const [amountPkrB, setAmountPkrB] = useState<string>('');
  const [riskWeightPct, setRiskWeightPct] = useState<string>('100');
  const [currency, setCurrency] = useState<'PKR' | 'USD' | 'CNY'>('PKR');

  const [fxDepreciationPct, setFxDepreciationPct] = useState(0);
  const [kiborShockBps, setKiborShockBps] = useState(0);
  const [sofrShockBps, setSofrShockBps] = useState(0);
  const [cdlDefaultRatePct, setCdlDefaultRatePct] = useState(0);
  const [previewPresetId, setPreviewPresetId] = useState<string | null>(null);

  const [ledgerFilter, setLedgerFilter] = useState('');
  const [ledgerSorting, setLedgerSorting] = useState<SortingState>([
    { id: 'principalPkrM', desc: true },
  ]);

  const parsedAmount = Math.max(0, Number(amountPkrB) || 0);
  // A blank weight is unknown, not 0%: the full amount is counted.
  const parsedWeight =
    riskWeightPct.trim() === '' ? 100 : Math.min(100, Math.max(0, Number(riskWeightPct) || 0));

  const frdlaResult = useMemo(() => {
    if (!macro) return null;
    return evaluateFrdlaHeadroom(macro, {
      soeId: targetSoeId,
      amountPkrB: parsedAmount,
      riskWeightPct: parsedWeight,
      description: `Proposed ${currency} guarantee for ${targetSoeId.toUpperCase() || 'a company not yet chosen'}`,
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

  const soeMap = useMemo(
    () => new Map(dataset.soes_master.map((s) => [s.soe_id, s] as const)),
    [dataset.soes_master],
  );

  const cdlSummary = useMemo(() => {
    const cdls = dataset.debt_and_guarantees.filter((f) => f.instrument_type === 'CDL');
    return {
      count: cdls.length,
      principal: sumReported(cdls.map((f) => f.principal_pkr_m)).total,
      arrearsReported: cdls.filter((f) => f.is_in_arrears !== null).length,
      // Loan balances come from the FY2025 column, so a withheld company has none listed.
      withheld: withheldNames(dataset.financials_annual, dataset.soes_master, 2025),
    };
  }, [dataset]);

  const previewPreset = useMemo(
    () =>
      SCENARIO_PRESETS.find((p) => p.id === previewPresetId) ?? null,
    [previewPresetId],
  );

  const previewFrdlaResult = useMemo(() => {
    if (!macro || previewPreset?.kind !== 'guarantee') return null;
    return evaluateFrdlaHeadroom(macro, {
      soeId: targetSoeId,
      amountPkrB: previewPreset.amountPkrB,
      riskWeightPct: previewPreset.riskWeightPct,
      description: previewPreset.label,
    });
  }, [macro, previewPreset, targetSoeId]);

  const bulletMetrics = useMemo(
    () =>
      frdlaResult
        ? buildBulletMetrics(frdlaResult, previewFrdlaResult, previewPreset?.label ?? null)
        : [],
    [frdlaResult, previewFrdlaResult, previewPreset],
  );

  const facilityRows = useMemo<FacilityRow[]>(() => {
    const q = ledgerFilter.trim().toLowerCase();
    return dataset.debt_and_guarantees
      .map((rec) => {
        const meta = soeMap.get(rec.soe_id);
        return {
          record: rec,
          soeShortName: meta?.short_name ?? rec.soe_id.toUpperCase(),
          cfDesk: meta?.cf_desk ?? null,
        };
      })
      .filter((r) => {
        if (!q) return true;
        return (
          r.record.facility_id.toLowerCase().includes(q) ||
          r.soeShortName.toLowerCase().includes(q) ||
          r.record.instrument_type.toLowerCase().includes(q) ||
          (r.record.currency ?? '').toLowerCase().includes(q) ||
          (r.record.status ?? '').toLowerCase().includes(q)
        );
      });
  }, [dataset.debt_and_guarantees, soeMap, ledgerFilter]);

  const columns = useMemo(
    () => buildLedgerColumns(dataset.debt_and_guarantees),
    [dataset.debt_and_guarantees],
  );
  const missingFields = useMemo(
    () => unreportedFields(dataset.debt_and_guarantees),
    [dataset.debt_and_guarantees],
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
      <div className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-6 text-[14.5px] text-[#475569]">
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

  const inspectFacility = (row: FacilityRow) => onInspect(buildFacilityInspection(row));

  const ledgerExport = () => ({
    ...buildLedgerExport(ledgerTable.getRowModel().rows.map((r) => r.original)),
    baseName: `frdla-facility-ledger-fy${macro.fiscal_year}`,
  });

  const nominalStock = frdlaResult.stockBasis === 'nominal';
  /** Read from the current inputs, so an entry typed over is no longer shown as chosen. */
  const isApplied = (preset: ScenarioPreset): boolean => {
    if (preset.kind === 'guarantee') {
      return parsedAmount === preset.amountPkrB && parsedWeight === preset.riskWeightPct;
    }
    if (preset.kind === 'cdl') return cdlDefaultRatePct === preset.cdlDefaultRatePct;
    return [parsedAmount, fxDepreciationPct, kiborShockBps, sofrShockBps, cdlDefaultRatePct].every((v) => v === 0);
  };

  const applyPreset = (preset: ScenarioPreset) => {
    setPreviewPresetId(null);
    if (preset.kind === 'guarantee') {
      setAmountPkrB(String(preset.amountPkrB));
      setRiskWeightPct(String(preset.riskWeightPct));
    } else if (preset.kind === 'cdl') {
      setCdlDefaultRatePct(preset.cdlDefaultRatePct);
    } else {
      setAmountPkrB('');
      setRiskWeightPct('100');
      setFxDepreciationPct(0);
      setKiborShockBps(0);
      setSofrShockBps(0);
      setCdlDefaultRatePct(0);
    }
  };

  const targetName = soeMap.get(targetSoeId)?.short_name ?? null;
  const blockedReason = !targetSoeId
    ? 'Choose the company first'
    : frdlaResult.hasProposal
      ? undefined
      : 'Enter a proposal amount first';

  // Said only of a test that in fact cannot run: an upload may supply what the public data lacks.
  const missing = [
    stressResult.availability.fx.available ? null : 'exchange-rate',
    stressResult.availability.rate.available ? null : 'interest-rate',
  ].filter(Boolean);
  const cannotRun =
    missing.length > 0
      ? ` The ${missing.join(' and ')} test${missing.length > 1 ? 's' : ''} cannot run on the facility records loaded.`
      : '';

  const shockControls: readonly ShockControl[] = [
    { label: 'USD/PKR dep.', value: fxDepreciationPct, unit: '%', max: 40, step: 1, availability: stressResult.availability.fx, onChange: setFxDepreciationPct },
    { label: 'KIBOR shock', value: kiborShockBps, unit: ' bps', max: 600, step: 25, availability: stressResult.availability.rate, onChange: setKiborShockBps },
    { label: 'SOFR shock', value: sofrShockBps, unit: ' bps', max: 300, step: 25, availability: stressResult.availability.rate, onChange: setSofrShockBps },
    { label: 'CDL default rate', value: cdlDefaultRatePct, unit: '%', max: 50, step: 1, availability: stressResult.availability.cdl, onChange: setCdlDefaultRatePct },
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h1 className="text-[18px] font-semibold tracking-tight text-[#0F294A]">
          Guarantee limits (FY{macro.fiscal_year})
        </h1>
        <span className="font-mono text-[13px] text-[#475569]">
          GDP {formatPkrBDirect(macro.nominal_gdp_pkr_b, 0)}
          {macro.ppp_contingent_exposure_pkr_b !== null &&
            ` · PPP exposure ${formatPkrBDirect(macro.ppp_contingent_exposure_pkr_b, 0)}`}
        </span>
      </div>

      {macro.fiscal_year < fiscalYearOf(new Date()) && (
        <p role="note" className="rounded-sm border border-[#B45309]/40 bg-[#FFFBEB] p-2 text-[14px] text-[#92400E]">
          These are FY{macro.fiscal_year} figures. A guarantee issued today falls in FY{fiscalYearOf(new Date())}, for
          which no figures are on record, so a result here does not show that it is within the limits.
        </p>
      )}

      {/* Bullet / Threshold Charts */}
      <section className="rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] p-3">
        <div className="mb-2.5 flex items-center justify-between border-b border-[#E2E8F0] pb-2">
          <h2 className="text-[14px] font-semibold text-[#0F172A]">
            Limits under the FRDL Act
          </h2>
          <span
            className={`rounded-sm border px-1.5 py-0.5 font-mono text-[12px] font-semibold ${
              frdlaResult.hasProposal
                ? getFrdlaStatusStyle(frdlaReading(frdlaResult.status, frdlaResult.fiscalYear).tone).badgeClass
                : 'border-[#64748B]/40 bg-[#F8FAFC] text-[#475569]'
            }`}
          >
            {frdlaResult.hasProposal ? 'Verdict' : 'Baseline only'}: {frdlaReading(frdlaResult.status, frdlaResult.fiscalYear).label}
          </span>
        </div>

        {/* Quick Scenario / Policy Preset Chips with Hover-to-Preview */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5" role="group" aria-label="Scenario presets">
          <span className="mr-1 text-[12.5px] font-semibold uppercase tracking-wide text-[#475569]">
            Quick entries (hypothetical):
          </span>
          {SCENARIO_PRESETS.map((preset) => {
            const isSelected = isApplied(preset);
            const needsRiskWeight = preset.kind === 'guarantee' && preset.riskWeightPct !== 100;
            const isPreviewed = previewPresetId === preset.id && !isSelected;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                disabled={nominalStock && needsRiskWeight}
                title={
                  nominalStock && needsRiskWeight
                    ? 'Unavailable: the stock is compared on a nominal basis, so risk weights have no effect'
                    : undefined
                }
                onMouseEnter={() => {
                  if (!isSelected) setPreviewPresetId(preset.id);
                }}
                onMouseLeave={() => setPreviewPresetId(null)}
                onFocus={() => {
                  if (!isSelected) setPreviewPresetId(preset.id);
                }}
                onBlur={() => setPreviewPresetId(null)}
                onClick={() => applyPreset(preset)}
                className={`rounded-sm border px-2 py-1 text-[13px] font-medium transition-colors disabled:opacity-40 ${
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

        <p className="mb-2.5 text-[13px] text-[#475569]">
          A guarantee entry fills in an amount; choose the company in the form below (
          {targetName ?? 'none chosen'}).{cannotRun}
        </p>

        <FrdlaBulletChart metrics={bulletMetrics} />

        {frdlaResult.warnings.length > 0 && (
          <ul className="mt-2 list-disc space-y-0.5 pl-4 text-[13px] text-[#475569]">
            {frdlaResult.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
        <p className="mt-2 text-[13px] text-[#475569]">
          CDL records on file: {cdlSummary.count}, principal {formatPkrBDirect(cdlSummary.principal === null ? null : cdlSummary.principal / 1000)}{' '}
          (sum of listed records at their own dates; no statutory cap applies).{' '}
          {cdlSummary.arrearsReported === 0 ? 'Arrears status is not reported.' : ''}
          {cdlSummary.withheld.length > 0
            ? ` No loan balance is listed for companies whose figures are withheld: ${cdlSummary.withheld.join(', ')}.`
            : ''}
        </p>
        <details className="mt-1 text-[13px] text-[#475569]">
          <summary className="cursor-pointer text-[#065F46]">Show sources</summary>
          <dl className="mt-1 space-y-0.5">
            {Object.entries(macro.field_sources).map(([field, ref]) => (
              <div key={field}>
                <dt className="inline font-medium text-[#0F172A]">{fieldName(field)}: </dt>
                <dd className="inline font-mono">{ref}</dd>
              </div>
            ))}
          </dl>
        </details>

        {/* Compact What-If Guarantee Proposal */}
        <div className="mt-3 border-t border-[#E2E8F0] pt-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block text-[12px] font-medium uppercase text-[#475569]">
              Company
              <select
                value={targetSoeId}
                onChange={(e) => setTargetSoeId(e.target.value)}
                className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 text-[14px] font-normal normal-case text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              >
                <option value="">Choose the company…</option>
                {dataset.soes_master.map((s) => (
                  <option key={s.soe_id} value={s.soe_id}>
                    {s.cf_desk ? `${s.short_name} (${s.cf_desk})` : s.short_name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-[12px] font-medium uppercase text-[#475569]">
              Amount (PKR B)
              <input
                type="number"
                min={0}
                step={10}
                value={amountPkrB}
                onChange={(e) => setAmountPkrB(e.target.value)}
                className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[14px] font-normal normal-case tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              />
            </label>

            <label className="block text-[12px] font-medium uppercase text-[#475569]">
              Risk Wt. (%)
              <input
                type="number"
                min={0}
                max={100}
                step={5}
                disabled={nominalStock}
                title={nominalStock ? 'No effect: the stock is compared on a nominal basis' : undefined}
                value={riskWeightPct}
                onChange={(e) => setRiskWeightPct(e.target.value)}
                className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[14px] font-normal normal-case tabular-nums text-[#0F172A] focus:border-[#065F46] focus:outline-none"
              />
            </label>

            <label className="block text-[12px] font-medium uppercase text-[#475569]">
              Currency
              <select
                value={currency}
                onChange={(e) => setCurrency(e.target.value as 'PKR' | 'USD' | 'CNY')}
                className="mt-1 w-full rounded-sm border border-[#E2E8F0] bg-[#F8FAFC] px-2 py-1.5 font-mono text-[14px] font-normal normal-case text-[#0F172A] focus:border-[#065F46] focus:outline-none"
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
                disabled={blockedReason !== undefined}
                title={blockedReason}
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-sm border border-[#065F46] bg-[#065F46] px-2.5 py-1.5 text-[13px] font-medium text-white hover:bg-[#054d39]"
              >
                <FileText className="h-3.5 w-3.5" />
                Apply proposal to ECC brief
              </button>
            </div>
          </div>
        </div>
      </section>

      <StressSimulator result={stressResult} controls={shockControls} />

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
                className="w-full rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] py-1 pl-7 pr-2 text-[14px] text-[#0F172A] placeholder:text-[#64748B] focus:border-[#065F46] focus:outline-none"
              />
            </div>
            <span className="hidden whitespace-nowrap font-mono text-[13px] text-[#475569] sm:inline">
              {facilityRows.length} facilities · Click row for provenance
              {missingFields.length > 0 ? ` · Not reported for any: ${missingFields.join(', ')}` : ''}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                const { headers, rows, baseName } = ledgerExport();
                exportRowsToCsv(`${baseName}.csv`, headers, rows);
              }}
              className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-1 text-[13px] font-medium text-[#0F172A] hover:border-[#065F46] hover:text-[#065F46]"
            >
              <Download className="h-3 w-3" />
              CSV
            </button>
            <button
              type="button"
              onClick={() => {
                const { headers, rows, baseName } = ledgerExport();
                exportRowsToXlsx(`${baseName}.xlsx`, 'Facility Ledger', headers, rows);
              }}
              className="inline-flex items-center gap-1 rounded-sm border border-[#E2E8F0] bg-[#FFFFFF] px-2 py-1 text-[13px] font-medium text-[#0F172A] hover:border-[#065F46] hover:text-[#065F46]"
            >
              <Download className="h-3 w-3" />
              XLSX
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded-sm border border-[#0F294A] bg-[#0F294A] px-2 py-1 text-[13px] font-medium text-white hover:bg-[#173964]"
            >
              <Printer className="h-3 w-3" />
              Print Brief
            </button>
          </div>
        </div>

        <div className="ledger-scroll max-h-[340px] overflow-auto">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead className="sticky top-0 z-10 bg-[#F8FAFC]">
              {ledgerTable.getHeaderGroups().map((hg) => (
                <tr key={hg.id} className="border-b border-[#E2E8F0]">
                  {hg.headers.map((header) => {
                    const sorted = header.column.getIsSorted();
                    const isNum = NUMERIC_COLUMN_IDS.has(header.id);
                    return (
                      <th
                        key={header.id}
                        className={`whitespace-nowrap border-r border-[#E2E8F0] px-2.5 py-1.5 text-[12.5px] font-semibold uppercase text-[#475569] last:border-r-0 ${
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
