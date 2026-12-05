import React, { useEffect, useMemo, useState } from 'react';
import { Download, Lock, RefreshCw, Search } from 'lucide-react';
import * as XLSX from 'xlsx';
import { useApp } from '../context/AppContext';
import { fetchMovementLogs } from '../services/firestoreService';
import { OFFICIAL_ACTIVITIES, type MovementLog, type OfficialActivity } from '../types/domain';

export const MovementLogPage: React.FC = () => {
  const { notify } = useApp();
  const [logs, setLogs] = useState<MovementLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [actFilter, setActFilter] = useState<'ALL' | OfficialActivity>('ALL');

  const load = async () => {
    setLoading(true);
    try {
      const data = await fetchMovementLogs(300);
      setLogs(data);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal memuat Movement Log.', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actFilter !== 'ALL' && l.activity !== actFilter) return false;
      if (!q) return true;
      return (
        l.unitId.toLowerCase().includes(q) ||
        l.toolCode.toLowerCase().includes(q) ||
        l.transactionId.toLowerCase().includes(q) ||
        l.pic.toLowerCase().includes(q) ||
        (l.cycleId && l.cycleId.toLowerCase().includes(q)) ||
        (l.orderId && l.orderId.toLowerCase().includes(q))
      );
    });
  }, [logs, search, actFilter]);

  // Export retaining exact 13 official business columns (A-M)
  const exportXlsx = () => {
    const rows = filtered.map((l) => ({
      Tanggal: l.eventDate,
      'Kode Alat': l.toolCode,
      Unit_ID: l.unitId,
      ID_Transaksi: l.transactionId,
      'Spesifikasi Alat': l.specificationSnapshot || '',
      Mesin: l.machineName || '',
      'Kode Mesin': l.machineId || '',
      Activity: l.activity,
      Qty: l.qty,
      Cycle_ID: l.cycleId || '',
      Counter: l.counter || '',
      PIC: l.pic,
      Remark: l.remark || '',
      Order_ID: l.orderId || '',
      Vendor_ID: l.vendorId || '',
    }));
    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Movement Log');
    XLSX.writeFile(wb, `Movement_Log_${new Date().toISOString().slice(0, 10)}.xlsx`);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Movement Log ({filtered.length})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Lock className="h-3 w-3 text-amber-500" />
            Histori append-only (13 kolom resmi) — tidak dapat diubah atau dihapus.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <button
            type="button"
            onClick={exportXlsx}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Ekspor XLSX
          </button>
        </div>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari Unit_ID, ID_Transaksi, Cycle_ID, Order_ID, PIC..."
            className="w-full rounded-md border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={actFilter}
          onChange={(e) => setActFilter(e.target.value as 'ALL' | OfficialActivity)}
          className="rounded-md border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs"
        >
          <option value="ALL">Semua Aktivitas (10)</option>
          {OFFICIAL_ACTIVITIES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500 whitespace-nowrap">
            <tr>
              <th className="px-3 py-2.5 font-medium">Tanggal</th>
              <th className="px-3 py-2.5 font-medium">Kode Alat</th>
              <th className="px-3 py-2.5 font-medium">Unit_ID</th>
              <th className="px-3 py-2.5 font-medium">ID_Transaksi</th>
              <th className="px-3 py-2.5 font-medium">Spesifikasi</th>
              <th className="px-3 py-2.5 font-medium">Mesin</th>
              <th className="px-3 py-2.5 font-medium">Kode Mesin</th>
              <th className="px-3 py-2.5 font-medium">Activity</th>
              <th className="px-3 py-2.5 font-medium text-right">Qty</th>
              <th className="px-3 py-2.5 font-medium">Cycle_ID</th>
              <th className="px-3 py-2.5 font-medium">Counter</th>
              <th className="px-3 py-2.5 font-medium">PIC</th>
              <th className="px-3 py-2.5 font-medium">Remark</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
            {loading ? (
              <tr>
                <td colSpan={13} className="px-4 py-10 text-center text-slate-400">
                  Memuat Movement Log...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={13} className="px-4 py-10 text-center text-slate-500 dark:text-slate-400">
                  Belum ada transaksi Movement Log sejak cutover. Mulai transaksi melalui menu Scan QR.
                </td>
              </tr>
            ) : (
              filtered.map((l) => (
                <tr key={l.transactionId} className="h-9 hover:bg-slate-50 dark:hover:bg-[#16233A] whitespace-nowrap">
                  <td className="px-3 py-2 font-mono tabular-nums">{l.eventDate}</td>
                  <td className="px-3 py-2 font-mono">{l.toolCode}</td>
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {l.unitId}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{l.transactionId}</td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500 max-w-[160px] truncate">
                    {l.specificationSnapshot || '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{l.machineName || '—'}</td>
                  <td className="px-3 py-2 font-mono">{l.machineId || '—'}</td>
                  <td className="px-3 py-2 font-medium text-amber-600 dark:text-amber-400">{l.activity}</td>
                  <td className="px-3 py-2 font-mono text-right tabular-nums">{l.qty}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{l.cycleId || '—'}</td>
                  <td className="px-3 py-2 font-mono text-[11px]">{l.counter || '—'}</td>
                  <td className="px-3 py-2">{l.pic}</td>
                  <td className="px-3 py-2 text-slate-500 max-w-[220px] truncate">{l.remark || '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
