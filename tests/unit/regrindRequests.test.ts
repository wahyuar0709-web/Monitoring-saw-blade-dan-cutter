import { describe, expect, it } from 'vitest';
import { getEligibleTicketTools, getMachineTicketCandidates } from '../../src/lib/regrindRequests';
import type { ToolMachine, ToolType, ToolUnit } from '../../src/types/domain';

function makeToolType(toolCode: string, spec: string): ToolType {
  return {
    toolCode,
    toolName: 'Saw Blade',
    brand: 'AKE',
    toolType: 'Saw Blade',
    material: 'TCT',
    specification: spec,
    uom: 'Pcs',
    weightKg: 1,
    defaultVendorId: 'V01',
    defaultRack: 'R-01',
    maxRegrind: 4,
    unitPrice: 0,
    regrindCost: 0,
    active: true,
  };
}

function makeUnit(partial: Partial<ToolUnit> & { unitId: string; toolCode: string }): ToolUnit {
  return {
    identNr: '',
    toolId: '',
    purchaseDate: '2026-12-01',
    openingStatus: 'SIAP PAKAI',
    openingRegrind: 0,
    openingMachine: '',
    openingDate: '2026-12-01',
    currentStatus: 'SIAP PAKAI',
    currentLocation: 'GUDANG',
    currentMachineId: '',
    currentVendorId: '',
    currentOrderId: '',
    currentCycleId: '',
    regrindCount: 0,
    lifeNo: 1,
    specMismatch: false,
    storageArea: 'RAK_UTAMA',
    lastActivity: 'PEMBELIAN BARU',
    lastEventDate: '2026-12-01',
    lastTransactionId: 'TRX_1',
    source: 'NEW',
    notes: '',
    ...partial,
  };
}

describe('regrindRequests helpers', () => {
  const toolTypes: ToolType[] = [
    makeToolType('AKE-SB-01', 'D350 x B3.2 x d30 Z72'),
    makeToolType('AKE-SB-02', 'D400 x B3.5 x d30 Z84'),
    makeToolType('LEU-CT-18', 'Cutter 18mm'),
    makeToolType('HAU-SB-01', 'D300 x B3.0 x d30 Z60'),
  ];

  const toolMachines: ToolMachine[] = [
    { id: 'AKE-SB-01__RDS017', toolCode: 'AKE-SB-01', machineId: 'RDS017', notes: '' },
    { id: 'AKE-SB-02__RDS017', toolCode: 'AKE-SB-02', machineId: 'RDS017', notes: '' },
    { id: 'HAU-SB-01__RDS018', toolCode: 'HAU-SB-01', machineId: 'RDS018', notes: '' },
  ];

  const toolUnits: ToolUnit[] = [
    // Compatible & mounted on RDS017
    makeUnit({ unitId: 'AKE-SB-01-001', toolCode: 'AKE-SB-01', currentStatus: 'DIPAKAI', currentLocation: 'MESIN', currentMachineId: 'RDS017' }),
    makeUnit({ unitId: 'AKE-SB-01-002', toolCode: 'AKE-SB-01', currentStatus: 'DIPAKAI', currentLocation: 'MESIN', currentMachineId: 'RDS017' }),
    // Compatible with RDS017, but SIAP PAKAI (not mounted)
    makeUnit({ unitId: 'AKE-SB-02-001', toolCode: 'AKE-SB-02', currentStatus: 'SIAP PAKAI', currentLocation: 'GUDANG', currentMachineId: '' }),
    // Mounted on RDS017, but NOT mapped compatible in toolMachines
    makeUnit({ unitId: 'LEU-CT-18-001', toolCode: 'LEU-CT-18', currentStatus: 'DIPAKAI', currentLocation: 'MESIN', currentMachineId: 'RDS017' }),
    // Compatible & mounted on another machine (RDS018)
    makeUnit({ unitId: 'HAU-SB-01-001', toolCode: 'HAU-SB-01', currentStatus: 'DIPAKAI', currentLocation: 'MESIN', currentMachineId: 'RDS018' }),
  ];

  it('returns empty list when no machine is selected', () => {
    const res = getEligibleTicketTools({
      machineId: '',
      toolTypes,
      toolMachines,
      toolUnits,
    });
    expect(res.eligibleTools).toEqual([]);
    expect(res.mountedCountByCode).toEqual({});
    expect(res.unmappedMountedCodes).toEqual([]);
  });

  it('returns ONLY tool types that are both compatible with machineId AND currently DIPAKAI on machineId', () => {
    const res = getEligibleTicketTools({
      machineId: 'RDS017',
      toolTypes,
      toolMachines,
      toolUnits,
    });
    expect(res.eligibleTools.map((t) => t.toolCode)).toEqual(['AKE-SB-01']);
    expect(res.mountedCountByCode['AKE-SB-01']).toBe(2);
    expect(res.unmappedMountedCodes).toEqual(['LEU-CT-18']);
  });

  it('strictly filters warehouse unit candidates to DIPAKAI units on the ticket machine without cross-machine fallback', () => {
    const cands = getMachineTicketCandidates(
      { machineId: 'RDS017', toolCode: 'HAU-SB-01' },
      toolUnits
    );
    expect(cands).toEqual([]);

    const exact = getMachineTicketCandidates(
      { machineId: 'RDS017', toolCode: 'AKE-SB-01' },
      toolUnits
    );
    expect(exact.map((u) => u.unitId)).toEqual(['AKE-SB-01-001', 'AKE-SB-01-002']);
  });
});
