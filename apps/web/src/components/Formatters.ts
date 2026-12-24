import type {
  AnalystVerdict,
  CmuTriageTier,
  ComplianceGateStatus,
  FrdlaStatus,
  IfrsRegime,
  RecordProvenance,
} from '@cf-workbench/domain-rules';

export function formatPkrB(millions: number, options?: { accounting?: boolean; showSign?: boolean }): string {
  if (!Number.isFinite(millions)) return 'N/A';
  const billions = millions / 1000;
  const absFormatted = Math.abs(billions).toLocaleString('en-US', {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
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
      return 'border-[#9E2A2B]/35 bg-[#9E2A2B]/10 text-[#9E2A2B]';
    case 'Amber':
      return 'border-[#A6721E]/35 bg-[#A6721E]/10 text-[#A6721E]';
    case 'Green':
      return 'border-[#0A4D38]/30 bg-[#0A4D38]/8 text-[#0A4D38]';
  }
}

export function getProvenanceBadge(prov: RecordProvenance | 'public_statute' | 'internal_om'): {
  readonly label: string;
  readonly className: string;
} {
  if (prov === 'internal_overlay' || prov === 'internal_om') {
    return {
      label: prov === 'internal_om' ? 'Internal OM' : 'Internal Overlay',
      className: 'border-[#A6721E]/45 bg-[#A6721E]/12 text-[#855A13]',
    };
  }
  if (prov === 'public_statute') {
    return {
      label: 'Public Statute',
      className: 'border-[#D7DFDC] bg-[#F6F7F5] text-[#52646B]',
    };
  }
  return {
    label: 'Public',
    className: 'border-[#D7DFDC] bg-[#F6F7F5] text-[#52646B]',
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
        className: 'bg-[#0A4D38]/10 text-[#0A4D38] border-[#0A4D38]/40',
        borderColor: '#0A4D38',
      };
    case 'CONDITIONALLY_SUPPORTED':
      return {
        label: 'CONDITIONALLY SUPPORTED',
        className: 'bg-[#A6721E]/12 text-[#855A13] border-[#A6721E]/45',
        borderColor: '#A6721E',
      };
    case 'NOT_SUPPORTED':
      return {
        label: 'NOT SUPPORTED',
        className: 'bg-[#9E2A2B]/10 text-[#9E2A2B] border-[#9E2A2B]/45',
        borderColor: '#9E2A2B',
      };
    case 'ESCALATE_NOMINEE_VETO':
      return {
        label: 'ESCALATE: NOMINEE VETO REQUIRED',
        className: 'bg-[#9E2A2B]/12 text-[#9E2A2B] border-[#9E2A2B]/60',
        borderColor: '#9E2A2B',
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
        barColor: '#9E2A2B',
        badgeClass: 'border-[#9E2A2B]/40 bg-[#9E2A2B]/10 text-[#9E2A2B]',
      };
    case 'WARNING':
      return {
        barColor: '#A6721E',
        badgeClass: 'border-[#A6721E]/45 bg-[#A6721E]/12 text-[#855A13]',
      };
    case 'PASS':
      return {
        barColor: '#0A4D38',
        badgeClass: 'border-[#0A4D38]/35 bg-[#0A4D38]/10 text-[#0A4D38]',
      };
  }
}

export function getGateStatusClass(status: ComplianceGateStatus): string {
  switch (status) {
    case 'ESCALATE_VETO':
    case 'FAIL':
      return 'border-[#9E2A2B]/40 bg-[#9E2A2B]/10 text-[#9E2A2B]';
    case 'WARNING':
      return 'border-[#A6721E]/45 bg-[#A6721E]/12 text-[#855A13]';
    case 'PASS':
      return 'border-[#0A4D38]/35 bg-[#0A4D38]/10 text-[#0A4D38]';
  }
}
