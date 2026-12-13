import { describe, expect, it } from 'vitest';
import { buildMachineUsageAnalytics } from '../../src/lib/machineUsage';
import type { Machine, MovementLog, ToolType, ToolUnit } from '../../src/types/domain';

function makeLog(overrides: Partial<MovementLog>): MovementLog {
  return {
    transactionId: overrides.transactionId || 'TX-1',
    eventDate: overrides.eventDate || '2026-12-01',
    dateSource: 'ACTUAL',
    unitId: overrides.unitId || 'UNIT-01',
    toolCode: overrides.toolCode || 'AKE-SB-01',
    specificationSnapshot: overrides.specificationSnapshot || 'Ø350×3.2×30 Z72',
    activity: overrides.activity || 'DIPASANG KE MESIN',
    qty: 1,
    fromStatus: 'SIAP PAKAI',
    toStatus: 'DIPAKAI',
    fromLocation: 'GUDANG',
    toLocation: 'MESIN',
    machineId: overrides.machineId || 'MC-01',
    machineName: overrides.machineName || 'Cross Cut 1',
    vendorId: '',
    orderId: '',
    cycleId: '',
    ticketId: '',
    regrindCountAfter: 0,
    counter: '',
    pic: 'Operator',
    actorUid: 'u1',
    source: 'PWA',
    remark: '',
  };
}

const machines: Machine[] = [
  { machineId: 'MC-01', machineName: 'Cross Cut 1', areaLine: 'Line A', active: true },
  { machineId: 'MC-02', machineName: 'Rip Saw 2', areaLine: 'Line B', active: true },
];

const machineMap: Record<string, Machine> = {
  'MC-01': machines[0],
  'MC-02': machines[1],
};

const toolTypeMap: Record<string, ToolType> = {
  'AKE-SB-01': {
    toolCode: 'AKE-SB-01',
    toolName: 'Circular Saw TCT',
    brand: 'AKE',
    toolType: 'Saw Blade',
    material: 'TCT',
    specification: 'Ø350×3.2×30 Z72',
    uom: 'Pcs',
    weightKg: 2,
    defaultVendorId: 'V01',
    defaultRack: 'A-01',
    maxRegrind: 4,
    unitPrice: 0,
    regrindCost: 0,
    active: true,
  },
  'LEU-CT-02': {
    toolCode: 'LEU-CT-02',
    toolName: 'Profile Cutter',
    brand: 'LEUCO',
    toolType: 'Cutter',
    material: 'Diamond',
    specification: 'Ø160×40×30 Z4',
    uom: 'Pcs',
    weightKg: 3,
    defaultVendorId: 'V01',
    defaultRack: 'B-02',
    maxRegrind: 6,
    unitPrice: 0,
    regrindCost: 0,
    active: true,
  },
};

const units: ToolUnit[] = [
  {
    unitId: 'AKE-SB-01-001',
    toolCode: 'AKE-SB-01',
    identNr: '',
    toolId: '',
    purchaseDate: '2026-01-01',
    openingStatus: 'SIAP PAKAI',
    openingRegrind: 0,
    openingMachine: '',
    openingDate: '2026-01-01',
    currentStatus: 'DIPAKAI',
    currentLocation: 'MESIN',
    currentMachineId: 'MC-01',
    currentVendorId: '',
    currentOrderId: '',
    currentCycleId: '',
    regrindCount: 0,
    lifeNo: 1,
    lastActivity: 'DIPASANG KE MESIN',
    lastEventDate: '2026-12-10',
    source: 'PWA',
    notes: '',
  },
];

