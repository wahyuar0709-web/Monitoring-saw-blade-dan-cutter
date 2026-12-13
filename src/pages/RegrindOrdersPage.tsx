import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardList,
  Download,
  FileText,
  GitBranch,
  PackageCheck,
  Pencil,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import {
  EmptyState,
  LoadingState,
  PageHeader,
  PaginationBar,
  SearchInput,
  SegmentedTabs,
  SortableTh,
} from '../components/ExecutiveUI';
import { Modal } from '../components/Modal';
import { OrderJourneyModal } from '../components/OrderJourneyModal';
import { PurchaseRequisitionModal } from '../components/PurchaseRequisitionModal';
import { ToolSpecInline } from '../components/ToolSpecDetails';
import { useApp } from '../context/AppContext';
import { useTableSort } from '../hooks/useTableSort';
import { formatUserError } from '../lib/errors';
import { exportRowsToXlsx } from '../lib/excel';
import { sortByKey } from '../lib/tableSort';
import { getToolDetailFields, matchesToolSearch } from '../lib/toolDetails';
import {
  buildReservedPrUnitMap,
  classifyOrderSopStage,
  getAvailablePrWaitingUnits,
  isOrderNonBc,
  type OrderSopStage,
} from '../lib/regrindJourney';
import {
  batchReceiveRegrindUnits,
  batchSendRegrindUnits,
  createRegrindOrder,
  deleteDraftRegrindOrder,
  fetchAllMovementLogsPaged,
  markOrderDiscrepancy,
  updateRegrindOrderMeta,
} from '../services/firestoreService';
import {
  canApprove,
  canOperate,
  daysBetween,
  isAdminRole,
  todayISO,
  type MovementLog,
  type RegrindOrder,
} from '../types/domain';

type OrderFilterMode = 'ALL' | 'OPEN' | 'COMPLIANCE' | 'SELESAI';
type OrderSortKey = 'orderId' | 'vendor' | 'tglPr' | 'tglKirim' | 'qty' | 'leadTime' | 'status';
type OrderUnitSortKey = 'unitId' | 'brand' | 'toolType' | 'material' | 'specification' | 'status';

interface Props {
  initialFilter?: OrderFilterMode;
  initialStageFilter?: 'ALL' | OrderSopStage;
  initialSearch?: string;
  onNavigate?: (page: string, unitId?: string) => void;
}

const PAGE_SIZE = 20;
const MAX_ORDER_UNITS = 100;

