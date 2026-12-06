import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, Lock, RefreshCw, Search } from 'lucide-react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { useApp } from '../context/AppContext';
import { formatUserError } from '../lib/errors';
import { exportRowsToXlsx } from '../lib/excel';
import { fetchMigrationLiveCounts, fetchMovementLogsPage } from '../services/firestoreService';
import { OFFICIAL_ACTIVITIES, type MovementLog, type OfficialActivity } from '../types/domain';

const PAGE_SIZE = 30;
const FETCH_BATCH_SIZE = 300;

export const MovementLogPage: React.FC = () => {
  const { notify } = useApp();
  const [logs, setLogs] = useState<MovementLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [totalServerCount, setTotalServerCount] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [actFilter, setActFilter] = useState<'ALL' | OfficialActivity>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);

  const loadInitial = async () => {
    setLoading(true);
    try {
      const [pageRes, liveCounts] = await Promise.all([
        fetchMovementLogsPage({ pageSize: FETCH_BATCH_SIZE }),
        fetchMigrationLiveCounts().catch(() => null),
      ]);
      setLogs(pageRes.items);
      setCursor(pageRes.lastDoc);
      setHasMore(pageRes.hasMore);
      if (liveCounts) setTotalServerCount(liveCounts.movementLogs);
    } catch (err) {
      notify(formatUserError(err, 'Gagal memuat Movement Log.'), 'error');
    } finally {
      setLoading(false);
    }
  };

  const loadMore = async () => {
    if (!hasMore || !cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const pageRes = await fetchMovementLogsPage({ pageSize: FETCH_BATCH_SIZE, cursor });
      setLogs((prev) => {
        const seen = new Set(prev.map((x) => x.transactionId));
        const appended = pageRes.items.filter((x) => !seen.has(x.transactionId));
        return [...prev, ...appended];
      });
      setCursor(pageRes.lastDoc);
      setHasMore(pageRes.hasMore);
    } catch (err) {
      notify(formatUserError(err, 'Gagal memuat halaman log berikutnya.'), 'error');
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    loadInitial();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return logs.filter((l) => {
      if (actFilter !== 'ALL' && l.activity !== actFilter) return false;
      const d = (l.eventDate || '').slice(0, 10);
      if (dateFrom && (!d || d < dateFrom)) return false;
      if (dateTo && (!d || d > dateTo)) return false;
      if (!q) return true;
      return (
        l.unitId.toLowerCase().includes(q) ||
        l.toolCode.toLowerCase().includes(q) ||
        (l.specificationSnapshot && l.specificationSnapshot.toLowerCase().includes(q)) ||
        l.transactionId.toLowerCase().includes(q) ||
        l.pic.toLowerCase().includes(q) ||
        (l.cycleId && l.cycleId.toLowerCase().includes(q)) ||
        (l.orderId && l.orderId.toLowerCase().includes(q))
      );
    });
  }, [logs, search, actFilter, dateFrom, dateTo]);

  useEffect(() => {
    setPage(1);
  }, [search, actFilter, dateFrom, dateTo]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, totalPages);
  const pageRows = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  // Export retaining exact 13 official business columns (A-M)
  const exportXlsx = async () => {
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
    const suffix =
      dateFrom || dateTo
        ? `${dateFrom || 'awal'}_sd_${dateTo || 'akhir'}`
        : new Date().toISOString().slice(0, 10);
    try {
      await exportRowsToXlsx(rows, 'Movement Log', `Movement_Log_${suffix}.xlsx`);
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengekspor Movement Log.'), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Movement Log ({filtered.length.toLocaleString('id-ID')})
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
            <span className="inline-flex items-center gap-1.5">
              <Lock className="h-3 w-3 text-amber-500" />
              Histori append-only (13 kolom resmi) — tidak dapat diubah atau dihapus.
            </span>
            <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
              · Menampilkan {filtered.length.toLocaleString('id-ID')} (dimuat{' '}
              {logs.length.toLocaleString('id-ID')}
              {totalServerCount !== null ? ` dari ${totalServerCount.toLocaleString('id-ID')}` : ''})
            </span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={loadInitial}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 text-xs font-medium cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
          <button
            type="button"
            onClick={exportXlsx}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-1.5 text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            Ekspor XLSX
          </button>
        </div>
      </div>

      <div className="flex flex-col lg:flex-row gap-2.5 lg:items-center">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari Unit_ID, Kode, Ukuran/Spesifikasi, ID_Transaksi, Cycle_ID, Order_ID, PIC..."
            className="w-full rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={actFilter}
          onChange={(e) => setActFilter(e.target.value as 'ALL' | OfficialActivity)}
          className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs"
        >
          <option value="ALL">Semua Aktivitas (10)</option>
          {OFFICIAL_ACTIVITIES.map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          <input
            type="date"
            aria-label="Tanggal dari"
            value={dateFrom}
            onChange={(e) => setDateFrom(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-2.5 py-2 font-mono text-xs"
          />
          <span className="text-slate-400">–</span>
          <input
            type="date"
            aria-label="Tanggal sampai"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-2.5 py-2 font-mono text-xs"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="rounded-lg border border-slate-200 dark:border-[#1E2D45] px-2.5 py-2 text-[11px] text-slate-500 hover:text-slate-900 dark:hover:text-slate-100 cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      <div className="exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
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
              pageRows.map((l) => (
                <tr key={l.transactionId} className="h-9 hover:bg-slate-50 dark:hover:bg-[#16233A] whitespace-nowrap">
                  <td className="px-3 py-2 font-mono tabular-nums">{l.eventDate}</td>
                  <td className="px-3 py-2 font-mono">{l.toolCode}</td>
                  <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {l.unitId}
                  </td>
                  <td className="px-3 py-2 font-mono text-[11px] text-slate-500">{l.transactionId}</td>
                  <td
                    className="px-3 py-2 font-mono text-xs font-medium text-slate-800 dark:text-slate-100 max-w-[200px] truncate"
                    title={l.specificationSnapshot || ''}
                  >
                    {l.specificationSnapshot || '—'}
                  </td>
                  <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{l.machineName || '—'}</td>
                  <td className="px-3 py-2 font-mono">{l.machineId || '—'}</td>
                  <td className="px-3 py-2 font-medium text-blue-700 dark:text-cyan-300">{l.activity}</td>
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

      {filtered.length > PAGE_SIZE && (
        <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
          <span className="font-mono">
            Halaman {currentPage} / {totalPages} · Menampilkan {pageRows.length} dari {filtered.length.toLocaleString('id-ID')} baris
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={currentPage <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-1.5 disabled:opacity-40 cursor-pointer"
              aria-label="Halaman sebelumnya"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              disabled={currentPage >= totalPages}
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-1.5 disabled:opacity-40 cursor-pointer"
              aria-label="Halaman berikutnya"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {hasMore && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-4 py-3 text-xs">
          <span className="text-slate-600 dark:text-slate-300 font-mono">
            Dimuat {logs.length.toLocaleString('id-ID')}
            {totalServerCount !== null ? ` dari ${totalServerCount.toLocaleString('id-ID')}` : ''} transaksi server.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadMore}
              disabled={loading || loadingMore}
              className="rounded-xl exec-btn-primary px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {loadingMore ? 'Memuat...' : `Muat +${FETCH_BATCH_SIZE} Berikutnya`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
