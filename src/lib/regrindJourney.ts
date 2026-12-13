import {
  daysBetween,
  getVendorSlaLimit,
  type MovementLog,
  type RegrindOrder,
  type RegrindRequest,
  type SystemSettings,
  type ToolType,
  type ToolUnit,
  type Vendor,
} from '../types/domain';

export type OrderSopStage =
  | 'PR_TO_PO'
  | 'EXIM_BC'
  | 'READY_PICKUP'
  | 'AT_VENDOR'
  | 'RETURNED_PT';

export interface OrderSopClassification {
  stage: OrderSopStage;
  stageLabel: string;
  isNonBc: boolean;
  refDate: string;
  stdLeadDays: number;
}

export const SOP_STAGE_LEAD_DAYS = {
  SERAH_TERIMA_PR: 4, // Step 3-4: 3 hr persiapan + 1 hr pengajuan PR
  PR_TO_PO: 22, // Step 5-7: 7 hr RFQ + 14 hr Approval/PO + 1 hr Info EXIM
  EXIM_BC: 10, // Step 8-10: 7 hr Buat BC + ~2 hr Verifikasi + 1 hr Konfirmasi
  READY_PICKUP: 22, // Step 11-17: 7 hr Ajukan + 14 hr Vendor + 1 hr Info + ~5.5 jam pickup/SJ
  VENDOR_PROCESS: 56, // Step 18-20: 48 hr Proses + 1 hr Info + 7 hr Kirim Kembali
} as const;

export function isOrderNonBc(bcType?: string): boolean {
  const val = String(bcType || '').trim().toLowerCase();
  return !val || val.includes('non-bc') || val.includes('non bc') || val === 'lokal';
}

export function classifyOrderSopStage(
  order: RegrindOrder,
  fallbackSlaDays = 56
): OrderSopClassification {
  const isNonBc = isOrderNonBc(order.bcType);

  if (order.status === 'SELESAI') {
    return {
      stage: 'RETURNED_PT',
      stageLabel: 'Kembali ke Pabrik',
      isNonBc,
      refDate: order.tglTerima || order.tglKirim || order.tglPr || '',
      stdLeadDays: 0,
    };
  }

  if (
    (order.qtySent > 0 && order.qtyReceived < order.qtySent) ||
    order.status === 'DI_VENDOR' ||
    order.status === 'PARSIAL' ||
    order.status === 'DISCREPANCY'
  ) {
    return {
      stage: 'AT_VENDOR',
      stageLabel: order.status === 'PARSIAL' ? 'Di Vendor (Parsial)' : 'Proses Asah Vendor',
      isNonBc,
      refDate: order.tglKirim || order.tglPr || '',
      stdLeadDays: fallbackSlaDays,
    };
  }

  const hasPo = Boolean((order.noPo || '').trim() || (order.tglPo || '').trim());
  const hasBc = Boolean((order.noBc || '').trim() || (order.tglBc || '').trim());
  const hasPickupOrSj = Boolean(
    (order.tglJadwalPickup || '').trim() || (order.noSj || '').trim()
  );

  if (!hasPo && !hasBc && !hasPickupOrSj) {
    return {
      stage: 'PR_TO_PO',
      stageLabel: 'PR → PO Purchasing',
      isNonBc,
      refDate: order.tglPr || '',
      stdLeadDays: SOP_STAGE_LEAD_DAYS.PR_TO_PO,
    };
  }

  if (!isNonBc && !hasBc && !hasPickupOrSj) {
    return {
      stage: 'EXIM_BC',
      stageLabel: 'EXIM / Bea Cukai',
      isNonBc,
      refDate: order.tglAjukanBc || order.tglPo || order.tglPr || '',
      stdLeadDays: SOP_STAGE_LEAD_DAYS.EXIM_BC,
    };
  }

  return {
    stage: 'READY_PICKUP',
    stageLabel: 'Jadwal & Pickup',
    isNonBc,
    refDate: order.tglJadwalPickup || order.tglBc || order.tglPo || order.tglPr || '',
    stdLeadDays: SOP_STAGE_LEAD_DAYS.READY_PICKUP,
  };
}

export interface JourneyStageSummary {
  tiketTumpulCount: number;
  tiketKaratCount: number;
  antreAsahCount: number;
  antreUnplannedCount: number;
  antreOverdueCount: number;
  antreEarliestDate: string;
  antreMaxAgeDays: number | null;
  draftOrderCount: number;
  prToPoOrderCount: number;
  prToPoUnitCount: number;
  prToPoEarliestDate: string;
  prToPoMaxAgeDays: number | null;
  prToPoOverdueCount: number;
  eximBcOrderCount: number;
  eximBcUnitCount: number;
  eximBcEarliestDate: string;
  eximBcMaxAgeDays: number | null;
  eximBcOverdueCount: number;
  pickupOrderCount: number;
  pickupUnitCount: number;
  pickupEarliestDate: string;
  pickupMaxAgeDays: number | null;
  pickupOverdueCount: number;
  diasahVendorCount: number;
  vendorOverdueCount: number;
  vendorEarliestDate: string;
  vendorMaxAgeDays: number | null;
  openVendorOrdersCount: number;
  discrepancyOrderCount: number;
  returnedUnitCount: number;
  returnedUnit30dCount: number;
  returnedReadyCount: number;
  returnedCheckCount: number;
  returnedScrapCount: number;
  returnedLatestDate: string;
  completedOrderCount: number;
  partialOrderCount: number;
  avgLeadTimeDays: number | null;
  avgTotalCycleDays: number | null;
}

export interface ActiveJourneyItem {
  id: string;
  stageStep: 1 | 2 | 3 | 4 | 5;
  stageLabel: string;
  title: string;
  subtitle: string;
  qtyText: string;
  date: string;
  ageDays: number | null;
  isOverdue: boolean;
  overdueLabel?: string;
  orderId?: string;
  navPage: 'requests' | 'units' | 'orders' | 'scan';
  navUnitId?: string;
  navStatusFilter?: ToolUnit['currentStatus'];
}

export interface ReturnedJourneyItem {
  id: string;
  kind: 'UNIT_RETURN' | 'ORDER_DONE';
  title: string;
  subtitle: string;
  qtyText: string;
  vendorId: string;
  orderId: string;
  tumpulDate?: string;
  sentDate?: string;
  returnDate: string;
  leadTimeDays: number | null;
  totalCycleDays: number | null;
  outcomeLabel: string;
  outcomeTone: 'ready' | 'check' | 'scrap' | 'done';
  navPage: 'scan' | 'orders';
  navUnitId?: string;
}

