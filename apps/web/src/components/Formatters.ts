import type {
  AnalystVerdict,
  CmuTriageTier,
  ComplianceGateStatus,
  DataStatus,
  FrdlaStatus,
  IfrsRegime,
  RecordProvenance,
} from '@cf-workbench/domain-rules';

export function formatPkrB(
  millions: number,
  options?: { accounting?: boolean; showSign?: boolean; decimals?: number },
): string {
  if (!Number.isFinite(millions)) return 'N/A';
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
  millions: number,
  options?: { accounting?: boolean; showSign?: boolean; decimals?: number },
): string {
  if (!Number.isFinite(millions)) return 'N/A';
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

export function formatPkrBDirect(billions: number, decimals = 1): string {
  if (!Number.isFinite(billions)) return 'N/A';
  const absFormatted = Math.abs(billions).toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return billions < 0 ? `-PKR ${absFormatted}B` : `PKR ${absFormatted}B`;
}

export function formatPkrM(millions: number): string {
  if (!Number.isFinite(millions)) return 'N/A';
  return `PKR ${millions.toLocaleString('en-US', { maximumFractionDigits: 0 })}M`;
}

export function formatPct(val: number | null | undefined, decimals = 1): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val.toFixed(decimals)}%`;
}

export function formatYoyPct(current: number, prior: number | null | undefined): number | null {
  if (prior === null || prior === undefined || !Number.isFinite(prior) || Math.abs(prior) < 1e-6) {
    return null;
  }
  return ((current - prior) / Math.abs(prior)) * 100;
}

export function formatRatio(val: number | null | undefined, suffix = 'x', decimals = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return 'N/A';
  return `${val.toFixed(decimals)}${suffix}`;
}

export function formatIfrsRegimeLabel(regime: IfrsRegime): string {
  switch (regime) {
    case 'SECP_IFRS':
      return 'SECP IFRS';
    case 'SBP_BCO1962':
      return 'SBP BCO 1962';
    case 'AGP_Statutory':
      return 'AGP Statutory';
  }
}

export function getTriageBadgeClass(tier: CmuTriageTier): string {
  switch (tier) {
    case 'Red':
      return 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]';
    case 'Amber':
      return 'border-[#B45309]/35 bg-[#FFFBEB] text-[#B45309]';
    case 'Green':
      return 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]';
  }
}

export function getProvenanceBadge(
  prov: RecordProvenance | DataStatus | 'public_statute' | 'internal_om',
): {
  readonly label: string;
  readonly className: string;
} {
  if (prov === 'internal_overlay' || prov === 'internal_om') {
    return {
      label: prov === 'internal_om' ? 'Internal OM' : 'Internal Overlay',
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
    case 'ESCALATE_NOMINEE_VETO':
      return {
        label: 'ESCALATE: NOMINEE VETO REQUIRED',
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
    case 'ESCALATE_VETO':
    case 'FAIL':
      return 'border-[#B91C1C]/35 bg-[#FEF2F2] text-[#B91C1C]';
    case 'WARNING':
      return 'border-[#B45309]/40 bg-[#FFFBEB] text-[#B45309]';
    case 'PASS':
      return 'border-[#15803D]/30 bg-[#F0FDF4] text-[#15803D]';
  }
}
