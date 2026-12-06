import React, { useEffect, useMemo, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Pencil,
  Plus,
  QrCode,
  Search,
  X,
} from 'lucide-react';
import { QrLabelModal } from '../components/QrLabelModal';
import { useApp } from '../context/AppContext';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { formatUserError } from '../lib/errors';
import { exportRowsToXlsx } from '../lib/excel';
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
  onNavigate: (page: string, unitId?: string, statusFilter?: 'ALL' | ToolStatus) => void;
}

const PAGE_SIZE = 25;

export const ToolUnitsPage: React.FC<Props> = ({
  initialStatusFilter,
  initialAgingOnly,
  onNavigate,
}) => {
  const {
    loadingData,
    profile,
    settings,
    toolTypes,
    toolTypeMap,
    toolUnits,
    vendorMap,
    refreshAll,
    refreshUnits,
    notify,
  } = useApp();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | ToolStatus>(initialStatusFilter || 'ALL');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'Saw Blade' | 'Cutter'>('ALL');
  const [agingOnly, setAgingOnly] = useState(Boolean(initialAgingOnly));
  const [page, setPage] = useState(1);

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

  useEscapeKey((Boolean(detailUnit) || registerOpen) && !savingNew && !savingMeta && !qrItems, () => {
    setDetailUnit(null);
    setEditingMeta(false);
    setRegisterOpen(false);
  });

  const canCreate = canEditMaster(profile?.role);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return toolUnits.filter((u) => {
      if (statusFilter !== 'ALL' && u.currentStatus !== statusFilter) return false;
      const tt = toolTypeMap[u.toolCode];
      if (categoryFilter !== 'ALL' && tt?.toolType !== categoryFilter) return false;
      if (agingOnly && !isUnitAgingOverdue(u, vendorMap, settings)) {
        return false;
      }
      if (!q) return true;
      return (
        u.unitId.toLowerCase().includes(q) ||
        u.toolCode.toLowerCase().includes(q) ||
        (u.identNr && u.identNr.toLowerCase().includes(q)) ||
        (u.currentMachineId && u.currentMachineId.toLowerCase().includes(q)) ||
        (tt?.specification && tt.specification.toLowerCase().includes(q))
      );
    });
  }, [toolUnits, toolTypeMap, vendorMap, search, statusFilter, categoryFilter, agingOnly, settings]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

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
      const rows = filtered.map((u) => {
        const tt = toolTypeMap[u.toolCode];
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
          Vendor: u.currentVendorId || '',
          Order_Aktif: u.currentOrderId || '',
          Cycle_ID: u.currentCycleId || '',
          Regrind_Count: u.regrindCount,
          Max_Regrind: tt?.maxRegrind ?? 4,
          Life_No: u.lifeNo,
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
        `Unit_ID sudah terdaftar: ${collidingIds.slice(0, 3).join(', ')}${collidingIds.length > 3 ? ` (+${collidingIds.length - 3})` : ''}.`,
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Tool Unit ({filtered.length})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Satu Unit_ID mewakili satu alat fisik. Status terkini hanya berubah melalui transaksi resmi.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={() => openBatchQr(selectedIds)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#1E2D45] px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#16233A] cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" />
              Cetak QR ({selectedIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={exportXlsx}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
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
              className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Registrasi Unit Baru
            </button>
          )}
        </div>
      </div>

      {/* Filters */}
      <div className="flex flex-col md:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Cari Unit_ID, Kode Alat, Ident Nr, Mesin, atau Spesifikasi..."
            className="w-full rounded-md border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'ALL' | ToolStatus);
            setPage(1);
          }}
          className="rounded-md border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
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
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value as 'ALL' | 'Saw Blade' | 'Cutter');
            setPage(1);
          }}
          className="rounded-md border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="Saw Blade">Saw Blade</option>
          <option value="Cutter">Cutter</option>
        </select>
        <button
          type="button"
          onClick={() => {
            setAgingOnly((v) => !v);
            setPage(1);
          }}
          className={`rounded-md border px-3 py-2 text-xs font-medium whitespace-nowrap cursor-pointer ${
            agingOnly
              ? 'border-amber-500 bg-amber-500/15 text-amber-500'
              : 'border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] text-slate-600 dark:text-slate-300'
          }`}
        >
          Aging Overdue
        </button>
      </div>

      {/* Table */}
      <div className="exec-card bg-white dark:bg-[#111B2E] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2.5 w-8">
                  <input
                    type="checkbox"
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
                    className="accent-blue-600"
                  />
                </th>
                <th className="px-3 py-2.5 font-medium">Unit_ID</th>
                <th className="px-3 py-2.5 font-medium">Kode / Kategori</th>
                <th className="px-3 py-2.5 font-medium">Spesifikasi</th>
                <th className="px-3 py-2.5 font-medium">Status</th>
                <th className="px-3 py-2.5 font-medium">Lokasi / Mesin</th>
                <th className="px-3 py-2.5 font-medium text-right">Asah</th>
                <th className="px-3 py-2.5 font-medium text-right">Aging</th>
                <th className="px-3 py-2.5 font-medium text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {loadingData && toolUnits.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-400">
                    Memuat daftar Tool Unit...
                  </td>
                </tr>
              ) : pageRows.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                    Tidak ada Tool Unit yang cocok dengan filter.
                  </td>
                </tr>
              ) : (
                pageRows.map((u) => {
                  const tt = toolTypeMap[u.toolCode];
                  const maxR = tt?.maxRegrind ?? 4;
                  const days = daysBetween(u.lastEventDate);
                  const isOverdue = isUnitAgingOverdue(u, vendorMap, settings);

                  return (
                    <tr
                      key={u.unitId}
                      className="h-10 hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors"
                    >
                      <td className="px-3 py-2">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(u.unitId)}
                          onChange={() => toggleSelect(u.unitId)}
                          className="accent-blue-600"
                        />
                      </td>
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openDetail(u)}
                          className="hover:text-blue-600 dark:hover:text-cyan-400 hover:underline cursor-pointer"
                        >
                          {u.unitId}
                        </button>
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                        <span className="font-mono">{u.toolCode}</span>
                        <span className="text-slate-400"> · {tt?.toolType || '—'}</span>
                      </td>
                      <td
                        className="px-3 py-2 font-mono text-xs font-medium text-slate-800 dark:text-slate-100 max-w-[240px] truncate"
                        title={tt?.specification || ''}
                      >
                        {tt?.specification || '—'}
                      </td>
                      <td className={`px-3 py-2 font-mono font-medium whitespace-nowrap ${STATUS_META[u.currentStatus].textClass}`}>
                        {u.currentStatus}
                      </td>
                      <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300 whitespace-nowrap">
                        {u.currentLocation}
                        {u.currentMachineId ? ` · ${u.currentMachineId}` : ''}
                        {u.currentVendorId ? ` · ${u.currentVendorId}` : ''}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums whitespace-nowrap">
                        <span className={u.regrindCount >= maxR ? 'text-red-500 font-semibold' : ''}>
                          {u.regrindCount}/{maxR}
                        </span>
                      </td>
                      <td
                        className={`px-3 py-2 font-mono text-right tabular-nums whitespace-nowrap ${
                          isOverdue ? 'text-amber-500 font-semibold' : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {days !== null ? `${days} hr` : '—'}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap space-x-2">
                        <button
                          type="button"
                          onClick={() => openBatchQr([u.unitId])}
                          className="text-slate-500 hover:text-blue-600 dark:hover:text-cyan-400 cursor-pointer"
                          title="Label QR"
                        >
                          QR
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate('scan', u.unitId)}
                          className="text-blue-600 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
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

        {/* Pagination */}
        <div className="flex items-center justify-between border-t border-slate-200 dark:border-[#1E2D45] px-4 py-2.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono tabular-nums">
            Halaman {currentPage} / {totalPages} · {filtered.length} unit
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded border border-slate-200 dark:border-[#1E2D45] p-1 disabled:opacity-40 cursor-pointer"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded border border-slate-200 dark:border-[#1E2D45] p-1 disabled:opacity-40 cursor-pointer"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Unit Detail Drawer */}
      {detailUnit && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => {
            if (!savingMeta) {
              setDetailUnit(null);
              setEditingMeta(false);
            }
          }}
          className="fixed inset-0 z-50 flex justify-end bg-black/60"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg h-full overflow-y-auto border-l border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-6 space-y-5"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
                  {detailUnit.unitId}
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {toolTypeMap[detailUnit.toolCode]?.toolName || detailUnit.toolCode}
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                {canCreate && !editingMeta && (
                  <button
                    type="button"
                    onClick={() => startEditMeta(detailUnit)}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#1E2D45] px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:border-blue-500/60 dark:hover:border-cyan-400/60 cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" />
                    Edit Info
                  </button>
                )}
                <button
                  type="button"
                  disabled={savingMeta}
                  onClick={() => {
                    setDetailUnit(null);
                    setEditingMeta(false);
                  }}
                  className="rounded p-1 text-slate-400 hover:text-slate-200 disabled:opacity-40 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <dl className="grid grid-cols-2 gap-3 text-xs border-y border-slate-200 dark:border-[#1E2D45] py-4">
              <div>
                <dt className="text-slate-500">Status Terkini</dt>
                <dd className={`font-mono font-semibold mt-0.5 ${STATUS_META[detailUnit.currentStatus].textClass}`}>
                  {detailUnit.currentStatus}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Lokasi</dt>
                <dd className="font-mono mt-0.5">
                  {detailUnit.currentLocation}
                  {detailUnit.currentMachineId ? ` · ${detailUnit.currentMachineId}` : ''}
                  {detailUnit.currentVendorId ? ` · ${detailUnit.currentVendorId}` : ''}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Spesifikasi</dt>
                <dd className="font-mono mt-0.5">{toolTypeMap[detailUnit.toolCode]?.specification || '—'}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Regrind / Life</dt>
                <dd className="font-mono mt-0.5 tabular-nums">
                  {detailUnit.regrindCount}/{toolTypeMap[detailUnit.toolCode]?.maxRegrind ?? 4} (Life #{detailUnit.lifeNo})
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Ident Nr / Rak</dt>
                <dd className="font-mono mt-0.5">
                  {detailUnit.identNr || '—'} · Rak {detailUnit.storageArea || toolTypeMap[detailUnit.toolCode]?.defaultRack || '—'}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Tanggal Masuk / Sumber</dt>
                <dd className="font-mono mt-0.5">
                  {detailUnit.purchaseDate || '—'} · {detailUnit.source}
                </dd>
              </div>
              {detailUnit.currentCycleId && (
                <div className="col-span-2">
                  <dt className="text-slate-500">Cycle_ID Aktif</dt>
                  <dd className="font-mono mt-0.5 text-blue-600 dark:text-cyan-400 font-semibold">{detailUnit.currentCycleId}</dd>
                </div>
              )}
              {detailUnit.notes && (
                <div className="col-span-2">
                  <dt className="text-slate-500">Catatan Unit</dt>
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
                  Edit Metadata Minor (tanpa ubah status/log)
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    Ident Nr / No. Seri (maks. 60)
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={editIdentNr}
                    onChange={(e) => setEditIdentNr(e.target.value)}
                    placeholder="Kosongkan jika belum ada"
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    Lokasi Rak / Area Simpan (maks. 40)
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={editStorageArea}
                    onChange={(e) => setEditStorageArea(e.target.value)}
                    placeholder={`Default: ${toolTypeMap[detailUnit.toolCode]?.defaultRack || '—'}`}
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    Catatan Unit (maks. 240)
                  </label>
                  <textarea
                    rows={2}
                    maxLength={240}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Keterangan fisik, nomor rak lama, dll."
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 resize-none"
                  />
                </div>
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    disabled={savingMeta}
                    onClick={() => setEditingMeta(false)}
                    className="rounded-lg border border-slate-300 dark:border-[#1E2D45] px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="submit"
                    disabled={savingMeta}
                    className="rounded-lg exec-btn-primary px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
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
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-[#1E2D45] py-2 text-xs font-medium cursor-pointer"
              >
                <QrCode className="h-3.5 w-3.5 text-blue-600 dark:text-cyan-400" />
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
                className="flex-1 rounded-xl exec-btn-primary py-2 text-xs font-semibold cursor-pointer"
              >
                Jalankan Transaksi
              </button>
            </div>

            <div>
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">
                Histori Movement Log (Sejak Cutover)
              </h3>
              {loadingLogs ? (
                <p className="text-xs text-slate-400">Memuat histori...</p>
              ) : detailLogs.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400">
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
                        <span className="font-mono text-[11px] text-slate-400">{l.eventDate}</span>
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                        {l.fromStatus} → {l.toStatus} · PIC {l.pic}
                        {l.machineId ? ` · ${l.machineId}` : ''}
                        {l.orderId ? ` · ${l.orderId}` : ''}
                      </div>
                      {l.remark && <p className="text-slate-600 dark:text-slate-300">{l.remark}</p>}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Register Unit Modal */}
      {registerOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !savingNew && setRegisterOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleRegister}
            className="w-full max-w-lg exec-card bg-white dark:bg-[#111B2E] p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Registrasi Unit Baru (PEMBELIAN BARU)
              </h3>
              <button
                type="button"
                onClick={() => setRegisterOpen(false)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-xs text-slate-500 mb-1">Kode Alat (Master Tool) *</label>
                <select
                  required
                  value={newToolCode}
                  onChange={(e) => {
                    setNewToolCode(e.target.value);
                    if (e.target.value) setNewUnitId(suggestNextUnitId(e.target.value));
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs"
                >
                  <option value="">— Pilih Kode Alat —</option>
                  {toolTypes.map((t) => (
                    <option key={t.toolCode} value={t.toolCode}>
                      {t.specification ? `${t.specification} — ` : ''}{t.toolCode} ({t.toolName})
                    </option>
                  ))}
                </select>
              </div>
              <div className="sm:col-span-4">
                <label className="block text-xs text-slate-500 mb-1">
                  {newQty > 1 ? 'Unit_ID Awal *' : 'Unit_ID Unik *'}
                </label>
                <input
                  required
                  type="text"
                  value={newUnitId}
                  onChange={(e) => setNewUnitId(e.target.value.toUpperCase())}
                  placeholder="AKE-SB-01-015"
                  className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs text-slate-500 mb-1">Qty</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={newQty}
                  onChange={(e) =>
                    setNewQty(Math.max(1, Math.min(50, parseInt(e.target.value, 10) || 1)))
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-xs text-center tabular-nums"
                />
              </div>
            </div>

            {batchPreviewIds.length > 1 && (
              <div className="rounded-md border border-blue-500/30 dark:border-cyan-500/30 bg-blue-50/70 dark:bg-cyan-950/20 px-3 py-2 text-[11px] font-mono text-slate-700 dark:text-slate-200">
                <div>
                  Registrasi batch <strong>{batchPreviewIds.length} unit</strong>:{' '}
                  {batchPreviewIds[0]} → {batchPreviewIds[batchPreviewIds.length - 1]}
                </div>
                {collidingIds.length > 0 && (
                  <div className="text-red-600 dark:text-red-400 mt-0.5 font-semibold">
                    Bentrok dengan ID existing: {collidingIds.slice(0, 4).join(', ')}
                    {collidingIds.length > 4 ? ` (+${collidingIds.length - 4})` : ''}
                  </div>
                )}
              </div>
            )}

            {batchPreviewIds.length === 1 && collidingIds.length > 0 && (
              <div className="text-[11px] text-red-600 dark:text-red-400 font-medium">
                Unit_ID {collidingIds[0]} sudah terdaftar. Gunakan ID lain.
              </div>
            )}

            {newToolCode && toolTypeMap[newToolCode] && (
              <div className="rounded-md bg-slate-100 dark:bg-[#0B1220] px-3 py-2 text-xs font-mono text-slate-600 dark:text-slate-300">
                Spek Master: {toolTypeMap[newToolCode].specification} ·{' '}
                {toolTypeMap[newToolCode].material} · Max Regrind {toolTypeMap[newToolCode].maxRegrind}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-slate-500 mb-1">Ident Nr / Serial (opsional)</label>
                <input
                  type="text"
                  disabled={batchPreviewIds.length > 1}
                  value={batchPreviewIds.length > 1 ? '' : newIdentNr}
                  onChange={(e) => setNewIdentNr(e.target.value)}
                  placeholder={
                    batchPreviewIds.length > 1
                      ? 'Dikosongkan otomatis untuk batch (>1 unit)'
                      : 'Opsional, khusus unit tunggal'
                  }
                  className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs disabled:opacity-60"
                />
                {batchPreviewIds.length > 1 && (
                  <p className="mt-1 text-[10px] text-slate-500">
                    Registrasi batch tidak menyalin satu Ident Nr ke banyak unit (isi per unit via Edit Info).
                  </p>
                )}
              </div>
              <div>
                <label className="block text-xs text-slate-500 mb-1">Tanggal Terima *</label>
                <input
                  required
                  type="date"
                  value={newPurchaseDate}
                  onChange={(e) => setNewPurchaseDate(e.target.value)}
                  className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs"
                />
              </div>
            </div>

            {/* Spec Verification Gate (Decision A) */}
            <div className="rounded-md border border-slate-200 dark:border-[#1E2D45] p-3 space-y-2">
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100">
                Pemeriksaan Kesesuaian Spesifikasi Fisik
              </div>
              <div className="flex gap-3 text-xs">
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={specMatches}
                    onChange={() => setSpecMatches(true)}
                    className="accent-emerald-500"
                  />
                  Sesuai Master → <strong>SIAP PAKAI</strong>
                </label>
                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="radio"
                    checked={!specMatches}
                    onChange={() => setSpecMatches(false)}
                    className="accent-orange-500"
                  />
                  Tidak Sesuai (Mismatch) → <strong>PERLU CEK</strong>
                </label>
              </div>
              {!specMatches && (
                <input
                  type="text"
                  required
                  value={mismatchDetail}
                  onChange={(e) => setMismatchDetail(e.target.value)}
                  placeholder="Contoh: Pesan TCT Z72, datang Diamond / bore beda..."
                  className="w-full rounded-md border border-orange-500/50 bg-slate-50 dark:bg-[#0B1220] px-3 py-1.5 text-xs"
                />
              )}
            </div>

            <div>
              <label className="block text-xs text-slate-500 mb-1">Catatan / No. PO (opsional)</label>
              <input
                type="text"
                value={newRemark}
                onChange={(e) => setNewRemark(e.target.value)}
                className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs"
              />
            </div>

            <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={autoPrintQr}
                onChange={(e) => setAutoPrintQr(e.target.checked)}
                className="accent-blue-600"
              />
              Langsung buka cetak stiker QR setelah registrasi berhasil
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={savingNew}
                onClick={() => setRegisterOpen(false)}
                className="rounded-md border border-slate-300 dark:border-[#1E2D45] px-4 py-2 text-xs font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingNew || collidingIds.length > 0}
                className="rounded-xl exec-btn-primary px-4 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
              >
                {savingNew
                  ? `Menyimpan (${batchPreviewIds.length})...`
                  : autoPrintQr
                  ? `Simpan${batchPreviewIds.length > 1 ? ` ${batchPreviewIds.length} Unit` : ''} & Cetak QR`
                  : `Simpan${batchPreviewIds.length > 1 ? ` ${batchPreviewIds.length} Unit` : ''}`}
              </button>
            </div>
          </form>
        </div>
      )}

      {qrItems && <QrLabelModal items={qrItems} onClose={() => setQrItems(null)} />}
    </div>
  );
};
