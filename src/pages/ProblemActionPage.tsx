import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Plus, Search } from 'lucide-react';
import { Modal } from '../components/Modal';
import { ToolSpecInline, ToolSpecSummaryBox } from '../components/ToolSpecDetails';
import { useApp } from '../context/AppContext';
import { formatUserError } from '../lib/errors';
import { exportRowsToXlsx } from '../lib/excel';
import { matchesToolSearch } from '../lib/toolDetails';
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
  const { loadingData, profile, problemActions, toolUnits, toolTypeMap, refreshProblems, notify } = useApp();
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

  useEffect(() => {
    setPage(1);
  }, [statusFilter, categoryFilter, search]);

  const unitSuggestions = useMemo(() => {
    const q = unitId.trim().toLowerCase();
    if (!q) return [];
    const exact = toolUnits.some((u) => u.unitId.toLowerCase() === q);
    if (exact) return [];
    return toolUnits
      .filter((u) => matchesToolSearch(unitId, toolTypeMap[u.toolCode], u))
      .slice(0, 6);
  }, [unitId, toolUnits, toolTypeMap]);

  const selectedNewUnit = useMemo(() => {
    const q = unitId.trim().toUpperCase();
    if (!q) return undefined;
    return toolUnits.find((u) => u.unitId.toUpperCase() === q);
  }, [unitId, toolUnits]);

  const rows = useMemo(() => {
    return problemActions.filter((p) => {
      if (statusFilter === 'ACTIVE' && p.status === 'CLOSED') return false;
      if (statusFilter === 'CLOSED' && p.status !== 'CLOSED') return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      if (!search.trim()) return true;
      const matched = p.unitId ? toolUnits.find((u) => u.unitId === p.unitId) : undefined;
      return matchesToolSearch(search, matched ? toolTypeMap[matched.toolCode] : undefined, matched, [
        p.issueId,
        p.unitId,
        p.orderId,
        p.description,
        p.pic,
      ]);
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
      await refreshProblems();
    } catch (err) {
      notify(formatUserError(err, 'Gagal menyimpan.'), 'error');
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
      await refreshProblems();
    } catch (err) {
      notify(formatUserError(err, 'Gagal memperbarui.'), 'error');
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
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Pelacakan kasus karat, mismatch spesifikasi, discrepancy vendor, aging, dan investigasi unit hilang.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={rows.length === 0}
            onClick={async () => {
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
              try {
                await exportRowsToXlsx(data, 'Problem & Action', `Problem_Action_${todayISO()}.xlsx`);
              } catch (err) {
                notify(formatUserError(err, 'Gagal mengekspor Excel.'), 'error');
              }
            }}
            className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            XLSX
          </button>
          {operable && (
            <button
              type="button"
              onClick={() => {
                setPic(profile?.displayName || '');
                setOpenNew(true);
              }}
              className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              Catat Masalah
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-col md:flex-row gap-2.5 md:items-center">
        <div
          role="tablist"
          aria-label="Filter status masalah"
          className="inline-flex rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-slate-100 dark:bg-[#111B2E] p-1 shadow-2xs shrink-0 self-start"
        >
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
              role="tab"
              aria-selected={statusFilter === s.id}
              onClick={() => setStatusFilter(s.id)}
              className={`exec-touch px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                statusFilter === s.id
                  ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            aria-label="Cari Issue_ID, Unit_ID, Ukuran/Spesifikasi, Order_ID, atau PIC"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari Issue_ID, Unit_ID, Ukuran/Spesifikasi, Order_ID, PIC..."
            className="w-full rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
          />
        </div>

        <select
          aria-label="Filter kategori masalah"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | IssueCategory)}
          className="exec-touch rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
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
        <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-10 text-center text-xs text-slate-600 dark:text-slate-400">
          Memuat catatan Problem & Action...
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-[#1E2D45] p-10 text-center text-xs text-slate-600 dark:text-slate-400">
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
                  <span className="text-orange-700 dark:text-orange-400 font-semibold">{p.category}</span>
                  {p.unitId && (
                    <>
                      <span className="text-slate-400">·</span>
                      <button
                        type="button"
                        onClick={() => onNavigate('scan', p.unitId)}
                        className="text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer py-0.5"
                      >
                        {p.unitId}
                      </button>
                    </>
                  )}
                  {p.orderId && (
                    <>
                      <span className="text-slate-400">·</span>
                      <span>{p.orderId}</span>
                    </>
                  )}
                </div>
                {p.unitId && (() => {
                  const matched = toolUnits.find((u) => u.unitId === p.unitId);
                  if (!matched) return null;
                  return (
                    <ToolSpecInline
                      toolType={toolTypeMap[matched.toolCode]}
                      fallbackCode={matched.toolCode}
                    />
                  );
                })()}
                <p className="text-slate-700 dark:text-slate-200">{p.description}</p>
                <div className="text-xs text-slate-600 dark:text-slate-400">
                  PIC: <strong>{p.pic}</strong> · Due: <span className="font-mono">{p.dueDate || '—'}</span>
                  {p.actionPlan ? ` · Rencana: ${p.actionPlan}` : ''}
                </div>
                {p.resolution && (
                  <div className="text-xs text-emerald-700 dark:text-emerald-400">
                    Penyelesaian: {p.resolution}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <span
                  className={`font-mono font-semibold ${
                    p.status === 'CLOSED'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : p.status === 'IN_PROGRESS'
                      ? 'text-sky-700 dark:text-sky-400'
                      : 'text-orange-700 dark:text-orange-400'
                  }`}
                >
                  {p.status}
                </span>
                {operable && (
                  <button
                    type="button"
                    onClick={() => setEditItem({ ...p })}
                    className="exec-touch exec-btn-secondary rounded-xl px-3 py-1.5 font-medium cursor-pointer"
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
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
            <span className="font-mono">
              Halaman {currentPage} / {totalPages} · {rows.length} catatan
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1}
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                className="exec-touch exec-btn-secondary inline-flex items-center justify-center rounded-xl p-1.5 disabled:opacity-40 cursor-pointer"
                aria-label="Halaman sebelumnya"
              >
                <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages}
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                className="exec-touch exec-btn-secondary inline-flex items-center justify-center rounded-xl p-1.5 disabled:opacity-40 cursor-pointer"
                aria-label="Halaman berikutnya"
              >
                <ChevronRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })()}

      <Modal
        open={openNew}
        onClose={() => setOpenNew(false)}
        closeDisabled={saving}
        title="Catat Problem & Action"
        size="lg"
      >
        <form onSubmit={handleCreate} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="pa-new-category" className="block text-slate-600 dark:text-slate-400 mb-1">
                Kategori *
              </label>
              <select
                id="pa-new-category"
                value={category}
                onChange={(e) => setCategory(e.target.value as IssueCategory)}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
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
              <label htmlFor="pa-new-unit" className="block text-slate-600 dark:text-slate-400 mb-1">
                Unit_ID / Cari Brand, Material, Ukuran (opsional)
              </label>
              <input
                id="pa-new-unit"
                value={unitId}
                onChange={(e) => setUnitId(e.target.value.toUpperCase())}
                placeholder="Ketik Unit_ID, brand, tipe, material, atau spesifikasi..."
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
              />
              {unitSuggestions.length > 0 && (
                <div className="absolute z-20 left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] shadow-lg divide-y divide-slate-100 dark:divide-[#1E2D45]">
                  {unitSuggestions.map((u) => (
                    <button
                      key={u.unitId}
                      type="button"
                      onClick={() => setUnitId(u.unitId)}
                      className="w-full px-2.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer"
                    >
                      <div className="font-mono font-semibold text-xs text-slate-900 dark:text-slate-100">{u.unitId}</div>
                      <ToolSpecInline toolType={toolTypeMap[u.toolCode]} fallbackCode={u.toolCode} className="mt-0.5" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            {selectedNewUnit && (
              <div className="sm:col-span-2">
                <ToolSpecSummaryBox
                  toolType={toolTypeMap[selectedNewUnit.toolCode]}
                  toolCode={selectedNewUnit.toolCode}
                  extraNote={`Unit: ${selectedNewUnit.unitId} · Status ${selectedNewUnit.currentStatus}`}
                />
              </div>
            )}
            <div>
              <label htmlFor="pa-new-pic" className="block text-slate-600 dark:text-slate-400 mb-1">
                PIC *
              </label>
              <input
                id="pa-new-pic"
                required
                value={pic}
                onChange={(e) => setPic(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="pa-new-due" className="block text-slate-600 dark:text-slate-400 mb-1">
                Due Date
              </label>
              <input
                id="pa-new-due"
                type="date"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>
          <div>
            <label htmlFor="pa-new-desc" className="block text-slate-600 dark:text-slate-400 mb-1">
              Deskripsi Masalah *
            </label>
            <textarea
              id="pa-new-desc"
              required
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div>
            <label htmlFor="pa-new-plan" className="block text-slate-600 dark:text-slate-400 mb-1">
              Rencana Tindakan
            </label>
            <textarea
              id="pa-new-plan"
              rows={2}
              value={actionPlan}
              onChange={(e) => setActionPlan(e.target.value)}
              className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              disabled={saving}
              onClick={() => setOpenNew(false)}
              className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 font-medium cursor-pointer"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="exec-touch rounded-xl exec-btn-primary px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
            >
              {saving ? 'Menyimpan...' : 'Simpan'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(editItem)}
        onClose={() => setEditItem(null)}
        closeDisabled={saving}
        title={editItem ? `Update ${editItem.issueId}` : ''}
        size="lg"
      >
        {editItem && (
          <form onSubmit={handleUpdate} className="space-y-3 text-xs">
            {editItem.unitId && (() => {
              const matched = toolUnits.find((u) => u.unitId === editItem.unitId);
              if (!matched) return null;
              return (
                <ToolSpecSummaryBox
                  toolType={toolTypeMap[matched.toolCode]}
                  toolCode={matched.toolCode}
                  extraNote={`Unit: ${matched.unitId} · Kategori: ${editItem.category}`}
                />
              );
            })()}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="pa-edit-status" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Status
                </label>
                <select
                  id="pa-edit-status"
                  value={editItem.status}
                  onChange={(e) => setEditItem({ ...editItem, status: e.target.value as IssueStatus })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                >
                  <option value="OPEN">OPEN</option>
                  <option value="IN_PROGRESS">IN_PROGRESS</option>
                  <option value="CLOSED">CLOSED</option>
                </select>
              </div>
              <div>
                <label htmlFor="pa-edit-due" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Due Date
                </label>
                <input
                  id="pa-edit-due"
                  type="date"
                  value={editItem.dueDate}
                  onChange={(e) => setEditItem({ ...editItem, dueDate: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div>
              <label htmlFor="pa-edit-root" className="block text-slate-600 dark:text-slate-400 mb-1">
                Akar Penyebab
              </label>
              <input
                id="pa-edit-root"
                value={editItem.rootCause}
                onChange={(e) => setEditItem({ ...editItem, rootCause: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="pa-edit-plan" className="block text-slate-600 dark:text-slate-400 mb-1">
                Rencana Tindakan
              </label>
              <textarea
                id="pa-edit-plan"
                rows={2}
                value={editItem.actionPlan}
                onChange={(e) => setEditItem({ ...editItem, actionPlan: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="pa-edit-res" className="block text-slate-600 dark:text-slate-400 mb-1">
                Hasil Penyelesaian / No. BA
              </label>
              <textarea
                id="pa-edit-res"
                rows={2}
                value={editItem.resolution}
                onChange={(e) => setEditItem({ ...editItem, resolution: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditItem(null)}
                className="exec-touch exec-btn-secondary rounded-xl px-4 py-1.5 font-medium cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={saving}
                className="exec-touch rounded-xl exec-btn-primary px-4 py-1.5 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
};