export interface RegrindJourneyData {
  summary: JourneyStageSummary;
  activeItems: ActiveJourneyItem[];
  returnedItems: ReturnedJourneyItem[];
}

function minDate(dates: Array<string | undefined>): string {
  const valid = dates.map((d) => (d || '').trim()).filter(Boolean).sort();
  return valid[0] || '';
}

function maxDate(dates: Array<string | undefined>): string {
  const valid = dates.map((d) => (d || '').trim()).filter(Boolean).sort();
  return valid[valid.length - 1] || '';
}

function maxAge(dates: Array<string | undefined>, today?: string): number | null {
  let best: number | null = null;
  dates.forEach((d) => {
    if (!d) return;
    const diff = daysBetween(d, today);
    if (diff !== null && (best === null || diff > best)) {
      best = diff;
    }
  });
  return best;
}

export function buildRegrindJourney(params: {
  units: ToolUnit[];
  allUnitsCount: number;
  toolTypeMap: Record<string, ToolType>;
  requests: RegrindRequest[];
  orders: RegrindOrder[];
  logs: MovementLog[];
  vendorMap: Record<string, Vendor>;
  settings: SystemSettings;
  hasActiveFilter: boolean;
  matchesToolFilter: (toolCode: string) => boolean;
  today?: string;
}): RegrindJourneyData {
  const {
    units,
    toolTypeMap,
    requests,
    orders,
    logs,
    vendorMap,
    settings,
    hasActiveFilter,
    matchesToolFilter,
    today,
  } = params;

  const filteredUnitIds = new Set(units.map((u) => u.unitId));
  const unitById: Record<string, ToolUnit> = {};
  units.forEach((u) => {
    unitById[u.unitId] = u;
  });

  // 1. Stage 1: Tiket Tumpul (Produksi -> Gudang) & Antre Asah di Gudang (MENUNGGU ASAH)
  const pendingRequests = requests.filter(
    (r) => r.processStatus === 'BELUM_DICATAT' && matchesToolFilter(r.toolCode)
  );
  const tiketKaratCount = pendingRequests.filter((r) => r.condition === 'Karat').length;

  const waitingUnits = units.filter((u) => u.currentStatus === 'MENUNGGU ASAH');
  const antreOverdueUnits = waitingUnits.filter((u) => {
    const d = daysBetween(u.lastEventDate, today) ?? 0;
    return d > settings.waitingAgingLimitDays;
  });

  // Order matching helper under Overview Category/Brand filters
  const filteredOrders = hasActiveFilter
    ? orders.filter((o) => {
        const ids = [
          ...(o.unitIdsPlanned || []),
          ...(o.unitIdsSent || []),
          ...(o.unitIdsReceived || []),
        ];
        return ids.some((uid) => filteredUnitIds.has(uid));
      })
    : orders;

  const orderMap: Record<string, RegrindOrder> = {};
  orders.forEach((o) => {
    orderMap[o.orderId] = o;
  });

  // Draft orders classified into SOP sub-stages (PR->PO, EXIM/BC, Jadwal/Pickup)
  const draftOrders = filteredOrders.filter((o) => o.status === 'DRAFT');
  const plannedInDraftSet = new Set<string>();
  const prToPoOrders: RegrindOrder[] = [];
  const eximBcOrders: RegrindOrder[] = [];
  const pickupOrders: RegrindOrder[] = [];

  draftOrders.forEach((o) => {
    (o.unitIdsPlanned || []).forEach((uid) => plannedInDraftSet.add(uid));
    const cls = classifyOrderSopStage(o);
    if (cls.stage === 'PR_TO_PO') prToPoOrders.push(o);
    else if (cls.stage === 'EXIM_BC') eximBcOrders.push(o);
    else if (cls.stage === 'READY_PICKUP') pickupOrders.push(o);
  });

  const unplannedWaitingUnits = waitingUnits.filter((u) => !plannedInDraftSet.has(u.unitId));

  const sumPlannedUnits = (list: RegrindOrder[]) =>
    list.reduce((acc, o) => {
      const planned = o.unitIdsPlanned || [];
      if (!hasActiveFilter) return acc + planned.length;
      return acc + planned.filter((uid) => filteredUnitIds.has(uid)).length;
    }, 0);

  const prToPoUnitCount = sumPlannedUnits(prToPoOrders);
  const eximBcUnitCount = sumPlannedUnits(eximBcOrders);
  const pickupUnitCount = sumPlannedUnits(pickupOrders);

  const prToPoDates = prToPoOrders.map((o) => o.tglPr);
  const eximBcDates = eximBcOrders.map((o) => o.tglAjukanBc || o.tglPo || o.tglPr);
  const pickupDates = pickupOrders.map((o) => o.tglJadwalPickup || o.tglBc || o.tglPo || o.tglPr);

  const prToPoOverdueCount = prToPoOrders.filter(
    (o) => (daysBetween(o.tglPr, today) ?? 0) > SOP_STAGE_LEAD_DAYS.PR_TO_PO
  ).length;
  const eximBcOverdueCount = eximBcOrders.filter(
    (o) =>
      (daysBetween(o.tglAjukanBc || o.tglPo || o.tglPr, today) ?? 0) >
      SOP_STAGE_LEAD_DAYS.EXIM_BC
  ).length;
  const pickupOverdueCount = pickupOrders.filter(
    (o) =>
      (daysBetween(o.tglJadwalPickup || o.tglBc || o.tglPo || o.tglPr, today) ?? 0) >
      SOP_STAGE_LEAD_DAYS.READY_PICKUP
  ).length;

  // Stage 5: Sedang Diasah di Vendor (DIASAH + Order DI_VENDOR/PARSIAL/DISCREPANCY)
  const vendorUnits = units.filter((u) => u.currentStatus === 'DIASAH');
  const vendorOverdueUnits = vendorUnits.filter((u) => {
    const d = daysBetween(u.lastEventDate, today) ?? 0;
    const sla = getVendorSlaLimit(u.currentVendorId, vendorMap, settings.vendorAgingLimitDays);
    return d > sla;
  });
  const openVendorOrders = filteredOrders.filter(
    (o) => o.status === 'DI_VENDOR' || o.status === 'PARSIAL' || o.status === 'DISCREPANCY'
  );
  const discrepancyOrderCount = openVendorOrders.filter((o) => o.status === 'DISCREPANCY').length;
  const partialOrderCount = filteredOrders.filter((o) => o.status === 'PARSIAL').length;
  const completedOrders = filteredOrders.filter((o) => o.status === 'SELESAI');

  // Stage 6: Kembali ke PT / Selesai Asah & QC → Siap Pakai
  const filteredLogs = logs.filter((l) => matchesToolFilter(l.toolCode));
  const tumpulByCycle: Record<string, string> = {};
  const sentByCycle: Record<string, string> = {};
  const sentByUnitOrder: Record<string, string> = {};

  filteredLogs.forEach((l) => {
    if (l.activity === 'KEMBALI KE GUDANG (TUMPUL)' || l.activity === 'DIALIHKAN KE ASAH') {
      if (l.cycleId && (!tumpulByCycle[l.cycleId] || l.eventDate < tumpulByCycle[l.cycleId])) {
        tumpulByCycle[l.cycleId] = l.eventDate;
      }
    } else if (l.activity === 'KIRIM KE VENDOR ASAH') {
      if (l.cycleId && (!sentByCycle[l.cycleId] || l.eventDate < sentByCycle[l.cycleId])) {
        sentByCycle[l.cycleId] = l.eventDate;
      }
      if (l.orderId) {
        const key = `${l.unitId}__${l.orderId}`;
        if (!sentByUnitOrder[key] || l.eventDate < sentByUnitOrder[key]) {
          sentByUnitOrder[key] = l.eventDate;
        }
      }
    }
  });

  const returnedLogs = filteredLogs
    .filter((l) => l.activity === 'SELESAI DIASAH')
    .sort((a, b) => (b.eventDate || '').localeCompare(a.eventDate || ''));

  const returnedUnit30dCount = returnedLogs.filter((l) => {
    const d = daysBetween(l.eventDate, today);
    return d !== null && d >= 0 && d <= 30;
  }).length;

  const returnedReadyCount = returnedLogs.filter((l) => l.toStatus === 'SIAP PAKAI').length;
  const returnedCheckCount = returnedLogs.filter((l) => l.toStatus === 'PERLU CEK').length;
  const returnedScrapCount = returnedLogs.filter((l) => l.toStatus === 'SCRAP').length;

  const leadSamples: number[] = [];
  completedOrders.forEach((o) => {
    if (o.tglKirim && o.tglTerima) {
      const d = daysBetween(o.tglKirim, o.tglTerima);
      if (d !== null && d >= 0) leadSamples.push(d);
    }
  });
  if (leadSamples.length === 0) {
    returnedLogs.forEach((l) => {
      const ord = l.orderId ? orderMap[l.orderId] : undefined;
      const sentDate =
        (l.cycleId && sentByCycle[l.cycleId]) ||
        (l.orderId && sentByUnitOrder[`${l.unitId}__${l.orderId}`]) ||
        ord?.tglKirim;
      if (sentDate && l.eventDate) {
        const d = daysBetween(sentDate, l.eventDate);
        if (d !== null && d >= 0) leadSamples.push(d);
      }
    });
  }

  const totalCycleSamples: number[] = [];
  returnedLogs.forEach((l) => {
    const tumpulDate = l.cycleId ? tumpulByCycle[l.cycleId] : undefined;
    if (tumpulDate && l.eventDate) {
      const d = daysBetween(tumpulDate, l.eventDate);
      if (d !== null && d >= 0) totalCycleSamples.push(d);
    }
  });

  const avgLeadTimeDays =
    leadSamples.length > 0
      ? Math.round((leadSamples.reduce((a, b) => a + b, 0) / leadSamples.length) * 10) / 10
      : null;

  const avgTotalCycleDays =
    totalCycleSamples.length > 0
      ? Math.round(
          (totalCycleSamples.reduce((a, b) => a + b, 0) / totalCycleSamples.length) * 10
        ) / 10
      : null;

  // Units currently waiting QC after returning from vendor
  const qcPostRegrindUnits = units.filter(
    (u) => u.currentStatus === 'PERLU CEK' && u.lastActivity === 'SELESAI DIASAH'
  );

  // Build Active Journey List (prioritizes overdue, then longest waiting, then open tickets & drafts)
  const activeItems: ActiveJourneyItem[] = [];

  pendingRequests.forEach((r) => {
    const age = daysBetween(r.date, today);
    const spec = toolTypeMap[r.toolCode]?.specification;
    activeItems.push({
      id: `REQ-${r.ticketId}`,
      stageStep: 1,
      stageLabel: 'Tiket Tumpul',
      title: `${r.ticketId} · ${r.machineId}`,
      subtitle: `${spec || r.toolCode} · ${r.condition} · ${r.operatorName}`,
      qtyText: `${r.qty} unit`,
      date: r.date,
      ageDays: age,
      isOverdue: (age ?? 0) > 1,
      overdueLabel: (age ?? 0) > 1 ? `${age} hari belum dicatat` : undefined,
      navPage: 'requests',
    });
  });

  // Unplanned waiting units go individually; planned units are represented via their draft order (or shown if unit not in any order)
  unplannedWaitingUnits.forEach((u) => {
    const age = daysBetween(u.lastEventDate, today);
    const isOverdue = (age ?? 0) > settings.waitingAgingLimitDays;
    const spec = toolTypeMap[u.toolCode]?.specification;
    activeItems.push({
      id: `WAIT-${u.unitId}`,
      stageStep: 2,
      stageLabel: 'Tumpul di Gudang',
      title: u.unitId,
      subtitle: `${spec || u.toolCode}${u.currentCycleId ? ` · ${u.currentCycleId}` : ''}`,
      qtyText: '1 unit',
      date: u.lastEventDate,
      ageDays: age,
      isOverdue,
      overdueLabel: isOverdue ? `>${settings.waitingAgingLimitDays} hari belum PR` : undefined,
      navPage: 'scan',
      navUnitId: u.unitId,
      navStatusFilter: 'MENUNGGU ASAH',
    });
  });

  draftOrders.forEach((o) => {
    const cls = classifyOrderSopStage(o);
    const age = daysBetween(cls.refDate || o.tglPr, today);
    const isOverdue = (age ?? 0) > cls.stdLeadDays;
    const plannedCount = o.unitIdsPlanned?.length ?? 0;
    const docHint = [
      o.tglPr ? `PR ${o.tglPr}` : '',
      o.noPo ? `PO ${o.noPo}` : '',
      o.noBc ? `BC ${o.noBc}` : o.bcType,
      o.tglJadwalPickup ? `Pickup ${o.tglJadwalPickup}` : '',
    ]
      .filter(Boolean)
      .join(' · ');
    activeItems.push({
      id: `DRAFT-${o.orderId}`,
      stageStep: 3,
      stageLabel: cls.stageLabel,
      title: `${o.orderId} · ${o.vendorId}`,
      subtitle: `${o.vendorName}${docHint ? ` · ${docHint}` : ''}`,
      qtyText: `${plannedCount} unit`,
      date: cls.refDate || o.tglPr,
      ageDays: age,
      isOverdue,
      overdueLabel: isOverdue ? `${age} hari (Std ${cls.stdLeadDays} hari)` : undefined,
      orderId: o.orderId,
      navPage: 'orders',
    });
  });

  vendorUnits.forEach((u) => {
    const age = daysBetween(u.lastEventDate, today);
    const sla = getVendorSlaLimit(u.currentVendorId, vendorMap, settings.vendorAgingLimitDays);
    const isOverdue = (age ?? 0) > sla;
    const spec = toolTypeMap[u.toolCode]?.specification;
    const ord = u.currentOrderId ? orderMap[u.currentOrderId] : undefined;
    const isPartialOrder = ord?.status === 'PARSIAL';
    activeItems.push({
      id: `VND-${u.unitId}`,
      stageStep: 4,
      stageLabel: isPartialOrder ? 'Di Vendor (Parsial)' : 'Di Vendor',
      title: u.unitId,
      subtitle: `${spec || u.toolCode} · ${u.currentVendorId || 'Vendor'}${u.currentOrderId ? ` · ${u.currentOrderId}` : ''}`,
      qtyText: '1 unit',
      date: u.lastEventDate,
      ageDays: age,
      isOverdue,
      overdueLabel: isOverdue ? `SLA ${sla} hari lewat (${age} hari)` : undefined,
      orderId: u.currentOrderId || undefined,
      navPage: 'scan',
      navUnitId: u.unitId,
      navStatusFilter: 'DIASAH',
    });
  });

  qcPostRegrindUnits.forEach((u) => {
    const age = daysBetween(u.lastEventDate, today);
    const isOverdue = (age ?? 0) > 2;
    const spec = toolTypeMap[u.toolCode]?.specification;
    activeItems.push({
      id: `QC-${u.unitId}`,
      stageStep: 5,
      stageLabel: 'QC Kembali ke Pabrik',
      title: u.unitId,
      subtitle: `${spec || u.toolCode} · Perlu cek hasil asah`,
      qtyText: '1 unit',
      date: u.lastEventDate,
      ageDays: age,
      isOverdue,
      overdueLabel: isOverdue ? `${age} hari menunggu QC` : undefined,
      navPage: 'scan',
      navUnitId: u.unitId,
      navStatusFilter: 'PERLU CEK',
    });
  });

  activeItems.sort((a, b) => {
    if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
    const ageDiff = (b.ageDays ?? -1) - (a.ageDays ?? -1);
    if (ageDiff !== 0) return ageDiff;
    return a.stageStep - b.stageStep;
  });

  // Build Returned / Selesai Asah Journey List
  const returnedItems: ReturnedJourneyItem[] = returnedLogs.slice(0, 12).map((l) => {
    const ord = l.orderId ? orderMap[l.orderId] : undefined;
    const tumpulDate = l.cycleId ? tumpulByCycle[l.cycleId] : undefined;
    const sentDate =
      (l.cycleId && sentByCycle[l.cycleId]) ||
      (l.orderId && sentByUnitOrder[`${l.unitId}__${l.orderId}`]) ||
      ord?.tglKirim ||
      undefined;
    const leadTimeDays = sentDate && l.eventDate ? daysBetween(sentDate, l.eventDate) : null;
    const totalCycleDays = tumpulDate && l.eventDate ? daysBetween(tumpulDate, l.eventDate) : null;
    const spec = l.specificationSnapshot || toolTypeMap[l.toolCode]?.specification || l.toolCode;

    const outcomeTone: ReturnedJourneyItem['outcomeTone'] =
      l.toStatus === 'SIAP PAKAI'
        ? 'ready'
        : l.toStatus === 'PERLU CEK'
        ? 'check'
        : 'scrap';
    const outcomeLabel =
      l.toStatus === 'SIAP PAKAI'
        ? `SIAP PAKAI · RG ${l.regrindCountAfter}x`
        : l.toStatus === 'PERLU CEK'
        ? 'PERLU CEK QC'
        : 'SCRAP';

    return {
      id: `RET-${l.transactionId}`,
      kind: 'UNIT_RETURN',
      title: l.unitId,
      subtitle: `${spec} · ${l.vendorId || 'Vendor'}${l.orderId ? ` · ${l.orderId}` : ''}`,
      qtyText: '1 unit',
      vendorId: l.vendorId || '',
      orderId: l.orderId || '',
      tumpulDate,
      sentDate,
      returnDate: l.eventDate,
      leadTimeDays: leadTimeDays !== null && leadTimeDays >= 0 ? leadTimeDays : null,
      totalCycleDays: totalCycleDays !== null && totalCycleDays >= 0 ? totalCycleDays : null,
      outcomeLabel,
      outcomeTone,
      navPage: 'scan',
      navUnitId: l.unitId,
    };
  });

  if (returnedItems.length === 0) {
    completedOrders
      .slice()
      .sort((a, b) => (b.tglTerima || b.tglPr || '').localeCompare(a.tglTerima || a.tglPr || ''))
      .slice(0, 12)
      .forEach((o) => {
        const lead =
          o.tglKirim && o.tglTerima ? daysBetween(o.tglKirim, o.tglTerima) : null;
        const totalD =
          o.tglPr && o.tglTerima ? daysBetween(o.tglPr, o.tglTerima) : null;
        returnedItems.push({
          id: `ORD-${o.orderId}`,
          kind: 'ORDER_DONE',
          title: `${o.orderId} · ${o.vendorId}`,
          subtitle: `${o.vendorName} · ${o.qtyReceived}/${o.qtySent} unit kembali ke pabrik`,
          qtyText: `${o.qtyReceived} unit`,
          vendorId: o.vendorId,
          orderId: o.orderId,
          sentDate: o.tglKirim || undefined,
          returnDate: o.tglTerima || o.tglPr,
          leadTimeDays: lead !== null && lead >= 0 ? lead : null,
          totalCycleDays: totalD !== null && totalD >= 0 ? totalD : null,
          outcomeLabel: `SELESAI (${o.qtyReceived} unit)`,
          outcomeTone: 'done',
          navPage: 'orders',
        });
      });
  }

  return {
    summary: {
      tiketTumpulCount: pendingRequests.length,
      tiketKaratCount,
      antreAsahCount: waitingUnits.length,
      antreUnplannedCount: unplannedWaitingUnits.length,
      antreOverdueCount: antreOverdueUnits.length,
      antreEarliestDate: minDate([
        ...pendingRequests.map((r) => r.date),
        ...waitingUnits.map((u) => u.lastEventDate),
      ]),
      antreMaxAgeDays: maxAge(
        [
          ...pendingRequests.map((r) => r.date),
          ...waitingUnits.map((u) => u.lastEventDate),
        ],
        today
      ),
      draftOrderCount: draftOrders.length,
      prToPoOrderCount: prToPoOrders.length,
      prToPoUnitCount,
      prToPoEarliestDate: minDate(prToPoDates),
      prToPoMaxAgeDays: maxAge(prToPoDates, today),
      prToPoOverdueCount,
      eximBcOrderCount: eximBcOrders.length,
      eximBcUnitCount,
      eximBcEarliestDate: minDate(eximBcDates),
      eximBcMaxAgeDays: maxAge(eximBcDates, today),
      eximBcOverdueCount,
      pickupOrderCount: pickupOrders.length,
      pickupUnitCount,
      pickupEarliestDate: minDate(pickupDates),
      pickupMaxAgeDays: maxAge(pickupDates, today),
      pickupOverdueCount,
      diasahVendorCount: vendorUnits.length,
      vendorOverdueCount: vendorOverdueUnits.length,
      vendorEarliestDate: minDate([
        ...vendorUnits.map((u) => u.lastEventDate),
        ...openVendorOrders.map((o) => o.tglKirim),
      ]),
      vendorMaxAgeDays: maxAge(
        [
          ...vendorUnits.map((u) => u.lastEventDate),
          ...openVendorOrders.map((o) => o.tglKirim),
        ],
        today
      ),
      openVendorOrdersCount: openVendorOrders.length,
      discrepancyOrderCount,
      returnedUnitCount: returnedLogs.length,
      returnedUnit30dCount,
      returnedReadyCount,
      returnedCheckCount,
      returnedScrapCount,
      returnedLatestDate: maxDate([
        ...returnedLogs.map((l) => l.eventDate),
        ...completedOrders.map((o) => o.tglTerima),
      ]),
      completedOrderCount: completedOrders.length,
      partialOrderCount,
      avgLeadTimeDays,
      avgTotalCycleDays,
    },
    activeItems,
    returnedItems,
  };
}

