import { parseAmountPkrB, type AnalystMissionRequest, type CaseDetails } from '@cf-workbench/domain-rules';
import type { CaseDraft } from './CaseForm';

/**
 * Applies a change to the mission. An uploaded statement, a proposed guarantee, board agenda
 * items and a use of Fund assets describe one company's transaction, so a new target or mission type drops them.
 */
export function applyMissionPatch(
  prev: AnalystMissionRequest,
  patch: Partial<AnalystMissionRequest>,
): AnalystMissionRequest {
  const targetChanged =
    (patch.soeId !== undefined && patch.soeId !== prev.soeId) ||
    (patch.missionType !== undefined && patch.missionType !== prev.missionType);
  const kept: AnalystMissionRequest = targetChanged
    ? { ...prev, customFinancial: undefined, proposedGuarantee: undefined, boardAgendaItems: [], fundAssetUse: undefined }
    : prev;
  const leavesGuarantee =
    patch.actionType !== undefined && patch.actionType !== 'Sovereign_Guarantee';
  return {
    ...kept,
    ...(leavesGuarantee ? { proposedGuarantee: undefined } : {}),
    ...patch,
  };
}

/** What was typed about a company's case, as the brief and the exports take it. */
export function caseDetailsFrom(soeId: string | undefined, draft: CaseDraft): CaseDetails | undefined {
  if (!soeId) return undefined;
  const typed = draft.amount.trim();
  const amount = parseAmountPkrB(typed);
  return {
    soeId,
    reference: draft.reference,
    facts: draft.facts,
    question: draft.question,
    ...(amount
      ? { amountPkrB: amount, riskWeightPct: draft.riskWeightPct }
      : typed
        ? { unreadAmount: typed }
        : {}),
  };
}
