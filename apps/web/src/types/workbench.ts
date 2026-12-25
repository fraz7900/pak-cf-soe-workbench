import type { CfDesk, DataStatus, DocumentType, RecordProvenance } from '@cf-workbench/domain-rules';

export type NavRouteId =
  | 'home'
  | 'case_note'
  | 'wing_overview'
  | 'cf_1'
  | 'cf_2'
  | 'cf_3'
  | 'cf_4'
  | 'frdla_ledger'
  | 'rulebook'
  | 'statement_audit'
  | 'private_vault';

export type InspectorTab = 'provenance' | 'drafter';

export type SemanticTone = 'positive' | 'warning' | 'critical' | 'neutral';

export interface InspectionComponentLine {
  readonly label: string;
  readonly valueFormatted: string;
  readonly sourceDocId: string;
  /** Absent when no figure is reported: there is nothing to have verified. */
  readonly dataStatus?: DataStatus | RecordProvenance;
  readonly note?: string;
}

export type WaterfallBucketKey =
  | 'subsidies'
  | 'grants'
  | 'equity'
  | 'govt_loans'
  | 'inflows'
  | 'net_support';

export interface InspectionRecord {
  readonly id: string;
  readonly category: 'KPI' | 'SOE Metric' | 'Facility' | 'Statutory Clause' | 'Uploaded Document';
  readonly title: string;
  readonly subtitle?: string;
  readonly valueFormatted: string;
  readonly sourceDocId: string;
  readonly dataStatus?: DataStatus | RecordProvenance | 'public_statute' | 'internal_om' | DocumentType;
  readonly yoyVariancePct?: number | null;
  readonly priorValueFormatted?: string | null;
  readonly formulaOrNote: string;
  readonly statutoryTriggers?: readonly string[];
  readonly formattedCitation: string;
  readonly tone?: SemanticTone;
  readonly components?: readonly InspectionComponentLine[];
  readonly missingEvidenceNote?: string | null;
}

export function navRouteToDesk(route: NavRouteId): CfDesk | 'ALL' {
  switch (route) {
    case 'cf_1':
      return 'CF-I';
    case 'cf_2':
      return 'CF-II';
    case 'cf_3':
      return 'CF-III';
    case 'cf_4':
      return 'CF-IV';
    default:
      return 'ALL';
  }
}

export function deskToNavRoute(desk: CfDesk | 'ALL'): NavRouteId {
  switch (desk) {
    case 'CF-I':
      return 'cf_1';
    case 'CF-II':
      return 'cf_2';
    case 'CF-III':
      return 'cf_3';
    case 'CF-IV':
      return 'cf_4';
    default:
      return 'wing_overview';
  }
}
