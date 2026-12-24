/** Gates under FRDLA 2005, PFM Act 2019 and the Sovereign Wealth Fund Act 2023. */
import type { FrdlaHeadroomResult } from './frdla.js';
import {
  statutoryGate,
  type ComplianceActionType,
  type ComplianceGateCheck,
  type ComplianceGateStatus,
} from './gates.js';

const FRDLA_GATE_BASE = {
  gateId: 'FRDLA-2005-S3',
  statute: 'FRDLA 2005 (as amended)',
  sectionRef: 'Section 3(3)(d) (2% flow / 10% risk-weighted stock)',
  title: 'FRDLA Sovereign Guarantee Limits',
  clauseIds: ['FRDLA-S3-FLOW-2PCT', 'FRDLA-S3-STOCK-10PCT', 'FRDLA-S2-GUARANTEE'],
} as const;

const RENEWAL_NOTE = 'Renewal of an existing guarantee counts as issuing a new guarantee.';

function frdlaFinding(frdla: FrdlaHeadroomResult): string {
  const provisional =
    frdla.stock.status === 'BREACH' && frdla.flow.status !== 'BREACH' && frdla.stockBasis === 'nominal'
      ? ' This outcome is provisional: the Act measures the stock at risk-weighted value and the figure used is nominal.'
      : '';
  const tail = `${RENEWAL_NOTE} Tested on FY${frdla.fiscalYear} figures; the annual limit applies to each financial year, so this does not show compliance for a later one.${provisional}`;
  if (frdla.status === 'PASS') {
    return `Within the statutory limits: flow ${frdla.flow.postProposalPctOfGdp?.toFixed(2)}% (limit ${frdla.flow.capPctOfGdp.toFixed(1)}%), stock ${frdla.stock.postProposalPctOfGdp?.toFixed(2)}% (limit ${frdla.stock.capPctOfGdp.toFixed(1)}%). ${frdla.warnings.join(' ')} ${tail}`;
  }
  return `${frdla.warnings.join(' ')} ${tail}`;
}

const FRDLA_ACTIONS: Readonly<Record<FrdlaHeadroomResult['status'], string | null>> = {
  BREACH:
    'Do not clear the guarantee as proposed: it would exceed a FRDLA s.3(3)(d) limit. Section 3(4) allows only a temporary departure, for unforeseen demands determined by the National Assembly, with the Minister stating the reasons, the measures to return and the time expected.',
  WARNING:
    'Consider confirming the remaining headroom with the Debt Management Office. This step and the 85% warning threshold are this tool’s practice, not law.',
  UNAVAILABLE: 'Obtain the missing GDP, guarantee flow or stock figure from the Debt Management Office.',
  PASS: null,
};

/** Without an amount there is nothing to clear: show the baseline and do not pass. */
function baselineOnlyGate(frdla: FrdlaHeadroomResult): ComplianceGateCheck {
  const figure = (name: string, m: FrdlaHeadroomResult['flow']) =>
    m.baselinePctOfGdp === null
      ? `${name} unavailable (${m.unavailableReason})`
      : `${name} ${m.baselinePctOfGdp.toFixed(2)}% of GDP (limit ${m.capPctOfGdp.toFixed(1)}%)`;
  // The finding already says baseline only, so that warning is not repeated.
  const otherWarnings = frdla.warnings.filter((w) => !w.startsWith('Baseline only'));
  return statutoryGate({
    ...FRDLA_GATE_BASE,
    status: 'NOT_CHECKED',
    finding: `Could not be checked: no proposed guarantee amount was supplied. Baseline only: ${figure('flow', frdla.flow)}, ${figure('stock', frdla.stock)}. ${otherWarnings.join(' ')} FY${frdla.fiscalYear} figures.`,
    requiredAction: 'Enter the proposed guarantee amount and test it against the FRDLA limits.',
    missingInputs: ['proposed guarantee amount'],
  });
}

/** Pakistan's fiscal year runs July to June and is named for the year it ends. */
export function fiscalYearOf(date: Date): number {
  return date.getMonth() >= 6 ? date.getFullYear() + 1 : date.getFullYear();
}

/**
 * How a FRDLA status may be stated today. The limits apply year by year, so figures for a
 * past year can show a breach but cannot show that a guarantee is within the limits.
 */
export function frdlaReading(
  status: FrdlaHeadroomResult['status'],
  fiscalYear: number,
  asOf: Date = new Date(),
): { readonly label: string; readonly tone: FrdlaHeadroomResult['status'] } {
  if (fiscalYear >= fiscalYearOf(asOf) || status === 'UNAVAILABLE') return { label: status, tone: status };
  if (status === 'BREACH') return { label: `BREACH ON FY${fiscalYear} FIGURES`, tone: 'BREACH' };
  if (status === 'WARNING') return { label: `WARNING ON FY${fiscalYear} FIGURES`, tone: 'WARNING' };
  return { label: `NOT CHECKED (FY${fiscalYear} FIGURES)`, tone: 'UNAVAILABLE' };
}

