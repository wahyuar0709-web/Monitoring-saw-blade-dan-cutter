import type { RegrindRequest, ToolMachine, ToolType, ToolUnit } from '../types/domain';

export interface EligibleTicketToolsResult {
  eligibleTools: ToolType[];
  mountedCountByCode: Record<string, number>;
  unmappedMountedCodes: string[];
}

/**
 * Resolves tool sizes/codes eligible for an operator regrind ticket on a specific machine.
 * Only tool types that are BOTH:
 * 1) mapped as compatible with `machineId` in `toolMachines`, AND
 * 2) currently mounted (`currentStatus === 'DIPAKAI'`) on `machineId`
 * are returned.
 */
export function getEligibleTicketTools(params: {
  machineId: string;
  toolTypes: ToolType[];
  toolMachines: ToolMachine[];
  toolUnits: ToolUnit[];
}): EligibleTicketToolsResult {
  const { machineId, toolTypes, toolMachines, toolUnits } = params;
  const cleanMachineId = machineId.trim();
  if (!cleanMachineId) {
    return {
      eligibleTools: [],
      mountedCountByCode: {},
      unmappedMountedCodes: [],
    };
  }

  const mappedCodes = new Set<string>();
  for (const tm of toolMachines) {
    if (tm.machineId === cleanMachineId) {
      mappedCodes.add(tm.toolCode);
    }
  }

  const mountedCountByCode: Record<string, number> = {};
  for (const u of toolUnits) {
    if (u.currentStatus === 'DIPAKAI' && u.currentMachineId === cleanMachineId) {
      mountedCountByCode[u.toolCode] = (mountedCountByCode[u.toolCode] || 0) + 1;
    }
  }

  const unmappedMountedCodes = Object.keys(mountedCountByCode)
    .filter((code) => !mappedCodes.has(code))
    .sort((a, b) => a.localeCompare(b));

  const eligibleTools = toolTypes
    .filter((t) => mappedCodes.has(t.toolCode) && (mountedCountByCode[t.toolCode] || 0) > 0)
    .slice()
    .sort((a, b) => a.toolCode.localeCompare(b.toolCode));

  return {
    eligibleTools,
    mountedCountByCode,
    unmappedMountedCodes,
  };
}

/**
 * Returns physical unit candidates strictly mounted (`DIPAKAI`) on the ticket's machine
 * with the matching `toolCode` for warehouse confirmation.
 */
export function getMachineTicketCandidates(
  req: Pick<RegrindRequest, 'machineId' | 'toolCode'>,
  toolUnits: ToolUnit[]
): ToolUnit[] {
  return toolUnits.filter(
    (u) =>
      u.currentStatus === 'DIPAKAI' &&
      u.toolCode === req.toolCode &&
      u.currentMachineId === req.machineId
  );
}
