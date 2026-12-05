import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, Search, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useApp } from '../context/AppContext';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { sanitizeExcelRows } from '../lib/security';
import { createProblemAction, updateProblemAction } from '../services/firestoreService';
import {
  canOperate,
  todayISO,
  type IssueCategory,
  type IssueStatus,
  type ProblemAction,
} from '../types/domain';

interface Props {
  onNavigate: (page: string, unitId?: string) => void;
}

const PAGE_SIZE = 20;

export const ProblemActionPage: React.FC<Props> = ({ onNavigate }) => {
  const { loadingData, profile, problemActions, toolUnits, toolTypeMap, refreshAll, notify } = useApp();
  const operable = canOperate(profile?.role);

  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ACTIVE' | 'CLOSED'>('ACTIVE');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | IssueCategory>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [openNew, setOpenNew] = useState(false);
  const [unitId, setUnitId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [category, setCategory] = useState<IssueCategory>('HILANG');
  const [description, setDescription] = useState('');
  const [rootCause, setRootCause] = useState('');
  const [pic, setPic] = useState(profile?.displayName || '');
  const [dueDate, setDueDate] = useState(todayISO());
  const [actionPlan, setActionPlan] = useState('');
  const [saving, setSaving] = useState(false);

  const [editItem, setEditItem] = useState<ProblemAction | null>(null);

  useEscapeKey((openNew || Boolean(editItem)) && !saving, () => {
    setOpenNew(false);
    setEditItem(null);
  });

  useEffect(() => {
    setPage(1);
  }, [statusFilter, categoryFilter, search]);

  const unitSuggestions = useMemo(() => {
    const q = unitId.trim().toLowerCase();
    if (!q) return [];
    const exact = toolUnits.some((u) => u.unitId.toLowerCase() === q);
    if (exact) return [];
    return toolUnits
      .filter((u) => {
        const sp = toolTypeMap[u.toolCode]?.specification || '';
        return (
          u.unitId.toLowerCase().includes(q) ||
          u.toolCode.toLowerCase().includes(q) ||
          sp.toLowerCase().includes(q)
        );
      })
      .slice(0, 6);
  }, [unitId, toolUnits, toolTypeMap]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return problemActions.filter((p) => {
      if (statusFilter === 'ACTIVE' && p.status === 'CLOSED') return false;
      if (statusFilter === 'CLOSED' && p.status !== 'CLOSED') return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (!q) return true;
      const matched = p.unitId ? toolUnits.find((u) => u.unitId === p.unitId) : undefined;
      const sp = matched ? toolTypeMap[matched.toolCode]?.specification || '' : '';
      return (
        p.issueId.toLowerCase().includes(q) ||
        (p.unitId && p.unitId.toLowerCase().includes(q)) ||
        (p.orderId && p.orderId.toLowerCase().includes(q)) ||
        p.description.toLowerCase().includes(q) ||
        p.pic.toLowerCase().includes(q) ||
        sp.toLowerCase().includes(q)
      );
    });
  }, [problemActions, statusFilter, categoryFilter, search, toolUnits, toolTypeMap]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const id = await createProblemAction({
        unitId: unitId.trim(),
        orderId: orderId.trim(),
        category,
        description,
        rootCause,
        pic: pic.trim() || profile?.displayName || 'Warehouse',
        dueDate,
        actionPlan,
      });
      notify(`Issue ${id} dicatat.`, 'success');
      setOpenNew(false);
      setUnitId('');
      setOrderId('');
      setDescription('');
      setRootCause('');
      setActionPlan('');
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editItem) return;
    setSaving(true);
    try {
      await updateProblemAction(editItem.issueId, {
        status: editItem.status,
        rootCause: editItem.rootCause,
        actionPlan: editItem.actionPlan,
        resolution: editItem.resolution,
        pic: editItem.pic,
        dueDate: editItem.dueDate,
      });
      notify(`Issue ${editItem.issueId} diperbarui.`, 'success');
      setEditItem(null);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memperbarui.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Problem & Action ({rows.length})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Pelacakan kasus karat, mismatch spesifikasi, discrepancy vendor, aging, dan investigasi unit hilang.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={() => {
              const data = rows.map((p) => {
                const matched = p.unitId ? toolUnits.find((u) => u.unitId === p.unitId) : undefined;
                return {
                  Issue_ID: p.issueId,
                  Kategori: p.category,
                  Status: p.status,
                  Unit_ID: p.unitId || '',
                  Kode_Alat: matched?.toolCode || '',
                  Spesifikasi: matched ? toolTypeMap[matched.toolCode]?.specification || '' : '',
                  Order_ID: p.orderId || '',
                  Deskripsi: p.description,
                  Akar_Masalah: p.rootCause || '',
                  Rencana_Tindakan: p.actionPlan || '',
                  Resolusi: p.resolution || '',
                  PIC: p.pic,
                  Target_Selesai: p.dueDate || '',
                };
              });
              const ws = XLSX.utils.json_to_sheet(sanitizeExcelRows(data));
              const wb = XLSX.utils.book_new();
              XLSX.utils.book_append_sheet(wb, ws, 'Problem & Action');
              XLSX.writeFile(wb, `Problem_Action_${todayISO()}.xlsx`);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            XLSX
          </button>
          {operable && (
            <button
              type="button"
              onClick={() => {
                setPic(profile?.displayName || '');
                setOpenNew(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" />
              Catat Masalah
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-2.5 md:items-center">
        <div className="inline-flex rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white/80 dark:bg-[#111B2E] p-1 shadow-2xs shrink-0 self-start">
          {(
            [
              { id: 'ACTIVE', label: 'Terbuka / Proses' },
              { id: 'CLOSED', label: 'Selesai' },
              { id: 'ALL', label: 'Semua' },
            ] as const
          ).map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStatusFilter(s.id)}
              className={`px-3 py-1 text-xs font-medium rounded-lg cursor-pointer ${
                statusFilter === s.id
                  ? 'bg-white dark:bg-[#1E2D45] text-blue-600 dark:text-cyan-300 shadow-2xs'
                  : 'text-slate-500'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari Issue_ID, Unit_ID, Ukuran/Spesifikasi, Order_ID, PIC..."
            className="w-full rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] pl-9 pr-3 py-2 text-xs"
          />
        </div>

        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | IssueCategory)}
          className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="HILANG">HILANG</option>
          <option value="KARAT">KARAT</option>
          <option value="MISMATCH_SPEC">MISMATCH_SPEC</option>
          <option value="DISCREPANCY">DISCREPANCY</option>
          <option value="AGING">AGING</option>
          <option value="LAINNYA">LAINNYA</option>
        </select>
      </div>

      {loadingData && problemActions.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-10 text-center text-xs text-slate-400">
          Memuat catatan Problem & Action...
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#1E2D45] p-10 text-center text-xs text-slate-500">
          Tidak ada catatan Problem & Action pada filter ini.
        </div>
      ) : (
        <div className="space-y-2.5">
          {rows
            .slice((Math.min(page, Math.max(1, Math.ceil(rows.length / PAGE_SIZE))) - 1) * PAGE_SIZE, Math.min(page, Math.max(1, Math.ceil(rows.length / PAGE_SIZE))) * PAGE_SIZE)
            .map((p) => (
            <div
              key={p.issueId}
              className="exec-card bg-white dark:bg-[#111B2E] p-4 flex flex-col md:flex-row md:items-start justify-between gap-3 text-xs"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap font-mono">
                  <span className="font-semibold text-slate-900 dark:text-slate-100">{p.issueId}</span>
                  <span className="text-slate-400">·</span>
                  <span className="text-orange-500 font-semibold">{p.category}</span>
                  {p.unitId && (() => {
                    const matched = toolUnits.find((u) => u.unitId === p.unitId);
                    const unitSpec = matched ? toolTypeMap[matched.toolCode]?.specification : '';
                    return (
                      <>
                        <span className="text-slate-400">·</span>
                        <button
                          type="button"
                          onClick={() => onNavigate('scan', p.unitId)}
                          className="text-blue-600 dark:text-cyan-400 hover:underline cursor-pointer"
                        >
                          {p.unitId}
                        </button>
                        {unitSpec && (
                          <span className="text-[11px] text-slate-600 dark:text-slate-300">
                            ({unitSpec})
                          </span>
                        )}
                      </>
                    );
                  })()}
                  {p.orderId && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span>{p.orderId}</span>
                    </>
                  )}
                </div>
                <p className="text-slate-700 dark:text-slate-200">{p.description}</p>
                <div className="text-[11px] text-slate-500 dark:text-slate-400">
                  PIC: <strong>{p.pic}</strong> · Due: <span className="font-mono">{p.dueDate || '—'}</span>
                  {p.actionPlan ? ` · Rencana: ${p.actionPlan}` : ''}
                </div>
                {p.resolution && (
                  <div className="text-[11px] text-emerald-600 dark:text-emerald-400">
                    Penyelesaian: {p.resolution}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`font-mono font-semibold ${
                    p.status === 'CLOSED'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : p.status === 'IN_PROGRESS'
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-orange-600 dark:text-orange-400'
                  }`}
                >
                  {p.status}
                </span>
                {operable && (
                  <button
                    type="button"
                    onClick={() => setEditItem({ ...p })}
                    className="rounded-xl border border-slate-300 dark:border-[#1E2D45] px-3 py-1.5 hover:bg-slate-100 dark:hover:bg-[#16233A] cursor-pointer"
                  >
                    Update
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {rows.length > PAGE_SIZE && (() => {
        const totalPages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
        const currentPage = Math.min(page, totalPages);
        return (
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span className="font-mono">
              Halaman {currentPage} / {totalPages} · {rows.length} catatan
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-1.5 disabled:opacity-40 cursor-pointer"
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-1.5 disabled:opacity-40 cursor-pointer"
                aria-label="Halaman berikutnya"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })()}

      {openNew && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !saving && setOpenNew(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreate}
            className="w-full max-w-lg exec-card bg-white dark:bg-[#111B2E] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Catat Problem & Action</h3>
              <button type="button" onClick={() => setOpenNew(false)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Kategori *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value as IssueCategory)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                >
                  <option value="HILANG">HILANG / TIDAK KEMBALI</option>
                  <option value="KARAT">KARAT</option>
                  <option value="MISMATCH_SPEC">MISMATCH_SPEC</option>
                  <option value="DISCREPANCY">DISCREPANCY VENDOR</option>
                  <option value="AGING">AGING</option>
                  <option value="LAINNYA">LAINNYA</option>
                </select>
              </div>
              <div className="relative">
                <label className="block text-slate-500 mb-1">Unit_ID / Cari Ukuran (opsional)</label>
                <input
                  value={unitId}
                  onChange={(e) => setUnitId(e.target.value.toUpperCase())}
                  placeholder="Ketik ukuran atau Unit_ID..."
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
                {unitSuggestions.length > 0 && (
                  <div className="absolute z-20 left-0 right-0 mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] shadow-lg divide-y divide-slate-100 dark:divide-[#1E2D45]">
                    {unitSuggestions.map((u) => (
                      <button
                        key={u.unitId}
                        type="button"
                        onClick={() => setUnitId(u.unitId)}
                        className="w-full px-2.5 py-1.5 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer"
                      >
                        <div className="font-mono font-semibold text-[11px]">{u.unitId}</div>
                        <div className="font-mono text-[10px] text-slate-500 truncate">
                          {toolTypeMap[u.toolCode]?.specification || u.toolCode}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div>
                <label className="block text-slate-500 mb-1">PIC *</label>
                <input
                  required
                  value={pic}
                  onChange={(e) => setPic(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Due Date</label>
                <input
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Deskripsi Masalah *</label>
              <textarea
                required
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Rencana Tindakan</label>
              <textarea
                rows={2}
                value={actionPlan}
                onChange={(e) => setActionPlan(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setOpenNew(false)} className="rounded border border-slate-300 dark:border-[#1E2D45] px-4 py-1.5 cursor-pointer">
                Batal
              </button>
              <button type="submit" disabled={saving} className="rounded-xl exec-btn-primary px-4 py-1.5 font-semibold cursor-pointer">
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {editItem && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={handleUpdate}
            className="w-full max-w-lg exec-card bg-white dark:bg-[#111B2E] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Update {editItem.issueId}</h3>
              <button type="button" onClick={() => setEditItem(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Status</label>
                <select
                  value={editItem.status}
                  onChange={(e) => setEditItem({ ...editItem, status: e.target.value as IssueStatus })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Due Date</label>
                <input
                  type="date"
                  value={editItem.dueDate}
                  onChange={(e) => setEditItem({ ...editItem, dueDate: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Akar Penyebab</label>
              <input
                value={editItem.rootCause}
                onChange={(e) => setEditItem({ ...editItem, rootCause: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Rencana Tindakan</label>
              <textarea
                rows={2}
                value={editItem.actionPlan}
                onChange={(e) => setEditItem({ ...editItem, actionPlan: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Hasil Penyelesaian / No. BA</label>
              <textarea
                rows={2}
                value={editItem.resolution}
                onChange={(e) => setEditItem({ ...editItem, resolution: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setEditItem(null)} className="rounded border border-slate-300 dark:border-[#1E2D45] px-4 py-1.5 cursor-pointer">
                Batal
              </button>
              <button type="submit" disabled={saving} className="rounded-xl exec-btn-primary px-4 py-1.5 font-semibold cursor-pointer">
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
