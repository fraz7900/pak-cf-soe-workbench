import Dexie, { type Table } from 'dexie';
import {
  financialKey,
  fiscalFlowKey,
  governanceKey,
  type CustomComplianceRule,
  type DebtGuaranteeRecord,
  type FinancialAnnual,
  type FiscalFlow,
  type GovernanceCompliance,
  type InternalCircular,
  type PrivateVaultOverlay,
  type SoeMaster,
} from '@cf-workbench/domain-rules';

export const VAULT_DB_NAME = 'CfWorkbenchPrivateVault';

export type OverlayTableName =
  | 'soes_master'
  | 'financials_annual'
  | 'fiscal_flows'
  | 'debt_and_guarantees'
  | 'governance_compliance';

export interface OverlayRowMap {
  readonly soes_master: SoeMaster;
  readonly financials_annual: FinancialAnnual;
  readonly fiscal_flows: FiscalFlow;
  readonly debt_and_guarantees: DebtGuaranteeRecord;
  readonly governance_compliance: GovernanceCompliance;
}

type KeyedFinancial = FinancialAnnual & { readonly key: string };
type KeyedFiscalFlow = FiscalFlow & { readonly key: string };
type KeyedGovernance = GovernanceCompliance & { readonly key: string };

export class CfWorkbenchPrivateVaultDb extends Dexie {
  internal_circulars!: Table<InternalCircular, string>;
  custom_rules!: Table<CustomComplianceRule, string>;
  soes_overlay!: Table<SoeMaster, string>;
  financials_overlay!: Table<KeyedFinancial, string>;
  fiscal_flows_overlay!: Table<KeyedFiscalFlow, string>;
  debt_guarantees_overlay!: Table<DebtGuaranteeRecord, string>;
  governance_overlay!: Table<KeyedGovernance, string>;

  constructor(name: string = VAULT_DB_NAME) {
    super(name);
    this.version(1).stores({
      internal_circulars: '&circular_id, om_reference, issue_date, sensitivity',
      custom_rules: '&rule_id, severity, sensitivity',
      soes_overlay: '&soe_id',
      financials_overlay: '&key, soe_id, fiscal_year',
      fiscal_flows_overlay: '&key, soe_id, fiscal_year',
      debt_guarantees_overlay: '&facility_id, soe_id',
      governance_overlay: '&key, soe_id, fiscal_year',
    });
  }
}

let dbInstance: CfWorkbenchPrivateVaultDb | null = null;

export function getVaultDb(): CfWorkbenchPrivateVaultDb {
  if (!dbInstance) {
    dbInstance = new CfWorkbenchPrivateVaultDb();
  }
  return dbInstance;
}

function stripKey<T extends { readonly key: string }>(row: T): Omit<T, 'key'> {
  const { key: _omit, ...rest } = row;
  return rest;
}

function cloneCircular(circular: InternalCircular): InternalCircular {
  return {
    ...circular,
    applicable_desks: [...circular.applicable_desks],
    applicable_soes: [...circular.applicable_soes],
  };
}

function cloneRule(rule: CustomComplianceRule): CustomComplianceRule {
  return {
    ...rule,
    applicable_desks: [...rule.applicable_desks],
    applicable_soes: [...rule.applicable_soes],
    ...(rule.action_types ? { action_types: [...rule.action_types] } : {}),
    ...(rule.keywords ? { keywords: [...rule.keywords] } : {}),
  };
}

/**
 * Loads the complete private vault overlay from IndexedDB.
 */
export async function loadVaultOverlay(): Promise<PrivateVaultOverlay> {
  const db = getVaultDb();
  const [circulars, rules, soes, financials, fiscalFlows, debt, governance] = await Promise.all([
    db.internal_circulars.toArray(),
    db.custom_rules.toArray(),
    db.soes_overlay.toArray(),
    db.financials_overlay.toArray(),
    db.fiscal_flows_overlay.toArray(),
    db.debt_guarantees_overlay.toArray(),
    db.governance_overlay.toArray(),
  ]);

  return {
    internal_circulars: circulars.map(cloneCircular),
    custom_rules: rules.map(cloneRule),
    soes_master: soes.map((r) => ({ ...r })),
    financials_annual: financials.map((r) => stripKey(r)),
    fiscal_flows: fiscalFlows.map((r) => stripKey(r)),
    debt_and_guarantees: debt.map((r) => ({ ...r })),
    governance_compliance: governance.map((r) => stripKey(r)),
  };
}

export async function saveInternalCircular(circular: InternalCircular): Promise<void> {
  await getVaultDb().internal_circulars.put(cloneCircular(circular));
}

export async function deleteInternalCircular(circularId: string): Promise<void> {
  await getVaultDb().internal_circulars.delete(circularId);
}

export async function saveCustomRule(rule: CustomComplianceRule): Promise<void> {
  await getVaultDb().custom_rules.put(cloneRule(rule));
}

export async function deleteCustomRule(ruleId: string): Promise<void> {
  await getVaultDb().custom_rules.delete(ruleId);
}

