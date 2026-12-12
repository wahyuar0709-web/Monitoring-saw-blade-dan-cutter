import React, { useMemo, useState } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { Modal } from '../components/Modal';
import { useApp } from '../context/AppContext';
import { formatUserError } from '../lib/errors';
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
    refreshMaster,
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
      await refreshMaster();
    } catch (err) {
      notify(formatUserError(err, 'Gagal menyimpan.'), 'error');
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
      await refreshMaster();
    } catch (err) {
      notify(formatUserError(err, 'Gagal menyimpan.'), 'error');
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
      await refreshMaster();
    } catch (err) {
      notify(formatUserError(err, 'Gagal menyimpan.'), 'error');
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
      await refreshMaster();
    } catch (err) {
      notify(formatUserError(err, 'Gagal menambah relasi.'), 'error');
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
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {toolTypes.length} tipe alat · {machines.length} mesin · {toolMachines.length} relasi · {vendors.length} vendor
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Kategori master data"
          className="inline-flex max-w-full items-center rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-slate-100 dark:bg-[#111B2E] p-1 overflow-x-auto self-start"
        >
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
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => {
                setTab(t.id);
                setSearch('');
              }}
              className={`exec-touch px-3 py-1.5 text-xs font-medium rounded-lg whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs font-semibold'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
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
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="text"
            aria-label="Cari kode, nama, atau spesifikasi"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari kode, nama, spesifikasi..."
            className="w-full rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-slate-100"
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
            className="exec-touch inline-flex items-center justify-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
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
            className="exec-touch inline-flex items-center justify-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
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
            className="exec-touch inline-flex items-center justify-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah Vendor
          </button>
        )}
      </div>

      {/* Tab: Master Tools */}
      {tab === 'tools' && (
        <>
          <div className="md:hidden space-y-2.5">
            {filteredTools.map((t) => (
              <div key={t.toolCode} className="exec-card bg-white dark:bg-[#111B2E] p-3.5 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{t.toolCode}</div>
                    <div className="text-slate-700 dark:text-slate-200 font-medium">
                      {t.toolName} <span className="text-slate-600 dark:text-slate-400">· {t.brand || '—'}</span>
                    </div>
                  </div>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => setEditTool({ ...t })}
                      className="exec-touch exec-btn-secondary rounded-lg px-3 py-1 font-medium text-blue-700 dark:text-cyan-400 cursor-pointer shrink-0"
                    >
                      Edit
                    </button>
                  )}
                </div>
                <div className="font-mono text-xs text-slate-800 dark:text-slate-100 break-words">
                  {t.specification || '—'}
                </div>
                <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-600 dark:text-slate-400 font-mono">
                  <span>{t.toolType} · {t.material}</span>
                  <span>Rak: {t.defaultRack || '—'}</span>
                  <span>Vendor: {t.defaultVendorId || '—'}</span>
                  <span>Max Asah: {t.maxRegrind}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-400">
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
                      {t.toolName} <span className="text-slate-600 dark:text-slate-400">· {t.brand || '—'}</span>
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap text-slate-700 dark:text-slate-300">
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
                          className="text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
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
        </>
      )}

      {/* Tab: Machines */}
      {tab === 'machines' && (
        <>
          <div className="md:hidden space-y-2.5">
            {filteredMachines.map((m) => (
              <div key={m.machineId} className="exec-card bg-white dark:bg-[#111B2E] p-3.5 text-xs flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{m.machineId}</div>
                  <div className="text-slate-700 dark:text-slate-200">{m.machineName}</div>
                  <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    Area: {m.areaLine || '—'} ·{' '}
                    <span className={m.active ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}>
                      {m.active ? 'AKTIF' : 'NONAKTIF'}
                    </span>
                  </div>
                </div>
                {editable && (
                  <button
                    type="button"
                    onClick={() => setEditMachine({ ...m })}
                    className="exec-touch exec-btn-secondary rounded-lg px-3 py-1 font-medium text-blue-700 dark:text-cyan-400 cursor-pointer shrink-0"
                  >
                    Edit
                  </button>
                )}
              </div>
            ))}
          </div>

          <div className="hidden md:block exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-400">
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
                    <td className="px-4 py-2 font-mono text-slate-600 dark:text-slate-400">
                      {m.areaLine}
                    </td>
                    <td className={`px-4 py-2 font-mono font-semibold ${m.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}>
                      {m.active ? 'AKTIF' : 'NONAKTIF'}
                    </td>
                    {editable && (
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => setEditMachine({ ...m })}
                          className="text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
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
        </>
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
                aria-label="Pilih ukuran atau kode alat"
                value={relTool}
                onChange={(e) => setRelTool(e.target.value)}
                className="exec-touch rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 flex-1"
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
                aria-label="Pilih mesin"
                value={relMachine}
                onChange={(e) => setRelMachine(e.target.value)}
                className="exec-touch rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-1.5 font-mono text-xs text-slate-900 dark:text-slate-100 flex-1"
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
                aria-label="Catatan relasi (opsional)"
                value={relNotes}
                onChange={(e) => setRelNotes(e.target.value)}
                placeholder="Catatan (opsional)"
                className="rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-1.5 text-xs text-slate-900 dark:text-slate-100 sm:w-44"
              />
              <button
                type="submit"
                disabled={saving}
                className="exec-touch rounded-xl exec-btn-primary px-4 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                + Petakan
              </button>
            </form>
          )}

          <div className="md:hidden space-y-2.5">
            {filteredRels.map((r) => {
              const sp = toolTypeMap[r.toolCode]?.specification;
              const mn = machineMap[r.machineId]?.machineName;
              return (
                <div key={r.id} className="exec-card bg-white dark:bg-[#111B2E] p-3.5 text-xs flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="font-mono font-bold text-slate-900 dark:text-slate-100 break-words">
                      {sp || r.toolCode}
                    </div>
                    <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                      {r.toolCode} &rarr; <span className="text-slate-900 dark:text-slate-100 font-semibold">{r.machineId}</span>
                      {mn ? ` · ${mn}` : ''}
                    </div>
                    {r.notes && <div className="text-xs text-slate-600 dark:text-slate-400">{r.notes}</div>}
                  </div>
                  {editable && (
                    <button
                      type="button"
                      aria-label={`Hapus relasi ${r.toolCode} - ${r.machineId}`}
                      onClick={async () => {
                        try {
                          await removeToolMachine(r.id);
                          notify('Relasi dihapus.', 'info');
                          await refreshMaster();
                        } catch (err) {
                          notify(formatUserError(err, 'Gagal menghapus relasi.'), 'error');
                        }
                      }}
                      className="exec-touch inline-flex items-center justify-center rounded-lg p-2 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          <div className="hidden md:block exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-400">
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
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                        {r.toolCode}
                      </div>
                    </td>
                    <td className="px-4 py-2">
                      <span className="font-mono font-medium">{r.machineId}</span>
                      {mn && <span className="text-slate-600 dark:text-slate-400"> · {mn}</span>}
                    </td>
                    <td className="px-4 py-2 text-slate-600 dark:text-slate-400">{r.notes || '—'}</td>
                    {editable && (
                      <td className="px-4 py-2 text-right">
                        <button
                          type="button"
                          aria-label={`Hapus relasi ${r.toolCode} - ${r.machineId}`}
                          onClick={async () => {
                            try {
                              await removeToolMachine(r.id);
                              notify('Relasi dihapus.', 'info');
                              await refreshMaster();
                            } catch (err) {
                              notify(formatUserError(err, 'Gagal menghapus relasi.'), 'error');
                            }
                          }}
                          className="p-1.5 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4 inline" aria-hidden="true" />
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
        <>
          <div className="md:hidden space-y-2.5">
            {vendors.map((v) => (
              <div key={v.vendorId} className="exec-card bg-white dark:bg-[#111B2E] p-3.5 text-xs space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {v.vendorId} · {v.vendorName}
                    </div>
                    <div className="font-mono text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      <span className={v.active ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}>
                        {v.active ? 'AKTIF' : 'HISTORIS'}
                      </span>{' '}
                      · SLA {v.slaProcessDays} hari
                    </div>
                  </div>
                  {editable && (
                    <button
                      type="button"
                      onClick={() => setEditVendor({ ...v })}
                      className="exec-touch exec-btn-secondary rounded-lg px-3 py-1 font-medium text-blue-700 dark:text-cyan-400 cursor-pointer shrink-0"
                    >
                      Edit
                    </button>
                  )}
                </div>
                {v.notes && <div className="text-xs text-slate-600 dark:text-slate-400">{v.notes}</div>}
              </div>
            ))}
          </div>

          <div className="hidden md:block exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-400">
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
                    <td className={`px-4 py-3 font-mono font-semibold ${v.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}>
                      {v.active ? 'AKTIF' : 'HISTORIS'}
                    </td>
                    <td className="px-4 py-3 font-mono text-right tabular-nums">{v.slaProcessDays} hari</td>
                    <td className="px-4 py-3 text-slate-600 dark:text-slate-400 max-w-md">{v.notes || '—'}</td>
                    {editable && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => setEditVendor({ ...v })}
                          className="text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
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
        </>
      )}

      <Modal
        open={Boolean(editTool)}
        onClose={() => setEditTool(null)}
        closeDisabled={saving}
        title="Master Tool"
        size="lg"
      >
        {editTool && (
          <form onSubmit={saveTool} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="md-tool-code" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Kode Alat *
                </label>
                <input
                  id="md-tool-code"
                  required
                  value={editTool.toolCode}
                  onChange={(e) => setEditTool({ ...editTool, toolCode: e.target.value.toUpperCase() })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="md-tool-type" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Kategori *
                </label>
                <select
                  id="md-tool-type"
                  value={editTool.toolType}
                  onChange={(e) => setEditTool({ ...editTool, toolType: e.target.value as 'Saw Blade' | 'Cutter' })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                >
                  <option value="Saw Blade">Saw Blade</option>
                  <option value="Cutter">Cutter</option>
                </select>
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="md-tool-name" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Nama Alat *
                </label>
                <input
                  id="md-tool-name"
                  required
                  value={editTool.toolName}
                  onChange={(e) => setEditTool({ ...editTool, toolName: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="md-tool-brand" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Brand
                </label>
                <input
                  id="md-tool-brand"
                  value={editTool.brand}
                  onChange={(e) => setEditTool({ ...editTool, brand: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="md-tool-material" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Material
                </label>
                <input
                  id="md-tool-material"
                  value={editTool.material}
                  onChange={(e) => setEditTool({ ...editTool, material: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="md-tool-spec" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Spesifikasi *
                </label>
                <input
                  id="md-tool-spec"
                  required
                  value={editTool.specification}
                  onChange={(e) => setEditTool({ ...editTool, specification: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="md-tool-rack" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Default Rak
                </label>
                <input
                  id="md-tool-rack"
                  value={editTool.defaultRack}
                  onChange={(e) => setEditTool({ ...editTool, defaultRack: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="md-tool-regrind" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Max Regrind *
                </label>
                <input
                  id="md-tool-regrind"
                  type="number"
                  min={0}
                  max={50}
                  value={editTool.maxRegrind}
                  onChange={(e) => setEditTool({ ...editTool, maxRegrind: Number(e.target.value) })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="md-tool-vendor" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Default Vendor
                </label>
                <select
                  id="md-tool-vendor"
                  value={editTool.defaultVendorId}
                  onChange={(e) => setEditTool({ ...editTool, defaultVendorId: e.target.value })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                >
                  {vendors.map((v) => (
                    <option key={v.vendorId} value={v.vendorId}>
                      {v.vendorId} — {v.vendorName}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end pb-1">
                <label htmlFor="md-tool-active" className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
                  <input
                    id="md-tool-active"
                    type="checkbox"
                    checked={editTool.active}
                    onChange={(e) => setEditTool({ ...editTool, active: e.target.checked })}
                    className="accent-blue-600 h-4 w-4"
                  />
                  Aktif
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditTool(null)}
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

      <Modal
        open={Boolean(editMachine)}
        onClose={() => setEditMachine(null)}
        closeDisabled={saving}
        title="Master Mesin"
        size="md"
      >
        {editMachine && (
          <form onSubmit={saveMachine} className="space-y-3 text-xs">
            <div>
              <label htmlFor="md-machine-id" className="block text-slate-600 dark:text-slate-400 mb-1">
                Machine_ID *
              </label>
              <input
                id="md-machine-id"
                required
                value={editMachine.machineId}
                onChange={(e) => setEditMachine({ ...editMachine, machineId: e.target.value.toUpperCase() })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="md-machine-name" className="block text-slate-600 dark:text-slate-400 mb-1">
                Nama Mesin *
              </label>
              <input
                id="md-machine-name"
                required
                value={editMachine.machineName}
                onChange={(e) => setEditMachine({ ...editMachine, machineName: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="md-machine-area" className="block text-slate-600 dark:text-slate-400 mb-1">
                Area / Line
              </label>
              <input
                id="md-machine-area"
                value={editMachine.areaLine}
                onChange={(e) => setEditMachine({ ...editMachine, areaLine: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <label htmlFor="md-machine-active" className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
              <input
                id="md-machine-active"
                type="checkbox"
                checked={editMachine.active}
                onChange={(e) => setEditMachine({ ...editMachine, active: e.target.checked })}
                className="accent-blue-600 h-4 w-4"
              />
              Aktif
            </label>
            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditMachine(null)}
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

      <Modal
        open={Boolean(editVendor)}
        onClose={() => setEditVendor(null)}
        closeDisabled={saving}
        title="Master Vendor"
        size="md"
      >
        {editVendor && (
          <form onSubmit={saveVendor} className="space-y-3 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="md-vendor-id" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Vendor_ID *
                </label>
                <input
                  id="md-vendor-id"
                  required
                  value={editVendor.vendorId}
                  onChange={(e) => setEditVendor({ ...editVendor, vendorId: e.target.value.toUpperCase() })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label htmlFor="md-vendor-sla" className="block text-slate-600 dark:text-slate-400 mb-1">
                  SLA Proses (hari) *
                </label>
                <input
                  id="md-vendor-sla"
                  required
                  type="number"
                  min={1}
                  max={365}
                  value={editVendor.slaProcessDays}
                  onChange={(e) => setEditVendor({ ...editVendor, slaProcessDays: Number(e.target.value) })}
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>
            <div>
              <label htmlFor="md-vendor-name" className="block text-slate-600 dark:text-slate-400 mb-1">
                Nama Vendor *
              </label>
              <input
                id="md-vendor-name"
                required
                value={editVendor.vendorName}
                onChange={(e) => setEditVendor({ ...editVendor, vendorName: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="md-vendor-contact" className="block text-slate-600 dark:text-slate-400 mb-1">
                Kontak
              </label>
              <input
                id="md-vendor-contact"
                value={editVendor.contact}
                onChange={(e) => setEditVendor({ ...editVendor, contact: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label htmlFor="md-vendor-notes" className="block text-slate-600 dark:text-slate-400 mb-1">
                Catatan
              </label>
              <textarea
                id="md-vendor-notes"
                rows={2}
                value={editVendor.notes}
                onChange={(e) => setEditVendor({ ...editVendor, notes: e.target.value })}
                className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-slate-900 dark:text-slate-100"
              />
            </div>
            <label htmlFor="md-vendor-active" className="flex items-center gap-2 cursor-pointer text-slate-700 dark:text-slate-200">
              <input
                id="md-vendor-active"
                type="checkbox"
                checked={editVendor.active}
                onChange={(e) => setEditVendor({ ...editVendor, active: e.target.checked })}
                className="accent-blue-600 h-4 w-4"
              />
              Aktif (dapat dipilih saat kirim asah)
            </label>
            <div className="flex justify-end gap-2 pt-3">
              <button
                type="button"
                disabled={saving}
                onClick={() => setEditVendor(null)}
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
