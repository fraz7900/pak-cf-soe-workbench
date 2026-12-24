import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  describeGaps,
  fullYearFlows,
  mergeWorkbenchData,
  runAnalystMission,
  withheldNames,
  type WorkbenchDataset,
} from '../src/index.js';

const dataDir = resolve(dirname(fileURLToPath(import.meta.url)), '../../../apps/web/public/data');
const load = <T>(file: string): T => JSON.parse(readFileSync(resolve(dataDir, file), 'utf-8')) as T;
const dataset: WorkbenchDataset = {
  soes_master: load('soes_master.json'),
  financials_annual: load('financials_annual.json'),
  fiscal_flows: load('fiscal_flows.json'),
  debt_and_guarantees: load('debt_and_guarantees.json'),
  governance_compliance: load('governance_compliance.json'),
  macro_frdla_params: load('macro_frdla_params.json'),
  statutory_corpus: load('statutory_corpus.json'),
};
const merged = mergeWorkbenchData(dataset).dataset;

describe('totals cover full years only and name what they leave out', () => {
  it('keeps nine- and six-month flows out of a year total', () => {
    const flows = fullYearFlows(dataset.fiscal_flows, 2025);
    expect(flows.every((f) => f.period_type === 'FY' && f.net_fiscal_support_pkr_m !== null)).toBe(true);
    expect(flows.map((f) => f.soe_id)).not.toContain('ssgc');
    expect(fullYearFlows(dataset.fiscal_flows, 2024).map((f) => f.soe_id)).not.toContain('sngpl');
  });

  it('lists the companies whose figures are withheld', () => {
    expect(withheldNames(dataset.financials_annual, dataset.soes_master, 2025)).toEqual(
      expect.arrayContaining(['NBP', 'ZTBL', 'PIAHCL', 'USC']),
    );
    expect(withheldNames(dataset.financials_annual, dataset.soes_master, 2024)).not.toContain('PIAHCL');
  });

  it('says why each missing company is missing', () => {
    const included = new Set(fullYearFlows(dataset.fiscal_flows, 2025).map((f) => f.soe_id));
    const gaps = describeGaps(merged, dataset.soes_master, 2025, included);
    expect(gaps.withheld).toContain('NBP');
    expect(gaps.partYear).toContain('SSGC');
    expect(gaps.withheld.length + gaps.partYear.length + gaps.other.length + included.size).toBe(
      dataset.soes_master.length,
    );
  });

  it('tells a desk brief which figures are withheld', () => {
    const report = runAnalystMission({ missionType: 'desk_brief', fiscalYear: 2025 }, merged);
    expect(report.uncheckedDiagnostics.join(' ')).toMatch(/withheld for .*NBP/);
  });

  it('explains a withheld company in its own brief', () => {
    const report = runAnalystMission({ missionType: 'board_brief', soeId: 'piahcla' }, merged);
    expect(JSON.stringify(report)).toContain('Figures withheld: the report marks these accounts pro-rated');
  });

  it('mentions the nine-month statement behind a missing full year', () => {
    const report = runAnalystMission({ missionType: 'board_brief', soeId: 'sngpl', fiscalYear: 2024 }, merged);
    expect(JSON.stringify(report)).toContain('nine months');
  });
});

describe('labels travel with the figures', () => {
  it('names unaudited and qualified accounts in a desk brief', () => {
    const report = runAnalystMission({ missionType: 'desk_brief', fiscalYear: 2024 }, merged);
    const text = JSON.stringify(report);
    expect(text).toMatch(/FY2024 accounts are unaudited for: [^.]*QESCO/);
    expect(text).toMatch(/FY2024 accounts are qualified for: [^.]*TCP/);
  });

  it('does not announce a withheld row as a full statement', () => {
    const report = runAnalystMission({ missionType: 'board_brief', soeId: 'ztbl', fiscalYear: 2023 }, merged);
    const text = JSON.stringify(report);
    expect(text).not.toContain('FY2025, a full year');
    expect(text).toContain('FY2025 row is on record with its figures withheld');
  });
});