export const RegrindOrdersPage: React.FC<Props> = ({
  initialFilter,
  initialStageFilter,
  initialSearch,
  onNavigate,
}) => {
  const {
    loadingData,
    profile,
    settings,
    vendors,
    vendorMap,
    toolUnits,
    toolTypeMap,
    regrindOrders,
    refreshAll,
    refreshOrders,
    refreshUnits,
    refreshProblems,
    notify,
  } = useApp();

  const operable = canOperate(profile?.role);
  const userIsSpv = canApprove(profile?.role);
  const isAdmin = isAdminRole(profile?.role);
  const canEditDocs =
    operable || profile?.role === 'EXIM' || profile?.role === 'PURCHASING';
  const activeVendors = useMemo(() => vendors.filter((v) => v.active), [vendors]);

  const unitMap = useMemo(() => {
    const m: Record<string, { toolCode: string; spec: string; identNr?: string }> = {};
    toolUnits.forEach((u) => {
      m[u.unitId] = {
        toolCode: u.toolCode,
        spec: toolTypeMap[u.toolCode]?.specification || '',
        identNr: u.identNr,
      };
    });
    return m;
  }, [toolUnits, toolTypeMap]);

  const [statusFilter, setStatusFilter] = useState<OrderFilterMode>(initialFilter ?? 'ALL');
  const [stageFilter, setStageFilter] = useState<'ALL' | OrderSopStage>(initialStageFilter ?? 'ALL');
  const [search, setSearch] = useState(initialSearch ?? '');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const { sort: orderSort, toggleSort: toggleOrderSort, setSortKey: setOrderSortKey } =
    useTableSort<OrderSortKey>(null, 'asc', () => setPage(1));
  const { sort: unitSort, toggleSort: toggleUnitSort } = useTableSort<OrderUnitSortKey>();

  useEffect(() => {
    if (initialFilter !== undefined) {
      setStatusFilter(initialFilter);
      setPage(1);
    }
  }, [initialFilter]);

  useEffect(() => {
    if (initialStageFilter !== undefined) {
      setStageFilter(initialStageFilter);
      setPage(1);
    }
  }, [initialStageFilter]);

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
      setPage(1);
    }
  }, [initialSearch]);

  // Create modal
  const [createOpen, setCreateOpen] = useState(false);
  const [vendorId, setVendorId] = useState('');
  const [tglPr, setTglPr] = useState(todayISO());
  const [noPo, setNoPo] = useState('');
  const [tglPo, setTglPo] = useState('');
  const [tglAjukanBc, setTglAjukanBc] = useState('');
  const [tglBc, setTglBc] = useState('');
  const [bcType, setBcType] = useState('Non-BC');
  const [noBc, setNoBc] = useState('');
  const [tglJadwalPickup, setTglJadwalPickup] = useState('');
  const [noSj, setNoSj] = useState('');
  const [totalCost, setTotalCost] = useState('0');
  const [notes, setNotes] = useState('');
  const [createPlannedIds, setCreatePlannedIds] = useState<string[]>([]);
  const [createPlanSearch, setCreatePlanSearch] = useState('');
  const [busy, setBusy] = useState(false);

  // Edit BC / SJ / Milestone / Biaya metadata modal
  const [editOrder, setEditOrder] = useState<RegrindOrder | null>(null);
  const [editVendorId, setEditVendorId] = useState('');
  const [editTglPr, setEditTglPr] = useState('');
  const [editNoPo, setEditNoPo] = useState('');
  const [editTglPo, setEditTglPo] = useState('');
  const [editBcType, setEditBcType] = useState('Non-BC');
  const [editTglAjukanBc, setEditTglAjukanBc] = useState('');
  const [editNoBc, setEditNoBc] = useState('');
  const [editTglBc, setEditTglBc] = useState('');
  const [editTglJadwalPickup, setEditTglJadwalPickup] = useState('');
  const [editNoSj, setEditNoSj] = useState('');
  const [editTglVendorSelesai, setEditTglVendorSelesai] = useState('');
  const [editTotalCost, setEditTotalCost] = useState('0');
  const [editNotes, setEditNotes] = useState('');
  const [editPlannedIds, setEditPlannedIds] = useState<string[]>([]);
  const [editPlanSearch, setEditPlanSearch] = useState('');

  // Discrepancy confirmation modal
  const [discOrder, setDiscOrder] = useState<RegrindOrder | null>(null);
  const [discNote, setDiscNote] = useState('');

  // Send modal
  const [sendOrder, setSendOrder] = useState<RegrindOrder | null>(null);
  const [sendSearch, setSendSearch] = useState('');
  const [selectedToSend, setSelectedToSend] = useState<string[]>([]);
  const [sendDate, setSendDate] = useState(todayISO());

  // Partial receive modal
  const [recvOrder, setRecvOrder] = useState<RegrindOrder | null>(null);
  const [recvOutcomes, setRecvOutcomes] = useState<Record<string, 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP'>>({});
  const [selectedToRecv, setSelectedToRecv] = useState<string[]>([]);
  const [recvDate, setRecvDate] = useState(todayISO());
  const [recvRemark, setRecvRemark] = useState('');

  // Purchase Requisition (RDI-A-CG-01) modal
  const [prModal, setPrModal] = useState<{ open: boolean; order: RegrindOrder | null }>({
    open: false,
    order: null,
  });

  // Detail Journey Diagram modal + cached logs
  const [journeyOrder, setJourneyOrder] = useState<RegrindOrder | null>(null);
  const [journeyLogs, setJourneyLogs] = useState<MovementLog[]>([]);
  const [journeyLogsLoaded, setJourneyLogsLoaded] = useState(false);

  // Delete empty DRAFT confirmation modal
  const [deleteDraftTarget, setDeleteDraftTarget] = useState<RegrindOrder | null>(null);
  const [expandedOrderUnits, setExpandedOrderUnits] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let active = true;
    if (journeyOrder && !journeyLogsLoaded) {
      fetchAllMovementLogsPaged(500, 12)
        .then((rows) => {
          if (active) {
            setJourneyLogs(rows);
            setJourneyLogsLoaded(true);
          }
        })
        .catch(() => {
          if (active) setJourneyLogsLoaded(true);
        });
    }
  return () => {
      active = false;
    };
  }, [journeyOrder, journeyLogsLoaded]);

  const waitingUnits = useMemo(
    () =>
      toolUnits
        .filter((u) => u.currentStatus === 'MENUNGGU ASAH')
        .sort((a, b) =>
          a.unitId.localeCompare(b.unitId, 'id', { numeric: true, sensitivity: 'base' })
        ),
    [toolUnits]
  );

  const waitingUnitIdSet = useMemo(
    () => new Set(waitingUnits.map((u) => u.unitId)),
    [waitingUnits]
  );

  const plannedElsewhereMap = useMemo(
    () => buildReservedPrUnitMap(regrindOrders),
    [regrindOrders]
  );

  const createAvailablePlanUnits = useMemo(
    () => getAvailablePrWaitingUnits(waitingUnits, plannedElsewhereMap),
    [waitingUnits, plannedElsewhereMap]
  );

  const filteredCreatePlanUnits = useMemo(() => {
    if (!createPlanSearch.trim()) return createAvailablePlanUnits;
    return createAvailablePlanUnits.filter((u) =>
      matchesToolSearch(createPlanSearch, toolTypeMap[u.toolCode], u)
    );
  }, [createAvailablePlanUnits, createPlanSearch, toolTypeMap]);

  const editAvailablePlanUnits = useMemo(
    () =>
      editOrder
        ? getAvailablePrWaitingUnits(
            waitingUnits,
            plannedElsewhereMap,
            editOrder.orderId,
            editOrder.unitIdsPlanned || []
          )
        : [],
    [waitingUnits, plannedElsewhereMap, editOrder]
  );

  const filteredEditPlanUnits = useMemo(() => {
    if (!editPlanSearch.trim()) return editAvailablePlanUnits;
    return editAvailablePlanUnits.filter((u) =>
      matchesToolSearch(editPlanSearch, toolTypeMap[u.toolCode], u)
    );
  }, [editAvailablePlanUnits, editPlanSearch, toolTypeMap]);

  const filteredWaitingUnits = useMemo(() => {
    if (!sendSearch.trim()) return waitingUnits;
    return waitingUnits.filter((u) =>
      matchesToolSearch(sendSearch, toolTypeMap[u.toolCode], u)
    );
  }, [waitingUnits, sendSearch, toolTypeMap]);

  const complianceCount = useMemo(
    () =>
      regrindOrders.filter(
        (o) =>
          o.status === 'PARSIAL' ||
          o.status === 'DISCREPANCY' ||
          (o.status === 'DI_VENDOR' && !String(o.noBc || '').trim())
      ).length,
    [regrindOrders]
  );

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return regrindOrders.filter((o) => {
      if (statusFilter === 'OPEN' && o.status === 'SELESAI') return false;
      if (statusFilter === 'SELESAI' && o.status !== 'SELESAI') return false;
      if (statusFilter === 'COMPLIANCE') {
        const isFlagged =
          o.status === 'PARSIAL' ||
          o.status === 'DISCREPANCY' ||
          (o.status === 'DI_VENDOR' && !String(o.noBc || '').trim());
        if (!isFlagged) return false;
      }
      if (stageFilter !== 'ALL') {
        const sla = vendorMap[o.vendorId]?.slaProcessDays ?? 56;
        if (classifyOrderSopStage(o, sla).stage !== stageFilter) return false;
      }
      if (dateFrom || dateTo) {
        const refDate = (o.tglKirim || o.tglPr || o.tglBc || '').slice(0, 10);
        if (dateFrom && (!refDate || refDate < dateFrom)) return false;
        if (dateTo && (!refDate || refDate > dateTo)) return false;
      }
      if (!q) return true;
      const matchUnit = [...(o.unitIdsSent || []), ...(o.unitIdsPlanned || [])].some((uid) => {
        const info = unitMap[uid];
        const tt = info ? toolTypeMap[info.toolCode] : undefined;
        return matchesToolSearch(q, tt, { unitId: uid, toolCode: info?.toolCode || '', identNr: info?.identNr });
      });
      return (
        o.orderId.toLowerCase().includes(q) ||
        o.vendorId.toLowerCase().includes(q) ||
        o.vendorName.toLowerCase().includes(q) ||
        (o.noPo && o.noPo.toLowerCase().includes(q)) ||
        (o.noBc && o.noBc.toLowerCase().includes(q)) ||
        (o.noSj && o.noSj.toLowerCase().includes(q)) ||
        matchUnit
      );
    });
  }, [regrindOrders, statusFilter, stageFilter, vendorMap, search, dateFrom, dateTo, unitMap, toolTypeMap]);

  const sortedOrders = useMemo(() => {
    return sortByKey(filteredOrders, orderSort, (o, key) => {
      switch (key) {
        case 'orderId':
          return o.orderId;
        case 'vendor':
          return `${o.vendorId} ${o.vendorName}`;
        case 'tglPr':
          return o.tglPr || '';
        case 'tglKirim':
          return o.tglKirim || '';
        case 'qty':
          return o.qtySent > 0 ? o.qtySent : (o.unitIdsPlanned?.length ?? 0);
        case 'leadTime':
          return o.tglKirim ? (daysBetween(o.tglKirim, o.tglTerima || undefined) ?? null) : null;
        case 'status':
          return o.status;
      }
    });
  }, [filteredOrders, orderSort]);

  const handleConfirmDeleteDraft = async () => {
    if (!deleteDraftTarget) return;
    setBusy(true);
    try {
      await deleteDraftRegrindOrder(deleteDraftTarget.orderId, profile?.displayName);
      notify(`Order draft ${deleteDraftTarget.orderId} dihapus.`, 'info');
      setDeleteDraftTarget(null);
      await refreshOrders();
    } catch (err) {
      notify(formatUserError(err, 'Gagal menghapus draft order.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const totalPages = Math.max(1, Math.ceil(sortedOrders.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageOrders = sortedOrders.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const openEditMeta = (o: RegrindOrder) => {
    setEditOrder(o);
    setEditVendorId(o.vendorId || '');
    setEditTglPr(o.tglPr || '');
    setEditNoPo(o.noPo || '');
    setEditTglPo(o.tglPo || '');
    setEditBcType(o.bcType || 'Non-BC');
    setEditTglAjukanBc(o.tglAjukanBc || '');
    setEditNoBc(o.noBc || '');
    setEditTglBc(o.tglBc || '');
    setEditTglJadwalPickup(o.tglJadwalPickup || '');
    setEditNoSj(o.noSj || '');
    setEditTglVendorSelesai(o.tglVendorSelesai || '');
    setEditTotalCost(String(o.totalCost || 0));
    setEditNotes(o.notes || '');
    setEditPlannedIds(o.unitIdsPlanned ? [...o.unitIdsPlanned] : []);
    setEditPlanSearch('');
  };

  const handleSaveEditMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editOrder || busy) return;
    setBusy(true);
    try {
      const nonBc = isOrderNonBc(editBcType);
      const canChangeVendor = editOrder.qtySent === 0 && editOrder.status === 'DRAFT';
      const nextVendorId = editVendorId.trim();
      const vendorChanged =
        canChangeVendor && Boolean(nextVendorId) && nextVendorId !== editOrder.vendorId;
      await updateRegrindOrderMeta(
        editOrder.orderId,
        {
          ...(vendorChanged
            ? {
                vendorId: nextVendorId,
                vendorName: vendorMap[nextVendorId]?.vendorName || nextVendorId,
              }
            : {}),
          tglPr: editTglPr,
          noPo: editNoPo.trim(),
          tglPo: editTglPo,
          bcType: editBcType,
          tglAjukanBc: nonBc ? '' : editTglAjukanBc,
          noBc: nonBc ? '' : editNoBc.trim(),
          tglBc: nonBc ? '' : editTglBc,
          tglJadwalPickup: editTglJadwalPickup,
          noSj: editNoSj.trim(),
          tglVendorSelesai: editTglVendorSelesai,
          totalCost: Number(editTotalCost) || 0,
          notes: editNotes.trim(),
          ...(editOrder.qtySent === 0 ? { unitIdsPlanned: editPlannedIds } : {}),
        },
        editOrder
      );
      notify(`Order ${editOrder.orderId} diperbarui.`, 'success');
      setEditOrder(null);
      await refreshOrders();
    } catch (err) {
      notify(formatUserError(err, 'Gagal memperbarui dokumen order.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenVendor = vendorId || activeVendors[0]?.vendorId;
    if (!chosenVendor) {
      notify('Belum ada vendor aktif.', 'warning');
      return;
    }
    setBusy(true);
    try {
      const id = await createRegrindOrder({
        vendorId: chosenVendor,
        vendorName: vendorMap[chosenVendor]?.vendorName || chosenVendor,
        tglPr,
        noPo,
        tglPo,
        tglAjukanBc,
        tglBc,
        noBc,
        bcType,
        tglJadwalPickup,
        noSj,
        totalCost: Number(totalCost) || 0,
        notes,
        unitIdsPlanned: createPlannedIds,
      });
      notify(`Order pengasahan ${id} dibuat.`, 'success');
      setCreateOpen(false);
      setTglPr(todayISO());
      setNoPo('');
      setTglPo('');
      setTglAjukanBc('');
      setBcType('Non-BC');
      setNoBc('');
      setTglBc('');
      setTglJadwalPickup('');
      setNoSj('');
      setTotalCost('0');
      setNotes('');
      setCreatePlannedIds([]);
      setCreatePlanSearch('');
      await refreshOrders();
    } catch (err) {
      notify(formatUserError(err, 'Gagal membuat order.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleBatchSend = async () => {
    if (!sendOrder || selectedToSend.length === 0 || busy) return;
    setBusy(true);
    try {
      const unitsPayload = selectedToSend.map((uid) => {
        const u = toolUnits.find((x) => x.unitId === uid);
        return {
          unitId: uid,
          specificationSnapshot: u ? toolTypeMap[u.toolCode]?.specification || '' : '',
        };
      });
      const res = await batchSendRegrindUnits({
        orderId: sendOrder.orderId,
        vendorId: sendOrder.vendorId,
        units: unitsPayload,
        eventDate: sendDate,
        pic: profile?.displayName || 'Warehouse',
        noBc: sendOrder.noBc,
      });
      if (res.failedError) {
        notify(
          res.sentCount > 0
            ? `Berhasil kirim ${res.sentCount} unit. Error: ${res.failedError}`
            : res.failedError,
          'error'
        );
      } else {
        notify(`${res.sentCount} unit dikirim pada order ${sendOrder.orderId}.`, 'success');
        setSendOrder(null);
        setSelectedToSend([]);
        setSendSearch('');
      }
      await Promise.all([refreshOrders(), refreshUnits()]);
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengirim unit ke vendor.'), 'error');
      await Promise.all([refreshOrders(), refreshUnits()]);
    } finally {
      setBusy(false);
    }
  };

  const handlePartialReceive = async () => {
    if (!recvOrder || selectedToRecv.length === 0 || busy) return;
    setBusy(true);
    try {
      const itemsPayload = selectedToRecv.map((uid) => {
        const u = toolUnits.find((x) => x.unitId === uid);
        return {
          unitId: uid,
          outcome: recvOutcomes[uid] || 'SIAP PAKAI',
          specificationSnapshot: u ? toolTypeMap[u.toolCode]?.specification || '' : '',
        };
      });
      const res = await batchReceiveRegrindUnits({
        orderId: recvOrder.orderId,
        vendorId: recvOrder.vendorId,
        items: itemsPayload,
        eventDate: recvDate,
        pic: profile?.displayName || 'Warehouse',
        remark: recvRemark.trim() || undefined,
        requireSpvApproval: settings.requireSpvApproval,
        isSpv: userIsSpv,
      });
      const msgParts: string[] = [];
      if (res.receivedCount > 0) msgParts.push(`${res.receivedCount} unit diterima`);
      if (res.queuedApprovalCount > 0) msgParts.push(`${res.queuedApprovalCount} unit SCRAP menunggu approval SPV`);

      if (res.failedError) {
        notify(
          `${msgParts.length ? `${msgParts.join(' · ')}. ` : ''}Error: ${res.failedError}`,
          'error'
        );
      } else {
        notify(
          `${msgParts.join(' · ')} pada order ${recvOrder.orderId}.`,
          res.queuedApprovalCount > 0 && res.receivedCount === 0 ? 'warning' : 'success'
        );
        setRecvOrder(null);
        setSelectedToRecv([]);
        setRecvRemark('');
      }
      await refreshAll();
    } catch (err) {
      notify(formatUserError(err, 'Gagal memproses penerimaan unit.'), 'error');
      await refreshAll();
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmDiscrepancy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!discOrder || busy) return;
    setBusy(true);
    try {
      const missing = (discOrder.unitIdsSent || []).filter(
        (u) => !(discOrder.unitIdsReceived || []).includes(u)
      );
      await markOrderDiscrepancy({
        orderId: discOrder.orderId,
        missingUnitIds: missing,
        sentCount: discOrder.qtySent,
        receivedCount: discOrder.qtyReceived,
        note: discNote,
        pic: profile?.displayName || 'Warehouse',
      });
      notify(`Order ${discOrder.orderId} ditandai SELISIH PENGIRIMAN & dicatat di Masalah & Tindakan.`, 'warning');
      setDiscOrder(null);
      setDiscNote('');
      await Promise.all([refreshOrders(), refreshProblems()]);
    } catch (err) {
      notify(formatUserError(err, 'Gagal menandai selisih pengiriman.'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const exportXlsx = async () => {
    try {
      const rows = sortedOrders.map((o) => {
        const sla = vendorMap[o.vendorId]?.slaProcessDays ?? 30;
        const sop = classifyOrderSopStage(o, sla);
        return {
          Order_ID: o.orderId,
          Vendor_ID: o.vendorId,
          Vendor: o.vendorName,
          Tahap_SOP: sop.stageLabel,
          Tgl_PR: o.tglPr,
          No_PO: o.noPo || '',
          Tgl_PO: o.tglPo || '',
          Tipe_BC: o.bcType,
          Tgl_Ajukan_BC: o.tglAjukanBc || '',
          No_BC: o.noBc,
          Tgl_BC: o.tglBc,
          Tgl_Jadwal_Pickup: o.tglJadwalPickup || '',
          No_SJ: o.noSj,
          Tgl_Kirim: o.tglKirim,
          Tgl_Vendor_Selesai: o.tglVendorSelesai || '',
          Tgl_Terima: o.tglTerima,
          Qty_Rencana: o.unitIdsPlanned?.length ?? 0,
          Qty_Kirim: o.qtySent,
          Qty_Terima: o.qtyReceived,
          Lead_Time_Hari: o.tglKirim ? daysBetween(o.tglKirim, o.tglTerima || undefined) ?? '' : '',
          Status: o.status,
          Biaya_Total: o.totalCost,
          Catatan: o.notes,
        };
      });
      await exportRowsToXlsx(rows, 'Regrind Orders', `Kontrol_Asah_${todayISO()}.xlsx`);
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengekspor data kontrol asah.'), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title="Kontrol Asah"
        subtitle={`${filteredOrders.length.toLocaleString('id-ID')} order · ${waitingUnits.length} unit menunggu asah siap dikirim`}
        actions={
          <>
            <button
              type="button"
              onClick={() => setPrModal({ open: true, order: null })}
              className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
              title="Buat & cetak Purchase Requisition (RDI-A-CG-01) pengajuan asah"
            >
              <FileText className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
              PR Asah
            </button>
            <button
              type="button"
              onClick={exportXlsx}
              disabled={filteredOrders.length === 0}
              className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              XLSX
            </button>
            {operable && (
              <button
                type="button"
                onClick={() => {
                  setVendorId(activeVendors[0]?.vendorId || '');
                  setTglPr(todayISO());
                  setNoPo('');
                  setTglPo('');
                  setTglAjukanBc('');
                  setBcType('Non-BC');
                  setNoBc('');
                  setTglBc('');
                  setTglJadwalPickup('');
                  setNoSj('');
                  setTotalCost('0');
                  setNotes('');
                  setCreatePlannedIds([]);
                  setCreatePlanSearch('');
                  setCreateOpen(true);
                }}
                className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Buat Order Asah
              </button>
            )}
          </>
        }
      />

      {/* Filter Bar */}
      <div className="space-y-2.5">
        <div className="flex flex-col xl:flex-row gap-2.5 xl:items-center">
          <SegmentedTabs
            ariaLabel="Filter status order"
            value={statusFilter}
            onChange={(next) => {
              setStatusFilter(next);
              if (next === 'SELESAI') setStageFilter('ALL');
              setPage(1);
            }}
            tabs={[
              { id: 'ALL', label: 'Semua' },
              { id: 'OPEN', label: 'Aktif / Parsial' },
              { id: 'COMPLIANCE', label: 'Tanpa BC / Parsial', count: complianceCount },
              { id: 'SELESAI', label: 'Selesai' },
            ]}
          />

          <select
            aria-label="Filter tahap SOP"
            value={stageFilter}
            onChange={(e) => {
              const next = e.target.value as 'ALL' | OrderSopStage;
              setStageFilter(next);
              if (next !== 'ALL' && next !== 'RETURNED_PT' && statusFilter === 'SELESAI') {
                setStatusFilter('OPEN');
              }
              setPage(1);
            }}
            className="exec-touch rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] px-3 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 min-h-10 shrink-0"
          >
            <option value="ALL">Semua Tahap</option>
            <option value="PR_TO_PO">02 · PR → PO</option>
            <option value="EXIM_BC">03 · EXIM / Bea Cukai</option>
            <option value="READY_PICKUP">04 · Siap Diambil Vendor</option>
            <option value="AT_VENDOR">05 · Proses Vendor</option>
            <option value="RETURNED_PT">06 · Kembali ke Pabrik</option>
          </select>

          <SearchInput
            value={search}
            onChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            ariaLabel="Cari order pengasahan"
            placeholder="Cari ID Order, No. BC, No. SJ, Vendor, ID Unit, atau Ukuran..."
            className="flex-1 min-w-[200px]"
          />

          <div className="flex flex-wrap items-center gap-1.5 text-xs shrink-0">
            <select
              aria-label="Urutkan daftar order"
              value={orderSort.key || ''}
              onChange={(e) => {
                const val = e.target.value as OrderSortKey | '';
                setOrderSortKey(val ? val : null, 'asc');
              }}
              className="exec-touch rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] px-2.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-200 min-h-10"
            >
              <option value="">Urutan Bawaan</option>
              <option value="orderId">Urut: ID Order</option>
              <option value="vendor">Urut: Vendor</option>
              <option value="tglPr">Urut: Tanggal PR</option>
              <option value="tglKirim">Urut: Tanggal Kirim</option>
              <option value="qty">Urut: Jumlah Unit</option>
              <option value="leadTime">Urut: Lead Time</option>
              <option value="status">Urut: Status</option>
            </select>
            {orderSort.key && (
              <button
                type="button"
                onClick={() => orderSort.key && toggleOrderSort(orderSort.key)}
                aria-label={`Ubah arah urutan (${orderSort.dir === 'asc' ? 'naik ke turun' : 'turun ke naik'})`}
                className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-xl px-2.5 py-2 text-xs font-semibold cursor-pointer min-h-10"
              >
                {orderSort.dir === 'asc' ? (
                  <>
                    <ArrowUp className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                    <span>Naik</span>
                  </>
                ) : (
                  <>
                    <ArrowDown className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                    <span>Turun</span>
                  </>
                )}
              </button>
            )}
            <input
              type="date"
              aria-label="Tanggal order dari"
              title="Filter berdasarkan Tgl Kirim (atau Tgl PR untuk draft)"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] px-2.5 py-2 font-mono text-xs min-h-10"
            />
            <span className="text-slate-500 dark:text-slate-400">–</span>
            <input
              type="date"
              aria-label="Tanggal order sampai"
              title="Filter berdasarkan Tgl Kirim (atau Tgl PR untuk draft)"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] px-2.5 py-2 font-mono text-xs min-h-10"
            />
            {(dateFrom || dateTo) && (
              <button
                type="button"
                onClick={() => {
                  setDateFrom('');
                  setDateTo('');
                  setPage(1);
                }}
                className="exec-touch exec-btn-secondary rounded-xl px-3 py-2 text-xs cursor-pointer whitespace-nowrap"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {loadingData && regrindOrders.length === 0 ? (
        <LoadingState label="Memuat daftar Kontrol Asah..." />
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Tidak ada Regrind Order yang cocok"
          description="Ubah filter status, tahap, rentang tanggal, atau kata kunci pencarian."
        />
      ) : (
        <div className="space-y-3">
          {pageOrders.map((o) => {
            const sla = vendorMap[o.vendorId]?.slaProcessDays ?? 30;
            const sop = classifyOrderSopStage(o, sla);
            const lt = o.tglKirim ? daysBetween(o.tglKirim, o.tglTerima || undefined) : null;
            const stageAge = sop.refDate ? daysBetween(sop.refDate) : null;
            const stageOverdue =
              o.status !== 'SELESAI' &&
              sop.stdLeadDays > 0 &&
              stageAge !== null &&
              stageAge > sop.stdLeadDays;
            const overdue = lt !== null && lt > sla && o.status !== 'SELESAI';
            const outstanding = (o.unitIdsSent || []).filter(
              (id) => !(o.unitIdsReceived || []).includes(id)
            );
            const plannedList = o.unitIdsPlanned || [];
            const missingBc =
              (o.status === 'DI_VENDOR' || o.status === 'PARSIAL') &&
              !sop.isNonBc &&
              !String(o.noBc || '').trim();

            const sentUnits = o.unitIdsSent || [];
            const activeUnitList = sentUnits.length > 0 ? sentUnits : plannedList;
            const isSentList = sentUnits.length > 0;
            const receivedSet = new Set(o.unitIdsReceived || []);
            const baseUnitList = [...activeUnitList].sort((a, b) =>
              a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' })
            );
            const sortedUnitList = sortByKey(baseUnitList, unitSort, (uid, key) => {
              const info = unitMap[uid];
              const tt = info ? toolTypeMap[info.toolCode] : undefined;
              const details = getToolDetailFields(tt, info?.toolCode);
              switch (key) {
                case 'unitId':
                  return uid;
                case 'brand':
                  return details.brand;
                case 'toolType':
                  return details.toolType;
                case 'material':
                  return details.material;
                case 'specification':
                  return details.specification;
                case 'status':
                  return isSentList
                    ? receivedSet.has(uid)
                      ? 'Diterima'
                      : 'Di Vendor'
                    : 'Rencana PR';
              }
            });
            const receivedCount = isSentList
              ? sortedUnitList.filter((uid) => receivedSet.has(uid)).length
              : 0;
            const unitsExpanded = Boolean(expandedOrderUnits[o.orderId]);

            return (
              <div key={o.orderId} className="exec-card p-4 space-y-3">
                {/* Order Card Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap min-w-0">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                      {o.orderId}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                      {o.vendorId} — {o.vendorName}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={`font-mono text-xs font-semibold ${
                        o.status === 'SELESAI'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : o.status === 'DISCREPANCY'
                          ? 'text-red-700 dark:text-red-400'
                          : o.status === 'PARSIAL'
                          ? 'text-amber-700 dark:text-amber-400'
                          : 'text-blue-700 dark:text-cyan-400'
                      }`}
                    >
                      {o.status}
                    </span>
                    {o.status !== 'SELESAI' && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span
                          className={`font-mono text-xs font-medium ${
                            stageOverdue
                              ? 'text-rose-700 dark:text-rose-400 font-semibold'
                              : 'text-slate-600 dark:text-slate-400'
                          }`}
                        >
                          {sop.stageLabel}
                          {stageAge !== null ? ` (${stageAge} hari)` : ''}
                        </span>
                      </>
                    )}
                    {missingBc && (
                      <>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400">
                          Belum ada No. BC
                        </span>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-3 font-mono text-xs tabular-nums shrink-0">
                    <span className="text-slate-800 dark:text-slate-200">
                      {o.qtySent > 0 ? (
                        <>
                          Terima <strong>{o.qtyReceived}</strong>/{o.qtySent} unit
                        </>
                      ) : (
                        <>
                          Rencana <strong>{plannedList.length}</strong> unit
                        </>
                      )}
                    </span>
                    <span className="text-slate-400">·</span>
                    <span
                      className={
                        overdue
                          ? 'text-red-700 dark:text-red-400 font-semibold'
                          : 'text-slate-600 dark:text-slate-400'
                      }
                    >
                      LT {lt !== null ? `${lt} hr` : '—'} (SLA {sla} hr)
                    </span>
                  </div>
                </div>

                {/* Structured 4-Column Milestone Grid */}
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-x-4 gap-y-2 border-t border-slate-100 dark:border-[#1E2D45] pt-2.5 text-xs">
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      PR &amp; PO Purchasing
                    </div>
                    <div className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                      PR {o.tglPr || '—'}
                      {o.noPo || o.tglPo
                        ? ` · PO ${o.noPo || '—'}${o.tglPo ? ` (${o.tglPo})` : ''}`
                        : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Dokumen Bea Cukai
                    </div>
                    <div className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                      {o.bcType || 'Non-BC'}
                      {o.noBc ? ` ${o.noBc}` : ''}
                      {o.tglBc
                        ? ` (${o.tglBc})`
                        : o.tglAjukanBc
                        ? ` (Ajukan ${o.tglAjukanBc})`
                        : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Pickup, SJ &amp; Kirim
                    </div>
                    <div className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                      {o.tglKirim ? `Kirim ${o.tglKirim}` : o.tglJadwalPickup ? `Pickup ${o.tglJadwalPickup}` : 'Belum dikirim'}
                      {o.noSj ? ` · SJ ${o.noSj}` : ''}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                      Terima &amp; Biaya
                    </div>
                    <div className="font-mono text-slate-800 dark:text-slate-200 mt-0.5 truncate">
                      {o.tglTerima ? `Terima ${o.tglTerima}` : o.tglVendorSelesai ? `Vendor selesai ${o.tglVendorSelesai}` : 'Belum diterima'}
                      {o.totalCost > 0 ? ` · Rp ${o.totalCost.toLocaleString('id-ID')}` : ''}
                    </div>
                  </div>
                </div>

                {/* Collapsible Unit List Dropdown */}
                {sortedUnitList.length > 0 && (
                  <div className="border-t border-slate-100 dark:border-[#1E2D45] pt-2.5 text-xs">
                    <button
                      type="button"
                      aria-expanded={unitsExpanded}
                      onClick={() =>
                        setExpandedOrderUnits((prev) => ({
                          ...prev,
                          [o.orderId]: !unitsExpanded,
                        }))
                      }
                      className="w-full flex items-center justify-between gap-2 rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-slate-50/70 dark:bg-[#0B1220]/70 hover:bg-slate-100/80 dark:hover:bg-[#131F35] px-3 py-2 text-left transition-colors cursor-pointer"
                    >
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 min-w-0">
                        <ClipboardList
                          className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400 shrink-0"
                          aria-hidden="true"
                        />
                        <span className="font-semibold text-slate-800 dark:text-slate-100">
                          {isSentList
                            ? `Daftar Unit Dikirim (${sortedUnitList.length})`
                            : `Rencana Unit PR (${sortedUnitList.length})`}
                        </span>
                        {isSentList && (
                          <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                            {outstanding.length === 0
                              ? `· Lengkap (${receivedCount}/${sortedUnitList.length} diterima)`
                              : `· Diterima ${receivedCount} · Di Vendor ${outstanding.length}`}
                          </span>
                        )}
                      </div>
                      <span className="inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-cyan-400 whitespace-nowrap shrink-0">
                        <span>{unitsExpanded ? 'Tutup Daftar' : 'Lihat Daftar'}</span>
                        {unitsExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                        )}
                      </span>
                    </button>

                    {unitsExpanded && (
                      <div className="mt-2 overflow-x-auto max-h-72 overflow-y-auto rounded-xl border border-slate-200 dark:border-[#1E2D45]">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead className="sticky top-0 z-10">
                            <tr>
                              <th scope="col" className="py-2 px-2.5 w-10 text-right font-semibold">No</th>
                              <SortableTh label="ID Unit" sortKey="unitId" sort={unitSort} onSort={toggleUnitSort} className="py-2 px-2.5" />
                              <SortableTh label="Brand" sortKey="brand" sort={unitSort} onSort={toggleUnitSort} className="py-2 px-2.5" />
                              <SortableTh label="Tipe Alat" sortKey="toolType" sort={unitSort} onSort={toggleUnitSort} className="py-2 px-2.5" />
                              <SortableTh label="Material" sortKey="material" sort={unitSort} onSort={toggleUnitSort} className="py-2 px-2.5" />
                              <SortableTh label="Spesifikasi" sortKey="specification" sort={unitSort} onSort={toggleUnitSort} className="py-2 px-2.5" />
                              <SortableTh label="Status" sortKey="status" sort={unitSort} onSort={toggleUnitSort} className="py-2 px-2.5" />
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#0D1526]">
                            {sortedUnitList.map((uid, idx) => {
                              const back = isSentList && receivedSet.has(uid);
                              const info = unitMap[uid];
                              const tt = info ? toolTypeMap[info.toolCode] : undefined;
                              const details = getToolDetailFields(tt, info?.toolCode);
                              return (
                                <tr
                                  key={uid}
                                  className="hover:bg-slate-50/90 dark:hover:bg-[#131F35]/70"
                                >
                                  <td className="py-1.5 px-2.5 text-right font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                                    {idx + 1}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono font-semibold whitespace-nowrap">
                                    {onNavigate ? (
                                      <button
                                        type="button"
                                        onClick={() => onNavigate('scan', uid)}
                                        className="text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-cyan-400 hover:underline cursor-pointer"
                                        title={`Lihat detail ${uid} di Scan QR`}
                                      >
                                        {uid}
                                      </button>
                                    ) : (
                                      <span className="text-slate-900 dark:text-slate-100">
                                        {uid}
                                      </span>
                                    )}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    {details.brand}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    {details.toolType}
                                  </td>
                                  <td className="py-1.5 px-2.5 text-slate-700 dark:text-slate-300 whitespace-nowrap">
                                    {details.material}
                                  </td>
                                  <td className="py-1.5 px-2.5 font-mono font-medium text-blue-700 dark:text-cyan-300 whitespace-nowrap">
                                    {details.specification}
                                  </td>
                                  <td className="py-1.5 px-2.5 whitespace-nowrap">
                                    {isSentList ? (
                                      back ? (
                                        <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                          Diterima
                                        </span>
                                      ) : (
                                        <span className="font-medium text-blue-700 dark:text-cyan-400">
                                          Di Vendor
                                        </span>
                                      )
                                    ) : (
                                      <span className="font-medium text-slate-600 dark:text-slate-400">
                                        Rencana PR
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}

                {/* Grouped Action Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 dark:border-[#1E2D45] pt-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setJourneyOrder(o)}
                      className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-cyan-400 cursor-pointer whitespace-nowrap shrink-0"
                      title="Lihat diagram 7 fase SOP, tanggal, qty, dan durasi perjalanan order"
                    >
                      <GitBranch className="h-3.5 w-3.5" aria-hidden="true" />
                      Alur &amp; Durasi
                    </button>
                    <button
                      type="button"
                      onClick={() => setPrModal({ open: true, order: o })}
                      className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0"
                      title="Cetak / Export Purchase Requisition (RDI-A-CG-01)"
                    >
                      <FileText className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                      PR Asah
                    </button>
                    {canEditDocs && (
                      <button
                        type="button"
                        disabled={o.status === 'SELESAI' && !userIsSpv}
                        onClick={() => openEditMeta(o)}
                        className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
                        title={
                          o.status === 'SELESAI' && !userIsSpv
                            ? 'Order SELESAI terkunci — hanya Admin / Warehouse SPV yang dapat mengedit'
                            : 'Edit vendor (draft), dokumen PR, PO, BC, jadwal pickup, SJ, biaya, & rencana unit'
                        }
                      >
                        <Pencil className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                        Edit
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {operable && o.status !== 'SELESAI' && (
                      <>
                        {o.status !== 'DISCREPANCY' && (
                          <button
                            type="button"
                            disabled={(o.unitIdsSent?.length ?? 0) >= MAX_ORDER_UNITS}
                            onClick={() => {
                              setSendOrder(o);
                              setSendSearch('');
                              const remaining = Math.max(
                                0,
                                MAX_ORDER_UNITS - (o.unitIdsSent?.length ?? 0)
                              );
                              const preselected = (o.unitIdsPlanned || [])
                                .filter(
                                  (uid) =>
                                    waitingUnitIdSet.has(uid) &&
                                    !(o.unitIdsSent || []).includes(uid)
                                )
                                .slice(0, remaining);
                              setSelectedToSend(preselected);
                              setSendDate(todayISO());
                            }}
                            title={
                              (o.unitIdsSent?.length ?? 0) >= MAX_ORDER_UNITS
                                ? `Batas maksimal ${MAX_ORDER_UNITS} unit per order telah tercapai`
                                : 'Pilih unit MENUNGGU ASAH untuk dikirim ke vendor'
                            }
                            className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Send className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                            Kirim Unit
                          </button>
                        )}
                        {outstanding.length > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              setRecvOrder(o);
                              setSelectedToRecv(outstanding);
                              const init: Record<string, 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP'> = {};
                              outstanding.forEach((id) => (init[id] = 'SIAP PAKAI'));
                              setRecvOutcomes(init);
                              setRecvDate(todayISO());
                              setRecvRemark('');
                            }}
                            className="exec-touch inline-flex items-center gap-1.5 rounded-lg exec-btn-primary px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <PackageCheck className="h-3.5 w-3.5" aria-hidden="true" />
                            Terima ({outstanding.length})
                          </button>
                        )}
                        {o.qtySent > 0 && outstanding.length > 0 && o.status !== 'DISCREPANCY' && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setDiscOrder(o);
                              setDiscNote('');
                            }}
                            className="exec-touch inline-flex items-center gap-1 px-2 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:underline disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                            Selisih
                          </button>
                        )}
                      </>
                    )}
                    {isAdmin && o.status === 'DRAFT' && o.qtySent === 0 && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setDeleteDraftTarget(o)}
                        className="exec-touch inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                        title="Hapus order draft kosong"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Hapus Draft
                      </button>
                    )}
                    {o.status === 'SELESAI' && (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 whitespace-nowrap">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Lengkap
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          <PaginationBar
            page={currentPage}
            totalPages={totalPages}
            totalItems={filteredOrders.length}
            itemLabel="order"
            onPageChange={setPage}
          />
        </div>
      )}

      {/* Create Order Modal */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        closeDisabled={busy}
        size="xl"
        title="Buat Order Pengasahan (PR / Rencana)"
        subtitle="Diisi oleh Warehouse. Kolom PO, BC & Jadwal Pickup bisa diisi sekarang atau menyusul lewat tombol Edit."
      >
        {(() => {
          const createIsNonBc = isOrderNonBc(bcType);
          return (
            <form onSubmit={handleCreate} className="space-y-4 text-xs">
              {/* Phase 1: Vendor & PR */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-[#1E2D45] pb-1">
                  1. Vendor Tujuan & PR Gudang
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label htmlFor="ord-create-vendor" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Vendor Aktif *
                    </label>
                    <select
                      id="ord-create-vendor"
                      required
                      value={vendorId}
                      onChange={(e) => setVendorId(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2"
                    >
                      {activeVendors.map((v) => (
                        <option key={v.vendorId} value={v.vendorId}>
                          {v.vendorId} — {v.vendorName} (SLA {v.slaProcessDays} hari)
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ord-create-tgl-pr" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Tanggal PR *
                    </label>
                    <input
                      id="ord-create-tgl-pr"
                      required
                      type="date"
                      value={tglPr}
                      onChange={(e) => setTglPr(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Planned Dull Units Selector */}
              <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="ord-create-plan-search" className="font-semibold text-slate-800 dark:text-slate-200">
                    Rencana Unit Tumpul / PR ({createPlannedIds.length} dipilih dari {createAvailablePlanUnits.length} tersedia
                    {waitingUnits.length > createAvailablePlanUnits.length
                      ? ` · ${waitingUnits.length - createAvailablePlanUnits.length} sudah di PR lain`
                      : ''}
                    )
                  </label>
                  <div className="flex items-center gap-2">
                    {filteredCreatePlanUnits.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          const free = filteredCreatePlanUnits.map((u) => u.unitId);
                          setCreatePlannedIds(free.slice(0, MAX_ORDER_UNITS));
                        }}
                        className="text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                      >
                        Pilih Semua
                      </button>
                    )}
                    {createPlannedIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCreatePlannedIds([])}
                        className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                </div>
                <input
                  id="ord-create-plan-search"
                  type="text"
                  value={createPlanSearch}
                  onChange={(e) => setCreatePlanSearch(e.target.value)}
                  placeholder="Cari ID Unit, brand, tipe, material, atau spesifikasi..."
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                />
                <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded">
                  {filteredCreatePlanUnits.length === 0 ? (
                    <div className="p-3 text-center text-slate-600 dark:text-slate-400">
                      {createAvailablePlanUnits.length === 0 && waitingUnits.length > 0
                        ? 'Semua unit MENUNGGU ASAH sudah diajukan di PR lain.'
                        : createPlanSearch.trim()
                        ? 'Tidak ada unit yang cocok.'
                        : 'Tidak ada unit berstatus MENUNGGU ASAH.'}
                    </div>
                  ) : (
                    filteredCreatePlanUnits.map((u) => {
                      const checked = createPlannedIds.includes(u.unitId);
                      const tt = toolTypeMap[u.toolCode];
                      return (
                        <label
                          key={u.unitId}
                          className="flex items-start justify-between gap-2 px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setCreatePlannedIds((prev) =>
                                  checked
                                    ? prev.filter((x) => x !== u.unitId)
                                    : prev.length < MAX_ORDER_UNITS
                                    ? [...prev, u.unitId]
                                    : prev
                                )
                              }
                              className="h-4 w-4 accent-blue-600 shrink-0 mt-0.5"
                            />
                            <div className="min-w-0">
                              <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {u.unitId}
                              </div>
                              <ToolSpecInline toolType={tt} fallbackCode={u.toolCode} className="mt-0.5" />
                            </div>
                          </div>
                          <span className="font-mono text-xs shrink-0 text-slate-600 dark:text-slate-400">
                            {daysBetween(u.lastEventDate) ?? 0} hari
                          </span>
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {/* Phase 2: PO Purchasing */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-[#1E2D45] pb-1">
                  2. PO Purchasing (Opsional / Menyusul)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="ord-create-no-po" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      No. PO Purchasing
                    </label>
                    <input
                      id="ord-create-no-po"
                      type="text"
                      value={noPo}
                      onChange={(e) => setNoPo(e.target.value)}
                      placeholder="Nomor PO"
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-create-tgl-po" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Tanggal PO Terbit
                    </label>
                    <input
                      id="ord-create-tgl-po"
                      type="date"
                      value={tglPo}
                      onChange={(e) => setTglPo(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Phase 3: EXIM / Bea Cukai */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 dark:border-[#1E2D45] pb-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    3. EXIM & Bea Cukai
                  </span>
                  {createIsNonBc && (
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                      Jalur lokal Non-BC — kolom BC dinonaktifkan
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="ord-create-bc-type" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Jenis Dokumen BC
                    </label>
                    <select
                      id="ord-create-bc-type"
                      value={bcType}
                      onChange={(e) => setBcType(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                    >
                      <option value="Non-BC">Non-BC (Lokal / SJ)</option>
                      <option value="BC 2.6.1">BC 2.6.1 (Keluar Subkon)</option>
                      <option value="BC 2.6.2">BC 2.6.2 (Masuk Kembali)</option>
                      <option value="BC 4.0">BC 4.0 / Lainnya</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ord-create-tgl-ajukan-bc" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Tgl Pengajuan BC
                    </label>
                    <input
                      id="ord-create-tgl-ajukan-bc"
                      type="date"
                      disabled={createIsNonBc}
                      value={createIsNonBc ? '' : tglAjukanBc}
                      onChange={(e) => setTglAjukanBc(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-create-no-bc" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      No. BC
                    </label>
                    <input
                      id="ord-create-no-bc"
                      type="text"
                      disabled={createIsNonBc}
                      value={createIsNonBc ? '' : noBc}
                      onChange={(e) => setNoBc(e.target.value)}
                      placeholder={createIsNonBc ? 'Tidak perlu (Non-BC)' : 'Nomor pendaftaran BC'}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-create-tgl-bc" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Tanggal BC Terbit
                    </label>
                    <input
                      id="ord-create-tgl-bc"
                      type="date"
                      disabled={createIsNonBc}
                      value={createIsNonBc ? '' : tglBc}
                      onChange={(e) => setTglBc(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              {/* Phase 4 & 5: Pickup, SJ, Biaya & Catatan */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-[#1E2D45] pb-1">
                  4. Jadwal Pickup, Surat Jalan & Biaya
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="ord-create-pickup" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Jadwal Pickup Vendor
                    </label>
                    <input
                      id="ord-create-pickup"
                      type="date"
                      value={tglJadwalPickup}
                      onChange={(e) => setTglJadwalPickup(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-create-no-sj" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      No. Surat Jalan
                    </label>
                    <input
                      id="ord-create-no-sj"
                      type="text"
                      value={noSj}
                      onChange={(e) => setNoSj(e.target.value)}
                      placeholder="Nomor SJ keluar RDI"
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-create-cost" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Estimasi Biaya (Rp)
                    </label>
                    <input
                      id="ord-create-cost"
                      type="number"
                      min={0}
                      value={totalCost}
                      onChange={(e) => setTotalCost(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                </div>
              </div>

              <div>
                <label htmlFor="ord-create-notes" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                  Catatan
                </label>
                <textarea
                  id="ord-create-notes"
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-[#1E2D45]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setCreateOpen(false)}
                  className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 cursor-pointer disabled:opacity-40"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="exec-touch rounded-xl exec-btn-primary px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Menyimpan...' : 'Buat Order'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Edit Order Dokumen & SOP Milestone Metadata Modal */}
      <Modal
        open={Boolean(editOrder)}
        onClose={() => setEditOrder(null)}
        closeDisabled={busy}
        size="xl"
        title={editOrder ? `Edit Order — ${editOrder.orderId}` : undefined}
        subtitle={
          editOrder
            ? `${editVendorId || editOrder.vendorId} — ${
                vendorMap[editVendorId]?.vendorName || editOrder.vendorName
              } · Perubahan dokumen & biaya tidak mengubah Riwayat Transaksi`
            : undefined
        }
      >
        {editOrder && (() => {
          const editIsNonBc = isOrderNonBc(editBcType);
          const vendorLocked = editOrder.qtySent > 0 || editOrder.status !== 'DRAFT';
          return (
            <form onSubmit={handleSaveEditMeta} className="space-y-4 text-xs">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Status</span>
                  <strong className="text-slate-900 dark:text-slate-100">{editOrder.status}</strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Qty Terima / Kirim</span>
                  <strong className="text-slate-900 dark:text-slate-100">
                    {editOrder.qtyReceived} / {editOrder.qtySent}
                  </strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Tgl Kirim</span>
                  <strong className="text-slate-900 dark:text-slate-100">{editOrder.tglKirim || '—'}</strong>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block">Tgl Terima</span>
                  <strong className="text-slate-900 dark:text-slate-100">{editOrder.tglTerima || '—'}</strong>
                </div>
              </div>
              {/* Phase 1 & 2: Vendor, PR & PO */}
              <div className="space-y-2.5">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-[#1E2D45] pb-1">
                  1–2. Vendor Tujuan, PR Gudang &amp; PO Purchasing
                </div>
                <div>
                  <label htmlFor="ord-edit-vendor" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    Vendor Tujuan *
                  </label>
                  <select
                    id="ord-edit-vendor"
                    required
                    disabled={vendorLocked}
                    value={editVendorId}
                    onChange={(e) => setEditVendorId(e.target.value)}
                    className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 disabled:opacity-55 disabled:cursor-not-allowed"
                  >
                    {!activeVendors.some((v) => v.vendorId === editOrder.vendorId) && (
                      <option value={editOrder.vendorId}>
                        {editOrder.vendorId} — {editOrder.vendorName} (Nonaktif)
                      </option>
                    )}
                    {activeVendors.map((v) => (
                      <option key={v.vendorId} value={v.vendorId}>
                        {v.vendorId} — {v.vendorName} (SLA {v.slaProcessDays} hari)
                      </option>
                    ))}
                  </select>
                  {vendorLocked && (
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                      Vendor terkunci karena{' '}
                      {editOrder.qtySent > 0
                        ? `${editOrder.qtySent} unit sudah dikirim ke vendor ini.`
                        : `status order sudah ${editOrder.status}.`}
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label htmlFor="ord-edit-tgl-pr" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Tanggal PR
                    </label>
                    <input
                      id="ord-edit-tgl-pr"
                      type="date"
                      value={editTglPr}
                      onChange={(e) => setEditTglPr(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-edit-no-po" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      No. PO Purchasing
                    </label>
                    <input
                      id="ord-edit-no-po"
                      type="text"
                      value={editNoPo}
                      onChange={(e) => setEditNoPo(e.target.value)}
                      placeholder="Nomor PO"
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-edit-tgl-po" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Tanggal PO Terbit
                    </label>
                    <input
                      id="ord-edit-tgl-po"
                      type="date"
                      value={editTglPo}
                      onChange={(e) => setEditTglPo(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                </div>
              </div>

              {/* Phase 3: EXIM / BC */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-1 border-b border-slate-200 dark:border-[#1E2D45] pb-1">
                  <span className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                    3. EXIM & Bea Cukai
                  </span>
                  {editIsNonBc && (
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                      Jalur lokal Non-BC — kolom BC dinonaktifkan
                    </span>
                  )}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="ord-edit-bc-type" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Jenis Dokumen BC
                    </label>
                    <select
                      id="ord-edit-bc-type"
                      value={editBcType}
                      onChange={(e) => setEditBcType(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                    >
                      <option value="Non-BC">Non-BC (Lokal / SJ)</option>
                      <option value="BC 2.6.1">BC 2.6.1 (Keluar Subkon)</option>
                      <option value="BC 2.6.2">BC 2.6.2 (Masuk Kembali)</option>
                      <option value="BC 4.0">BC 4.0 / Lainnya</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="ord-edit-tgl-ajukan-bc" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Tgl Pengajuan BC
                    </label>
                    <input
                      id="ord-edit-tgl-ajukan-bc"
                      type="date"
                      disabled={editIsNonBc}
                      value={editIsNonBc ? '' : editTglAjukanBc}
                      onChange={(e) => setEditTglAjukanBc(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-edit-no-bc" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      No. BC
                    </label>
                    <input
                      id="ord-edit-no-bc"
                      type="text"
                      disabled={editIsNonBc}
                      value={editIsNonBc ? '' : editNoBc}
                      onChange={(e) => setEditNoBc(e.target.value)}
                      placeholder={editIsNonBc ? 'Tidak perlu (Non-BC)' : 'Nomor pendaftaran BC'}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-edit-tgl-bc" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Tanggal BC Terbit
                    </label>
                    <input
                      id="ord-edit-tgl-bc"
                      type="date"
                      disabled={editIsNonBc}
                      value={editIsNonBc ? '' : editTglBc}
                      onChange={(e) => setEditTglBc(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono disabled:opacity-45 disabled:cursor-not-allowed"
                    />
                  </div>
                </div>
              </div>

              {/* Phase 4 & 5: Pickup, SJ, Vendor & Cost */}
              <div className="space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400 border-b border-slate-200 dark:border-[#1E2D45] pb-1">
                  4–5. Pickup, Surat Jalan, Vendor Selesai & Biaya
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label htmlFor="ord-edit-pickup" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Jadwal Pickup Vendor
                    </label>
                    <input
                      id="ord-edit-pickup"
                      type="date"
                      value={editTglJadwalPickup}
                      onChange={(e) => setEditTglJadwalPickup(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-edit-no-sj" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      No. Surat Jalan
                    </label>
                    <input
                      id="ord-edit-no-sj"
                      type="text"
                      value={editNoSj}
                      onChange={(e) => setEditNoSj(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-edit-vendor-selesai" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Info Vendor Selesai Asah
                    </label>
                    <input
                      id="ord-edit-vendor-selesai"
                      type="date"
                      value={editTglVendorSelesai}
                      onChange={(e) => setEditTglVendorSelesai(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label htmlFor="ord-edit-cost" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                      Total Biaya (Rp)
                    </label>
                    <input
                      id="ord-edit-cost"
                      type="number"
                      min={0}
                      value={editTotalCost}
                      onChange={(e) => setEditTotalCost(e.target.value)}
                      className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                    />
                  </div>
                </div>
              </div>

              {editOrder.qtySent === 0 && (
                <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] p-3 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="ord-edit-plan-search" className="font-semibold text-slate-800 dark:text-slate-200">
                      Rencana Unit Tumpul / PR ({editPlannedIds.length} dipilih dari {editAvailablePlanUnits.length} tersedia)
                    </label>
                    {editPlannedIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setEditPlannedIds([])}
                        className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                  <input
                    id="ord-edit-plan-search"
                    type="text"
                    value={editPlanSearch}
                    onChange={(e) => setEditPlanSearch(e.target.value)}
                    placeholder="Cari ID Unit, brand, tipe, material, atau spesifikasi..."
                    className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                  />
                  <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded">
                    {filteredEditPlanUnits.length === 0 ? (
                      <div className="p-3 text-center text-slate-600 dark:text-slate-400">
                        {editAvailablePlanUnits.length === 0 && waitingUnits.length > 0
                          ? 'Semua unit MENUNGGU ASAH sudah diajukan di PR lain.'
                          : editPlanSearch.trim()
                          ? 'Tidak ada unit yang cocok.'
                          : 'Tidak ada unit MENUNGGU ASAH.'}
                      </div>
                    ) : (
                      filteredEditPlanUnits.map((u) => {
                        const checked = editPlannedIds.includes(u.unitId);
                        const otherOrder =
                          plannedElsewhereMap[u.unitId] &&
                          plannedElsewhereMap[u.unitId] !== editOrder.orderId
                            ? plannedElsewhereMap[u.unitId]
                            : '';
                        const tt = toolTypeMap[u.toolCode];
                        return (
                          <label
                            key={u.unitId}
                            className="flex items-start justify-between gap-2 px-2.5 py-2 hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer"
                          >
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setEditPlannedIds((prev) =>
                                    checked
                                      ? prev.filter((x) => x !== u.unitId)
                                      : prev.length < MAX_ORDER_UNITS
                                      ? [...prev, u.unitId]
                                      : prev
                                  )
                                }
                                className="h-4 w-4 accent-blue-600 shrink-0 mt-0.5"
                              />
                              <div className="min-w-0">
                                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                                  {u.unitId}
                                </div>
                                <ToolSpecInline toolType={tt} fallbackCode={u.toolCode} className="mt-0.5" />
                              </div>
                            </div>
                            <span className="font-mono text-xs shrink-0 text-slate-600 dark:text-slate-400">
                              {otherOrder ? `Di ${otherOrder}` : `${daysBetween(u.lastEventDate) ?? 0} hari`}
                            </span>
                          </label>
                        );
                      })
                    )}
                  </div>
                </div>
              )}

              <div>
                <label htmlFor="ord-edit-notes" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                  Catatan
                </label>
                <textarea
                  id="ord-edit-notes"
                  rows={2}
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-[#1E2D45]">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setEditOrder(null)}
                  className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 cursor-pointer disabled:opacity-40"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="exec-touch rounded-xl exec-btn-primary px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Menyimpan...' : 'Simpan Perubahan'}
                </button>
              </div>
            </form>
          );
        })()}
      </Modal>

      {/* Discrepancy Confirmation Modal */}
      <Modal
        open={Boolean(discOrder)}
        onClose={() => setDiscOrder(null)}
        closeDisabled={busy}
        size="md"
        title={discOrder ? `Tandai Selisih Pengiriman — ${discOrder.orderId}` : undefined}
      >
        {discOrder && (
          <form onSubmit={handleConfirmDiscrepancy} className="space-y-3 text-xs">
            <p className="text-slate-700 dark:text-slate-300">
              Order ini sudah diterima <strong>{discOrder.qtyReceived}</strong> dari{' '}
              <strong>{discOrder.qtySent}</strong> unit. Menandai <strong>SELISIH PENGIRIMAN</strong> akan
              otomatis membuat 1 catatan investigasi di menu <strong>Masalah &amp; Tindakan</strong>.
            </p>
            <div>
              <label htmlFor="ord-disc-note" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                Catatan Tambahan (opsional)
              </label>
              <textarea
                id="ord-disc-note"
                rows={2}
                value={discNote}
                onChange={(e) => setDiscNote(e.target.value)}
                placeholder="Mis. Konfirmasi PIC vendor, sisa unit dijanjikan minggu depan..."
                className="w-full rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2 pt-3 border-t border-slate-200 dark:border-[#1E2D45]">
              <button
                type="button"
                disabled={busy}
                onClick={() => setDiscOrder(null)}
                className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 cursor-pointer disabled:opacity-40"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={busy}
                className="exec-touch rounded-xl bg-rose-600 hover:bg-rose-500 text-white px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Memproses...' : 'Konfirmasi Selisih'}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* Batch Send Modal */}
      <Modal
        open={Boolean(sendOrder)}
        onClose={() => setSendOrder(null)}
        closeDisabled={busy}
        size="lg"
        title={sendOrder ? `Kirim Unit ke ${sendOrder.vendorId} (${sendOrder.orderId})` : undefined}
        subtitle={
          sendOrder
            ? `Pilih unit berstatus MENUNGGU ASAH (${waitingUnits.length} tersedia) · Sisa kuota order: ${Math.max(
                0,
                MAX_ORDER_UNITS - (sendOrder.unitIdsSent?.length ?? 0)
              )}/${MAX_ORDER_UNITS} unit`
            : undefined
        }
        footer={
          sendOrder ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setSendOrder(null)}
                className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 text-xs cursor-pointer disabled:opacity-40"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={
                  busy ||
                  selectedToSend.length === 0 ||
                  selectedToSend.length > Math.max(0, MAX_ORDER_UNITS - (sendOrder.unitIdsSent?.length ?? 0))
                }
                onClick={handleBatchSend}
                className="exec-touch rounded-xl exec-btn-primary px-4 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Mengirim...' : `Kirim ${selectedToSend.length} Unit`}
              </button>
            </>
          ) : undefined
        }
      >
        {sendOrder && (() => {
          const alreadySentCount = sendOrder.unitIdsSent?.length ?? 0;
          const remainingQuota = Math.max(0, MAX_ORDER_UNITS - alreadySentCount);
          const quotaFull = selectedToSend.length >= remainingQuota;
          return (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="ord-send-date" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    Tanggal Kirim
                  </label>
                  <input
                    id="ord-send-date"
                    type="date"
                    value={sendDate}
                    onChange={(e) => setSendDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="ord-send-search" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    Cari Unit / Brand / Tipe / Material / Spesifikasi
                  </label>
                  <input
                    id="ord-send-search"
                    type="text"
                    value={sendSearch}
                    onChange={(e) => setSendSearch(e.target.value)}
                    placeholder="Mis. LEUCO, TCT, 400X4,4, atau ID Unit..."
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                  />
                </div>
              </div>

              {filteredWaitingUnits.length > 0 && (
                <div className="flex items-center justify-between text-xs px-0.5">
                  <span className="text-slate-600 dark:text-slate-400">
                    Menampilkan {filteredWaitingUnits.length} unit · Dipilih {selectedToSend.length}/{remainingQuota}
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      disabled={remainingQuota === 0}
                      onClick={() => {
                        const merged = Array.from(
                          new Set([...selectedToSend, ...filteredWaitingUnits.map((u) => u.unitId)])
                        );
                        if (merged.length > remainingQuota) {
                          notify(
                            `Pilihan dibatasi ${remainingQuota} unit sesuai sisa kuota maksimal ${MAX_ORDER_UNITS} unit per order.`,
                            'warning'
                          );
                        }
                        setSelectedToSend(merged.slice(0, remainingQuota));
                      }}
                      className="text-blue-700 dark:text-cyan-400 hover:underline font-medium disabled:opacity-40 cursor-pointer"
                    >
                      Pilih Semua
                    </button>
                    {selectedToSend.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedToSend([])}
                        className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                      >
                        Bersihkan
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded-lg">
                {filteredWaitingUnits.length === 0 ? (
                  <div className="p-6 text-center text-slate-600 dark:text-slate-400">
                    Tidak ada unit MENUNGGU ASAH yang cocok.
                  </div>
                ) : (
                  filteredWaitingUnits.map((u) => {
                    const checked = selectedToSend.includes(u.unitId);
                    const isPlanned = (sendOrder.unitIdsPlanned || []).includes(u.unitId);
                    const reservedOtherOrder =
                      plannedElsewhereMap[u.unitId] && plannedElsewhereMap[u.unitId] !== sendOrder.orderId
                        ? plannedElsewhereMap[u.unitId]
                        : '';
                    const disabledByQuota = !checked && quotaFull;
                    const tt = toolTypeMap[u.toolCode];
                    const maxR = tt?.maxRegrind ?? 4;
                    const atMax = (Number(u.regrindCount) || 0) >= maxR;
                    return (
                      <label
                        key={u.unitId}
                        className={`flex items-start justify-between gap-2 px-3 py-2.5 ${
                          disabledByQuota
                            ? 'opacity-50 cursor-not-allowed'
                            : 'hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            disabled={disabledByQuota}
                            onChange={() => {
                              if (!checked && selectedToSend.length >= remainingQuota) {
                                notify(
                                  `Maksimal ${MAX_ORDER_UNITS} unit per order (sisa kuota ${remainingQuota}).`,
                                  'warning'
                                );
                                return;
                              }
                              setSelectedToSend((prev) =>
                                checked ? prev.filter((x) => x !== u.unitId) : [...prev, u.unitId]
                              );
                            }}
                            className="h-4 w-4 accent-blue-600 shrink-0 mt-0.5"
                          />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                                {u.unitId}
                              </span>
                              {isPlanned && (
                                <span className="font-mono text-xs font-semibold text-blue-700 dark:text-cyan-400">
                                  · Rencana Order
                                </span>
                              )}
                              {reservedOtherOrder && (
                                <span className="font-mono text-xs font-semibold text-amber-700 dark:text-amber-400">
                                  · Di PR {reservedOtherOrder}
                                </span>
                              )}
                              {atMax && (
                                <span className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-rose-700 dark:text-rose-400">
                                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  Batas Maksimal Asah ({u.regrindCount}/{maxR})
                                </span>
                              )}
                            </div>
                            <ToolSpecInline
                              toolType={tt}
                              fallbackCode={u.toolCode}
                              extra={!atMax ? <span className="font-mono">RG {u.regrindCount}/{maxR}</span> : undefined}
                              className="mt-0.5"
                            />
                          </div>
                        </div>
                        <span className="font-mono text-amber-800 dark:text-amber-400 shrink-0">
                          {daysBetween(u.lastEventDate) ?? 0} hari
                        </span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          );
        })()}
      </Modal>

      {/* Partial Receive Modal */}
      <Modal
        open={Boolean(recvOrder)}
        onClose={() => setRecvOrder(null)}
        closeDisabled={busy}
        size="xl"
        title={recvOrder ? `Terima Hasil Asah — ${recvOrder.orderId} (Terima Parsial OK)` : undefined}
        subtitle="Centang hanya unit yang sudah datang. Unit yang tidak dicentang tetap berstatus DIASAH."
        footer={
          recvOrder ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => setRecvOrder(null)}
                className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 text-xs cursor-pointer disabled:opacity-40"
              >
                Batal
              </button>
              <button
                type="button"
                disabled={busy || selectedToRecv.length === 0}
                onClick={handlePartialReceive}
                className="exec-touch rounded-xl exec-btn-primary px-4 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Memproses...' : `Konfirmasi Terima (${selectedToRecv.length})`}
              </button>
            </>
          ) : undefined
        }
      >
        {recvOrder && (() => {
          const outstandingRecv = (recvOrder.unitIdsSent || [])
            .filter((id) => !(recvOrder.unitIdsReceived || []).includes(id))
            .sort((a, b) => a.localeCompare(b, 'id', { numeric: true, sensitivity: 'base' }));
          return (
            <div className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="ord-recv-date" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    Tanggal Terima
                  </label>
                  <input
                    id="ord-recv-date"
                    type="date"
                    value={recvDate}
                    onChange={(e) => setRecvDate(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                  />
                </div>
                <div>
                  <label htmlFor="ord-recv-remark" className="block text-slate-700 dark:text-slate-300 font-medium mb-1">
                    Catatan Kedatangan
                  </label>
                  <input
                    id="ord-recv-remark"
                    type="text"
                    value={recvRemark}
                    onChange={(e) => setRecvRemark(e.target.value)}
                    placeholder="No. SJ vendor / catatan QC"
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                  />
                </div>
              </div>

              {outstandingRecv.length > 0 && (
                <div className="flex items-center justify-between text-xs px-0.5">
                  <span className="text-slate-600 dark:text-slate-400">
                    {outstandingRecv.length} unit menunggu diterima · Dipilih {selectedToRecv.length}
                  </span>
                  <div className="flex items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => setSelectedToRecv(outstandingRecv)}
                      className="text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                    >
                      Pilih Semua
                    </button>
                    {selectedToRecv.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedToRecv([])}
                        className="text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 cursor-pointer"
                      >
                        Kosongkan
                      </button>
                    )}
                  </div>
                </div>
              )}

              <div className="max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded-lg">
                {outstandingRecv.map((uid) => {
                  const checked = selectedToRecv.includes(uid);
                  const unitToolCode = unitMap[uid]?.toolCode || '';
                  const tt = unitToolCode ? toolTypeMap[unitToolCode] : undefined;
                  return (
                    <div key={uid} className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-3 py-2.5">
                      <label className="flex items-start gap-2.5 cursor-pointer min-w-0">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setSelectedToRecv((prev) =>
                              checked ? prev.filter((x) => x !== uid) : [...prev, uid]
                            )
                          }
                          className="h-4 w-4 accent-blue-600 shrink-0 mt-0.5"
                        />
                        <div className="min-w-0">
                          <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                            {uid}
                          </div>
                          <ToolSpecInline toolType={tt} fallbackCode={unitToolCode || uid} className="mt-0.5" />
                        </div>
                      </label>
                      <select
                        aria-label={`Hasil pemeriksaan untuk ${uid}`}
                        disabled={!checked}
                        value={recvOutcomes[uid] || 'SIAP PAKAI'}
                        onChange={(e) =>
                          setRecvOutcomes((prev) => ({
                            ...prev,
                            [uid]: e.target.value as 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP',
                          }))
                        }
                        className="rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2 py-1.5 font-mono text-xs disabled:opacity-40 shrink-0"
                      >
                        <option value="SIAP PAKAI">Lolos QC → Siap Pakai (+1 Asah)</option>
                        <option value="PERLU CEK">Hold QC → Perlu Pemeriksaan</option>
                        <option value="SCRAP">Afkir / Reject → Scrap</option>
                      </select>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal
        open={Boolean(deleteDraftTarget)}
        onClose={() => setDeleteDraftTarget(null)}
        closeDisabled={busy}
        size="md"
        title="Hapus Order Draft Kosong?"
        footer={
          <>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleteDraftTarget(null)}
              className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 text-xs cursor-pointer disabled:opacity-40"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={handleConfirmDeleteDraft}
              className="exec-touch rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Menghapus...' : 'Ya, Hapus Draft'}
            </button>
          </>
        }
      >
        {deleteDraftTarget && (
          <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            Order <strong className="font-mono">{deleteDraftTarget.orderId}</strong> ({deleteDraftTarget.vendorName}) berstatus{' '}
            <strong className="font-mono">DRAFT</strong> dengan 0 unit terkirim akan dihapus permanen dan dicatat di Riwayat Audit.
          </p>
        )}
      </Modal>

      {prModal.open && (
        <PurchaseRequisitionModal
          order={prModal.order}
          toolUnits={toolUnits}
          toolTypeMap={toolTypeMap}
          reservedUnitOrderMap={plannedElsewhereMap}
          defaultPreparedBy={profile?.displayName || ''}
          onClose={() => setPrModal({ open: false, order: null })}
        />
      )}

      {journeyOrder && (
        <OrderJourneyModal
          order={journeyOrder}
          units={toolUnits}
          toolTypeMap={toolTypeMap}
          logs={journeyLogs}
          vendorMap={vendorMap}
          settings={settings}
          onClose={() => setJourneyOrder(null)}
          onEditOrder={
            canEditDocs && (journeyOrder.status !== 'SELESAI' || userIsSpv)
              ? (ord) => openEditMeta(ord)
              : undefined
          }
          onInspectUnit={onNavigate ? (uid) => onNavigate('scan', uid) : undefined}
        />
      )}
    </div>
  );
};