export function evaluateFrdlaGate(
  frdla: FrdlaHeadroomResult | null,
  asOf: Date = new Date(),
): ComplianceGateCheck {
  if (!frdla) {
    return statutoryGate({
      ...FRDLA_GATE_BASE,
      status: 'NOT_CHECKED',
      finding: 'Could not be checked: no macro / FRDLA parameters are available.',
      requiredAction: FRDLA_ACTIONS.UNAVAILABLE,
      missingInputs: ['macro / FRDLA parameters'],
    });
  }
  if (!frdla.hasProposal) return baselineOnlyGate(frdla);
  const current = fiscalYearOf(asOf);
  const outdated = frdla.fiscalYear < current;
  const tested: ComplianceGateStatus =
    frdla.status === 'BREACH' ? 'FAIL' : frdla.status === 'UNAVAILABLE' ? 'NOT_CHECKED' : frdla.status;
  const status: ComplianceGateStatus = outdated && tested !== 'FAIL' ? 'NOT_CHECKED' : tested;
  const gate = statutoryGate({
    ...FRDLA_GATE_BASE,
    clauseIds: [...FRDLA_GATE_BASE.clauseIds, ...(status === 'FAIL' ? ['FRDLA-S3-4-DEPARTURE'] : [])],
    status,
    finding: frdlaFinding(frdla),
    requiredAction: FRDLA_ACTIONS[frdla.status],
    missingInputs: [frdla.flow.unavailableReason, frdla.stock.unavailableReason].filter(
      (r): r is string => r !== null,
    ),
  });
  if (!outdated) return gate;
  const retest = `Obtain FY${current} new guarantees and outstanding stock from the Debt Management Office and test again.`;
  const lead = tested === 'FAIL' ? '' : `Not confirmed for FY${current}. On FY${frdla.fiscalYear} figures only: `;
  return {
    ...gate,
    finding: `${lead}${gate.finding} A guarantee issued now falls in FY${current}, for which no figures are on record${tested === 'FAIL' ? ', so this outcome is provisional' : ', so compliance cannot be confirmed'}.`,
    requiredAction:
      tested === 'FAIL'
        ? `${FRDLA_ACTIONS.BREACH?.replace('it would exceed a FRDLA s.3(3)(d) limit', `it exceeds a FRDLA s.3(3)(d) limit on FY${frdla.fiscalYear} figures, and FY${current} has not been tested`)} ${retest}`
        : retest,
    missingInputs: [...gate.missingInputs, `FY${current} guarantee figures`],
  };
}

/** Null when the action commits no money or liability. No record shows sanction, so never PASS. */
export function evaluatePfmGate(actionType: ComplianceActionType): ComplianceGateCheck | null {
  if (actionType === 'Portfolio_Review' || actionType === 'Board_Agenda') return null;
  return statutoryGate({
    gateId: 'PFM-ACT-S23-1',
    statute: 'PFM Act 2019',
    sectionRef: 'Section 23(1); Section 4(3)',
    title: 'Sanction and Budget Provision Before Commitment',
    clauseIds: ['PFM-ACT-S23-1-SANCTION', 'PFM-ACT-S4-3-STATEMENTS'],
    status: 'NOT_CHECKED',
    finding:
      'Could not be checked: no record states whether sanction and budget provision exist. Section 23(1) bars committing expenditure, or a liability involving expenditure, from the Federal Consolidated Fund or Public Account without both; it does not say that a contingent guarantee needs budget provision. Section 4(3) requires the Annual Budget Statement to contain statements of contingent liabilities and fiscal risks.',
    requiredAction: 'Confirm competent-authority sanction and budget provision under s.23(1).',
    missingInputs: ['sanction and budget provision'],
  });
}

/** A use of Sovereign Wealth Fund assets that s.31(1) prohibits. */
export type FundAssetUse = 'Collateral_For_Others' | 'Lending_To_Federal_Government';

const FUND_ASSET_FINDINGS: Readonly<Record<FundAssetUse, string>> = {
  Collateral_For_Others:
    'The action would use Fund assets as collateral for another person’s or entity’s debt, guarantee, commitment or liability. Section 31(1)(a) prohibits this, and s.31(3) makes such an encumbrance null and void.',
  Lending_To_Federal_Government:
    'The action would use Fund assets to provide borrowing to the Federal Government. Section 31(1)(b) prohibits this.',
};

/** Applies only when the action is stated to put Fund assets up. */
export function evaluateFundAssetGate(
  use: FundAssetUse | undefined,
): ComplianceGateCheck | null {
  if (!use) return null;
  return statutoryGate({
    gateId: 'PSWF-ACT-S31-1',
    statute: 'Sovereign Wealth Fund Act 2023',
    sectionRef: 'Section 31(1) and (3)',
    title: 'Fund Assets Must Not Secure Others or Lend to Government',
    clauseIds: ['PSWF-ACT-S31-COLLATERAL'],
    status: 'FAIL',
    finding: FUND_ASSET_FINDINGS[use],
    requiredAction: 'Remove the Fund assets from the security or lending structure.',
  });
}
