import type {
  AnalystVerdict,
  CmuTriageTier,
  ComplianceGateStatus,
  DataStatus,
  FrdlaStatus,
  IfrsRegime,
  RecordProvenance,
} from '@cf-workbench/domain-rules';
import { DOCUMENT_TYPE_LABELS, formatSourceRef, isReported, type DocumentType, type MaybeNumber } from '@cf-workbench/domain-rules';

export const NOT_REPORTED = 'Not reported';
export { formatSourceRef };

export function formatPkrB(
  millions: MaybeNumber,
  options?: { accounting?: boolean; showSign?: boolean; decimals?: number },
): string {
  if (!isReported(millions)) return NOT_REPORTED;
  const decimals = options?.decimals ?? 1;
  const billions = millions / 1000;
  const absFormatted = Math.abs(billions).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (billions < 0) {
    return options?.accounting ? `(${absFormatted})` : `-${absFormatted}`;
  }
  const sign = options?.showSign && billions > 0 ? '+' : '';
  return `${sign}${absFormatted}`;
}

export function formatPkrBLabeled(
  millions: MaybeNumber,
  options?: { accounting?: boolean; showSign?: boolean; decimals?: number },
): string {
  if (!isReported(millions)) return NOT_REPORTED;
  const decimals = options?.decimals ?? 1;
  const billions = millions / 1000;
  const absFormatted = Math.abs(billions).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  if (billions < 0) {
    return options?.accounting ? `(PKR ${absFormatted}B)` : `-PKR ${absFormatted}B`;
  }
  const sign = options?.showSign && billions > 0 ? '+' : '';
  return `${sign}PKR ${absFormatted}B`;
}

export function formatPkrBDirect(billions: MaybeNumber, decimals = 1): string {
  if (!isReported(billions)) return NOT_REPORTED;
  const absFormatted = Math.abs(billions).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return billions < 0 ? `-PKR ${absFormatted}B` : `PKR ${absFormatted}B`;
}

export function formatPkrM(millions: MaybeNumber): string {
  if (!isReported(millions)) return NOT_REPORTED;
  return `PKR ${millions.toLocaleString('en-US', { maximumFractionDigits: 0 })}M`;
}

export function formatPct(val: MaybeNumber, decimals = 1): string {
  if (!isReported(val)) return NOT_REPORTED;
  return `${val.toFixed(decimals)}%`;
}

export function formatYoyPct(current: MaybeNumber, prior: MaybeNumber): number | null {
  if (!isReported(current) || !isReported(prior) || Math.abs(prior) < 1e-6) {
    return null;
  }
  // A percentage across a change of sign (support turning into inflow, profit into loss) misleads.
  if (current * prior < 0) return null;
  return ((current - prior) / Math.abs(prior)) * 100;
}

export function formatRatio(val: number | null | undefined, suffix = 'x', decimals = 2): string {
  if (!isReported(val)) return NOT_REPORTED;
  return `${val.toFixed(decimals)}${suffix}`;
}

/** The corpus leaves a date null when the source document does not establish it. */
export function formatEffectiveDate(date: string | null): string {
  return date ?? 'date not established';
}

export function formatIfrsRegimeLabel(regime: IfrsRegime | null): string {
  switch (regime) {
    case null:
      return NOT_REPORTED;
    case 'SECP_IFRS':
      return 'SECP IFRS';
    case 'SBP_BCO1962':
      return 'SBP BCO 1962';
    case 'AGP_Statutory':
      return 'Statutory SOE';
  }
}

export function getTriageBadgeClass(tier: CmuTriageTier | null): string {
  switch (tier) {
    case null:
      return 'border-line bg-page text-subtle';
    case 'Red':
      return 'border-breach/35 bg-breach-wash text-breach';
    case 'Amber':
      return 'border-seal/35 bg-seal-wash text-seal';
    case 'Green':
      return 'border-gain/30 bg-gain-wash text-gain';
  }
}