describe('buildMachineUsageAnalytics', () => {
  it('ranks machines by mount frequency and identifies top item/specification per machine', () => {
    const logs: MovementLog[] = [
      makeLog({ transactionId: 'T1', eventDate: '2026-10-05', machineId: 'MC-01', toolCode: 'AKE-SB-01', activity: 'DIPASANG KE MESIN' }),
      makeLog({ transactionId: 'T2', eventDate: '2026-11-10', machineId: 'MC-01', toolCode: 'AKE-SB-01', activity: 'DIPASANG KE MESIN' }),
      makeLog({ transactionId: 'T3', eventDate: '2026-12-02', machineId: 'MC-01', toolCode: 'AKE-SB-01', activity: 'DIPASANG KE MESIN' }),
      makeLog({ transactionId: 'T4', eventDate: '2026-12-03', machineId: 'MC-01', toolCode: 'LEU-CT-02', activity: 'DIPASANG KE MESIN' }),
      makeLog({ transactionId: 'T5', eventDate: '2026-12-04', machineId: 'MC-01', toolCode: 'AKE-SB-01', activity: 'KEMBALI KE GUDANG (TUMPUL)' }),
      makeLog({ transactionId: 'T6', eventDate: '2026-12-01', machineId: 'MC-02', toolCode: 'LEU-CT-02', activity: 'DIPASANG KE MESIN' }),
    ];

    const res = buildMachineUsageAnalytics({
      logs,
      machines,
      machineMap,
      toolTypeMap,
      toolUnits: units,
      window: 'ALL',
      todayIso: '2026-12-13',
    });

    expect(res.granularity).toBe('month');
    expect(res.metricActivity).toBe('DIPASANG KE MESIN');
    expect(res.bucketLabels).toEqual(['Okt 26', 'Nov 26', 'Des 26']);

    expect(res.machines[0].machineId).toBe('MC-01');
    expect(res.machines[0].mountCount).toBe(4);
    expect(res.machines[0].dullCount).toBe(1);
    expect(res.machines[0].currentlyMounted).toBe(1);
    expect(res.machines[0].topItem?.toolCode).toBe('AKE-SB-01');
    expect(res.machines[0].topItem?.specification).toBe('Ø350×3.2×30 Z72');
    expect(res.machines[0].topItem?.mountCount).toBe(3);
    expect(res.machines[0].series).toEqual([1, 1, 2]);

    expect(res.machines[1].machineId).toBe('MC-02');
    expect(res.machines[1].mountCount).toBe(1);
    expect(res.machines[1].topItem?.toolCode).toBe('LEU-CT-02');
  });

  it('respects 30D window filter and tool category filter', () => {
    const logs: MovementLog[] = [
      makeLog({ transactionId: 'T1', eventDate: '2026-10-01', machineId: 'MC-01', toolCode: 'AKE-SB-01', activity: 'DIPASANG KE MESIN' }),
      makeLog({ transactionId: 'T2', eventDate: '2026-12-02', machineId: 'MC-01', toolCode: 'AKE-SB-01', activity: 'DIPASANG KE MESIN' }),
      makeLog({ transactionId: 'T3', eventDate: '2026-12-08', machineId: 'MC-02', toolCode: 'LEU-CT-02', activity: 'DIPASANG KE MESIN' }),
    ];

    const res = buildMachineUsageAnalytics({
      logs,
      machines,
      machineMap,
      toolTypeMap,
      toolUnits: units,
      window: '30D',
      todayIso: '2026-12-13',
      matchesToolFilter: (code) => toolTypeMap[code]?.toolType === 'Cutter',
    });

    expect(res.granularity).toBe('single');
    expect(res.machines).toHaveLength(1);
    expect(res.machines[0].machineId).toBe('MC-02');
    expect(res.machines[0].mountCount).toBe(1);
  });

  it('falls back to daily buckets within a single month and falls back to dull returns when mounts are zero', () => {
    const logs: MovementLog[] = [
      makeLog({ transactionId: 'T1', eventDate: '2026-12-05', machineId: 'MC-01', toolCode: 'AKE-SB-01', activity: 'KEMBALI KE GUDANG (TUMPUL)' }),
      makeLog({ transactionId: 'T2', eventDate: '2026-12-10', machineId: 'MC-01', toolCode: 'AKE-SB-01', activity: 'KEMBALI KE GUDANG (TUMPUL)' }),
    ];

    const res = buildMachineUsageAnalytics({
      logs,
      machines,
      machineMap,
      toolTypeMap,
      toolUnits: units,
      window: 'ALL',
      todayIso: '2026-12-13',
    });

    expect(res.metricActivity).toBe('KEMBALI KE GUDANG (TUMPUL)');
    expect(res.granularity).toBe('day');
    expect(res.bucketLabels).toEqual(['05/12', '10/12']);
    expect(res.machines[0].series).toEqual([1, 1]);
    expect(res.machines[0].dullCount).toBe(2);
  });
});
