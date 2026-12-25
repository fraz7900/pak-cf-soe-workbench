import {
  DebtGuaranteeRecordSchema,
  FinancialAnnualSchema,
  FiscalFlowSchema,
  GovernanceComplianceSchema,
  MacroFrdlaParamsSchema,
  ProvenanceManifestSchema,
  SoeMasterSchema,
  StatutoryClauseSchema,
  type ProvenanceManifest,
  type WorkbenchDataset,
} from '@cf-workbench/domain-rules';
import { requestData } from './publicData';

export interface PublicBaselineBundle {
  readonly dataset: WorkbenchDataset;
  readonly provenance: ProvenanceManifest;
}

interface SafeParser<T> {
  safeParse(input: unknown):
    | { readonly success: true; readonly data: T }
    | {
        readonly success: false;
        readonly error: {
          readonly issues: readonly {
            readonly path: readonly (string | number)[];
            readonly message: string;
          }[];
          readonly message: string;
        };
      };
}

async function fetchAndParseJson<T>(
  baseUrl: string,
  filename: string,
  schema: SafeParser<T>,
): Promise<T> {
  const normalizedBase = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const url = `${normalizedBase}data/${filename}`;

  const response = await requestData(url, { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Failed to load public baseline file "${filename}" (HTTP ${response.status}).`);
  }

  let raw: unknown;
  try {
    raw = await response.json();
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err);
    throw new Error(`Invalid JSON in public baseline file "${filename}": ${detail}`);
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0];
    const path = firstIssue ? firstIssue.path.join('.') : 'root';
    const message = firstIssue ? firstIssue.message : parsed.error.message;
    throw new Error(
      `Schema validation failed for "${filename}" at "${path}": ${message}`,
    );
  }

  return parsed.data;
}

export async function loadPublicBaseline(
  baseUrl: string = import.meta.env.BASE_URL || '/',
): Promise<PublicBaselineBundle> {
  const [
    soes_master,
    financials_annual,
    fiscal_flows,
    debt_and_guarantees,
    governance_compliance,
    macro_frdla_params,
    statutory_corpus,
    provenance,
  ] = await Promise.all([
    fetchAndParseJson(baseUrl, 'soes_master.json', SoeMasterSchema.array()),
    fetchAndParseJson(baseUrl, 'financials_annual.json', FinancialAnnualSchema.array()),
    fetchAndParseJson(baseUrl, 'fiscal_flows.json', FiscalFlowSchema.array()),
    fetchAndParseJson(baseUrl, 'debt_and_guarantees.json', DebtGuaranteeRecordSchema.array()),
    fetchAndParseJson(baseUrl, 'governance_compliance.json', GovernanceComplianceSchema.array()),
    fetchAndParseJson(baseUrl, 'macro_frdla_params.json', MacroFrdlaParamsSchema.array()),
    fetchAndParseJson(baseUrl, 'statutory_corpus.json', StatutoryClauseSchema.array()),
    fetchAndParseJson(baseUrl, 'provenance.json', ProvenanceManifestSchema),
  ]);

  return {
    dataset: {
      soes_master,
      financials_annual,
      fiscal_flows,
      debt_and_guarantees,
      governance_compliance,
      macro_frdla_params,
      statutory_corpus,
    },
    provenance,
  };
}
