import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Download,
  Pencil,
  Plus,
  QrCode,
} from 'lucide-react';
import {
  MobileSortBar,
  PageHeader,
  PaginationBar,
  SearchInput,
  SortableTh,
} from '../components/ExecutiveUI';
import { Modal } from '../components/Modal';
import { QrLabelModal } from '../components/QrLabelModal';
import { ToolSpecSummaryBox } from '../components/ToolSpecDetails';
import { useApp } from '../context/AppContext';
import { useTableSort } from '../hooks/useTableSort';
import { formatUserError } from '../lib/errors';
import { exportRowsToXlsx } from '../lib/excel';
import { sortByKey } from '../lib/tableSort';
import { formatToolSelectOption, getToolDetailFields, matchesToolSearch } from '../lib/toolDetails';
import { buildRegisterUnitInputs } from '../lib/toolRegistration';
import {
  fetchMovementLogs,
  registerToolUnitsBatch,
  updateToolUnitMeta,
} from '../services/firestoreService';
import {
  canEditMaster,
  daysBetween,
  isUnitAgingOverdue,
  STATUS_META,
  todayISO,
  type MovementLog,
  type ToolStatus,
  type ToolUnit,
} from '../types/domain';

interface Props {
  initialStatusFilter?: 'ALL' | ToolStatus;
  initialAgingOnly?: boolean;
  initialSearch?: string;
  onNavigate: (page: string, unitId?: string, statusFilter?: 'ALL' | ToolStatus) => void;
}

const PAGE_SIZE = 25;