// =========================================================================
// Layer 2: Detail Diagram Perjalanan 1 Order Pengasahan (7 Fase / 23 Langkah SOP)
// =========================================================================

export interface OrderJourneyPhase {
  step: number;
  code:
    | 'TUMPUL'
    | 'PR_PREP'
    | 'PURCHASING_PO'
    | 'EXIM_BC'
    | 'PICKUP_KELUAR'
    | 'VENDOR_ASAH'
    | 'KEMBALI_SIAP';
  title: string;
  pic: string;
  sopRef: string;
  status: 'DONE' | 'ACTIVE' | 'SKIPPED' | 'PENDING';
  dateLabel: string;
  docRef?: string;
  qtyText: string;
  durationDays: number | null;
  stdLabel: string;
  isOverdue: boolean;
  detailText: string;
}

export interface OrderJourneyUnitTrace {
  unitId: string;
  toolCode: string;
  specification: string;
  inPlanned: boolean;
  inSent: boolean;
  inReceived: boolean;
  tumpulDate: string;
  sentDate: string;
  returnDate: string;
  readyDate: string;
  currentStatus: ToolUnit['currentStatus'] | 'TIDAK DIKETAHUI';
  outcomeLabel: string;
  outcomeTone: 'planned' | 'vendor' | 'ready' | 'check' | 'scrap';
  totalDays: number | null;
}

