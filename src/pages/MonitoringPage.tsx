import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp, Cpu } from 'lucide-react';
import {
  EmptyState,
  MobileSortBar,
  PageHeader,
  SearchInput,
  SegmentedTabs,
  SortableTh,
} from '../components/ExecutiveUI';
import { useApp } from '../context/AppContext';
import { useTableSort } from '../hooks/useTableSort';
import { sortByKey } from '../lib/tableSort';
import { daysBetween } from '../types/domain';

type VendorMonitorSortKey =
  | 'vendor'
  | 'active'
  | 'slaProcessDays'
  | 'unitsAtVendor'
  | 'overdueCount'
  | 'totalOrders'
  | 'avgLt'
  | 'discrepancyCount';

interface Props {
  initialTab?: 'machines' | 'vendors';
  onNavigate: (page: string, unitId?: string) => void;
}

export const MonitoringPage: React.FC<Props> = ({ initialTab = 'machines', onNavigate }) => {
  const { machines, vendors, toolUnits, toolTypeMap, regrindOrders } = useApp();
  const [tab, setTab] = useState<'machines' | 'vendors'>(initialTab);
  const [showInactive, setShowInactive] = useState(false);
  const [search, setSearch] = useState('');
  const [expandedMachines, setExpandedMachines] = useState<Record<string, boolean>>({});
  const { sort, toggleSort, setSortKey } = useTableSort<VendorMonitorSortKey>();

  const inactiveMachineCount = useMemo(
    () => machines.filter((m) => !m.active).length,
    [machines]
  );

  const q = search.trim().toLowerCase();

  const machineRows = useMemo(() => {
    return machines
      .filter((m) => showInactive || m.active)
      .map((m) => {
        const mounted = toolUnits.filter(
          (u) => u.currentStatus === 'DIPAKAI' && u.currentMachineId === m.machineId
        );
        return { ...m, mounted };
      })
      .filter((m) => {
        if (!q) return true;
        return (
          m.machineId.toLowerCase().includes(q) ||
          m.machineName.toLowerCase().includes(q) ||
          (m.areaLine && m.areaLine.toLowerCase().includes(q)) ||
          m.mounted.some(
            (u) =>
              u.unitId.toLowerCase().includes(q) ||
              (toolTypeMap[u.toolCode]?.specification || '').toLowerCase().includes(q)
          )
        );
      });
  }, [machines, toolUnits, toolTypeMap, showInactive, q]);

  const unmappedInUse = useMemo(
    () =>
      toolUnits.filter(
        (u) =>
          u.currentStatus === 'DIPAKAI' &&
          (!u.currentMachineId || !machines.some((m) => m.machineId === u.currentMachineId))
      ),
    [toolUnits, machines]
  );

  const vendorRows = useMemo(() => {
    return vendors
      .filter(
        (v) =>
          !q ||
          v.vendorId.toLowerCase().includes(q) ||
          v.vendorName.toLowerCase().includes(q) ||
          (v.notes && v.notes.toLowerCase().includes(q))
      )
      .map((v) => {
        const unitsAtVendor = toolUnits.filter(
          (u) => u.currentStatus === 'DIASAH' && u.currentVendorId === v.vendorId
        );
        const orders = regrindOrders.filter((o) => o.vendorId === v.vendorId);
        const finished = orders.filter((o) => o.status === 'SELESAI' && o.tglKirim && o.tglTerima);
        const leadTimes = finished
          .map((o) => daysBetween(o.tglKirim, o.tglTerima))
          .filter((n): n is number => n !== null);
        const avgLt = leadTimes.length
          ? Math.round(leadTimes.reduce((a, b) => a + b, 0) / leadTimes.length)
          : null;
        const overdueCount = unitsAtVendor.filter(
          (u) => (daysBetween(u.lastEventDate) ?? 0) > v.slaProcessDays
        ).length;
        const discrepancyCount = orders.filter((o) => o.status === 'DISCREPANCY').length;
        return {
          ...v,
          unitsAtVendor: unitsAtVendor.length,
          totalOrders: orders.length,
          finishedOrders: finished.length,
          avgLt,
          overdueCount,
          discrepancyCount,
        };
      });
  }, [vendors, toolUnits, regrindOrders, q]);

  const sortedVendorRows = useMemo(() => {
    return sortByKey(vendorRows, sort, (v, key) => {
      switch (key) {
        case 'vendor':
          return `${v.vendorId} ${v.vendorName}`;
        case 'active':
          return v.active ? 'Aktif' : 'Historis';
        case 'slaProcessDays':
          return v.slaProcessDays;
        case 'unitsAtVendor':
          return v.unitsAtVendor;
        case 'overdueCount':
          return v.overdueCount;
        case 'totalOrders':
          return v.totalOrders;
        case 'avgLt':
          return v.avgLt;
        case 'discrepancyCount':
          return v.discrepancyCount;
      }
    });
  }, [vendorRows, sort]);

  return (
    <div className="space-y-4">
      <PageHeader
        title={tab === 'machines' ? 'Monitoring Mesin' : 'Performa Vendor Asah'}
        subtitle={
          tab === 'machines'
            ? 'Daftar alat potong yang sedang terpasang aktif pada setiap mesin produksi.'
            : 'Target SLA, unit aktif di vendor, keterlambatan, dan rata-rata lead time.'
        }
        actions={
          <SegmentedTabs
            ariaLabel="Kategori monitoring"
            value={tab}
            onChange={(next) => {
              setTab(next);
              setSearch('');
            }}
            tabs={[
              { id: 'machines', label: 'Mesin', count: machines.length },
              { id: 'vendors', label: 'Vendor', count: vendors.length },
            ]}
          />
        }
      />

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
        <SearchInput
          value={search}
          onChange={setSearch}
          ariaLabel={
            tab === 'machines'
              ? 'Cari ID Mesin, nama mesin, area, atau ID Unit terpasang'
              : 'Cari ID Vendor atau nama vendor'
          }
          placeholder={
            tab === 'machines'
              ? 'Cari mesin, area, ID Unit, atau ukuran terpasang...'
              : 'Cari ID Vendor atau nama vendor...'
          }
          className="w-full sm:max-w-sm"
        />

        {tab === 'machines' && inactiveMachineCount > 0 && (
          <label
            htmlFor="monitoring-show-inactive"
            className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none shrink-0"
          >
            <input
              id="monitoring-show-inactive"
              type="checkbox"
              checked={showInactive}
              onChange={(e) => setShowInactive(e.target.checked)}
              className="accent-blue-600 rounded h-4 w-4"
            />
            <span>Tampilkan mesin nonaktif / historis ({inactiveMachineCount})</span>
          </label>
        )}
      </div>

      {tab === 'machines' ? (
        <div className="space-y-4">
          {unmappedInUse.length > 0 && (
            <div className="exec-card px-4 py-3 text-xs text-amber-800 dark:text-amber-300">
              <strong>{unmappedInUse.length} unit</strong> berstatus <span className="font-mono">DIPAKAI</span>{' '}
              dari saldo awal belum memiliki <span className="font-mono">ID Mesin</span> terverifikasi.
            </div>
          )}

          {machineRows.length === 0 ? (
            <EmptyState
              icon={Cpu}
              title="Tidak ada mesin yang cocok"
              description="Coba ubah kata kunci pencarian atau tampilkan mesin nonaktif."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {machineRows.map((m) => (
                <div
                  key={m.machineId}
                  className="exec-card p-4 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                        {m.machineId}
                        {!m.active && (
                          <span className="ml-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400">
                            · Nonaktif
                          </span>
                        )}
                      </span>
                      <span className="font-mono text-xs text-sky-700 dark:text-sky-400 tabular-nums font-semibold shrink-0">
                        {m.mounted.length} unit
                      </span>
                    </div>
                    <div className="text-xs font-medium text-slate-700 dark:text-slate-300 mt-0.5">
                      {m.machineName}
                    </div>
                    <div className="text-xs font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                      Area: {m.areaLine || '—'}
                    </div>

                    {m.mounted.length > 0 && (() => {
                      const expanded = Boolean(expandedMachines[m.machineId]);
                      const visibleUnits = expanded ? m.mounted : m.mounted.slice(0, 6);
                      return (
                        <div className="mt-3 border-t border-slate-200 dark:border-[#1E2D45] pt-2.5 space-y-1.5">
                          {visibleUnits.map((u) => (
                            <div key={u.unitId} className="flex items-center justify-between gap-2 text-xs">
                              <button
                                type="button"
                                onClick={() => onNavigate('scan', u.unitId)}
                                className="font-mono text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer shrink-0 py-0.5"
                              >
                                {u.unitId}
                              </button>
                              <span
                                className="font-mono text-slate-700 dark:text-slate-300 truncate max-w-[160px]"
                                title={toolTypeMap[u.toolCode]?.specification || u.toolCode}
                              >
                                {toolTypeMap[u.toolCode]?.specification || u.toolCode}
                              </span>
                            </div>
                          ))}
                          {m.mounted.length > 6 && (
                            <button
                              type="button"
                              onClick={() =>
                                setExpandedMachines((prev) => ({
                                  ...prev,
                                  [m.machineId]: !expanded,
                                }))
                              }
                              className="exec-touch inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer pt-0.5 whitespace-nowrap"
                            >
                              {expanded ? (
                                <>
                                  <span>Ringkas daftar</span>
                                  <ChevronUp className="h-3.5 w-3.5" aria-hidden="true" />
                                </>
                              ) : (
                                <>
                                  <span>Lihat semua (+{m.mounted.length - 6} unit lainnya)</span>
                                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                                </>
                              )}
                            </button>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : vendorRows.length === 0 ? (
        <EmptyState
          title="Tidak ada vendor yang cocok"
          description="Ubah kata kunci pencarian untuk melihat daftar vendor asah."
        />
      ) : (
        <>
          {/* Mobile vendor cards */}
          <div className="md:hidden space-y-2.5">
            <MobileSortBar
              ariaLabel="Urutkan performa vendor"
              sort={sort}
              onSelectKey={setSortKey}
              onToggleDir={() => sort.key && toggleSort(sort.key)}
              options={[
                { key: 'vendor', label: 'Vendor' },
                { key: 'active', label: 'Status' },
                { key: 'slaProcessDays', label: 'SLA Target' },
                { key: 'unitsAtVendor', label: 'Unit di Vendor' },
                { key: 'overdueCount', label: 'Lewat SLA' },
                { key: 'totalOrders', label: 'Total Order' },
                { key: 'avgLt', label: 'Rata-rata Lead Time' },
                { key: 'discrepancyCount', label: 'Selisih Kirim' },
              ]}
            />
            {sortedVendorRows.map((v) => (
              <div key={v.vendorId} className="exec-card p-4 text-xs space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {v.vendorId} · {v.vendorName}
                    </div>
                    {v.notes && (
                      <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">{v.notes}</div>
                    )}
                  </div>
                  <span
                    className={`font-mono text-xs font-semibold shrink-0 ${
                      v.active
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {v.active ? 'Aktif' : 'Historis'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 border-t border-slate-200 dark:border-[#1E2D45] pt-2.5 text-center font-mono tabular-nums">
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Di Vendor</div>
                    <div className="font-bold text-indigo-700 dark:text-indigo-400">{v.unitsAtVendor}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Lewat SLA</div>
                    <div className={`font-bold ${v.overdueCount > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'}`}>
                      {v.overdueCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">Selisih Kirim</div>
                    <div className={`font-bold ${v.discrepancyCount > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'}`}>
                      {v.discrepancyCount}
                    </div>
                  </div>
                </div>
                <div className="flex flex-wrap justify-between gap-2 font-mono text-xs text-slate-600 dark:text-slate-400">
                  <span>SLA Target: {v.slaProcessDays} hari</span>
                  <span>Order: {v.totalOrders} ({v.finishedOrders}) · Avg LT: {v.avgLt !== null ? `${v.avgLt} hari` : '—'}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop vendor table */}
          <div className="hidden md:block exec-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="Vendor" sortKey="vendor" sort={sort} onSort={toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Status" sortKey="active" sort={sort} onSort={toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="SLA Target" sortKey="slaProcessDays" sort={sort} onSort={toggleSort} align="right" className="px-4 py-2.5" />
                  <SortableTh label="Unit di Vendor" sortKey="unitsAtVendor" sort={sort} onSort={toggleSort} align="right" className="px-4 py-2.5" />
                  <SortableTh label="Lewat SLA" sortKey="overdueCount" sort={sort} onSort={toggleSort} align="right" className="px-4 py-2.5" />
                  <SortableTh label="Order (Selesai)" sortKey="totalOrders" sort={sort} onSort={toggleSort} align="right" className="px-4 py-2.5" />
                  <SortableTh label="Rata-rata Lead Time" sortKey="avgLt" sort={sort} onSort={toggleSort} align="right" className="px-4 py-2.5" />
                  <SortableTh label="Selisih Kirim" sortKey="discrepancyCount" sort={sort} onSort={toggleSort} align="right" className="px-4 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {sortedVendorRows.map((v) => (
                  <tr key={v.vendorId} className="hover:bg-slate-50 dark:hover:bg-[#16233A]">
                    <td className="px-4 py-3">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {v.vendorId} · {v.vendorName}
                      </div>
                      {v.notes && (
                        <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 max-w-md">
                          {v.notes}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`font-mono text-xs font-semibold ${
                          v.active
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {v.active ? 'Aktif' : 'Historis'}
                      </span>
                    </td>
                    <td className="px-4 py-3 font-mono text-right tabular-nums">{v.slaProcessDays} hari</td>
                    <td className="px-4 py-3 font-mono text-right tabular-nums text-indigo-700 dark:text-indigo-400 font-semibold">
                      {v.unitsAtVendor}
                    </td>
                    <td
                      className={`px-4 py-3 font-mono text-right tabular-nums ${
                        v.overdueCount > 0 ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {v.overdueCount}
                    </td>
                    <td className="px-4 py-3 font-mono text-right tabular-nums">
                      {v.totalOrders} ({v.finishedOrders})
                    </td>
                    <td className="px-4 py-3 font-mono text-right tabular-nums">
                      {v.avgLt !== null ? `${v.avgLt} hari` : '—'}
                    </td>
                    <td
                      className={`px-4 py-3 font-mono text-right tabular-nums ${
                        v.discrepancyCount > 0 ? 'text-red-700 dark:text-red-400 font-semibold' : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {v.discrepancyCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};

