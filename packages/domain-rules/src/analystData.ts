/** Selects the records an analyst mission runs on and states what is missing. */
import { detectFinancialAnomalies, listUncheckedDiagnostics, type AnomalyFlag } from './anomalies.js';
import { selectDefaultFrdlaMacro } from './frdla.js';
import { isWithheld, withheldNames } from './coverage.js';
import type { MergedWorkbenchDataset } from './merge.js';
import type { CfDesk, FinancialAnnual, FiscalFlow, MacroFrdlaParams, SoeMaster } from './schema.js';

/** Latest year with a full-year statement, for one entity or for the portfolio. */
export function latestFinancialYear(
  financials: readonly FinancialAnnual[],
  soeId?: string,
): number | null {
  if (soeId !== undefined) {
    const own = financials
      .filter((f) => f.period_type === 'FY' && f.soe_id === soeId)
      .map((f) => f.fiscal_year);
    if (own.length === 0) return null;
    const portfolio = latestFinancialYear(financials);
    const comparable = own.filter((year) => portfolio === null || year <= portfolio);
    return Math.max(...(comparable.length > 0 ? comparable : own));
  }
  const rows = financials.filter((f) => f.period_type === 'FY');
  const counts = new Map<number, number>();
  rows.forEach((f) => counts.set(f.fiscal_year, (counts.get(f.fiscal_year) ?? 0) + 1));
  // Across the portfolio, skip a year that only a few enterprises have reported so far.
  const needed = Math.max(0, ...counts.values()) / 2;
  const years = [...counts].filter(([, count]) => count >= needed).map(([year]) => year);
  return years.length > 0 ? Math.max(...years) : null;
}

/** An explicit year must match exactly; otherwise the latest year with complete figures. */
export function selectMacro(
  dataset: MergedWorkbenchDataset,
  requestedYear?: number,
): MacroFrdlaParams | null {
  if (requestedYear === undefined) return selectDefaultFrdlaMacro(dataset.macro_frdla_params);
  return dataset.macro_frdla_params.find((m) => m.fiscal_year === requestedYear) ?? null;
}

export function findFullYear(
  dataset: MergedWorkbenchDataset,
  soeId: string,
  fiscalYear: number,
): FinancialAnnual | null {
  return (
    dataset.financials_annual.find(
      (f) => f.soe_id === soeId && f.fiscal_year === fiscalYear && f.period_type === 'FY',
    ) ?? null
  );
}

/** A flow is only matched to a statement covering the same period. */
export function findFlow(
  dataset: MergedWorkbenchDataset,
  soeId: string,
  fiscalYear: number,
  periodType: FiscalFlow['period_type'] = 'FY',
): FiscalFlow | null {
  return (
    dataset.fiscal_flows.find(
      (f) => f.soe_id === soeId && f.fiscal_year === fiscalYear && f.period_type === periodType,
    ) ?? null
  );
}

const PERIOD_PREFERENCE: readonly FiscalFlow['period_type'][] = ['FY', '9M', 'H1', '6M'];

/**
 * One flow record per entity for a year: the full year if on record, otherwise the longest
 * part year. Callers must label part-year records.
 */
export function selectYearFlows(
  flows: readonly FiscalFlow[],
  fiscalYear: number,
): readonly FiscalFlow[] {
  const ordered = flows
    .filter((f) => f.fiscal_year === fiscalYear)
    .sort((a, b) => PERIOD_PREFERENCE.indexOf(a.period_type) - PERIOD_PREFERENCE.indexOf(b.period_type));
  return ordered.filter((f, i) => ordered.findIndex((other) => other.soe_id === f.soe_id) === i);
}

const PERIOD_WORDS: Readonly<Record<FiscalFlow['period_type'], string>> = {
  FY: 'a full year',
  '9M': 'nine months',
  H1: 'six months',
  '6M': 'six months',
};

/** Records on file that the brief does not use: later periods and part-year support. */
export function periodNotes(
  dataset: MergedWorkbenchDataset,
  soeId: string,
  fiscalYear: number,
  periodType: FiscalFlow['period_type'],
): readonly string[] {
  const later = dataset.financials_annual
    .filter((f) => f.soe_id === soeId)
    .filter((f) => f.fiscal_year > fiscalYear)
    .map((f) =>
      isWithheld(f)
        ? `A later FY${f.fiscal_year} row is on record with its figures withheld.`
        : `A later statement is on record and not used here: FY${f.fiscal_year}, ${PERIOD_WORDS[f.period_type]}.`,
    );
  if (findFlow(dataset, soeId, fiscalYear, periodType)) return later;
  const other = dataset.fiscal_flows.find((f) => f.soe_id === soeId && f.fiscal_year === fiscalYear);
  const missing = other
    ? `The FY${fiscalYear} government support record covers ${PERIOD_WORDS[other.period_type]}, not the statement period, so it is not compared.`
    : `No fiscal flow record for FY${fiscalYear}.`;
  return [missing, ...later];
}

