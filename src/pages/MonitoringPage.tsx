import React, { useMemo, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { daysBetween } from '../types/domain';

interface Props {
  initialTab?: 'machines' | 'vendors';
  onNavigate: (page: string, unitId?: string) => void;
}

export const MonitoringPage: React.FC<Props> = ({ initialTab = 'machines', onNavigate }) => {
  const { machines, vendors, toolUnits, toolTypeMap, regrindOrders } = useApp();
  const [tab, setTab] = useState<'machines' | 'vendors'>(initialTab);
  const [showInactive, setShowInactive] = useState(false);
  const [expandedMachines, setExpandedMachines] = useState<Record<string, boolean>>({});

  const inactiveMachineCount = useMemo(
    () => machines.filter((m) => !m.active).length,
    [machines]
  );

  const machineRows = useMemo(() => {
    return machines
      .filter((m) => showInactive || m.active)
      .map((m) => {
        const mounted = toolUnits.filter(
          (u) => u.currentStatus === 'DIPAKAI' && u.currentMachineId === m.machineId
        );
        return { ...m, mounted };
      });
  }, [machines, toolUnits, showInactive]);

  const unmappedInUse = useMemo(
    () =>
      toolUnits.filter(
        (u) => u.currentStatus === 'DIPAKAI' && (!u.currentMachineId || !machines.some((m) => m.machineId === u.currentMachineId))
      ),
    [toolUnits, machines]
  );

  const vendorRows = useMemo(() => {
    return vendors.map((v) => {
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
  }, [vendors, toolUnits, regrindOrders]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            {tab === 'machines' ? 'Monitoring Mesin' : 'Performa Vendor Asah'}
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {tab === 'machines'
              ? 'Daftar alat potong yang sedang terpasang aktif pada setiap mesin produksi.'
              : 'SLA target, unit aktif di vendor, keterlambatan, dan rata-rata lead time.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Kategori monitoring"
          className="inline-flex rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-slate-100 dark:bg-[#111B2E] p-1 shadow-2xs self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'machines'}
            onClick={() => setTab('machines')}
            className={`exec-touch px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              tab === 'machines'
                ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Mesin ({machines.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'vendors'}
            onClick={() => setTab('vendors')}
            className={`exec-touch px-3 py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
              tab === 'vendors'
                ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs font-semibold'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Vendor ({vendors.length})
          </button>
        </div>
      </div>

      {tab === 'machines' ? (
        <div className="space-y-4">
          {unmappedInUse.length > 0 && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-300">
              <strong>{unmappedInUse.length} unit</strong> berstatus <span className="font-mono">DIPAKAI</span>{' '}
              dari saldo awal belum memiliki <span className="font-mono">Machine_ID</span> terverifikasi.
            </div>
          )}
          {inactiveMachineCount > 0 && (
            <div className="flex justify-end">
              <label
                htmlFor="monitoring-show-inactive"
                className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none"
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
            </div>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
            {machineRows.map((m) => (
              <div
                key={m.machineId}
                className="exec-card bg-white dark:bg-[#111B2E] p-4 flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-sm font-bold text-slate-900 dark:text-slate-100">
                      {m.machineId}
                      {!m.active && (
                        <span className="ml-1.5 text-xs font-semibold text-slate-600 dark:text-slate-400">
                          (NONAKTIF)
                        </span>
                      )}
                    </span>
                    <span className="font-mono text-xs text-sky-700 dark:text-sky-400 tabular-nums font-semibold shrink-0">
                      {m.mounted.length} unit
                    </span>
                  </div>
                  <div className="text-xs text-slate-700 dark:text-slate-300 mt-0.5">
                    {m.machineName}
                  </div>
                  <div className="text-xs font-mono text-slate-600 dark:text-slate-400 mt-0.5">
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
                            className="exec-touch inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer pt-0.5"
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
        </div>
      ) : (
        <>
          {/* Mobile vendor cards */}
          <div className="md:hidden space-y-2.5">
            {vendorRows.map((v) => (
              <div key={v.vendorId} className="exec-card bg-white dark:bg-[#111B2E] p-3.5 text-xs space-y-2.5">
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
                    className={`rounded-md border px-2 py-0.5 font-mono text-xs font-semibold shrink-0 ${
                      v.active
                        ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-slate-300 dark:border-[#1E2D45] text-slate-600 dark:text-slate-400'
                    }`}
                  >
                    {v.active ? 'AKTIF' : 'HISTORIS'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2 rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] p-2 text-center font-mono tabular-nums">
                  <div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">Di Vendor</div>
                    <div className="font-bold text-indigo-700 dark:text-indigo-400">{v.unitsAtVendor}</div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">Lewat SLA</div>
                    <div className={`font-bold ${v.overdueCount > 0 ? 'text-red-700 dark:text-red-400' : 'text-slate-600 dark:text-slate-400'}`}>
                      {v.overdueCount}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-slate-600 dark:text-slate-400">Discrepancy</div>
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
          <div className="hidden md:block exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-600 dark:text-slate-400 whitespace-nowrap">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Vendor</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                  <th className="px-4 py-2.5 font-medium text-right">SLA Target</th>
                  <th className="px-4 py-2.5 font-medium text-right">Unit di Vendor</th>
                  <th className="px-4 py-2.5 font-medium text-right">Lewat SLA</th>
                  <th className="px-4 py-2.5 font-medium text-right">Order (Selesai)</th>
                  <th className="px-4 py-2.5 font-medium text-right">Rata-rata LT</th>
                  <th className="px-4 py-2.5 font-medium text-right">Discrepancy</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {vendorRows.map((v) => (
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
                        className={`inline-block rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${
                          v.active
                            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                            : 'border-slate-300 dark:border-[#1E2D45] text-slate-600 dark:text-slate-400'
                        }`}
                      >
                        {v.active ? 'AKTIF' : 'HISTORIS'}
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
