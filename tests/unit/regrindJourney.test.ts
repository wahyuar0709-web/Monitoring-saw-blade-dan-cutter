import { describe, expect, it } from 'vitest';
import {
  buildOrderJourneyDetail,
  buildRegrindJourney,
  buildReservedPrUnitMap,
  classifyOrderSopStage,
  getAvailablePrWaitingUnits,
} from '../../src/lib/regrindJourney';
import {
  DEFAULT_SETTINGS,
  type MovementLog,
  type RegrindOrder,
  type RegrindRequest,
  type ToolType,
  type ToolUnit,
  type Vendor,
} from '../../src/types/domain';

function makeUnit(partial: Partial<ToolUnit> & { unitId: string; toolCode: string }): ToolUnit {
  return {
    identNr: '',
    toolId: '',
    purchaseDate: '2026-10-01',
    openingStatus: 'SIAP PAKAI',
    openingRegrind: 0,
    openingMachine: '',
    openingDate: '2026-10-01',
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
    lastEventDate: '2026-10-01',
    lastTransactionId: 'TRX_0',
    source: 'NEW',
    notes: '',
    ...partial,
  };
}

describe('regrindJourney & SOP milestone flow', () => {
  const toolTypeMap: Record<string, ToolType> = {
    'AKE-SB-01': {
      toolCode: 'AKE-SB-01',
      toolName: 'Saw Blade',
      brand: 'AKE',
      toolType: 'Saw Blade',
      material: 'TCT',
      specification: 'D350 x B3.2 x d30 Z72',
      uom: 'Pcs',
      weightKg: 1,
      defaultVendorId: 'V01',
      defaultRack: 'R-01',
      maxRegrind: 4,
      unitPrice: 0,
      regrindCost: 0,
      active: true,
    },
  };

  const vendorMap: Record<string, Vendor> = {
    V01: {
      vendorId: 'V01',
      vendorName: 'PT Asah Presisi',
      active: true,
      slaProcessDays: 14,
      contact: '',
      notes: '',
    },
  };

  const makeOrder = (partial: Partial<RegrindOrder> & { orderId: string }): RegrindOrder => ({
    vendorId: 'V01',
    vendorName: 'PT Asah Presisi',
    tglPr: '2026-12-01',
    tglKirim: '',
    tglTerima: '',
    qtySent: 0,
    qtyReceived: 0,
    unitIdsSent: [],
    unitIdsReceived: [],
    status: 'DRAFT',
    bcType: 'BC 2.6.1',
    noBc: '',
    tglBc: '',
    noSj: '',
    totalCost: 0,
    notes: '',
    createdByUid: 'uid-wh',
    ...partial,
  });

  const makeLog = (
    partial: Partial<MovementLog> &
      Pick<
        MovementLog,
        | 'transactionId'
        | 'eventDate'
        | 'unitId'
        | 'toolCode'
        | 'activity'
        | 'fromStatus'
        | 'toStatus'
        | 'fromLocation'
        | 'toLocation'
      >
  ): MovementLog => ({
    dateSource: 'ACTUAL',
    specificationSnapshot: 'D350 x B3.2 x d30 Z72',
    qty: 1,
    machineId: '',
    machineName: '',
    vendorId: '',
    orderId: '',
    cycleId: '',
    ticketId: '',
    regrindCountAfter: 0,
    counter: '',
    pic: 'Gudang',
    actorUid: 'uid-wh',
    source: 'PWA',
    remark: '',
    ...partial,
  });

  it('classifies DRAFT orders accurately into PR_TO_PO, EXIM_BC, and READY_PICKUP including Non-BC skip', () => {
    expect(classifyOrderSopStage(makeOrder({ orderId: 'O1', bcType: 'BC 2.6.1' })).stage).toBe('PR_TO_PO');
    expect(
      classifyOrderSopStage(
        makeOrder({ orderId: 'O2', bcType: 'BC 2.6.1', noPo: 'PO-1', tglPo: '2026-12-02' })
      ).stage
    ).toBe('EXIM_BC');
    // Non-BC with PO skips EXIM_BC directly to READY_PICKUP
    expect(
      classifyOrderSopStage(
        makeOrder({ orderId: 'O3', bcType: 'Non-BC', noPo: 'PO-2', tglPo: '2026-12-02' })
      ).stage
    ).toBe('READY_PICKUP');
    expect(
      classifyOrderSopStage(
        makeOrder({ orderId: 'O4', bcType: 'BC 2.6.1', noPo: 'PO-3', noBc: 'BC-10', tglBc: '2026-12-03' })
      ).stage
    ).toBe('READY_PICKUP');
  });

  const units: ToolUnit[] = [
    makeUnit({
      unitId: 'AKE-SB-01-001',
      toolCode: 'AKE-SB-01',
      currentStatus: 'MENUNGGU ASAH',
      currentLocation: 'GUDANG',
      currentCycleId: 'AKE-SB-01-001-C1',
      lastEventDate: '2026-11-10', // unplanned & overdue > 14 days
    }),
    makeUnit({
      unitId: 'AKE-SB-01-004',
      toolCode: 'AKE-SB-01',
      currentStatus: 'MENUNGGU ASAH',
      currentLocation: 'GUDANG',
      lastEventDate: '2026-12-04', // planned in ORD-PR
    }),
    makeUnit({
      unitId: 'AKE-SB-01-005',
      toolCode: 'AKE-SB-01',
      currentStatus: 'MENUNGGU ASAH',
      currentLocation: 'GUDANG',
      lastEventDate: '2026-12-03', // planned in ORD-BC
    }),
    makeUnit({
      unitId: 'AKE-SB-01-002',
      toolCode: 'AKE-SB-01',
      currentStatus: 'DIASAH',
      currentLocation: 'VENDOR',
      currentVendorId: 'V01',
      currentOrderId: 'ORD-002',
      currentCycleId: 'AKE-SB-01-002-C1',
      lastEventDate: '2026-11-15', // > 14 days SLA
    }),
    makeUnit({
      unitId: 'AKE-SB-01-003',
      toolCode: 'AKE-SB-01',
      currentStatus: 'SIAP PAKAI',
      currentLocation: 'GUDANG',
      regrindCount: 1,
      lifeNo: 2,
      lastActivity: 'SELESAI DIASAH',
      lastEventDate: '2026-12-05',
    }),
  ];

  const requests: RegrindRequest[] = [
    {
      ticketId: 'PA-001',
      date: '2026-12-06',
      operatorName: 'Budi',
      actorUid: 'uid-op-1',
      machineId: 'RDS017',
      toolCode: 'AKE-SB-01',
      qty: 1,
      condition: 'Tumpul',
      actualUsage: '2 Hari',
      notes: '',
      photoUrl: '',
      verificationStatus: 'MENUNGGU',
      selectedUnitId: '',
      processStatus: 'BELUM_DICATAT',
      transactionId: '',
    },
  ];

  const orders: RegrindOrder[] = [
    makeOrder({
      orderId: 'ORD-001',
      tglPr: '2026-11-20',
      noPo: 'PO-001',
      tglPo: '2026-11-20',
      tglKirim: '2026-11-21',
      tglTerima: '2026-12-05',
      qtySent: 1,
      qtyReceived: 1,
      unitIdsSent: ['AKE-SB-01-003'],
      unitIdsReceived: ['AKE-SB-01-003'],
      status: 'SELESAI',
      bcType: 'BC 2.6.1',
      noBc: 'BC-101',
      tglBc: '2026-11-21',
      noSj: 'SJ-101',
      totalCost: 100000,
    }),
    makeOrder({
      orderId: 'ORD-002',
      tglPr: '2026-11-14',
      tglKirim: '2026-11-15',
      qtySent: 1,
      unitIdsSent: ['AKE-SB-01-002'],
      status: 'DI_VENDOR',
      bcType: 'BC 2.6.1',
      noBc: 'BC-102',
      tglBc: '2026-11-15',
      noSj: 'SJ-102',
      totalCost: 100000,
    }),
    makeOrder({
      orderId: 'ORD-PR',
      tglPr: '2026-12-05',
      bcType: 'Non-BC / Lokal',
      unitIdsPlanned: ['AKE-SB-01-004'],
    }),
    makeOrder({
      orderId: 'ORD-BC',
      tglPr: '2026-12-02',
      noPo: 'PO-889',
      tglPo: '2026-12-04',
      tglAjukanBc: '2026-12-05',
      bcType: 'BC 2.6.1',
      unitIdsPlanned: ['AKE-SB-01-005'],
    }),
  ];

  const logs: MovementLog[] = [
    makeLog({
      transactionId: 'TRX_T1',
      eventDate: '2026-11-19',
      unitId: 'AKE-SB-01-003',
      toolCode: 'AKE-SB-01',
      activity: 'KEMBALI KE GUDANG (TUMPUL)',
      fromStatus: 'DIPAKAI',
      toStatus: 'MENUNGGU ASAH',
      fromLocation: 'MESIN',
      toLocation: 'GUDANG',
      cycleId: 'AKE-SB-01-003-C1',
      regrindCountAfter: 0,
    }),
    makeLog({
      transactionId: 'TRX_K1',
      eventDate: '2026-11-21',
      unitId: 'AKE-SB-01-003',
      toolCode: 'AKE-SB-01',
      activity: 'KIRIM KE VENDOR ASAH',
      fromStatus: 'MENUNGGU ASAH',
      toStatus: 'DIASAH',
      fromLocation: 'GUDANG',
      toLocation: 'VENDOR',
      vendorId: 'V01',
      orderId: 'ORD-001',
      cycleId: 'AKE-SB-01-003-C1',
      regrindCountAfter: 0,
    }),
    makeLog({
      transactionId: 'TRX_S1',
      eventDate: '2026-12-05',
      unitId: 'AKE-SB-01-003',
      toolCode: 'AKE-SB-01',
      activity: 'SELESAI DIASAH',
      fromStatus: 'DIASAH',
      toStatus: 'SIAP PAKAI',
      fromLocation: 'VENDOR',
      toLocation: 'GUDANG',
      vendorId: 'V01',
      orderId: 'ORD-001',
      cycleId: 'AKE-SB-01-003-C1',
      regrindCountAfter: 1,
    }),
  ];

  it('tracks all 6 SOP stages from dull to PT ready and computes order/unit durations', () => {
    const res = buildRegrindJourney({
      units,
      allUnitsCount: units.length,
      toolTypeMap,
      requests,
      orders,
      logs,
      vendorMap,
      settings: DEFAULT_SETTINGS,
      hasActiveFilter: false,
      matchesToolFilter: () => true,
      today: '2026-12-06',
    });

    expect(res.summary.tiketTumpulCount).toBe(1);
    expect(res.summary.antreAsahCount).toBe(3);
    expect(res.summary.antreUnplannedCount).toBe(1);
    expect(res.summary.antreOverdueCount).toBe(1);
    expect(res.summary.prToPoOrderCount).toBe(1);
    expect(res.summary.prToPoUnitCount).toBe(1);
    expect(res.summary.eximBcOrderCount).toBe(1);
    expect(res.summary.eximBcUnitCount).toBe(1);
    expect(res.summary.pickupOrderCount).toBe(0);
    expect(res.summary.diasahVendorCount).toBe(1);
    expect(res.summary.vendorOverdueCount).toBe(1);
    expect(res.summary.returnedUnitCount).toBe(1);
    expect(res.summary.returnedReadyCount).toBe(1);
    expect(res.summary.completedOrderCount).toBe(1);
    expect(res.summary.avgLeadTimeDays).toBe(14);
    expect(res.summary.avgTotalCycleDays).toBe(16);

    // Active items: 1 ticket + 1 unplanned waiting + 2 draft orders + 1 vendor unit = 5
    expect(res.activeItems.length).toBe(5);
    expect(res.activeItems[0].isOverdue).toBe(true);

    // Returned item computes both vendor lead time (14d) and full dull->PT cycle (16d)
    expect(res.returnedItems.length).toBe(1);
    expect(res.returnedItems[0].kind).toBe('UNIT_RETURN');
    expect(res.returnedItems[0].leadTimeDays).toBe(14);
    expect(res.returnedItems[0].totalCycleDays).toBe(16);
    expect(res.returnedItems[0].outcomeLabel).toBe('SIAP PAKAI · RG 1x');
  });

  it('builds 7-phase detail diagram for an order including post-return QC completion', () => {
    const qcOrder = makeOrder({
      orderId: 'ORD-QC',
      tglPr: '2026-11-10',
      noPo: 'PO-QC',
      tglPo: '2026-11-12',
      bcType: 'Non-BC',
      tglJadwalPickup: '2026-11-13',
      noSj: 'SJ-QC',
      tglKirim: '2026-11-14',
      tglVendorSelesai: '2026-11-28',
      tglTerima: '2026-11-30',
      qtySent: 1,
      qtyReceived: 1,
      unitIdsPlanned: ['AKE-SB-01-009'],
      unitIdsSent: ['AKE-SB-01-009'],
      unitIdsReceived: ['AKE-SB-01-009'],
      status: 'SELESAI',
    });

    const qcUnit = makeUnit({
      unitId: 'AKE-SB-01-009',
      toolCode: 'AKE-SB-01',
      currentStatus: 'SIAP PAKAI',
      lastActivity: 'LOLOS CEK KARAT',
      lastEventDate: '2026-12-02',
      regrindCount: 1,
      lifeNo: 2,
    });

    const qcLogs: MovementLog[] = [
      makeLog({
        transactionId: 'T1',
        eventDate: '2026-11-08',
        unitId: 'AKE-SB-01-009',
        toolCode: 'AKE-SB-01',
        activity: 'KEMBALI KE GUDANG (TUMPUL)',
        fromStatus: 'DIPAKAI',
        toStatus: 'MENUNGGU ASAH',
        fromLocation: 'MESIN',
        toLocation: 'GUDANG',
        cycleId: 'CYC-9',
      }),
      makeLog({
        transactionId: 'T2',
        eventDate: '2026-11-14',
        unitId: 'AKE-SB-01-009',
        toolCode: 'AKE-SB-01',
        activity: 'KIRIM KE VENDOR ASAH',
        fromStatus: 'MENUNGGU ASAH',
        toStatus: 'DIASAH',
        fromLocation: 'GUDANG',
        toLocation: 'VENDOR',
        orderId: 'ORD-QC',
        vendorId: 'V01',
        cycleId: 'CYC-9',
      }),
      makeLog({
        transactionId: 'T3',
        eventDate: '2026-11-30',
        unitId: 'AKE-SB-01-009',
        toolCode: 'AKE-SB-01',
        activity: 'SELESAI DIASAH',
        fromStatus: 'DIASAH',
        toStatus: 'PERLU CEK',
        fromLocation: 'VENDOR',
        toLocation: 'GUDANG',
        orderId: 'ORD-QC',
        vendorId: 'V01',
        cycleId: 'CYC-9',
      }),
      makeLog({
        transactionId: 'T4',
        eventDate: '2026-12-02',
        unitId: 'AKE-SB-01-009',
        toolCode: 'AKE-SB-01',
        activity: 'LOLOS CEK KARAT',
        fromStatus: 'PERLU CEK',
        toStatus: 'SIAP PAKAI',
        fromLocation: 'GUDANG',
        toLocation: 'GUDANG',
        regrindCountAfter: 1,
      }),
    ];

    const detail = buildOrderJourneyDetail({
      order: qcOrder,
      units: [qcUnit],
      toolTypeMap,
      logs: qcLogs,
      vendorMap,
      settings: DEFAULT_SETTINGS,
      today: '2026-12-06',
    });

    expect(detail.phases.length).toBe(7);
    expect(detail.phases[3].status).toBe('SKIPPED'); // Non-BC skipped EXIM phase
    expect(detail.phases[6].status).toBe('DONE');
    expect(detail.readyCount).toBe(1);
    expect(detail.qcCount).toBe(0);
    // From 2026-11-08 (Tumpul) to 2026-12-02 (Lolos QC / Siap Pakai) = 24 days
    expect(detail.totalElapsedDays).toBe(24);
    expect(detail.cycleStartSource).toBe('TUMPUL');
    expect(detail.unitTraces[0].outcomeLabel).toBe('Siap Pakai (Lolos QC)');

    const detailNoLogs = buildOrderJourneyDetail({
      order: qcOrder,
      units: [qcUnit],
      toolTypeMap,
      logs: [],
      vendorMap,
      settings: DEFAULT_SETTINGS,
      today: '2026-12-06',
    });
    expect(detailNoLogs.cycleStartSource).toBe('PR');
    expect(detailNoLogs.cycleStartDate).toBe('2026-11-10');
  });

  it('falls back to completed orders when no SELESAI DIASAH logs exist in window', () => {
    const res = buildRegrindJourney({
      units,
      allUnitsCount: units.length,
      toolTypeMap,
      requests: [],
      orders,
      logs: [],
      vendorMap,
      settings: DEFAULT_SETTINGS,
      hasActiveFilter: false,
      matchesToolFilter: () => true,
      today: '2026-12-06',
    });

    expect(res.returnedItems.length).toBe(1);
    expect(res.returnedItems[0].kind).toBe('ORDER_DONE');
    expect(res.returnedItems[0].title).toContain('ORD-001');
    expect(res.returnedItems[0].leadTimeDays).toBe(14);
  });

  it('excludes units already planned in another DRAFT PR from new PR selection while keeping own units in edit mode', () => {
    const waitingOnly = units.filter((u) => u.currentStatus === 'MENUNGGU ASAH');
    const reservedMap = buildReservedPrUnitMap(orders);

    expect(reservedMap).toEqual({
      'AKE-SB-01-004': 'ORD-PR',
      'AKE-SB-01-005': 'ORD-BC',
    });

    // New PR only shows unplanned MENUNGGU ASAH units
    const forNewPr = getAvailablePrWaitingUnits(waitingOnly, reservedMap);
    expect(forNewPr.map((u) => u.unitId)).toEqual(['AKE-SB-01-001']);

    // Editing ORD-PR keeps its own unit (-004) + unplanned (-001), hiding -005 from ORD-BC
    const forEditOrdPr = getAvailablePrWaitingUnits(waitingOnly, reservedMap, 'ORD-PR', [
      'AKE-SB-01-004',
    ]);
    expect(forEditOrdPr.map((u) => u.unitId)).toEqual(['AKE-SB-01-001', 'AKE-SB-01-004']);
  });
});
