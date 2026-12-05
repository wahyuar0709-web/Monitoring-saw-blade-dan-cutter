import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2, X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useEscapeKey } from '../hooks/useEscapeKey';
import {
  addToolMachine,
  removeToolMachine,
  upsertMachine,
  upsertToolType,
  upsertVendor,
} from '../services/firestoreService';
import {
  canEditMaster,
  type Machine,
  type ToolType,
  type Vendor,
} from '../types/domain';

type Tab = 'tools' | 'machines' | 'relations' | 'vendors';

export const MasterDataPage: React.FC = () => {
  const {
    profile,
    toolTypes,
    toolTypeMap,
    machines,
    machineMap,
    toolMachines,
    vendors,
    refreshAll,
    notify,
  } = useApp();

  const [tab, setTab] = useState<Tab>('tools');
  const [search, setSearch] = useState('');
  const editable = canEditMaster(profile?.role);

  // Modals
  const [editTool, setEditTool] = useState<ToolType | null>(null);
  const [editMachine, setEditMachine] = useState<Machine | null>(null);
  const [editVendor, setEditVendor] = useState<Vendor | null>(null);
  const [relTool, setRelTool] = useState('');
  const [relMachine, setRelMachine] = useState('');
  const [relNotes, setRelNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEscapeKey((Boolean(editTool) || Boolean(editMachine) || Boolean(editVendor)) && !saving, () => {
    setEditTool(null);
    setEditMachine(null);
    setEditVendor(null);
  });

  const q = search.trim().toLowerCase();

  const filteredTools = useMemo(
    () =>
      toolTypes.filter(
        (t) =>
          !q ||
          t.toolCode.toLowerCase().includes(q) ||
          t.toolName.toLowerCase().includes(q) ||
          t.specification.toLowerCase().includes(q) ||
          t.brand.toLowerCase().includes(q)
      ),
    [toolTypes, q]
  );

  const filteredMachines = useMemo(
    () =>
      machines.filter(
        (m) =>
          !q ||
          m.machineId.toLowerCase().includes(q) ||
          m.machineName.toLowerCase().includes(q) ||
          m.areaLine.toLowerCase().includes(q)
      ),
    [machines, q]
  );

  const filteredRels = useMemo(
    () =>
      toolMachines.filter((r) => {
        if (!q) return true;
        const sp = toolTypeMap[r.toolCode]?.specification || '';
        const mn = machineMap[r.machineId]?.machineName || '';
        return (
          r.toolCode.toLowerCase().includes(q) ||
          r.machineId.toLowerCase().includes(q) ||
          sp.toLowerCase().includes(q) ||
          mn.toLowerCase().includes(q)
        );
      }),
    [toolMachines, toolTypeMap, machineMap, q]
  );

  const saveTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTool) return;
    setSaving(true);
    try {
      await upsertToolType(editTool, profile?.displayName);
      notify(`Master Tool ${editTool.toolCode} disimpan.`, 'success');
      setEditTool(null);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveMachine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editMachine) return;
    setSaving(true);
    try {
      await upsertMachine(editMachine, profile?.displayName);
      notify(`Master Mesin ${editMachine.machineId} disimpan.`, 'success');
      setEditMachine(null);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const saveVendor = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editVendor) return;
    setSaving(true);
    try {
      await upsertVendor(editVendor, profile?.displayName);
      notify(`Master Vendor ${editVendor.vendorId} disimpan.`, 'success');
      setEditVendor(null);
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!relTool || !relMachine) return;
    setSaving(true);
    try {
      await addToolMachine(relTool, relMachine, relNotes);
      notify(`Relasi ${relTool} ↔ ${relMachine} ditambahkan.`, 'success');
      setRelNotes('');
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menambah relasi.', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Master Data
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {toolTypes.length} tipe alat · {machines.length} mesin · {toolMachines.length} relasi · {vendors.length} vendor
          </p>
        </div>

        <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E2D45] bg-slate-100 dark:bg-[#111B2E] p-0.5 overflow-x-auto">
          {(
            [
              { id: 'tools', label: `Tools (${toolTypes.length})` },
              { id: 'machines', label: `Mesin (${machines.length})` },
              { id: 'relations', label: `Tool–Mesin (${toolMachines.length})` },
              { id: 'vendors', label: `Vendor (${vendors.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setTab(t.id);
                setSearch('');
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-white dark:bg-[#1E2D45] text-blue-600 dark:text-cyan-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Search + Add bar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama, spesifikasi..."
            className="w-full rounded-md border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] pl-9 pr-3 py-2 text-xs"
          />
        </div>
        {editable && tab === 'tools' && (
          <button
            type="button"
            onClick={() =>
              setEditTool({
                toolCode: '',
                toolName: '',
                brand: '',
                toolType: 'Saw Blade',
                material: 'TCT',
                specification: '',
                uom: 'Pcs',
                weightKg: 0,
                defaultVendorId: vendors.find((v) => v.active)?.vendorId || 'V01',
                defaultRack: '',
                maxRegrind: 4,
                unitPrice: 0,
                regrindCost: 0,
                active: true,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Tool
          </button>
        )}
        {editable && tab === 'machines' && (
          <button
            type="button"
            onClick={() =>
              setEditMachine({
                machineId: '',
                machineName: '',
                areaLine: '',
                active: true,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Mesin
          </button>
        )}
        {editable && tab === 'vendors' && (
          <button
            type="button"
            onClick={() =>
              setEditVendor({
                vendorId: `V0${vendors.length + 1}`,
                vendorName: '',
                active: true,
                slaProcessDays: 30,
                contact: '',
                notes: '',
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" />
            Tambah Vendor
          </button>
        )}
      </div>

      {/* Tab: Master Tools */}
      {tab === 'tools' && (
        <div className="exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500">
              <tr>
                <th className="px-3 py-2.5 font-medium">Kode Alat</th>
                <th className="px-3 py-2.5 font-medium">Nama / Brand</th>
                <th className="px-3 py-2.5 font-medium">Kategori / Bahan</th>
                <th className="px-3 py-2.5 font-medium">Spesifikasi</th>
                <th className="px-3 py-2.5 font-medium">Rak</th>
                <th className="px-3 py-2.5 font-medium">Vendor</th>
                <th className="px-3 py-2.5 font-medium text-right">Max Asah</th>
                {editable && <th className="px-3 py-2.5 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {filteredTools.map((t) => (
                <tr key={t.toolCode} className="h-10 hover:bg-slate-50 dark:hover:bg-[#16233A]">
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {t.toolCode}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {t.toolName} <span className="text-slate-400">· {t.brand || '—'}</span>
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap text-slate-600 dark:text-slate-300">
                    {t.toolType} · {t.material}
                  </td>
                  <td className="px-3 py-2 font-mono text-xs font-medium text-slate-800 dark:text-slate-100">
                    {t.specification || '—'}
                  </td>
                  <td className="px-3 py-2 font-mono">{t.defaultRack || '—'}</td>
                  <td className="px-3 py-2 font-mono">{t.defaultVendorId || '—'}</td>
                  <td className="px-3 py-2 font-mono text-right tabular-nums">{t.maxRegrind}</td>
                  {editable && (
                    <td className="px-3 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setEditTool({ ...t })}
                        className="text-blue-600 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: Machines */}
      {tab === 'machines' && (
        <div className="exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Machine_ID</th>
                <th className="px-4 py-2.5 font-medium">Nama Mesin</th>
                <th className="px-4 py-2.5 font-medium">Area / Line</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                {editable && <th className="px-4 py-2.5 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {filteredMachines.map((m) => (
                <tr key={m.machineId} className="h-10 hover:bg-slate-50 dark:hover:bg-[#16233A]">
                  <td className="px-4 py-2 font-mono font-semibold">{m.machineId}</td>
                  <td className="px-4 py-2">{m.machineName}</td>
                  <td className="px-4 py-2 font-mono text-slate-500 dark:text-slate-400">
                    {m.areaLine}
                  </td>
                  <td className={`px-4 py-2 font-mono ${m.active ? 'text-emerald-500' : 'text-slate-400'}`}>
                    {m.active ? 'AKTIF' : 'NONAKTIF'}
                  </td>
                  {editable && (
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => setEditMachine({ ...m })}
                        className="text-blue-600 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: Tool-Machine relations */}
      {tab === 'relations' && (
        <div className="space-y-3">
          {editable && (
            <form
              onSubmit={handleAddRel}
              className="exec-card bg-white dark:bg-[#111B2E] p-3.5 flex flex-col sm:flex-row gap-2"
            >
              <select
                required
                value={relTool}
                onChange={(e) => setRelTool(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-1.5 font-mono text-xs flex-1"
              >
                <option value="">— Pilih Ukuran / Kode Alat —</option>
                {toolTypes.map((t) => (
                  <option key={t.toolCode} value={t.toolCode}>
                    {t.specification ? `${t.specification} — ` : ''}{t.toolCode} ({t.toolName})
                  </option>
                ))}
              </select>
              <select
                required
                value={relMachine}
                onChange={(e) => setRelMachine(e.target.value)}
                className="rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-1.5 font-mono text-xs flex-1"
              >
                <option value="">— Pilih Mesin —</option>
                {machines.map((m) => (
                  <option key={m.machineId} value={m.machineId}>
                    {m.machineId} · {m.machineName}
                  </option>
                ))}
              </select>
              <input
                type="text"
                value={relNotes}
                onChange={(e) => setRelNotes(e.target.value)}
                placeholder="Catatan (opsional)"
                className="rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-1.5 text-xs sm:w-44"
              />
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl exec-btn-primary px-4 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                + Petakan
              </button>
            </form>
          )}
          <div className="exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Kode Alat / Spesifikasi</th>
                  <th className="px-4 py-2.5 font-medium">Mesin</th>
                  <th className="px-4 py-2.5 font-medium">Catatan</th>
                  {editable && <th className="px-4 py-2.5 font-medium text-right">Hapus</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {filteredRels.map((r) => {
                  const sp = toolTypeMap[r.toolCode]?.specification;
                  const mn = machineMap[r.machineId]?.machineName;
                  return (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-[#16233A]">
                    <td className="px-4 py-2">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {sp || r.toolCode}
                      </div>
                      <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                        {r.toolCode}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <span className="font-mono font-medium">{r.machineId}</span>
                      {mn && <span className="text-slate-500 dark:text-slate-400"> · {mn}</span>}
                    </td>
                    <td className="px-4 py-2 text-slate-500">{r.notes || '—'}</td>
                    {editable && (
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await removeToolMachine(r.id);
                            notify('Relasi dihapus.', 'info');
                            await refreshAll();
                          }}
                          className="text-slate-400 hover:text-red-500 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5 inline" />
                        </button>
                      </td>
                    )}
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Vendors */}
      {tab === 'vendors' && (
        <div className="exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Vendor_ID</th>
                <th className="px-4 py-2.5 font-medium">Nama Vendor</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 font-medium text-right">SLA (Hari)</th>
                <th className="px-4 py-2.5 font-medium">Catatan</th>
                {editable && <th className="px-4 py-2.5 font-medium text-right">Aksi</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {vendors.map((v) => (
                <tr key={v.vendorId} className="hover:bg-slate-50 dark:hover:bg-[#16233A]">
                  <td className="px-4 py-3 font-mono font-semibold">{v.vendorId}</td>
                  <td className="px-4 py-3 font-medium">{v.vendorName}</td>
                  <td className={`px-4 py-3 font-mono ${v.active ? 'text-emerald-500' : 'text-slate-400'}`}>
                    {v.active ? 'AKTIF' : 'HISTORIS'}
                  </td>
                  <td className="px-4 py-3 font-mono text-right tabular-nums">{v.slaProcessDays} hr</td>
                  <td className="px-4 py-3 text-slate-500 dark:text-slate-400 max-w-md">{v.notes || '—'}</td>
                  {editable && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => setEditVendor({ ...v })}
                        className="text-blue-600 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                      >
                        Edit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Modals */}
      {editTool && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={saveTool}
            className="w-full max-w-lg exec-card bg-white dark:bg-[#111B2E] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Master Tool</h3>
              <button type="button" onClick={() => setEditTool(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Kode Alat *</label>
                <input
                  required
                  value={editTool.toolCode}
                  onChange={(e) => setEditTool({ ...editTool, toolCode: e.target.value.toUpperCase() })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Kategori *</label>
                <select
                  value={editTool.toolType}
                  onChange={(e) => setEditTool({ ...editTool, toolType: e.target.value as 'Saw Blade' | 'Cutter' })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                >
                  <option value="Saw Blade">Saw Blade</option>
                  <option value="Cutter">Cutter</option>
                </select>
              </div>
              <div className="col-span-2">
                <label className="block text-slate-500 mb-1">Nama Alat *</label>
                <input
                  required
                  value={editTool.toolName}
                  onChange={(e) => setEditTool({ ...editTool, toolName: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Brand</label>
                <input
                  value={editTool.brand}
                  onChange={(e) => setEditTool({ ...editTool, brand: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Material</label>
                <input
                  value={editTool.material}
                  onChange={(e) => setEditTool({ ...editTool, material: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
                />
              </div>
              <div className="col-span-2">
                <label className="block text-slate-500 mb-1">Spesifikasi *</label>
                <input
                  required
                  value={editTool.specification}
                  onChange={(e) => setEditTool({ ...editTool, specification: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Default Rak</label>
                <input
                  value={editTool.defaultRack}
                  onChange={(e) => setEditTool({ ...editTool, defaultRack: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Max Regrind *</label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  value={editTool.maxRegrind}
                  onChange={(e) => setEditTool({ ...editTool, maxRegrind: Number(e.target.value) })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Default Vendor</label>
                <select
                  value={editTool.defaultVendorId}
                  onChange={(e) => setEditTool({ ...editTool, defaultVendorId: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                >
                  {vendors.map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.vendorId} — {v.vendorName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editTool.active}
                    onChange={(e) => setEditTool({ ...editTool, active: e.target.checked })}
                    className="accent-blue-600"
                  />
                  Aktif
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" onClick={() => setEditTool(null)} className="rounded border border-slate-300 dark:border-[#1E2D45] px-4 py-1.5 cursor-pointer">
                Batal
              </button>
              <button type="submit" disabled={saving} className="rounded-xl exec-btn-primary px-4 py-1.5 font-semibold cursor-pointer">
                {saving ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}

      {editMachine && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={saveMachine}
            className="w-full max-w-md exec-card bg-white dark:bg-[#111B2E] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Master Mesin</h3>
              <button type="button" onClick={() => setEditMachine(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Machine_ID *</label>
              <input
                required
                value={editMachine.machineId}
                onChange={(e) => setEditMachine({ ...editMachine, machineId: e.target.value.toUpperCase() })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Nama Mesin *</label>
              <input
                required
                value={editMachine.machineName}
                onChange={(e) => setEditMachine({ ...editMachine, machineName: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Area / Line</label>
              <input
                value={editMachine.areaLine}
                onChange={(e) => setEditMachine({ ...editMachine, areaLine: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editMachine.active}
                onChange={(e) => setEditMachine({ ...editMachine, active: e.target.checked })}
                className="accent-blue-600"
              />
              Aktif
            </label>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" onClick={() => setEditMachine(null)} className="rounded border border-slate-300 dark:border-[#1E2D45] px-4 py-1.5 cursor-pointer">
                Batal
              </button>
              <button type="submit" disabled={saving} className="rounded-xl exec-btn-primary px-4 py-1.5 font-semibold cursor-pointer">
                Simpan
              </button>
            </div>
          </form>
        </div>
      )}

      {editVendor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <form
            onSubmit={saveVendor}
            className="w-full max-w-md exec-card bg-white dark:bg-[#111B2E] p-6 space-y-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-semibold">Master Vendor</h3>
              <button type="button" onClick={() => setEditVendor(null)} className="cursor-pointer">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Vendor_ID *</label>
                <input
                  required
                  value={editVendor.vendorId}
                  onChange={(e) => setEditVendor({ ...editVendor, vendorId: e.target.value.toUpperCase() })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">SLA Proses (hari) *</label>
                <input
                  required
                  type="number"
                  min={1}
                  max={365}
                  value={editVendor.slaProcessDays}
                  onChange={(e) => setEditVendor({ ...editVendor, slaProcessDays: Number(e.target.value) })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Nama Vendor *</label>
              <input
                required
                value={editVendor.vendorName}
                onChange={(e) => setEditVendor({ ...editVendor, vendorName: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Kontak</label>
              <input
                value={editVendor.contact}
                onChange={(e) => setEditVendor({ ...editVendor, contact: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <div>
              <label className="block text-slate-500 mb-1">Catatan</label>
              <textarea
                rows={2}
                value={editVendor.notes}
                onChange={(e) => setEditVendor({ ...editVendor, notes: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5"
              />
            </div>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={editVendor.active}
                onChange={(e) => setEditVendor({ ...editVendor, active: e.target.checked })}
                className="accent-blue-600"
              />
              Aktif (dapat dipilih saat kirim asah)
            </label>
            <div className="flex justify-end gap-2 pt-3">
              <button type="button" onClick={() => setEditVendor(null)} className="rounded border border-slate-300 dark:border-[#1E2D45] px-4 py-1.5 cursor-pointer">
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