/** What is on file for a company with no full-year statement: part-year or withheld accounts. */
export function offRecordNotes(
  dataset: MergedWorkbenchDataset,
  soeId: string,
  fiscalYear: number | null,
): readonly string[] {
  return dataset.financials_annual
    .filter((f) => f.soe_id === soeId && (fiscalYear === null || f.fiscal_year === fiscalYear))
    .filter((f) => f.period_type !== 'FY' || isWithheld(f))
    .map((f) => `On file for FY${f.fiscal_year} (${PERIOD_WORDS[f.period_type]}): ${f.source_note ?? 'not used here.'}`);
}

export interface DeskScope {
  readonly soes: readonly SoeMaster[];
  readonly note: string | null;
}

/** Without any verified desk assignment a desk filter covers every entity and says so. */
export function scopeToDesk(soes: readonly SoeMaster[], desk?: CfDesk): DeskScope {
  if (!desk) return { soes, note: null };
  if (soes.every((s) => !s.cf_desk)) {
    return {
      soes,
      note: `No verified desk assignment exists, so the ${desk} filter cannot be applied: all ${soes.length} entities listed are covered.`,
    };
  }
  const unassigned = soes.filter((s) => !s.cf_desk).length;
  return {
    soes: soes.filter((s) => s.cf_desk === desk),
    note: unassigned > 0 ? `${unassigned} entities have no verified desk assignment and are not covered.` : null,
  };
}

export interface PortfolioScan {
  readonly anomalies: readonly AnomalyFlag[];
  readonly unchecked: readonly string[];
  readonly notes: readonly string[];
  readonly scanned: number;
  readonly omitted: number;
}

export function scanPortfolio(
  dataset: MergedWorkbenchDataset,
  soes: readonly SoeMaster[],
  fiscalYear: number,
): PortfolioScan {
  const rows = soes.map((soe) => ({
    soe,
    financial: findFullYear(dataset, soe.soe_id, fiscalYear),
    flow: findFlow(dataset, soe.soe_id, fiscalYear),
  }));
  const withheld = withheldNames(dataset.financials_annual, soes, fiscalYear);
  const usable = rows.map((r) => (isWithheld(r.financial) ? { ...r, financial: null } : r));
  const flagged = usable.map(({ soe, financial, flow }) => ({
    soe,
    flags: financial ? detectFinancialAnomalies(soe, financial, flow, null) : [],
  }));
  const anomalies = flagged.flatMap(({ soe, flags }) =>
    flags
      .filter((f) => f.severity === 'critical')
      .map((f) => ({ ...f, title: `${soe.short_name}: ${f.title}` })),
  );
  const omitted = flagged
    .map(({ soe, flags }) => ({ name: soe.short_name, count: flags.filter((f) => f.severity !== 'critical').length }))
    .filter((e) => e.count > 0);
  const noStatement = usable
    .filter((r) => !r.financial && !withheld.includes(r.soe.short_name))
    .map((r) => r.soe.short_name);
  const partiallyChecked = usable.filter(
    (r) => r.financial && listUncheckedDiagnostics(r.financial, r.flow).length > 0,
  ).length;
  // Figures and flags from these accounts must not read as audited.
  const opinionNotes = (['Unaudited', 'Qualified', 'Adverse', 'Disclaimer'] as const).flatMap((opinion) => {
    const names = usable.filter((r) => r.financial?.audit_opinion === opinion).map((r) => r.soe.short_name);
    return names.length
      ? [`FY${fiscalYear} accounts are ${opinion.toLowerCase()} for: ${names.join(', ')}.`]
      : [];
  });
  return {
    anomalies,
    scanned: usable.filter((r) => r.financial).length,
    omitted: omitted.reduce((sum, e) => sum + e.count, 0),
    notes: [
      ...opinionNotes,
      ...(omitted.length > 0
        ? [`Only critical flags are listed, and payroll is not compared with sector peers here. Warning and information flags are not shown for: ${omitted.map((e) => `${e.name} (${e.count})`).join(', ')}.`]
        : []),
    ],
    unchecked: [
      ...(withheld.length > 0
        ? [`FY${fiscalYear} figures are withheld for ${withheld.length} entities: ${withheld.join(', ')}`]
        : []),
      ...(noStatement.length > 0
        ? [`No FY${fiscalYear} full-year statement for ${noStatement.length} entities: ${noStatement.join(', ')}`]
        : []),
      ...(partiallyChecked > 0
        ? [`${partiallyChecked} entities have at least one diagnostic that could not be run on missing inputs`]
        : []),
    ],
  };
}
