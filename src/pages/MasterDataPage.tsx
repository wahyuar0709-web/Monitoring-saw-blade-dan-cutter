import React, { useMemo, useState } from 'react';
import { Database, Plus, Trash2 } from 'lucide-react';
import {
  EmptyState,
  MobileSortBar,
  PageHeader,
  SearchInput,
  SegmentedTabs,
  SortableTh,
} from '../components/ExecutiveUI';
import { Modal } from '../components/Modal';
import { ToolSpecInline, ToolSpecSummaryBox } from '../components/ToolSpecDetails';
import { useApp } from '../context/AppContext';
import { useTableSort } from '../hooks/useTableSort';
import { formatUserError } from '../lib/errors';
import { sortByKey } from '../lib/tableSort';
import { formatToolSelectOption, matchesToolSearch } from '../lib/toolDetails';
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
type ToolSortKey =
  | 'toolCode'
  | 'toolName'
  | 'toolType'
  | 'specification'
  | 'defaultRack'
  | 'defaultVendorId'
  | 'maxRegrind';
type MachineSortKey = 'machineId' | 'machineName' | 'areaLine' | 'active';
type RelationSortKey = 'toolCode' | 'machineId' | 'notes';
type VendorSortKey = 'vendorId' | 'vendorName' | 'active' | 'slaProcessDays' | 'notes';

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

  const toolsSort = useTableSort<ToolSortKey>();
  const machinesSort = useTableSort<MachineSortKey>();
  const relationsSort = useTableSort<RelationSortKey>();
  const vendorsSort = useTableSort<VendorSortKey>();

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
    () => toolTypes.filter((t) => !q || matchesToolSearch(search, t)),
    [toolTypes, search, q]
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
        return matchesToolSearch(search, toolTypeMap[r.toolCode], null, [
          r.toolCode,
          r.machineId,
          machineMap[r.machineId]?.machineName,
        ]);
      }),
    [toolMachines, toolTypeMap, machineMap, search, q]
  );

  const filteredVendors = useMemo(
    () =>
      vendors.filter(
        (v) =>
          !q ||
          v.vendorId.toLowerCase().includes(q) ||
          v.vendorName.toLowerCase().includes(q) ||
          (v.notes && v.notes.toLowerCase().includes(q))
      ),
    [vendors, q]
  );

  const sortedTools = useMemo(() => {
    return sortByKey(filteredTools, toolsSort.sort, (t, key) => {
      switch (key) {
        case 'toolCode':
          return t.toolCode;
        case 'toolName':
          return `${t.toolName} ${t.brand || ''}`;
        case 'toolType':
          return `${t.toolType} ${t.material}`;
        case 'specification':
          return t.specification || '';
        case 'defaultRack':
          return t.defaultRack || '';
        case 'defaultVendorId':
          return t.defaultVendorId || '';
        case 'maxRegrind':
          return t.maxRegrind;
      }
    });
  }, [filteredTools, toolsSort.sort]);

  const sortedMachines = useMemo(() => {
    return sortByKey(filteredMachines, machinesSort.sort, (m, key) => {
      switch (key) {
        case 'machineId':
          return m.machineId;
        case 'machineName':
          return m.machineName;
        case 'areaLine':
          return m.areaLine || '';
        case 'active':
          return m.active ? 'Aktif' : 'Nonaktif';
      }
    });
  }, [filteredMachines, machinesSort.sort]);

  const sortedRels = useMemo(() => {
    return sortByKey(filteredRels, relationsSort.sort, (r, key) => {
      switch (key) {
        case 'toolCode':
          return `${r.toolCode} ${toolTypeMap[r.toolCode]?.specification || ''}`;
        case 'machineId':
          return `${r.machineId} ${machineMap[r.machineId]?.machineName || ''}`;
        case 'notes':
          return r.notes || '';
      }
    });
  }, [filteredRels, relationsSort.sort, toolTypeMap, machineMap]);

  const sortedVendors = useMemo(() => {
    return sortByKey(filteredVendors, vendorsSort.sort, (v, key) => {
      switch (key) {
        case 'vendorId':
          return v.vendorId;
        case 'vendorName':
          return v.vendorName;
        case 'active':
          return v.active ? 'Aktif' : 'Historis';
        case 'slaProcessDays':
          return v.slaProcessDays;
        case 'notes':
          return v.notes || '';
      }
    });
  }, [filteredVendors, vendorsSort.sort]);

  const saveTool = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTool) return;
    setSaving(true);
    try {
      await upsertToolType(editTool, profile?.displayName);
      notify(`Master Jenis Alat ${editTool.toolCode} disimpan.`, 'success');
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
      <PageHeader
        title="Master Data"
        subtitle={`${toolTypes.length} tipe alat · ${machines.length} mesin · ${toolMachines.length} relasi · ${vendors.length} vendor`}
        actions={
          <SegmentedTabs
            ariaLabel="Kategori master data"
            value={tab}
            onChange={(next) => {
              setTab(next);
              setSearch('');
            }}
            tabs={[
              { id: 'tools', label: 'Katalog Alat', count: toolTypes.length },
              { id: 'machines', label: 'Mesin', count: machines.length },
              { id: 'relations', label: 'Alat–Mesin', count: toolMachines.length },
              { id: 'vendors', label: 'Vendor', count: vendors.length },
            ]}
          />
        }
      />

      {/* Search + Add bar */}
      <div className="flex flex-col sm:flex-row gap-2.5">
        <SearchInput
          value={search}
          onChange={setSearch}
          ariaLabel="Cari kode, nama, atau spesifikasi"
          placeholder="Cari kode, nama, spesifikasi..."
          className="flex-1"
        />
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
            className="exec-touch inline-flex items-center justify-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah Jenis Alat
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
            className="exec-touch inline-flex items-center justify-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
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
            className="exec-touch inline-flex items-center justify-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            Tambah Vendor
          </button>
        )}
      </div>

      {/* Tab: Master Tools */}
      {tab === 'tools' && (
        filteredTools.length === 0 ? (
          <EmptyState
            icon={Database}
            title="Tidak ada jenis alat yang cocok"
            description="Ubah kata kunci pencarian atau tambah jenis alat baru."
          />
        ) : (
        <>
          <div className="md:hidden space-y-2.5">
            <MobileSortBar
              ariaLabel="Urutkan katalog alat"
              sort={toolsSort.sort}
              onSelectKey={toolsSort.setSortKey}
              onToggleDir={() => toolsSort.sort.key && toolsSort.toggleSort(toolsSort.sort.key)}
              options={[
                { key: 'toolCode', label: 'Kode Alat' },
                { key: 'toolName', label: 'Nama / Brand' },
                { key: 'toolType', label: 'Kategori / Bahan' },
                { key: 'specification', label: 'Spesifikasi' },
                { key: 'defaultRack', label: 'Rak' },
                { key: 'defaultVendorId', label: 'Vendor' },
                { key: 'maxRegrind', label: 'Batas Asah' },
              ]}
            />
            {sortedTools.map((t) => (
              <div key={t.toolCode} className="exec-card p-3.5 text-xs space-y-2">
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
                  <span>Batas Asah: {t.maxRegrind}x</span>
                </div>
              </div>
            ))}
          </div>

          <div className="hidden md:block exec-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="Kode Alat" sortKey="toolCode" sort={toolsSort.sort} onSort={toolsSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Nama / Brand" sortKey="toolName" sort={toolsSort.sort} onSort={toolsSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Kategori / Bahan" sortKey="toolType" sort={toolsSort.sort} onSort={toolsSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Spesifikasi" sortKey="specification" sort={toolsSort.sort} onSort={toolsSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Rak" sortKey="defaultRack" sort={toolsSort.sort} onSort={toolsSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Vendor" sortKey="defaultVendorId" sort={toolsSort.sort} onSort={toolsSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Batas Asah" sortKey="maxRegrind" sort={toolsSort.sort} onSort={toolsSort.toggleSort} align="right" className="px-3 py-2.5" />
                  {editable && <th scope="col" className="px-3 py-2.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {sortedTools.map((t) => (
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
        )
      )}

      {/* Tab: Machines */}
      {tab === 'machines' && (
        filteredMachines.length === 0 ? (
          <EmptyState
            icon={Database}
            title="Tidak ada mesin yang cocok"
            description="Ubah kata kunci pencarian atau tambah mesin produksi baru."
          />
        ) : (
        <>
          <div className="md:hidden space-y-2.5">
            <MobileSortBar
              ariaLabel="Urutkan daftar mesin"
              sort={machinesSort.sort}
              onSelectKey={machinesSort.setSortKey}
              onToggleDir={() => machinesSort.sort.key && machinesSort.toggleSort(machinesSort.sort.key)}
              options={[
                { key: 'machineId', label: 'ID Mesin' },
                { key: 'machineName', label: 'Nama Mesin' },
                { key: 'areaLine', label: 'Area / Line' },
                { key: 'active', label: 'Status' },
              ]}
            />
            {sortedMachines.map((m) => (
              <div key={m.machineId} className="exec-card p-3.5 text-xs flex items-start justify-between gap-2">
                <div className="space-y-0.5 min-w-0">
                  <div className="font-mono font-bold text-slate-900 dark:text-slate-100">{m.machineId}</div>
                  <div className="text-slate-700 dark:text-slate-200">{m.machineName}</div>
                  <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                    Area: {m.areaLine || '—'} ·{' '}
                    <span className={m.active ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}>
                      {m.active ? 'Aktif' : 'Nonaktif'}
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

          <div className="hidden md:block exec-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="ID Mesin" sortKey="machineId" sort={machinesSort.sort} onSort={machinesSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Nama Mesin" sortKey="machineName" sort={machinesSort.sort} onSort={machinesSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Area / Line" sortKey="areaLine" sort={machinesSort.sort} onSort={machinesSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Status" sortKey="active" sort={machinesSort.sort} onSort={machinesSort.toggleSort} className="px-4 py-2.5" />
                  {editable && <th scope="col" className="px-4 py-2.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {sortedMachines.map((m) => (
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
        )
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
                    {formatToolSelectOption(t)}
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

          {editable && relTool && toolTypeMap[relTool] && (
            <ToolSpecSummaryBox
              toolType={toolTypeMap[relTool]}
              toolCode={relTool}
              extraNote={`Kode: ${relTool} · ${toolTypeMap[relTool].toolName || '—'}`}
            />
          )}

          <div className="md:hidden space-y-2.5">
            <MobileSortBar
              ariaLabel="Urutkan relasi alat dan mesin"
              sort={relationsSort.sort}
              onSelectKey={relationsSort.setSortKey}
              onToggleDir={() => relationsSort.sort.key && relationsSort.toggleSort(relationsSort.sort.key)}
              options={[
                { key: 'toolCode', label: 'Kode Alat / Spesifikasi' },
                { key: 'machineId', label: 'Mesin' },
                { key: 'notes', label: 'Catatan' },
              ]}
            />
            {sortedRels.map((r) => {
              const tt = toolTypeMap[r.toolCode];
              const mn = machineMap[r.machineId]?.machineName;
              return (
                <div key={r.id} className="exec-card bg-white dark:bg-[#111B2E] p-3.5 text-xs flex items-start justify-between gap-2">
                  <div className="space-y-1 min-w-0">
                    <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {r.toolCode} &rarr; {r.machineId}
                      {mn ? ` · ${mn}` : ''}
                    </div>
                    <ToolSpecInline toolType={tt} fallbackCode={r.toolCode} />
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

          <div className="hidden md:block exec-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="Kode Alat / Spesifikasi" sortKey="toolCode" sort={relationsSort.sort} onSort={relationsSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Mesin" sortKey="machineId" sort={relationsSort.sort} onSort={relationsSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Catatan" sortKey="notes" sort={relationsSort.sort} onSort={relationsSort.toggleSort} className="px-4 py-2.5" />
                  {editable && <th scope="col" className="px-4 py-2.5 text-right">Hapus</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {sortedRels.map((r) => {
                  const tt = toolTypeMap[r.toolCode];
                  const mn = machineMap[r.machineId]?.machineName;
                  return (
                  <tr key={r.id} className="hover:bg-slate-50 dark:hover:bg-[#16233A]">
                    <td className="px-4 py-2">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {r.toolCode}
                      </div>
                      <ToolSpecInline toolType={tt} fallbackCode={r.toolCode} className="mt-0.5" />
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
        filteredVendors.length === 0 ? (
          <EmptyState
            icon={Database}
            title="Tidak ada vendor yang cocok"
            description="Ubah kata kunci pencarian atau tambah vendor asah baru."
          />
        ) : (
        <>
          <div className="md:hidden space-y-2.5">
            <MobileSortBar
              ariaLabel="Urutkan daftar vendor"
              sort={vendorsSort.sort}
              onSelectKey={vendorsSort.setSortKey}
              onToggleDir={() => vendorsSort.sort.key && vendorsSort.toggleSort(vendorsSort.sort.key)}
              options={[
                { key: 'vendorId', label: 'ID Vendor' },
                { key: 'vendorName', label: 'Nama Vendor' },
                { key: 'active', label: 'Status' },
                { key: 'slaProcessDays', label: 'SLA (Hari)' },
              ]}
            />
            {sortedVendors.map((v) => (
              <div key={v.vendorId} className="exec-card p-3.5 text-xs space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {v.vendorId} · {v.vendorName}
                    </div>
                    <div className="font-mono text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      <span className={v.active ? 'text-emerald-700 dark:text-emerald-400 font-semibold' : 'text-slate-600 dark:text-slate-400'}>
                        {v.active ? 'Aktif' : 'Historis'}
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

          <div className="hidden md:block exec-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="ID Vendor" sortKey="vendorId" sort={vendorsSort.sort} onSort={vendorsSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Nama Vendor" sortKey="vendorName" sort={vendorsSort.sort} onSort={vendorsSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Status" sortKey="active" sort={vendorsSort.sort} onSort={vendorsSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="SLA (Hari)" sortKey="slaProcessDays" sort={vendorsSort.sort} onSort={vendorsSort.toggleSort} align="right" className="px-4 py-2.5" />
                  <SortableTh label="Catatan" sortKey="notes" sort={vendorsSort.sort} onSort={vendorsSort.toggleSort} className="px-4 py-2.5" />
                  {editable && <th scope="col" className="px-4 py-2.5 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {sortedVendors.map((v) => (
                  <tr key={v.vendorId} className="hover:bg-slate-50 dark:hover:bg-[#16233A]">
                    <td className="px-4 py-3 font-mono font-semibold">{v.vendorId}</td>
                    <td className="px-4 py-3 font-medium">{v.vendorName}</td>
                    <td className={`px-4 py-3 font-mono font-semibold ${v.active ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-600 dark:text-slate-400'}`}>
                      {v.active ? 'Aktif' : 'Historis'}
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
        )
      )}

      <Modal
        open={Boolean(editTool)}
        onClose={() => setEditTool(null)}
        closeDisabled={saving}
        title="Master Jenis Alat"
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
                  Rak Bawaan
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
                  Batas Maksimal Asah *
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
                  Vendor Utama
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
                ID Mesin *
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
                  ID Vendor *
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
