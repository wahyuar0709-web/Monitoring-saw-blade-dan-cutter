import React, { useEffect, useMemo, useState } from 'react';
import { Download, History, RefreshCw } from 'lucide-react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import {
  EmptyState,
  LoadingState,
  PageHeader,
  PaginationBar,
  SearchInput,
} from '../components/ExecutiveUI';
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
      notify(formatUserError(err, 'Gagal memuat Riwayat Transaksi.'), 'error');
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
      <PageHeader
        title={`Riwayat Transaksi (${filtered.length.toLocaleString('id-ID')})`}
        subtitle={`Catatan keluar-masuk alat yang tersimpan permanen (${logs.length.toLocaleString('id-ID')} dimuat${
          totalServerCount !== null ? ` dari ${totalServerCount.toLocaleString('id-ID')}` : ''
        }).`}
        actions={
          <>
            <button
              type="button"
              onClick={loadInitial}
              disabled={loading}
              className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-medium cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
              <span>Segarkan</span>
            </button>
            <button
              type="button"
              onClick={exportXlsx}
              disabled={filtered.length === 0}
              className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ekspor XLSX</span>
            </button>
          </>
        }
      />

      <div className="flex flex-col lg:flex-row gap-2.5 lg:items-center">
        <SearchInput
          className="flex-1 min-w-[200px]"
          value={search}
          onChange={setSearch}
          placeholder="Cari ID Unit, Kode, Spesifikasi, ID Transaksi, ID Siklus, ID Order, PIC..."
          ariaLabel="Cari ID Unit, Kode, Spesifikasi, ID Transaksi, ID Siklus, ID Order, atau PIC"
        />
        <select
          aria-label="Filter aktivitas transaksi"
          value={actFilter}
          onChange={(e) => setActFilter(e.target.value as 'ALL' | OfficialActivity)}
          className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">Semua Aktivitas</option>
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
            className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
          <span className="text-slate-500 dark:text-slate-400">–</span>
          <input
            type="date"
            aria-label="Tanggal sampai"
            value={dateTo}
            onChange={(e) => setDateTo(e.target.value)}
            className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-2.5 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
          />
          {(dateFrom || dateTo) && (
            <button
              type="button"
              onClick={() => {
                setDateFrom('');
                setDateTo('');
              }}
              className="exec-touch exec-btn-secondary rounded-xl px-2.5 py-2 text-xs cursor-pointer"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Memuat Riwayat Transaksi..." />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={History}
          title="Belum ada riwayat transaksi yang cocok"
          description="Catat aktivitas baru lewat menu Scan QR atau ubah filter tanggal dan pencarian."
        />
      ) : (
        <>
          {/* Mobile card list */}
          <div className="md:hidden space-y-2.5">
            {pageRows.map((l) => (
              <div key={l.transactionId} className="exec-card p-3.5 text-xs space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {l.unitId}{' '}
                      <span className="font-normal text-slate-600 dark:text-slate-400">
                        · {l.toolCode}
                      </span>
                    </div>
                    <div className="font-semibold text-blue-700 dark:text-cyan-300 mt-0.5">
                      {l.activity}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-slate-600 dark:text-slate-400 shrink-0 tabular-nums">
                    {l.eventDate}
                  </span>
                </div>
                {l.specificationSnapshot && (
                  <div className="font-mono text-xs text-slate-800 dark:text-slate-200 break-words">
                    {l.specificationSnapshot}
                  </div>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-xs text-slate-600 dark:text-slate-400">
                  <span>PIC: {l.pic}</span>
                  <span>Qty: {l.qty}</span>
                  {(l.machineId || l.machineName) && (
                    <span>Mesin: {l.machineId || l.machineName}</span>
                  )}
                  {l.cycleId && <span>Siklus: {l.cycleId}</span>}
                  {l.counter && <span>Ctr: {l.counter}</span>}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400 border-t border-slate-100 dark:border-[var(--surface-border)] pt-1.5">
                  <span className="font-mono">{l.transactionId}</span>
                  {l.remark && <span className="break-words">{l.remark}</span>}
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block exec-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <th className="px-3 py-2.5">Tanggal</th>
                  <th className="px-3 py-2.5">Kode Alat</th>
                  <th className="px-3 py-2.5">ID Unit</th>
                  <th className="px-3 py-2.5">ID Transaksi</th>
                  <th className="px-3 py-2.5">Spesifikasi</th>
                  <th className="px-3 py-2.5">Mesin</th>
                  <th className="px-3 py-2.5">Kode Mesin</th>
                  <th className="px-3 py-2.5">Aktivitas</th>
                  <th className="px-3 py-2.5 text-right">Qty</th>
                  <th className="px-3 py-2.5">ID Siklus</th>
                  <th className="px-3 py-2.5">Pemakaian</th>
                  <th className="px-3 py-2.5">PIC</th>
                  <th className="px-3 py-2.5">Keterangan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[var(--surface-border)]">
                {pageRows.map((l) => (
                  <tr key={l.transactionId} className="h-10 hover:bg-slate-50 dark:hover:bg-[#16233A] whitespace-nowrap">
                    <td className="px-3 py-2 font-mono tabular-nums">{l.eventDate}</td>
                    <td className="px-3 py-2 font-mono">{l.toolCode}</td>
                    <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {l.unitId}
                    </td>
                    <td className="px-3 py-2 font-mono text-xs text-slate-600 dark:text-slate-400">
                      {l.transactionId}
                    </td>
                    <td
                      className="px-3 py-2 font-mono text-xs font-medium text-slate-800 dark:text-slate-100 max-w-[200px] truncate"
                      title={l.specificationSnapshot || ''}
                    >
                      {l.specificationSnapshot || '—'}
                    </td>
                    <td className="px-3 py-2 text-slate-700 dark:text-slate-300">{l.machineName || '—'}</td>
                    <td className="px-3 py-2 font-mono">{l.machineId || '—'}</td>
                    <td className="px-3 py-2 font-medium text-blue-700 dark:text-cyan-300">{l.activity}</td>
                    <td className="px-3 py-2 font-mono text-right tabular-nums">{l.qty}</td>
                    <td className="px-3 py-2 font-mono text-xs">{l.cycleId || '—'}</td>
                    <td className="px-3 py-2 font-mono text-xs">{l.counter || '—'}</td>
                    <td className="px-3 py-2">{l.pic}</td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-400 max-w-[220px] truncate">
                      {l.remark || '—'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {filtered.length > PAGE_SIZE && (
            <PaginationBar
              page={currentPage}
              totalPages={totalPages}
              totalItems={filtered.length}
              itemLabel="baris"
              onPageChange={setPage}
            />
          )}
        </>
      )}

      {hasMore && (
        <div className="exec-card flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 px-4 py-3 text-xs">
          <span className="text-slate-700 dark:text-slate-300 font-mono">
            Dimuat {logs.length.toLocaleString('id-ID')}
            {totalServerCount !== null ? ` dari ${totalServerCount.toLocaleString('id-ID')}` : ''} transaksi server.
          </span>
          <button
            type="button"
            onClick={loadMore}
            disabled={loading || loadingMore}
            className="exec-touch rounded-xl exec-btn-primary px-3.5 py-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer"
          >
            {loadingMore ? 'Memuat...' : `Muat +${FETCH_BATCH_SIZE} Berikutnya`}
          </button>
        </div>
      )}
    </div>
  );
};