export function getProvenanceBadge(
  prov: RecordProvenance | DataStatus | 'public_statute' | 'internal_om' | DocumentType,
): {
  readonly label: string;
  readonly className: string;
} {
  if (prov === 'law' || prov === 'om' || prov === 'case_paper' || prov === 'internal_om' || prov === 'internal_overlay') {
    return {
      label:
        prov === 'internal_overlay'
          ? 'Internal Overlay'
          : prov === 'internal_om'
            ? 'Your upload'
            : DOCUMENT_TYPE_LABELS[prov],
      className: 'border-seal/40 bg-seal-wash text-seal',
    };
  }
  if (prov === 'verified_public') {
    return {
      label: 'Verified Public',
      className: 'border-gain/30 bg-gain-wash text-gain',
    };
  }
  if (prov === 'indicative_estimate') {
    return {
      label: 'Estimate',
      className: 'border-line bg-page text-muted',
    };
  }
  if (prov === 'public_statute') {
    return {
      label: 'Public Statute',
      className: 'border-line bg-page text-muted',
    };
  }
  return {
    label: 'Public',
    className: 'border-line bg-page text-muted',
  };
}

export function getVerdictStyle(verdict: AnalystVerdict): {
  readonly label: string;
  readonly className: string;
  readonly borderColor: string;
} {
  switch (verdict) {
    case 'NOT_DETERMINED':
      return {
        label: 'NOT DETERMINED',
        className: 'bg-page text-muted border-subtle/50',
        borderColor: 'var(--color-subtle)',
      };
    case 'SUPPORTED':
      return {
        label: 'SUPPORTED',
        className: 'bg-gain-wash text-gain border-gain/35',
        borderColor: 'var(--color-gain)',
      };
    case 'CONDITIONALLY_SUPPORTED':
      return {
        label: 'CONDITIONALLY SUPPORTED',
        className: 'bg-seal-wash text-seal border-seal/40',
        borderColor: 'var(--color-seal)',
      };
    case 'NOT_SUPPORTED':
      return {
        label: 'NOT SUPPORTED',
        className: 'bg-breach-wash text-breach border-breach/40',
        borderColor: 'var(--color-breach)',
      };
    case 'ESCALATE_SPECIAL_MAJORITY':
      return {
        label: 'ESCALATE: THREE-FOURTHS MAJORITY REQUIRED',
        className: 'bg-breach-wash text-breach border-breach/50',
        borderColor: 'var(--color-breach)',
      };
  }
}

export function getFrdlaStatusStyle(status: FrdlaStatus): {
  readonly barColor: string;
  readonly badgeClass: string;
} {
  switch (status) {
    case 'UNAVAILABLE':
      return {
        barColor: 'var(--color-faint)',
        badgeClass: 'border-subtle/40 bg-page text-muted',
      };
    case 'BREACH':
      return {
        barColor: 'var(--color-breach)',
        badgeClass: 'border-breach/40 bg-breach-wash text-breach',
      };
    case 'WARNING':
      return {
        barColor: 'var(--color-seal)',
        badgeClass: 'border-seal/40 bg-seal-wash text-seal',
      };
    case 'PASS':
      return {
        barColor: 'var(--color-gain)',
        badgeClass: 'border-gain/35 bg-gain-wash text-gain',
      };
  }
}

export function getGateStatusClass(status: ComplianceGateStatus): string {
  switch (status) {
    case 'NOT_APPLICABLE':
      return 'border-subtle/30 bg-surface text-subtle';
    case 'NOT_CHECKED':
      return 'border-dashed border-subtle/50 bg-page text-muted';
    case 'ESCALATE_SPECIAL_MAJORITY':
    case 'FAIL':
      return 'border-breach/35 bg-breach-wash text-breach';
    case 'WARNING':
      return 'border-seal/40 bg-seal-wash text-seal';
    case 'PASS':
      return 'border-gain/30 bg-gain-wash text-gain';
  }
}