export async function upsertOverlayRecords<T extends OverlayTableName>(
  table: T,
  rows: readonly OverlayRowMap[T][],
): Promise<void> {
  if (rows.length === 0) return;
  const db = getVaultDb();

  switch (table) {
    case 'soes_master': {
      const typed = rows as readonly SoeMaster[];
      await db.soes_overlay.bulkPut(typed.map((r) => ({ ...r })));
      break;
    }
    case 'financials_annual': {
      const typed = rows as readonly FinancialAnnual[];
      await db.financials_overlay.bulkPut(typed.map((r) => ({ ...r, key: financialKey(r) })));
      break;
    }
    case 'fiscal_flows': {
      const typed = rows as readonly FiscalFlow[];
      await db.fiscal_flows_overlay.bulkPut(typed.map((r) => ({ ...r, key: fiscalFlowKey(r) })));
      break;
    }
    case 'debt_and_guarantees': {
      const typed = rows as readonly DebtGuaranteeRecord[];
      await db.debt_guarantees_overlay.bulkPut(typed.map((r) => ({ ...r })));
      break;
    }
    case 'governance_compliance': {
      const typed = rows as readonly GovernanceCompliance[];
      await db.governance_overlay.bulkPut(typed.map((r) => ({ ...r, key: governanceKey(r) })));
      break;
    }
  }
}

export async function clearOverlayTable(table: OverlayTableName): Promise<void> {
  const db = getVaultDb();
  switch (table) {
    case 'soes_master':
      await db.soes_overlay.clear();
      break;
    case 'financials_annual':
      await db.financials_overlay.clear();
      break;
    case 'fiscal_flows':
      await db.fiscal_flows_overlay.clear();
      break;
    case 'debt_and_guarantees':
      await db.debt_guarantees_overlay.clear();
      break;
    case 'governance_compliance':
      await db.governance_overlay.clear();
      break;
  }
}

export async function clearEntireVault(): Promise<void> {
  const db = getVaultDb();
  await db.transaction(
    'rw',
    [
      db.internal_circulars,
      db.custom_rules,
      db.soes_overlay,
      db.financials_overlay,
      db.fiscal_flows_overlay,
      db.debt_guarantees_overlay,
      db.governance_overlay,
    ],
    async () => {
      await Promise.all([
        db.internal_circulars.clear(),
        db.custom_rules.clear(),
        db.soes_overlay.clear(),
        db.financials_overlay.clear(),
        db.fiscal_flows_overlay.clear(),
        db.debt_guarantees_overlay.clear(),
        db.governance_overlay.clear(),
      ]);
    },
  );
}

/**
 * Atomically replaces every table in the private vault with the contents of `overlay`.
 */
export async function replaceEntireVault(overlay: PrivateVaultOverlay): Promise<void> {
  const db = getVaultDb();
  await db.transaction(
    'rw',
    [
      db.internal_circulars,
      db.custom_rules,
      db.soes_overlay,
      db.financials_overlay,
      db.fiscal_flows_overlay,
      db.debt_guarantees_overlay,
      db.governance_overlay,
    ],
    async () => {
      await Promise.all([
        db.internal_circulars.clear(),
        db.custom_rules.clear(),
        db.soes_overlay.clear(),
        db.financials_overlay.clear(),
        db.fiscal_flows_overlay.clear(),
        db.debt_guarantees_overlay.clear(),
        db.governance_overlay.clear(),
      ]);

      const tasks: Promise<unknown>[] = [];
      if (overlay.internal_circulars?.length) {
        tasks.push(db.internal_circulars.bulkPut(overlay.internal_circulars.map(cloneCircular)));
      }
      if (overlay.custom_rules?.length) {
        tasks.push(db.custom_rules.bulkPut(overlay.custom_rules.map(cloneRule)));
      }
      if (overlay.soes_master?.length) {
        tasks.push(db.soes_overlay.bulkPut(overlay.soes_master.map((r) => ({ ...r }))));
      }
      if (overlay.financials_annual?.length) {
        tasks.push(
          db.financials_overlay.bulkPut(
            overlay.financials_annual.map((r) => ({ ...r, key: financialKey(r) })),
          ),
        );
      }
      if (overlay.fiscal_flows?.length) {
        tasks.push(
          db.fiscal_flows_overlay.bulkPut(
            overlay.fiscal_flows.map((r) => ({ ...r, key: fiscalFlowKey(r) })),
          ),
        );
      }
      if (overlay.debt_and_guarantees?.length) {
        tasks.push(
          db.debt_guarantees_overlay.bulkPut(overlay.debt_and_guarantees.map((r) => ({ ...r }))),
        );
      }
      if (overlay.governance_compliance?.length) {
        tasks.push(
          db.governance_overlay.bulkPut(
            overlay.governance_compliance.map((r) => ({ ...r, key: governanceKey(r) })),
          ),
        );
      }
      await Promise.all(tasks);
    },
  );
}
