import type {
  AnalystMissionRequest,
  DebtGuaranteeRecord,
  GovernanceCompliance,
  MergedWorkbenchDataset,
  SoeMaster,
} from '@cf-workbench/domain-rules';
import { describe, expect, it } from 'vitest';
import { formatPct, formatPkrBLabeled, formatRatio, NOT_REPORTED } from '../components/Formatters';
import { buildKpiItems } from '../components/kpiItems';
import { applyMissionPatch } from '../modules/analyst/missionState';
import { buildLedgerExport, unreportedFields } from '../modules/fiscal-risk/facilityLedger';
import { blankStatement, unregisteredEntity } from '../modules/statement-eval/statementDraft';

const soe: SoeMaster = { ...unregisteredEntity('example-co'), sector: 'Power' };

const facility: DebtGuaranteeRecord = {
  facility_id: 'F-1',
  soe_id: 'example-co',
  instrument_type: 'CDL',
  as_of_date: '2025-06-30',
  currency: null,
  principal_orig_ccy_m: null,
  principal_pkr_m: 1000,
  guarantee_limit_pkr_m: null,
  accrued_markup_pkr_m: null,
  rate_type: null,
  effective_rate_pct: null,
  issue_fy: null,
  maturity_year: null,
  frdla_risk_weight_pct: null,
  dmo_credit_band: null,
  is_in_arrears: null,
  status: null,
  data_status: 'verified_public',
  source_doc_id: 'DOC',
  source_page: 3,
  source_note: '',
};

const emptyDataset = {
  financials_annual: [blankStatement('example-co', 2025, 'x.pdf')],
  fiscal_flows: [],
  debt_and_guarantees: [],
  governance_compliance: [],
  macro_frdla_params: [],
} as unknown as MergedWorkbenchDataset;

describe('missing values in the web layer', () => {
  it('formats null as Not reported rather than zero', () => {
    expect(formatPkrBLabeled(null)).toBe(NOT_REPORTED);
    expect(formatPct(null)).toBe(NOT_REPORTED);
    expect(formatRatio(null)).toBe(NOT_REPORTED);
  });

  it('shows every KPI as Not reported when no figure exists', () => {
    const items = buildKpiItems({
      dataset: emptyDataset,
      soes: [soe],
      label: 'All',
      year: 2025,
      frdlaYear: 2026,
    });

    expect(items.map((i) => i.value)).toEqual(items.map(() => NOT_REPORTED));
  });

  it('exports unreported facility fields as text, not as 0 or No', () => {
    const { headers, rows } = buildLedgerExport([
      { record: facility, soeShortName: 'Example', cfDesk: null },
    ]);
    const cell = (header: string) => rows[0]?.[headers.indexOf(header)];

    expect(cell('Guarantee Limit (PKR B)')).toBe(NOT_REPORTED);
    expect(cell('Accrued Markup (PKR B)')).toBe(NOT_REPORTED);
    expect(cell('In Arrears')).toBe(NOT_REPORTED);
    expect(cell('Desk')).toBe(NOT_REPORTED);
    expect(cell('Source Page')).toBe(3);
    expect(unreportedFields([facility])).toContain('Status');
  });

  it('starts a manual statement with no figures', () => {
    const draft = blankStatement('example-co', 2025, 'scan.pdf');
    const figures = Object.entries(draft).filter(([key]) => key.endsWith('_pkr_m'));

    expect(figures.length).toBeGreaterThan(20);
    expect(figures.every(([, value]) => value === null)).toBe(true);
    expect(draft.audit_opinion).toBeNull();
    expect(draft.source_doc_id).toBe('scan.pdf');
  });
});

describe('mission state', () => {
  const loaded: AnalystMissionRequest = {
    missionType: 'ecc_summary',
    soeId: 'a',
    customFinancial: blankStatement('a', 2025, 'x.pdf'),
    proposedGuarantee: { soeId: 'a', amountPkrB: 10 },
    boardAgendaItems: ['Annual_Budget'],
  };

  it.each([{ soeId: 'b' }, { missionType: 'board_brief' as const }])(
    'drops company-specific inputs on %o',
    (patch) => {
      const next = applyMissionPatch(loaded, patch);

      expect(next.customFinancial).toBeUndefined();
      expect(next.proposedGuarantee).toBeUndefined();
      expect(next.boardAgendaItems).toEqual([]);
    },
  );

  it('keeps them when the target is unchanged', () => {
    expect(applyMissionPatch(loaded, { queryKeywords: ['x'] }).customFinancial).toBeDefined();
  });
});

describe('KPI strip coverage', () => {
  const companies: readonly SoeMaster[] = ['a', 'b', 'c'].map((id) => unregisteredEntity(id));
  const profit = (soeId: string, year: number, value: number) => ({
    ...blankStatement(soeId, year, 'x.pdf'),
    net_profit_pkr_m: value,
  });
  const record = (soeId: string): GovernanceCompliance => ({
    soe_id: soeId,
    fiscal_year: 2025,
    board_size: null,
    independent_directors: null,
    ex_officio_directors: null,
    has_independent_majority: null,
    sci_published: null,
    business_plan_3yr_approved: null,
    pso_agreement_signed: null,
    internal_audit_sec19_20_compliant: true,
    ifrs_oct2026_compliant: true,
    cmu_governance_score: null,
    data_status: 'internal_overlay',
    source_doc_id: 'upload.xlsx',
  });
  const tiles = (dataset: Partial<MergedWorkbenchDataset>) =>
    new Map(
      buildKpiItems({
        dataset: { ...emptyDataset, ...dataset } as MergedWorkbenchDataset,
        soes: companies,
        label: 'All',
        year: 2025,
        frdlaYear: 2026,
      }).map((item) => [item.key, item]),
    );

  it('gives no governance percentage from partial coverage', () => {
    const gov = tiles({ governance_compliance: [record('a')] }).get('gov');

    expect(gov?.value).toBe('Incomplete');
    expect(gov?.record.tone).toBe('neutral');
    expect(gov?.record.missingEvidenceNote).toContain('2 of 3');
  });

  it('compares years only over entities reporting both', () => {
    const losses = tiles({
      financials_annual: [profit('a', 2024, -1000), profit('a', 2025, -2000), profit('b', 2025, -9000)],
    }).get('losses');

    expect(losses?.record.yoyVariancePct).toBeCloseTo(-100);
    expect(losses?.record.priorValueFormatted).toContain('same 1 entities');
  });
});