export interface OrderJourneyDetail {
  order: RegrindOrder;
  classification: OrderSopClassification;
  plannedCount: number;
  sentCount: number;
  receivedCount: number;
  outstandingCount: number;
  readyCount: number;
  qcCount: number;
  scrapCount: number;
  cycleStartDate: string;
  cycleStartSource: 'TUMPUL' | 'PR' | 'SEND' | 'NONE';
  cycleEndDate: string;
  totalElapsedDays: number | null;
  isCompleted: boolean;
  phases: OrderJourneyPhase[];
  unitTraces: OrderJourneyUnitTrace[];
}

export function buildOrderJourneyDetail(params: {
  order: RegrindOrder;
  units: ToolUnit[];
  toolTypeMap: Record<string, ToolType>;
  logs: MovementLog[];
  vendorMap: Record<string, Vendor>;
  settings: SystemSettings;
  today?: string;
}): OrderJourneyDetail {
  const { order, units, toolTypeMap, logs, vendorMap, settings, today } = params;

  const vendorSla = getVendorSlaLimit(
    order.vendorId,
    vendorMap,
    settings.vendorAgingLimitDays
  );
  const classification = classifyOrderSopStage(order, vendorSla);
  const isNonBc = classification.isNonBc;

  const unitById: Record<string, ToolUnit> = {};
  units.forEach((u) => {
    unitById[u.unitId] = u;
  });

  const plannedList = order.unitIdsPlanned || [];
  const sentList = order.unitIdsSent || [];
  const receivedList = order.unitIdsReceived || [];

  const plannedSet = new Set(plannedList);
  const sentSet = new Set(sentList);
  const receivedSet = new Set(receivedList);

  const involvedIds: string[] = [];
  const seen = new Set<string>();
  [...sentList, ...plannedList, ...receivedList].forEach((uid) => {
    if (uid && !seen.has(uid)) {
      seen.add(uid);
      involvedIds.push(uid);
    }
  });

  // Index logs for cycle / order resolution
  const logsByUnit: Record<string, MovementLog[]> = {};
  logs.forEach((l) => {
    if (!seen.has(l.unitId) && l.orderId !== order.orderId) return;
    if (!logsByUnit[l.unitId]) logsByUnit[l.unitId] = [];
    logsByUnit[l.unitId].push(l);
  });

  Object.values(logsByUnit).forEach((arr) =>
    arr.sort((a, b) => (a.eventDate || '').localeCompare(b.eventDate || ''))
  );

  const unitTraces: OrderJourneyUnitTrace[] = involvedIds.map((uid) => {
    const u = unitById[uid];
    const uLogs = logsByUnit[uid] || [];
    const sendLog = uLogs.find(
      (l) => l.orderId === order.orderId && l.activity === 'KIRIM KE VENDOR ASAH'
    );
    const retLog = uLogs.find(
      (l) => l.orderId === order.orderId && l.activity === 'SELESAI DIASAH'
    );

    const refCutoff = sendLog?.eventDate || order.tglKirim || order.tglPr || '';
    let tumpulDate = '';
    if (sendLog?.cycleId) {
      const cycTumpul = uLogs.find(
        (l) =>
          l.cycleId === sendLog.cycleId &&
          (l.activity === 'KEMBALI KE GUDANG (TUMPUL)' ||
            l.activity === 'DIALIHKAN KE ASAH')
      );
      if (cycTumpul) tumpulDate = cycTumpul.eventDate;
    }
    if (!tumpulDate) {
      const candidateDull = uLogs
        .filter(
          (l) =>
            (l.activity === 'KEMBALI KE GUDANG (TUMPUL)' ||
              l.activity === 'DIALIHKAN KE ASAH') &&
            (!refCutoff || l.eventDate <= refCutoff)
        )
        .pop();
      if (candidateDull) {
        tumpulDate = candidateDull.eventDate;
      } else if (u?.currentStatus === 'MENUNGGU ASAH' && u.lastEventDate) {
        tumpulDate = u.lastEventDate;
      }
    }

    const sentDate = sendLog?.eventDate || (sentSet.has(uid) ? order.tglKirim || '' : '');
    const returnDate = retLog?.eventDate || (receivedSet.has(uid) ? order.tglTerima || '' : '');

    let readyDate = '';
    let outcomeLabel = 'Rencana PR';
    let outcomeTone: OrderJourneyUnitTrace['outcomeTone'] = 'planned';

    if (receivedSet.has(uid) || retLog) {
      if (retLog?.toStatus === 'SIAP PAKAI') {
        readyDate = retLog.eventDate;
        outcomeLabel = `Siap Pakai (RG ${retLog.regrindCountAfter}x)`;
        outcomeTone = 'ready';
      } else if (retLog?.toStatus === 'SCRAP') {
        outcomeLabel = 'Scrap / Afkir';
        outcomeTone = 'scrap';
      } else if (retLog?.toStatus === 'PERLU CEK') {
        const postLog = uLogs.find(
          (l) =>
            l.eventDate >= retLog.eventDate &&
            l.transactionId !== retLog.transactionId &&
            (l.activity === 'LOLOS CEK KARAT' ||
              l.activity === 'SCRAP / RUSAK' ||
              l.activity === 'DIALIHKAN KE ASAH')
        );
        if (postLog?.toStatus === 'SIAP PAKAI') {
          readyDate = postLog.eventDate;
          outcomeLabel = 'Siap Pakai (Lolos QC)';
          outcomeTone = 'ready';
        } else if (postLog?.toStatus === 'SCRAP') {
          outcomeLabel = 'Scrap (Pasca QC)';
          outcomeTone = 'scrap';
        } else if (u?.currentStatus === 'SIAP PAKAI') {
          readyDate = u.lastEventDate || returnDate;
          outcomeLabel = 'Siap Pakai';
          outcomeTone = 'ready';
        } else {
          outcomeLabel = 'Perlu Cek QC';
          outcomeTone = 'check';
        }
      } else if (u?.currentStatus === 'SIAP PAKAI') {
        readyDate = returnDate || u.lastEventDate;
        outcomeLabel = 'Siap Pakai';
        outcomeTone = 'ready';
      } else if (u?.currentStatus === 'PERLU CEK') {
        outcomeLabel = 'Perlu Cek QC';
        outcomeTone = 'check';
      } else if (u?.currentStatus === 'SCRAP') {
        outcomeLabel = 'Scrap / Afkir';
        outcomeTone = 'scrap';
      } else {
        readyDate = returnDate;
        outcomeLabel = 'Diterima Pabrik';
        outcomeTone = 'ready';
      }
    } else if (sentSet.has(uid)) {
      outcomeLabel = 'Sedang Diasah Vendor';
      outcomeTone = 'vendor';
    }

    const startD = tumpulDate || order.tglPr || sentDate;
    const endD =
      outcomeTone === 'ready' || outcomeTone === 'scrap'
        ? readyDate || returnDate || today
        : today;
    const totalDays = startD ? daysBetween(startD, endD) : null;

    const toolCode = u?.toolCode || sendLog?.toolCode || retLog?.toolCode || '';
    const spec =
      (toolCode && toolTypeMap[toolCode]?.specification) ||
      sendLog?.specificationSnapshot ||
      retLog?.specificationSnapshot ||
      '';

    return {
      unitId: uid,
      toolCode,
      specification: spec,
      inPlanned: plannedSet.has(uid),
      inSent: sentSet.has(uid),
      inReceived: receivedSet.has(uid),
      tumpulDate,
      sentDate,
      returnDate,
      readyDate,
      currentStatus: u?.currentStatus || 'TIDAK DIKETAHUI',
      outcomeLabel,
      outcomeTone,
      totalDays: totalDays !== null && totalDays >= 0 ? totalDays : null,
    };
  });

  const plannedCount = plannedList.length;
  const sentCount = order.qtySent || sentList.length;
  const receivedCount = order.qtyReceived || receivedList.length;
  const outstandingCount = Math.max(0, sentCount - receivedCount);
  const targetBatchQty = Math.max(plannedCount, sentCount);

  const readyCount = unitTraces.filter((t) => t.inReceived && t.outcomeTone === 'ready').length;
  const qcCount = unitTraces.filter((t) => t.inReceived && t.outcomeTone === 'check').length;
  const scrapCount = unitTraces.filter((t) => t.inReceived && t.outcomeTone === 'scrap').length;

  const earliestTumpulDate = minDate(unitTraces.map((t) => t.tumpulDate));
  const prDate = (order.tglPr || '').trim();
  const poDate = (order.tglPo || '').trim();
  const hasPo = Boolean((order.noPo || '').trim() || poDate);
  const bcAjukanDate = (order.tglAjukanBc || '').trim();
  const bcTerbitDate = (order.tglBc || '').trim();
  const hasBc = Boolean((order.noBc || '').trim() || bcTerbitDate);
  const pickupDate = (order.tglJadwalPickup || '').trim();
  const sentDate = (order.tglKirim || '').trim() || minDate(unitTraces.map((t) => t.sentDate));
  const vendorSelesaiDate = (order.tglVendorSelesai || '').trim();
  const returnDate =
    (order.tglTerima || '').trim() || maxDate(unitTraces.map((t) => t.returnDate));
  const latestReadyDate = maxDate(unitTraces.map((t) => t.readyDate));

  const cycleStartDate = earliestTumpulDate || prDate || sentDate;
  const cycleStartSource: OrderJourneyDetail['cycleStartSource'] = earliestTumpulDate
    ? 'TUMPUL'
    : prDate
    ? 'PR'
    : sentDate
    ? 'SEND'
    : 'NONE';
  const isCompleted = order.status === 'SELESAI' && qcCount === 0;
  const cycleEndDate = isCompleted ? latestReadyDate || returnDate : '';
  const totalElapsedDays = cycleStartDate
    ? daysBetween(cycleStartDate, cycleEndDate || today)
    : null;

  // Compute each of the 7 SOP Phases
  const prPrepDays =
    earliestTumpulDate && prDate ? daysBetween(earliestTumpulDate, prDate) : null;

  const poAnchorStart = prDate || earliestTumpulDate;
  const poDuration =
    poAnchorStart && (poDate || (classification.stage === 'PR_TO_PO' && !hasPo))
      ? daysBetween(poAnchorStart, poDate || today)
      : null;
  const poDone = hasPo || hasBc || Boolean(pickupDate || order.noSj) || sentCount > 0;

  const bcAnchorStart = bcAjukanDate || poDate || prDate;
  const bcDone = !isNonBc && (hasBc || Boolean(pickupDate || order.noSj) || sentCount > 0);
  const bcDuration =
    !isNonBc && bcAnchorStart && (bcTerbitDate || classification.stage === 'EXIM_BC')
      ? daysBetween(bcAnchorStart, bcTerbitDate || today)
      : null;

  const pickupAnchorStart = (!isNonBc ? bcTerbitDate : '') || poDate || prDate;
  const pickupDone = sentCount > 0;
  const pickupDuration =
    pickupAnchorStart && (sentDate || pickupDate || classification.stage === 'READY_PICKUP')
      ? daysBetween(pickupAnchorStart, sentDate || today)
      : null;

  const vendorEnd =
    receivedCount >= sentCount && sentCount > 0 ? returnDate || vendorSelesaiDate : '';
  const vendorDuration =
    sentDate && (vendorEnd || sentCount > 0)
      ? daysBetween(sentDate, vendorEnd || today)
      : null;

  const qcAnchorStart = returnDate;
  const qcDuration =
    qcAnchorStart && (latestReadyDate || qcCount > 0)
      ? daysBetween(qcAnchorStart, latestReadyDate || today)
      : null;

  const phases: OrderJourneyPhase[] = [
    {
      step: 1,
      code: 'TUMPUL',
      title: '1. Tumpul & Serah Terima Gudang',
      pic: 'Produksi → Warehouse',
      sopRef: 'SOP #1–2 · Std 15 mnt',
      status:
        earliestTumpulDate || prDate || sentCount > 0 ? 'DONE' : 'PENDING',
      dateLabel: earliestTumpulDate || (targetBatchQty > 0 ? 'Batch tanpa log tumpul' : '—'),
      qtyText: `${targetBatchQty} unit`,
      durationDays: null,
      stdLabel: 'Std 15 mnt',
      isOverdue: false,
      detailText: earliestTumpulDate
        ? `Tumpul paling awal tercatat ${earliestTumpulDate}`
        : 'Input manual/log tumpul dari mesin produksi',
    },
    {
      step: 2,
      code: 'PR_PREP',
      title: '2. Persiapan Dokumen & PR',
      pic: 'Warehouse',
      sopRef: 'SOP #3–4 · Std 4 hari',
      status: prDate ? 'DONE' : targetBatchQty > 0 ? 'ACTIVE' : 'PENDING',
      dateLabel: prDate || '—',
      docRef: `PR · ${order.orderId}`,
      qtyText: `${plannedCount > 0 ? plannedCount : sentCount} unit`,
      durationDays: prPrepDays !== null && prPrepDays >= 0 ? prPrepDays : null,
      stdLabel: `Std ${SOP_STAGE_LEAD_DAYS.SERAH_TERIMA_PR} hari`,
      isOverdue:
        prPrepDays !== null && prPrepDays > SOP_STAGE_LEAD_DAYS.SERAH_TERIMA_PR,
      detailText:
        plannedCount > 0
          ? `${plannedCount} ID Unit direncanakan untuk pengasahan`
          : 'Pilih unit tumpul pada Rencana Unit PR jika sudah siap diajukan',
    },
    {
      step: 3,
      code: 'PURCHASING_PO',
      title: '3. RFQ, Persetujuan PR & Terbit PO',
      pic: 'Purchasing (Input WH)',
      sopRef: 'SOP #5–7 · Std 22 hari',
      status: poDone
        ? 'DONE'
        : classification.stage === 'PR_TO_PO'
        ? 'ACTIVE'
        : 'PENDING',
      dateLabel: poDate || (order.noPo ? 'PO Tercatat' : 'Belum terbit PO'),
      docRef: order.noPo ? `PO ${order.noPo}` : undefined,
      qtyText: `${targetBatchQty} unit`,
      durationDays: poDuration !== null && poDuration >= 0 ? poDuration : null,
      stdLabel: `Std ${SOP_STAGE_LEAD_DAYS.PR_TO_PO} hari`,
      isOverdue:
        poDuration !== null && poDuration > SOP_STAGE_LEAD_DAYS.PR_TO_PO,
      detailText: order.noPo
        ? `PO ${order.noPo}${poDate ? ` terbit ${poDate}` : ''}`
        : 'Menunggu RFQ, Persetujuan PR & nomor PO dari Purchasing',
    },
    {
      step: 4,
      code: 'EXIM_BC',
      title: '4. Dokumen EXIM & Verifikasi Bea Cukai',
      pic: 'EXIM / Bea Cukai (Input WH)',
      sopRef: 'SOP #8–10 · Std 10 hari',
      status: isNonBc
        ? 'SKIPPED'
        : bcDone
        ? 'DONE'
        : classification.stage === 'EXIM_BC'
        ? 'ACTIVE'
        : 'PENDING',
      dateLabel: isNonBc
        ? 'Non-BC (Lokal · Dilewati)'
        : bcTerbitDate || (bcAjukanDate ? `Ajukan ${bcAjukanDate}` : 'Belum ada BC'),
      docRef: !isNonBc
        ? [order.bcType, order.noBc].filter(Boolean).join(' ')
        : 'Non-BC',
      qtyText: isNonBc ? '—' : `${targetBatchQty} unit`,
      durationDays: bcDuration !== null && bcDuration >= 0 ? bcDuration : null,
      stdLabel: isNonBc ? 'Tidak perlu BC' : `Std ${SOP_STAGE_LEAD_DAYS.EXIM_BC} hari`,
      isOverdue:
        !isNonBc &&
        bcDuration !== null &&
        bcDuration > SOP_STAGE_LEAD_DAYS.EXIM_BC,
      detailText: isNonBc
        ? 'Pengiriman lokal tanpa pemberitahuan pabean (BC)'
        : order.noBc
        ? `${order.bcType || 'BC'} No. ${order.noBc}${bcTerbitDate ? ` terbit ${bcTerbitDate}` : ''}`
        : bcAjukanDate
        ? `Diajukan ${bcAjukanDate}, menunggu persetujuan Bea Cukai`
        : 'Menunggu pembuatan & verifikasi dokumen BC',
    },
    {
      step: 5,
      code: 'PICKUP_KELUAR',
      title: '5. Jadwal Pickup, Surat Jalan & Keluar RDI',
      pic: 'Purchasing / Vendor / WH / Security',
      sopRef: 'SOP #11–17 · Std 22 hari',
      status: pickupDone
        ? 'DONE'
        : classification.stage === 'READY_PICKUP'
        ? 'ACTIVE'
        : 'PENDING',
      dateLabel: sentDate
        ? `Keluar ${sentDate}`
        : pickupDate
        ? `Jadwal ${pickupDate}`
        : 'Belum dijadwalkan',
      docRef: order.noSj ? `SJ ${order.noSj}` : undefined,
      qtyText: sentCount > 0 ? `${sentCount} dikirim` : `${plannedCount} rencana`,
      durationDays: pickupDuration !== null && pickupDuration >= 0 ? pickupDuration : null,
      stdLabel: `Std ${SOP_STAGE_LEAD_DAYS.READY_PICKUP} hari`,
      isOverdue:
        pickupDuration !== null &&
        pickupDuration > SOP_STAGE_LEAD_DAYS.READY_PICKUP,
      detailText: sentDate
        ? `${sentCount} unit keluar RDI${order.noSj ? ` · SJ ${order.noSj}` : ''}${pickupDate ? ` (Jadwal ${pickupDate})` : ''}`
        : pickupDate
        ? `Jadwal pickup ${pickupDate}, siap eksekusi Kirim Unit`
        : 'Menunggu konfirmasi jadwal pickup Vendor & kesiapan Surat Jalan',
    },
    {
      step: 6,
      code: 'VENDOR_ASAH',
      title: '6. Proses Pengasahan & Pengembalian Vendor',
      pic: `Vendor (${order.vendorId})`,
      sopRef: `SOP #18–20 · SLA ${vendorSla} hari (SOP 56 hari)`,
      status:
        sentCount > 0 && receivedCount >= sentCount
          ? 'DONE'
          : sentCount > 0
          ? 'ACTIVE'
          : 'PENDING',
      dateLabel: returnDate
        ? `Kembali ${returnDate}`
        : vendorSelesaiDate
        ? `Selesai Asah ${vendorSelesaiDate}`
        : sentDate
        ? `Sejak ${sentDate}`
        : '—',
      docRef: order.vendorName,
      qtyText:
        sentCount > 0 ? `${receivedCount} / ${sentCount} kembali` : '0 unit',
      durationDays: vendorDuration !== null && vendorDuration >= 0 ? vendorDuration : null,
      stdLabel: `SLA ${vendorSla} hari`,
      isOverdue:
        vendorDuration !== null &&
        vendorDuration > vendorSla &&
        order.status !== 'SELESAI',
      detailText:
        sentCount === 0
          ? 'Belum ada unit dikirim ke vendor'
          : receivedCount >= sentCount
          ? `Semua ${receivedCount} unit telah dikirim kembali ke RDI`
          : `${outstandingCount} unit masih dalam proses di ${order.vendorName}${vendorSelesaiDate ? ` · Info selesai ${vendorSelesaiDate}` : ''}`,
    },
    {
      step: 7,
      code: 'KEMBALI_SIAP',
      title: '7. Terima Pabrik, Cek QC & Rilis Siap Pakai',
      pic: 'Warehouse',
      sopRef: 'SOP #21–23 · Std 90 mnt',
      status: isCompleted
        ? 'DONE'
        : receivedCount > 0
        ? 'ACTIVE'
        : 'PENDING',
      dateLabel: latestReadyDate || returnDate || '—',
      docRef: isCompleted ? 'LENGKAP / OK' : qcCount > 0 ? 'ADA QC' : undefined,
      qtyText:
        receivedCount > 0
          ? `${readyCount} siap · ${qcCount} QC · ${scrapCount} scrap`
          : '0 unit',
      durationDays: qcDuration !== null && qcDuration >= 0 ? qcDuration : null,
      stdLabel: 'Std 90 mnt',
      isOverdue: qcCount > 0 && (qcDuration ?? 0) > 2,
      detailText:
        receivedCount === 0
          ? 'Menunggu kedatangan unit kembali ke gudang pabrik'
          : qcCount > 0
          ? `${qcCount} unit masih berstatus PERLU CEK QC sebelum dirilis ke rak Siap Pakai`
          : isCompleted
          ? `${readyCount} unit siap dipakai produksi${scrapCount > 0 ? `, ${scrapCount} scrap` : ''}`
          : `${receivedCount} unit sudah diterima, sisa ${outstandingCount} unit lagi`,
    },
  ];

  return {
    order,
    classification,
    plannedCount,
    sentCount,
    receivedCount,
    outstandingCount,
    readyCount,
    qcCount,
    scrapCount,
    cycleStartDate,
    cycleStartSource,
    cycleEndDate,
    totalElapsedDays:
      totalElapsedDays !== null && totalElapsedDays >= 0 ? totalElapsedDays : null,
    isCompleted,
    phases,
    unitTraces,
  };
}

