import type {
  CfDesk,
  DebtGuaranteeRecord,
  FinancialAnnual,
  FiscalFlow,
  GovernanceCompliance,
  InternalCircular,
  MacroFrdlaParams,
  SensitivityLevel,
  SoeMaster,
  StatutoryClause,
} from './schema.js';

export type RecordProvenance = 'public' | 'internal_overlay';

export interface CustomComplianceRule {
  readonly rule_id: string;
  readonly title: string;
  readonly description: string;
  readonly severity: 'pass' | 'warning' | 'fail';
  readonly applicable_desks: readonly CfDesk[];
  readonly applicable_soes: readonly string[];
  readonly action_types?: readonly string[];
  readonly keywords?: readonly string[];
  readonly om_reference?: string;
  readonly sensitivity: SensitivityLevel;
}

export interface WorkbenchDataset {
  readonly soes_master: readonly SoeMaster[];
  readonly financials_annual: readonly FinancialAnnual[];
  readonly fiscal_flows: readonly FiscalFlow[];
  readonly debt_and_guarantees: readonly DebtGuaranteeRecord[];
  readonly governance_compliance: readonly GovernanceCompliance[];
  readonly macro_frdla_params: readonly MacroFrdlaParams[];
  readonly statutory_corpus: readonly StatutoryClause[];
}

export interface PrivateVaultOverlay {
  readonly soes_master?: readonly SoeMaster[];
  readonly financials_annual?: readonly FinancialAnnual[];
  readonly fiscal_flows?: readonly FiscalFlow[];
  readonly debt_and_guarantees?: readonly DebtGuaranteeRecord[];
  readonly governance_compliance?: readonly GovernanceCompliance[];
  readonly internal_circulars?: readonly InternalCircular[];
  readonly custom_rules?: readonly CustomComplianceRule[];
}

export interface MergedWorkbenchDataset extends WorkbenchDataset {
  readonly internal_circulars: readonly InternalCircular[];
  readonly custom_rules: readonly CustomComplianceRule[];
}

export interface ProvenanceMap {
  readonly soes_master: Readonly<Record<string, RecordProvenance>>;
  readonly financials_annual: Readonly<Record<string, RecordProvenance>>;
  readonly fiscal_flows: Readonly<Record<string, RecordProvenance>>;
  readonly debt_and_guarantees: Readonly<Record<string, RecordProvenance>>;
  readonly governance_compliance: Readonly<Record<string, RecordProvenance>>;
  readonly internal_circulars: Readonly<Record<string, 'internal_overlay'>>;
  readonly custom_rules: Readonly<Record<string, 'internal_overlay'>>;
}

export interface OverlayCounts {
  readonly soes_master: number;
  readonly financials_annual: number;
  readonly fiscal_flows: number;
  readonly debt_and_guarantees: number;
  readonly governance_compliance: number;
  readonly internal_circulars: number;
  readonly custom_rules: number;
}

export interface MergeResult {
  readonly dataset: MergedWorkbenchDataset;
  readonly provenance: ProvenanceMap;
  readonly overlayCounts: OverlayCounts;
}

export function financialKey(record: Pick<FinancialAnnual, 'soe_id' | 'fiscal_year' | 'period_type'>): string {
  return `${record.soe_id}::${record.fiscal_year}::${record.period_type}`;
}

export function fiscalFlowKey(record: Pick<FiscalFlow, 'soe_id' | 'fiscal_year' | 'period_type'>): string {
  return `${record.soe_id}::${record.fiscal_year}::${record.period_type}`;
}

export function governanceKey(record: Pick<GovernanceCompliance, 'soe_id' | 'fiscal_year'>): string {
  return `${record.soe_id}::${record.fiscal_year}`;
}

function mergeByKey<T extends object>(
  base: readonly T[],
  overlay: readonly T[] | undefined,
  getKey: (item: T) => string,
): { merged: readonly T[]; provenance: Record<string, RecordProvenance>; overlayCount: number } {
  const map = new Map<string, T>();
  const prov: Record<string, RecordProvenance> = {};

  for (const item of base) {
    const key = getKey(item);
    map.set(key, { ...item });
    prov[key] = 'public';
  }

  let overlayCount = 0;
  if (overlay) {
    for (const item of overlay) {
      const key = getKey(item);
      map.set(key, { ...item });
      prov[key] = 'internal_overlay';
      overlayCount += 1;
    }
  }

  return {
    merged: Array.from(map.values()),
    provenance: prov,
    overlayCount,
  };
}

/**
 * Non-destructively merges a public baseline dataset with a private local vault overlay.
 * Never mutates inputs; every merged record is shallow-cloned and tracked in `provenance`.
 */
export function mergeWorkbenchData(
  base: WorkbenchDataset,
  overlay?: PrivateVaultOverlay,
): MergeResult {
  const soes = mergeByKey(base.soes_master, overlay?.soes_master, (r) => r.soe_id);
  const financials = mergeByKey(base.financials_annual, overlay?.financials_annual, financialKey);
  const fiscal = mergeByKey(base.fiscal_flows, overlay?.fiscal_flows, fiscalFlowKey);
  const debt = mergeByKey(base.debt_and_guarantees, overlay?.debt_and_guarantees, (r) => r.facility_id);
  const governance = mergeByKey(base.governance_compliance, overlay?.governance_compliance, governanceKey);

  const circulars: readonly InternalCircular[] = (overlay?.internal_circulars ?? []).map((c) => ({
    ...c,
    applicable_desks: [...c.applicable_desks],
    applicable_soes: [...c.applicable_soes],
  }));
  const circularProv: Record<string, 'internal_overlay'> = {};
  for (const c of circulars) {
    circularProv[c.circular_id] = 'internal_overlay';
  }

  const customRules: readonly CustomComplianceRule[] = (overlay?.custom_rules ?? []).map((r) => ({
    ...r,
    applicable_desks: [...r.applicable_desks],
    applicable_soes: [...r.applicable_soes],
    ...(r.action_types ? { action_types: [...r.action_types] } : {}),
    ...(r.keywords ? { keywords: [...r.keywords] } : {}),
  }));
  const ruleProv: Record<string, 'internal_overlay'> = {};
  for (const r of customRules) {
    ruleProv[r.rule_id] = 'internal_overlay';
  }

  return {
    dataset: {
      soes_master: soes.merged,
      financials_annual: financials.merged,
      fiscal_flows: fiscal.merged,
      debt_and_guarantees: debt.merged,
      governance_compliance: governance.merged,
      macro_frdla_params: base.macro_frdla_params.map((m) => ({ ...m })),
      statutory_corpus: base.statutory_corpus.map((s) => ({
        ...s,
        trigger_tags: [...s.trigger_tags],
      })),
      internal_circulars: circulars,
      custom_rules: customRules,
    },
    provenance: {
      soes_master: soes.provenance,
      financials_annual: financials.provenance,
      fiscal_flows: fiscal.provenance,
      debt_and_guarantees: debt.provenance,
      governance_compliance: governance.provenance,
      internal_circulars: circularProv,
      custom_rules: ruleProv,
    },
    overlayCounts: {
      soes_master: soes.overlayCount,
      financials_annual: financials.overlayCount,
      fiscal_flows: fiscal.overlayCount,
      debt_and_guarantees: debt.overlayCount,
      governance_compliance: governance.overlayCount,
      internal_circulars: circulars.length,
      custom_rules: customRules.length,
    },
  };
}