export const ToolUnitsPage: React.FC<Props> = ({
  initialStatusFilter,
  initialAgingOnly,
  initialSearch,
  onNavigate,
}) => {
  const {
    loadingData,
    profile,
    settings,
    toolTypes,
    toolTypeMap,
    toolUnits,
    machineMap,
    vendorMap,
    refreshAll,
    refreshUnits,
    notify,
  } = useApp();
  const [search, setSearch] = useState(initialSearch ?? '');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ToolStatus>(initialStatusFilter || 'ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'Saw Blade' | 'Cutter'>('ALL');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [agingOnly, setAgingOnly] = useState(Boolean(initialAgingOnly));
  const [page, setPage] = useState(1);
  const resetPage = useCallback(() => setPage(1), []);
  type UnitSortKey =
    | 'unitId'
    | 'toolCode'
    | 'spec'
    | 'status'
    | 'location'
    | 'regrindCount'
    | 'days';
  const { sort, toggleSort, setSortKey } = useTableSort<UnitSortKey>(null, 'asc', resetPage);

  useEffect(() => {
    if (initialStatusFilter) {
      setStatusFilter(initialStatusFilter);
      setPage(1);
    }
  }, [initialStatusFilter]);

  useEffect(() => {
    if (initialAgingOnly !== undefined) {
      setAgingOnly(initialAgingOnly);
      setPage(1);
    }
  }, [initialAgingOnly]);

  useEffect(() => {
    if (initialSearch !== undefined) {
      setSearch(initialSearch);
      setPage(1);
    }
  }, [initialSearch]);

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [qrItems, setQrItems] = useState<Array<{
    unitId: string;
    toolCode: string;
    toolName?: string;
    specification?: string;
    rack?: string;
  }> | null>(null);

  // Unit detail drawer
  const [detailUnit, setDetailUnit] = useState<ToolUnit | null>(null);
  const [detailLogs, setDetailLogs] = useState<MovementLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [editingMeta, setEditingMeta] = useState(false);
  const [editIdentNr, setEditIdentNr] = useState('');
  const [editStorageArea, setEditStorageArea] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingMeta, setSavingMeta] = useState(false);

  // Register new unit modal
  const [registerOpen, setRegisterOpen] = useState(false);
  const [newToolCode, setNewToolCode] = useState('');
  const [newUnitId, setNewUnitId] = useState('');
  const [newQty, setNewQty] = useState(1);
  const [newIdentNr, setNewIdentNr] = useState('');
  const [newPurchaseDate, setNewPurchaseDate] = useState(todayISO());
  const [specMatches, setSpecMatches] = useState(true);
  const [mismatchDetail, setMismatchDetail] = useState('');
  const [newRemark, setNewRemark] = useState('');
  const [autoPrintQr, setAutoPrintQr] = useState(true);
  const [savingNew, setSavingNew] = useState(false);

  const canCreate = canEditMaster(profile?.role);

  const brandOptions = useMemo(
    () =>
      Array.from(
        new Set(toolTypes.map((t) => t.brand?.trim()).filter((b): b is string => Boolean(b)))
      ).sort((a, b) => a.localeCompare(b, 'id')),
    [toolTypes]
  );

  const filtered = useMemo(() => {
    return toolUnits.filter((u) => {
      if (statusFilter !== 'ALL' && u.currentStatus !== statusFilter) return false;
      const tt = toolTypeMap[u.toolCode];
      if (categoryFilter !== 'ALL' && tt?.toolType !== categoryFilter) return false;
      if (brandFilter !== 'ALL' && (tt?.brand?.trim() || '') !== brandFilter) return false;
      if (agingOnly && !isUnitAgingOverdue(u, vendorMap, settings)) {
        return false;
      }
      if (!search.trim()) return true;
      return matchesToolSearch(search, tt, u, [
        u.currentMachineId,
        machineMap[u.currentMachineId]?.machineName,
        u.currentVendorId,
        vendorMap[u.currentVendorId]?.vendorName,
        u.currentOrderId,
        u.storageArea,
        u.toolId,
        u.lastActivity,
      ]);
    });
  }, [
    toolUnits,
    toolTypeMap,
    machineMap,
    vendorMap,
    search,
    statusFilter,
    categoryFilter,
    brandFilter,
    agingOnly,
    settings,
  ]);

  const sorted = useMemo(
    () =>
      sortByKey(filtered, sort, (u, key) => {
        const tt = toolTypeMap[u.toolCode];
        switch (key) {
          case 'unitId':
            return u.unitId;
          case 'toolCode':
            return `${tt?.toolName || ''} ${u.toolCode} ${tt?.brand || ''}`;
          case 'spec':
            return tt?.specification || '';
          case 'status':
            return `${u.currentStatus} ${u.lastActivity || ''}`;
          case 'location':
            return `${u.currentLocation} ${u.currentMachineId || ''} ${u.currentVendorId || ''} ${u.storageArea || tt?.defaultRack || ''}`.trim();
          case 'regrindCount':
            return u.regrindCount;
          case 'days':
            return daysBetween(u.lastEventDate);
        }
      }),
    [filtered, sort, toolTypeMap]
  );

  const totalPages = Math.max(1, Math.ceil(sorted.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = sorted.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const suggestNextUnitId = (tc: string) => {
    const prefix = tc.toUpperCase() + '-';
    let maxNum = 0;
    toolUnits.forEach((u) => {
      if (u.unitId.toUpperCase().startsWith(prefix)) {
        const tail = parseInt(u.unitId.slice(prefix.length), 10);
        if (!Number.isNaN(tail) && tail > maxNum) maxNum = tail;
      }
    });
    return `${tc.toUpperCase()}-${String(maxNum + 1).padStart(3, '0')}`;
  };

  const openDetail = async (u: ToolUnit) => {
    setDetailUnit(u);
    setLoadingLogs(true);
    try {
      setEditingMeta(false);
      const logs = await fetchMovementLogs(50, u.unitId);
      setDetailLogs(logs);
    } catch (err) {
      setDetailLogs([]);
      notify(formatUserError(err, 'Gagal memuat histori unit.'), 'error');
    } finally {
      setLoadingLogs(false);
    }
  };

  const startEditMeta = (u: ToolUnit) => {
    setEditIdentNr(u.identNr || '');
    setEditStorageArea(u.storageArea || '');
    setEditNotes(u.notes || '');
    setEditingMeta(true);
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detailUnit) return;
    setSavingMeta(true);
    try {
      const updated = await updateToolUnitMeta(
        detailUnit.unitId,
        {
          identNr: editIdentNr,
          storageArea: editStorageArea,
          notes: editNotes,
        },
        profile?.displayName
      );
      setDetailUnit({
        ...detailUnit,
        identNr: updated.identNr,
        storageArea: updated.storageArea,
        notes: updated.notes,
      });
      setEditingMeta(false);
      notify(`Metadata unit ${detailUnit.unitId} berhasil diperbarui.`, 'success');
      await refreshUnits();
    } catch (err) {
      notify(formatUserError(err, 'Gagal memperbarui metadata unit.'), 'error');
    } finally {
      setSavingMeta(false);
    }
  };

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const openBatchQr = (ids: string[]) => {
    const items = ids
      .map((id) => toolUnits.find((u) => u.unitId === id))
      .filter(Boolean)
      .map((u) => {
        const tt = toolTypeMap[u!.toolCode];
        return {
          unitId: u!.unitId,
          toolCode: u!.toolCode,
          toolName: tt?.toolName,
          specification: tt?.specification,
          rack: u!.storageArea || tt?.defaultRack,
        };
      });
    if (items.length) setQrItems(items);
  };

  const batchPreviewIds = useMemo(() => {
    const base = newUnitId.trim().toUpperCase();
    const qty = Math.max(1, Math.min(50, Math.floor(Number(newQty) || 1)));
    if (!base) return [];
    if (qty === 1) return [base];
    const match = base.match(/^(.*?)(\d+)$/);
    if (match) {
      const prefix = match[1];
      const numStr = match[2];
      const start = parseInt(numStr, 10);
      const pad = numStr.length;
      return Array.from({ length: qty }, (_, i) => `${prefix}${String(start + i).padStart(pad, '0')}`);
    }
    return Array.from({ length: qty }, (_, i) => `${base}-${String(i + 1).padStart(3, '0')}`);
  }, [newUnitId, newQty]);

  const collidingIds = useMemo(() => {
    if (batchPreviewIds.length === 0) return [];
    const existing = new Set(toolUnits.map((u) => u.unitId.toUpperCase()));
    return batchPreviewIds.filter((id) => existing.has(id.toUpperCase()));
  }, [batchPreviewIds, toolUnits]);

  const exportXlsx = async () => {
    try {
      const rows = sorted.map((u) => {
        const tt = toolTypeMap[u.toolCode];
        const maxR = tt?.maxRegrind ?? 4;
        const days = daysBetween(u.lastEventDate);
        return {
          Unit_ID: u.unitId,
          Kode_Alat: u.toolCode,
          Nama_Alat: tt?.toolName || '',
          Brand: tt?.brand || '',
          Kategori: tt?.toolType || '',
          Material: tt?.material || '',
          Spesifikasi: tt?.specification || '',
          Ident_Nr: u.identNr || '',
          Tool_ID: u.toolId || '',
          Status: u.currentStatus,
          Lokasi: u.currentLocation,
          Rak_Area: u.storageArea || tt?.defaultRack || '',
          Mesin: u.currentMachineId || '',
          Nama_Mesin: u.currentMachineId ? machineMap[u.currentMachineId]?.machineName || '' : '',
          Vendor: u.currentVendorId || '',
          Nama_Vendor: u.currentVendorId ? vendorMap[u.currentVendorId]?.vendorName || '' : '',
          Order_Aktif: u.currentOrderId || '',
          Cycle_ID: u.currentCycleId || '',
          Regrind_Count: u.regrindCount,
          Max_Regrind: maxR,
          Sisa_Asah: Math.max(0, maxR - u.regrindCount),
          Life_No: u.lifeNo,
          Lama_Status_Hari: days ?? '',
          Tgl_Masuk: u.purchaseDate || '',
          Aktivitas_Terakhir: u.lastActivity || '',
          Tgl_Terakhir: u.lastEventDate || '',
          Catatan: u.notes || '',
        };
      });
      await exportRowsToXlsx(rows, 'Tool Units', `Tool_Units_${todayISO()}.xlsx`);
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengekspor data unit.'), 'error');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newToolCode || batchPreviewIds.length === 0) return;
    if (!specMatches && !mismatchDetail.trim()) {
      notify('Isi detail ketidaksesuaian spesifikasi (mismatch).', 'warning');
      return;
    }
    if (collidingIds.length > 0) {
      notify(
        `ID Unit sudah terdaftar: ${collidingIds.slice(0, 3).join(', ')}${collidingIds.length > 3 ? ` (+${collidingIds.length - 3})` : ''}.`,
        'warning'
      );
      return;
    }
    setSavingNew(true);
    try {
      const tt = toolTypeMap[newToolCode];
      const registrationInputs = buildRegisterUnitInputs({
        unitIds: batchPreviewIds,
        toolCode: newToolCode,
        identNr: newIdentNr,
        purchaseDate: newPurchaseDate,
        specMatches,
        mismatchDetail: mismatchDetail.trim(),
        remark: newRemark.trim(),
        pic: profile?.displayName || profile?.email || 'Admin',
        specificationSnapshot: tt?.specification || '',
      });
      const res = await registerToolUnitsBatch(registrationInputs);
      const createdIds = res.created.map((c) => c.unitId);
      const lastItem = res.created[res.created.length - 1];

      if (createdIds.length > 0) {
        if (res.failedError) {
          notify(
            `Sebagian berhasil (${createdIds.length}/${registrationInputs.length} unit). Gagal berikutnya: ${res.failedError}`,
            'warning'
          );
        } else {
          notify(
            createdIds.length === 1
              ? `Unit ${createdIds[0]} terdaftar → ${lastItem.status} (${lastItem.transactionId})`
              : `${createdIds.length} unit (${createdIds[0]} s/d ${createdIds[createdIds.length - 1]}) terdaftar → ${lastItem.status}`,
            lastItem.status === 'PERLU CEK' ? 'warning' : 'success'
          );
          setRegisterOpen(false);
        }
        if (specMatches) {
          await refreshUnits();
        } else {
          await refreshAll();
        }
        if (autoPrintQr) {
          setQrItems(
            createdIds.map((uid) => ({
              unitId: uid,
              toolCode: newToolCode,
              toolName: tt?.toolName,
              specification: tt?.specification,
              rack: tt?.defaultRack,
            }))
          );
        }
      } else if (res.failedError) {
        notify(res.failedError, 'error');
      }
    } catch (err) {
      notify(formatUserError(err, 'Gagal mendaftarkan unit.'), 'error');
    } finally {
      setSavingNew(false);
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Unit Alat (${filtered.length})`}
        subtitle="Daftar seluruh unit alat fisik. Status hanya berubah melalui transaksi resmi."
        actions={
          <>
            {selectedIds.length > 0 && (
              <button
                type="button"
                onClick={() => openBatchQr(selectedIds)}
                className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer"
              >
                <QrCode className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                Cetak QR ({selectedIds.length})
              </button>
            )}
            <button
              type="button"
              onClick={exportXlsx}
              disabled={filtered.length === 0}
              className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              XLSX
            </button>
            {canCreate && (
              <button
                type="button"
                onClick={() => {
                  const firstCode = toolTypes[0]?.toolCode || '';
                  setNewToolCode(firstCode);
                  setNewUnitId(firstCode ? suggestNextUnitId(firstCode) : '');
                  setNewQty(1);
                  setNewIdentNr('');
                  setSpecMatches(true);
                  setMismatchDetail('');
                  setNewRemark('');
                  setAutoPrintQr(true);
                  setRegisterOpen(true);
                }}
                className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Registrasi Unit Baru
              </button>
            )}
          </>
        }
      />

      {/* Filters */}
      <div className="flex flex-col lg:flex-row gap-2.5">
        <SearchInput
          className="flex-1"
          value={search}
          onChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          placeholder="Cari ID Unit, No. Seri, Brand, Mesin, Vendor, Order, atau Spesifikasi..."
          ariaLabel="Cari ID Unit, No. Seri, Brand, Mesin, Vendor, Order, atau Spesifikasi"
        />
        <select
          aria-label="Filter status unit"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'ALL' | ToolStatus);
            setPage(1);
          }}
          className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">Semua Status</option>
          <option value="SIAP PAKAI">SIAP PAKAI</option>
          <option value="DIPAKAI">DIPAKAI</option>
          <option value="MENUNGGU ASAH">MENUNGGU ASAH</option>
          <option value="DIASAH">DIASAH</option>
          <option value="PERLU CEK">PERLU CEK</option>
          <option value="SCRAP">SCRAP</option>
        </select>
        <select
          aria-label="Filter kategori alat"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as 'ALL' | 'Saw Blade' | 'Cutter');
            setPage(1);
          }}
          className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="Saw Blade">Saw Blade</option>
          <option value="Cutter">Cutter</option>
        </select>
        {brandOptions.length > 0 && (
          <select
            aria-label="Filter brand alat"
            value={brandFilter}
            onChange={(e) => {
              setBrandFilter(e.target.value);
              setPage(1);
            }}
            className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">Semua Brand</option>
            {brandOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        )}
        <button
          type="button"
          aria-pressed={agingOnly}
          onClick={() => {
            setAgingOnly((v) => !v);
            setPage(1);
          }}
          className={`exec-touch rounded-xl border px-3 py-2 text-xs font-semibold whitespace-nowrap cursor-pointer ${
            agingOnly
              ? 'border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-300'
              : 'border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] text-slate-700 dark:text-slate-300'
          }`}
        >
          Lewat Batas Waktu
        </button>
      </div>

      <MobileSortBar
        ariaLabel="Urutkan daftar unit alat"
        sort={sort}
        onSelectKey={setSortKey}
        onToggleDir={() => sort.key && toggleSort(sort.key)}
        options={[
          { key: 'unitId', label: 'ID Unit / No. Seri' },
          { key: 'toolCode', label: 'Alat & Brand' },
          { key: 'spec', label: 'Spesifikasi' },
          { key: 'status', label: 'Status' },
          { key: 'location', label: 'Lokasi / Penempatan' },
          { key: 'regrindCount', label: 'Asah / Siklus' },
          { key: 'days', label: 'Lama Status' },
        ]}
      />

      {/* Mobile card list */}
      <div className="md:hidden space-y-2.5">
        {loadingData && toolUnits.length === 0 ? (
          <div className="exec-card bg-white dark:bg-[#111B2E] p-8 text-center text-xs text-slate-600 dark:text-slate-400">
            Memuat daftar Unit Alat...
          </div>
        ) : pageRows.length === 0 ? (
          <div className="exec-card bg-white dark:bg-[#111B2E] p-8 text-center text-xs text-slate-600 dark:text-slate-400">
            Tidak ada Unit Alat yang cocok dengan filter.
          </div>
        ) : (
          pageRows.map((u) => {
            const tt = toolTypeMap[u.toolCode];
            const d = getToolDetailFields(tt, u.toolCode);
            const maxR = tt?.maxRegrind ?? 4;
            const remainingRegrind = Math.max(0, maxR - u.regrindCount);
            const days = daysBetween(u.lastEventDate);
            const isOverdue = isUnitAgingOverdue(u, vendorMap, settings);
            const rack = u.storageArea || tt?.defaultRack || '—';
            const machineName = u.currentMachineId ? machineMap[u.currentMachineId]?.machineName : '';
            const vendorName = u.currentVendorId ? vendorMap[u.currentVendorId]?.vendorName : '';
            return (
              <div key={u.unitId} className="exec-card bg-white dark:bg-[#111B2E] p-3.5 text-xs space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <input
                      type="checkbox"
                      aria-label={`Pilih unit ${u.unitId}`}
                      checked={selectedIds.includes(u.unitId)}
                      onChange={() => toggleSelect(u.unitId)}
                      className="accent-blue-600 h-4 w-4 mt-0.5 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={() => openDetail(u)}
                          className="font-mono font-bold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-cyan-400 hover:underline cursor-pointer text-left"
                        >
                          {u.unitId}
                        </button>
                        {u.specMismatch && (
                          <span className="font-mono text-[11px] font-semibold text-orange-700 dark:text-orange-400">
                            · Spek Beda
                          </span>
                        )}
                      </div>
                      <div className="font-medium text-slate-800 dark:text-slate-200">
                        {tt?.toolName || u.toolCode}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400">
                        <span className="font-mono">{u.toolCode}</span> · {d.brand} · {d.toolType} · {d.material}
                      </div>
                      {(u.identNr || u.toolId) && (
                        <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                          {u.identNr ? `Ident: ${u.identNr}` : ''}
                          {u.identNr && u.toolId ? ' · ' : ''}
                          {u.toolId ? `Tool ID: ${u.toolId}` : ''}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className={`font-mono font-semibold block ${STATUS_META[u.currentStatus].textClass}`}>
                      {u.currentStatus}
                    </span>
                    <span className="text-[11px] text-slate-600 dark:text-slate-400 block">
                      {u.lastActivity || '—'}
                    </span>
                  </div>
                </div>
                <div className="font-mono text-xs text-slate-800 dark:text-slate-200 break-words">
                  {d.specification}
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-[#1E2D45] pt-2">
                  <div>
                    <span className="text-slate-600 dark:text-slate-400">Penempatan: </span>
                    <span className="font-mono text-slate-800 dark:text-slate-200">
                      {u.currentLocation === 'MESIN' && u.currentMachineId
                        ? `${u.currentMachineId}${machineName ? ` (${machineName})` : ''}`
                        : u.currentLocation === 'VENDOR'
                        ? `${u.currentVendorId || 'Vendor'}${vendorName ? ` (${vendorName})` : ''}${u.currentOrderId ? ` · ${u.currentOrderId}` : ''}`
                        : `${u.currentLocation} · Rak ${rack}${u.currentOrderId ? ` · ${u.currentOrderId}` : ''}`}
                    </span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className={u.regrindCount >= maxR ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-slate-800 dark:text-slate-200'}>
                      Asah {u.regrindCount}/{maxR}x
                    </span>{' '}
                    <span>(Sisa {remainingRegrind}x · #{u.lifeNo})</span>
                  </div>
                  <div>
                    <span className="text-slate-600 dark:text-slate-400">Masuk: </span>
                    <span className="font-mono">{u.purchaseDate || '—'}</span>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <span className={isOverdue ? 'text-amber-800 dark:text-amber-300 font-semibold' : ''}>
                      {days !== null ? `${days} hari` : '—'}
                    </span>
                    {u.lastEventDate ? ` (${u.lastEventDate})` : ''}
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2 border-t border-slate-100 dark:border-[#1E2D45] pt-2">
                  <button
                    type="button"
                    onClick={() => openDetail(u)}
                    className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
                  >
                    Detail
                  </button>
                  <button
                    type="button"
                    onClick={() => openBatchQr([u.unitId])}
                    className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium cursor-pointer"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    QR
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('scan', u.unitId)}
                    className="exec-touch rounded-lg exec-btn-primary px-3 py-1 text-xs font-semibold cursor-pointer"
                  >
                    Transaksi
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table */}
      <div className="exec-card overflow-hidden">
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr>
                <th className="px-3 py-2.5 w-8">
                  <input
                    type="checkbox"
                    aria-label="Pilih semua unit di halaman ini"
                    checked={
                      pageRows.length > 0 && pageRows.every((r) => selectedIds.includes(r.unitId))
                    }
                    onChange={(e) => {
                      if (e.target.checked) {
                        setSelectedIds((prev) =>
                          Array.from(new Set([...prev, ...pageRows.map((r) => r.unitId)]))
                        );
                      } else {
                        const pageSet = new Set(pageRows.map((r) => r.unitId));
                        setSelectedIds((prev) => prev.filter((id) => !pageSet.has(id)));
                      }
                    }}
                    className="accent-blue-600 h-4 w-4"
                  />
                </th>
                <SortableTh label="ID Unit / No. Seri" sortKey="unitId" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                <SortableTh label="Alat & Brand" sortKey="toolCode" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                <SortableTh label="Spesifikasi" sortKey="spec" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                <SortableTh label="Status & Aktivitas" sortKey="status" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                <SortableTh label="Lokasi / Penempatan" sortKey="location" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                <SortableTh label="Asah / Siklus" sortKey="regrindCount" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                <SortableTh label="Lama Status / Tgl" sortKey="days" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                <th className="px-3 py-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {loadingData && toolUnits.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-600 dark:text-slate-400">
                    Memuat daftar Unit Alat...
                  </td>
                </tr>
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-600 dark:text-slate-400">
                    Tidak ada Unit Alat yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                pageRows.map((u) => {
                  const tt = toolTypeMap[u.toolCode];
                  const d = getToolDetailFields(tt, u.toolCode);
                  const maxR = tt?.maxRegrind ?? 4;
                  const remainingRegrind = Math.max(0, maxR - u.regrindCount);
                  const days = daysBetween(u.lastEventDate);
                  const isOverdue = isUnitAgingOverdue(u, vendorMap, settings);
                  const rack = u.storageArea || tt?.defaultRack || '—';
                  const machineName = u.currentMachineId
                    ? machineMap[u.currentMachineId]?.machineName || ''
                    : '';
                  const vendorName = u.currentVendorId
                    ? vendorMap[u.currentVendorId]?.vendorName || ''
                    : '';

                  return (
                    <tr
                      key={u.unitId}
                      className="hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors align-top"
                    >
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Pilih unit ${u.unitId}`}
                          checked={selectedIds.includes(u.unitId)}
                          onChange={() => toggleSelect(u.unitId)}
                          className="accent-blue-600 h-4 w-4 mt-0.5"
                        />
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => openDetail(u)}
                            className="font-mono font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-cyan-400 hover:underline cursor-pointer text-left"
                          >
                            {u.unitId}
                          </button>
                          {u.specMismatch && (
                            <span className="font-mono text-[11px] font-semibold text-orange-700 dark:text-orange-400">
                              · Spek Beda
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {u.identNr
                            ? `Ident: ${u.identNr}`
                            : u.toolId
                            ? `Tool ID: ${u.toolId}`
                            : u.purchaseDate
                            ? `Masuk: ${u.purchaseDate}`
                            : '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[180px] max-w-[240px]">
                        <div className="font-medium text-slate-900 dark:text-slate-100 truncate" title={tt?.toolName || u.toolCode}>
                          {tt?.toolName || u.toolCode}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          <span className="font-mono">{u.toolCode}</span> · {d.brand} · {d.toolType} · {d.material}
                        </div>
                      </td>
                      <td
                        className="px-3 py-2.5 font-mono text-xs font-medium text-slate-800 dark:text-slate-100 min-w-[170px] max-w-[230px] break-words"
                        title={d.specification}
                      >
                        {d.specification}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <div className={`font-mono font-semibold ${STATUS_META[u.currentStatus].textClass}`}>
                          {u.currentStatus}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {u.lastActivity || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[160px] max-w-[220px]">
                        {u.currentLocation === 'MESIN' && u.currentMachineId ? (
                          <>
                            <div className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              Mesin {u.currentMachineId}
                            </div>
                            <div className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5" title={machineName}>
                              {machineName || 'Area Produksi'}
                            </div>
                          </>
                        ) : u.currentLocation === 'VENDOR' ? (
                          <>
                            <div className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              Vendor {u.currentVendorId || '—'}
                            </div>
                            <div
                              className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5"
                              title={[vendorName, u.currentOrderId].filter(Boolean).join(' · ')}
                            >
                              {vendorName || 'Vendor Asah'}
                              {u.currentOrderId ? ` · ${u.currentOrderId}` : ''}
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {u.currentLocation}
                            </div>
                            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5">
                              Rak: {rack}
                              {u.currentOrderId ? ` · ${u.currentOrderId}` : ''}
                            </div>
                          </>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                        <div
                          className={
                            u.regrindCount >= maxR
                              ? 'text-red-700 dark:text-red-400 font-semibold'
                              : remainingRegrind === 1 && maxR > 0
                              ? 'text-amber-800 dark:text-amber-300 font-semibold'
                              : 'text-slate-900 dark:text-slate-100 font-semibold'
                          }
                        >
                          {u.regrindCount}/{maxR}x
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          Siklus #{u.lifeNo} · Sisa {remainingRegrind}x
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                        <div
                          className={
                            isOverdue
                              ? 'text-amber-800 dark:text-amber-300 font-semibold'
                              : 'text-slate-800 dark:text-slate-200 font-medium'
                          }
                        >
                          {days !== null ? `${days} hari` : '—'}
                        </div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {isOverdue ? `Lewat · ${u.lastEventDate || '—'}` : u.lastEventDate || '—'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openDetail(u)}
                          className="text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-cyan-400 hover:underline font-medium cursor-pointer"
                        >
                          Detail
                        </button>
                        <button
                          type="button"
                          onClick={() => openBatchQr([u.unitId])}
                          className="text-slate-600 dark:text-slate-300 hover:text-blue-700 dark:hover:text-cyan-400 cursor-pointer"
                          title="Label QR"
                        >
                          QR
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate('scan', u.unitId)}
                          className="text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                        >
                          Transaksi
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

      </div>

      <PaginationBar
        page={currentPage}
        totalPages={totalPages}
        totalItems={sorted.length}
        itemLabel="unit"
        onPageChange={setPage}
      />

      {/* Unit Detail Drawer */}
      <Modal
        open={Boolean(detailUnit)}
        onClose={() => {
          setDetailUnit(null);
          setEditingMeta(false);
        }}
        closeDisabled={savingMeta}
        size="drawer-right"
        title={detailUnit ? <span className="font-mono">{detailUnit.unitId}</span> : ''}
        subtitle={
          detailUnit ? toolTypeMap[detailUnit.toolCode]?.toolName || detailUnit.toolCode : undefined
        }
        headerExtra={
          detailUnit && canCreate && !editingMeta ? (
            <button
              type="button"
              onClick={() => startEditMeta(detailUnit)}
              className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer"
            >
              <Pencil className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
              Edit Info
            </button>
          ) : undefined
        }
      >
        {detailUnit && (
          <div className="space-y-5">
            <dl className="grid grid-cols-2 gap-3 text-xs border-b border-slate-200 dark:border-[#1E2D45] pb-4">
              <div>
                <dt className="text-slate-600 dark:text-slate-400">Status Terkini</dt>
                <dd className={`font-mono font-semibold mt-0.5 ${STATUS_META[detailUnit.currentStatus].textClass}`}>
                  {detailUnit.currentStatus}
                </dd>
              </div>
              <div>
                <dt className="text-slate-600 dark:text-slate-400">Lokasi</dt>
                <dd className="font-mono mt-0.5">
                  {detailUnit.currentLocation}
                  {detailUnit.currentMachineId ? ` · ${detailUnit.currentMachineId}` : ''}
                  {detailUnit.currentVendorId ? ` · ${detailUnit.currentVendorId}` : ''}
                </dd>
              </div>
              {(() => {
                const d = getToolDetailFields(toolTypeMap[detailUnit.toolCode], detailUnit.toolCode);
                return (
                  <>
                    <div>
                      <dt className="text-slate-600 dark:text-slate-400">Brand / Tipe Alat</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                        {d.brand} · {d.toolType}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-600 dark:text-slate-400">Material</dt>
                      <dd className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">{d.material}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className="text-slate-600 dark:text-slate-400">Spesifikasi</dt>
                      <dd className="font-mono font-semibold text-blue-700 dark:text-cyan-300 mt-0.5">
                        {d.specification}
                      </dd>
                    </div>
                  </>
                );
              })()}
              <div>
                <dt className="text-slate-600 dark:text-slate-400">Jumlah Asah / Masa Pakai</dt>
                <dd className="font-mono mt-0.5 tabular-nums">
                  {detailUnit.regrindCount}/{toolTypeMap[detailUnit.toolCode]?.maxRegrind ?? 4} (Siklus #{detailUnit.lifeNo})
                </dd>
              </div>
              <div>
                <dt className="text-slate-600 dark:text-slate-400">No. Seri / Rak</dt>
                <dd className="font-mono mt-0.5">
                  {detailUnit.identNr || '—'} · Rak {detailUnit.storageArea || toolTypeMap[detailUnit.toolCode]?.defaultRack || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-600 dark:text-slate-400">Tanggal Masuk / Sumber</dt>
                <dd className="font-mono mt-0.5">
                  {detailUnit.purchaseDate || '—'} · {detailUnit.source}
                </dd>
              </div>
              {detailUnit.currentCycleId && (
                <div className="col-span-2">
                  <dt className="text-slate-600 dark:text-slate-400">ID Siklus Aktif</dt>
                  <dd className="font-mono mt-0.5 text-blue-700 dark:text-cyan-400 font-semibold">{detailUnit.currentCycleId}</dd>
                </div>
              )}
              {detailUnit.notes && (
                <div className="col-span-2">
                  <dt className="text-slate-600 dark:text-slate-400">Catatan Unit</dt>
                  <dd className="mt-0.5 text-slate-700 dark:text-slate-200 whitespace-pre-wrap break-words">
                    {detailUnit.notes}
                  </dd>
                </div>
              )}
            </dl>

            {canCreate && editingMeta && (
              <form
                onSubmit={handleSaveMeta}
                className="rounded-xl border border-blue-500/30 dark:border-cyan-500/30 bg-slate-50 dark:bg-[#0B1120] p-4 space-y-3 text-xs"
              >
                <div className="font-display text-xs font-semibold text-slate-900 dark:text-slate-100">
                  Edit Informasi Unit (tidak mengubah status/riwayat)
                </div>
                <div>
                  <label htmlFor="tu-meta-ident" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Ident Nr / No. Seri (maks. 60)
                  </label>
                  <input
                    id="tu-meta-ident"
                    type="text"
                    maxLength={60}
                    value={editIdentNr}
                    onChange={(e) => setEditIdentNr(e.target.value)}
                    placeholder="Kosongkan jika belum ada"
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="tu-meta-rack" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Lokasi Rak / Area Simpan (maks. 40)
                  </label>
                  <input
                    id="tu-meta-rack"
                    type="text"
                    maxLength={40}
                    value={editStorageArea}
                    onChange={(e) => setEditStorageArea(e.target.value)}
                    placeholder={`Default: ${toolTypeMap[detailUnit.toolCode]?.defaultRack || '—'}`}
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label htmlFor="tu-meta-notes" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                    Catatan Unit (maks. 240)
                  </label>
                  <textarea
                    id="tu-meta-notes"
                    rows={2}
                    maxLength={240}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Keterangan fisik, nomor rak lama, dll."
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs text-slate-900 dark:text-slate-100 resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingMeta}
                    onClick={() => setEditingMeta(false)}
                    className="exec-touch exec-btn-secondary rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingMeta}
                    className="exec-touch rounded-lg exec-btn-primary px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                  >
                    {savingMeta ? 'Menyimpan...' : 'Simpan'}
                  </button>
                </div>
              </form>
            )}

            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => openBatchQr([detailUnit.unitId])}
                className="exec-touch exec-btn-secondary flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium cursor-pointer"
              >
                <QrCode className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                Label QR
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = detailUnit.unitId;
                  setDetailUnit(null);
                  setEditingMeta(false);
                  onNavigate('scan', id);
                }}
                className="exec-touch flex-1 rounded-xl exec-btn-primary py-2 text-xs font-semibold cursor-pointer"
              >
                Jalankan Transaksi
              </button>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Riwayat Transaksi Unit
              </h3>
              {loadingLogs ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">Memuat riwayat...</p>
              ) : detailLogs.length === 0 ? (
                <p className="text-xs text-slate-600 dark:text-slate-400">
                  Belum ada transaksi baru sejak saldo awal ({detailUnit.openingDate || settings.cutoverDate}).
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded-md">
                  {detailLogs.map((l) => (
                    <div key={l.transactionId} className="p-3 text-xs space-y-1">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-slate-900 dark:text-slate-100">
                          {l.activity}
                        </span>
                        <span className="font-mono text-xs text-slate-600 dark:text-slate-400">{l.eventDate}</span>
                      </div>
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                        {l.fromStatus} &rarr; {l.toStatus} · PIC {l.pic}
                        {l.machineId ? ` · ${l.machineId}` : ''}
                        {l.orderId ? ` · ${l.orderId}` : ''}
                      </div>
                      {l.remark && <p className="text-slate-700 dark:text-slate-300">{l.remark}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Register Unit Modal */}
      <Modal
        open={registerOpen}
        onClose={() => setRegisterOpen(false)}
        closeDisabled={savingNew}
        title="Registrasi Unit Baru (PEMBELIAN BARU)"
        size="lg"
      >
        <form onSubmit={handleRegister} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label htmlFor="tu-reg-toolcode" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                Kode Alat (Master Tool) *
              </label>
              <select
                id="tu-reg-toolcode"
                required
                value={newToolCode}
                onChange={(e) => {
                  setNewToolCode(e.target.value);
                  if (e.target.value) setNewUnitId(suggestNextUnitId(e.target.value));
                }}
                className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              >
                <option value="">— Pilih Kode Alat —</option>
                {toolTypes.map((t) => (
                  <option key={t.toolCode} value={t.toolCode}>
                    {formatToolSelectOption(t)}
                  </option>
                ))}
              </select>
              {canCreate && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Belum ada ukuran ini?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      setRegisterOpen(false);
                      onNavigate('master');
                    }}
                    className="inline-flex items-center gap-0.5 font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
                  >
                    <span>Tambah di Master Data</span>
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                  </button>
                </p>
              )}
            </div>
            <div className="sm:col-span-4">
              <label htmlFor="tu-reg-unitid" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                {newQty > 1 ? 'ID Unit Awal *' : 'ID Unit Unik *'}
              </label>
              <input
                id="tu-reg-unitid"
                required
                type="text"
                value={newUnitId}
                onChange={(e) => setNewUnitId(e.target.value.toUpperCase())}
                placeholder="AKE-SB-01-015"
                className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="tu-reg-qty" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                Qty
              </label>
              <input
                id="tu-reg-qty"
                type="number"
                min={1}
                max={50}
                value={newQty}
                onChange={(e) =>
                  setNewQty(Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)))
                }
                className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-xs text-center tabular-nums text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {batchPreviewIds.length > 1 && (
            <div className="rounded-md border border-blue-500/30 dark:border-cyan-500/30 bg-blue-50/70 dark:bg-cyan-950/20 px-3 py-2 text-xs font-mono text-slate-800 dark:text-slate-200">
              <div>
                Registrasi batch <strong>{batchPreviewIds.length} unit</strong>:{' '}
                {batchPreviewIds[0]} <ArrowRight className="h-3 w-3 inline mx-0.5" aria-hidden="true" /> {batchPreviewIds[batchPreviewIds.length - 1]}
              </div>
              {collidingIds.length > 0 && (
                <div className="text-red-700 dark:text-red-400 mt-0.5 font-semibold">
                  Bentrok dengan ID terdaftar: {collidingIds.slice(0, 4).join(', ')}
                  {collidingIds.length > 4 ? ` (+${collidingIds.length - 4})` : ''}
                </div>
              )}
            </div>
          )}

          {batchPreviewIds.length === 1 && collidingIds.length > 0 && (
            <div role="alert" className="text-xs text-red-700 dark:text-red-400 font-medium">
              ID Unit {collidingIds[0]} sudah terdaftar. Gunakan ID lain.
            </div>
          )}

          {newToolCode && toolTypeMap[newToolCode] && (
            <ToolSpecSummaryBox
              toolType={toolTypeMap[newToolCode]}
              toolCode={newToolCode}
              extraNote={`Nama: ${toolTypeMap[newToolCode].toolName || '—'} · Batas Asah ${toolTypeMap[newToolCode].maxRegrind}x · Rak ${toolTypeMap[newToolCode].defaultRack || '—'}`}
            />
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="tu-reg-ident" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                Ident Nr / Serial (opsional)
              </label>
              <input
                id="tu-reg-ident"
                type="text"
                disabled={batchPreviewIds.length > 1}
                value={batchPreviewIds.length > 1 ? '' : newIdentNr}
                onChange={(e) => setNewIdentNr(e.target.value)}
                placeholder={
                  batchPreviewIds.length > 1
                    ? 'Dikosongkan otomatis untuk batch (>1 unit)'
                    : 'Opsional, khusus unit tunggal'
                }
                className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 disabled:opacity-60"
              />
              {batchPreviewIds.length > 1 && (
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Registrasi batch tidak menyalin satu Ident Nr ke banyak unit (isi per unit via Edit Info).
                </p>
              )}
            </div>
            <div>
              <label htmlFor="tu-reg-date" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
                Tanggal Terima *
              </label>
              <input
                id="tu-reg-date"
                required
                type="date"
                value={newPurchaseDate}
                onChange={(e) => setNewPurchaseDate(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          {/* Spec Verification Gate (Decision A) */}
          <div className="rounded-md border border-slate-200 dark:border-[#1E2D45] p-3 space-y-2">
            <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
              Pemeriksaan Kesesuaian Spesifikasi Fisik
            </div>
            <div className="flex flex-wrap gap-3 text-xs">
              <label htmlFor="tu-reg-spec-ok" className="flex items-center gap-1.5 cursor-pointer">
                <input
                  id="tu-reg-spec-ok"
                  type="radio"
                  name="tu-reg-spec-match"
                  checked={specMatches}
                  onChange={() => setSpecMatches(true)}
                  className="accent-emerald-500 h-4 w-4"
                />
                <span>Sesuai Master &rarr; <strong>SIAP PAKAI</strong></span>
              </label>
              <label htmlFor="tu-reg-spec-bad" className="flex items-center gap-1.5 cursor-pointer">
                <input
                  id="tu-reg-spec-bad"
                  type="radio"
                  name="tu-reg-spec-match"
                  checked={!specMatches}
                  onChange={() => setSpecMatches(false)}
                  className="accent-orange-500 h-4 w-4"
                />
                <span>Tidak Sesuai Spek &rarr; <strong>PERLU CEK</strong></span>
              </label>
            </div>
            {!specMatches && (
              <input
                type="text"
                aria-label="Detail ketidaksesuaian spesifikasi"
                required
                value={mismatchDetail}
                onChange={(e) => setMismatchDetail(e.target.value)}
                placeholder="Contoh: Pesan TCT Z72, datang Diamond / bore beda..."
                className="w-full rounded-md border border-orange-500/50 bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            )}
          </div>

          <div>
            <label htmlFor="tu-reg-remark" className="block text-xs text-slate-600 dark:text-slate-400 mb-1">
              Catatan / No. PO (opsional)
            </label>
            <input
              id="tu-reg-remark"
              type="text"
              value={newRemark}
              onChange={(e) => setNewRemark(e.target.value)}
              className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            />
          </div>

          <label htmlFor="tu-reg-autoqr" className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
            <input
              id="tu-reg-autoqr"
              type="checkbox"
              checked={autoPrintQr}
              onChange={(e) => setAutoPrintQr(e.target.checked)}
              className="accent-blue-600 h-4 w-4"
            />
            Langsung buka cetak stiker QR setelah registrasi berhasil
          </label>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={savingNew}
              onClick={() => setRegisterOpen(false)}
              className="exec-touch exec-btn-secondary rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={savingNew || collidingIds.length > 0}
              className="exec-touch rounded-xl exec-btn-primary px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {savingNew
                ? `Menyimpan (${batchPreviewIds.length})...`
                : autoPrintQr
                ? `Simpan${batchPreviewIds.length > 1 ? ` ${batchPreviewIds.length} Unit` : ''} & Cetak QR`
                : `Simpan${batchPreviewIds.length > 1 ? ` ${batchPreviewIds.length} Unit` : ''}`}
            </button>
          </div>
        </form>
      </Modal>

      {qrItems && <QrLabelModal items={qrItems} onClose={() => setQrItems(null)} />}
    </div>
  );
};