/**
 * Memetakan Unit_ID yang sudah terikat pada order PR berstatus DRAFT (qtySent === 0)
 * agar tidak muncul lagi saat membuat PR baru atau memilih unit pada PR lain.
 */
export function buildReservedPrUnitMap(orders: RegrindOrder[]): Record<string, string> {
  const map: Record<string, string> = {};
  orders.forEach((o) => {
    if (o.status === 'DRAFT' && o.qtySent === 0) {
      (o.unitIdsPlanned || []).forEach((uid) => {
        if (uid && !map[uid]) map[uid] = o.orderId;
      });
    }
  });
  return map;
}

/**
 * Menyaring daftar unit MENUNGGU ASAH agar unit yang sudah diajukan di PR lain
 * tidak muncul lagi di PR baru. Pada mode edit PR, unit yang sudah tercatat pada
 * `currentOrderId` tetap ditampilkan agar bisa dipertahankan atau dilepas.
 */
export function getAvailablePrWaitingUnits(
  waitingUnits: ToolUnit[],
  reservedPrMap: Record<string, string>,
  currentOrderId?: string | null,
  currentPlannedIds: string[] = []
): ToolUnit[] {
  const currentPlannedSet = new Set(currentPlannedIds);
  return waitingUnits.filter((u) => {
    if (currentOrderId && currentPlannedSet.has(u.unitId)) return true;
    const holder = reservedPrMap[u.unitId];
    if (!holder) return true;
    return Boolean(currentOrderId && holder === currentOrderId);
  });
}
