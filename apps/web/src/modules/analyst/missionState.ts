import type { AnalystMissionRequest } from '@cf-workbench/domain-rules';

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
