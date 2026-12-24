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
      return 'border-[#E2E8F0] bg-[#F8FAFC] text-[#64748B]';
    case 'Red':
      return 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]';
    case 'Amber':
      return 'border-[#B45309]/35 bg-[#FFFBEB] text-[#B45309]';
    case 'Green':
      return 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]';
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
      className: 'border-[#B45309]/40 bg-[#FFFBEB] text-[#B45309]',
    };
  }
  if (prov === 'verified_public') {
    return {
      label: 'Verified Public',
      className: 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]',
    };
  }
  if (prov === 'indicative_estimate') {
    return {
      label: 'Estimate',
      className: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
    };
  }
  if (prov === 'public_statute') {
    return {
      label: 'Public Statute',
      className: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
    };
  }
  return {
    label: 'Public',
    className: 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569]',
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
        className: 'bg-[#F8FAFC] text-[#475569] border-[#64748B]/50',
        borderColor: '#64748B',
      };
    case 'SUPPORTED':
      return {
        label: 'SUPPORTED',
        className: 'bg-[#F0FDF4] text-[#15803D] border-[#15803D]/35',
        borderColor: '#15803D',
      };
    case 'CONDITIONALLY_SUPPORTED':
      return {
        label: 'CONDITIONALLY SUPPORTED',
        className: 'bg-[#FFFBEB] text-[#B45309] border-[#B45309]/40',
        borderColor: '#B45309',
      };
    case 'NOT_SUPPORTED':
      return {
        label: 'NOT SUPPORTED',
        className: 'bg-[#FEF2F2] text-[#B91C1C] border-[#B91C1C]/40',
        borderColor: '#B91C1C',
      };
    case 'ESCALATE_SPECIAL_MAJORITY':
      return {
        label: 'ESCALATE: THREE-FOURTHS MAJORITY REQUIRED',
        className: 'bg-[#FEF2F2] text-[#B91C1C] border-[#B91C1C]/50',
        borderColor: '#B91C1C',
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
        barColor: '#94A3B8',
        badgeClass: 'border-[#64748B]/40 bg-[#F8FAFC] text-[#475569]',
      };
    case 'BREACH':
      return {
        barColor: '#B91C1C',
        badgeClass: 'border-[#B91C1C]/40 bg-[#FEF2F2] text-[#B91C1C]',
      };
    case 'WARNING':
      return {
        barColor: '#B45309',
        badgeClass: 'border-[#B45309]/40 bg-[#FFFBEB] text-[#B45309]',
      };
    case 'PASS':
      return {
        barColor: '#15803D',
        badgeClass: 'border-[#15803D]/35 bg-[#F0FDF4] text-[#15803D]',
      };
  }
}

export function getGateStatusClass(status: ComplianceGateStatus): string {
  switch (status) {
    case 'NOT_APPLICABLE':
      return 'border-[#64748B]/30 bg-[#FFFFFF] text-[#64748B]';
    case 'NOT_CHECKED':
      return 'border-dashed border-[#64748B]/50 bg-[#F8FAFC] text-[#475569]';
    case 'ESCALATE_SPECIAL_MAJORITY':
    case 'FAIL':
      return 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]';
    case 'WARNING':
      return 'border-[#B45309]/40 bg-[#FFFBEB] text-[#B45309]';
    case 'PASS':
      return 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]';
  }
}
