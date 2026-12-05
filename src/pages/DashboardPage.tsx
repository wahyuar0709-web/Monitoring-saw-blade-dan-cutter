import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Database,
  QrCode,
  RefreshCw,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useApp } from '../context/AppContext';
import { canEditMaster, daysBetween, STATUS_META, type ToolCategory, type ToolStatus } from '../types/domain';

interface Props {
  onNavigate: (page: string, unitId?: string) => void;
}

const CHART_COLORS: Record<string, string> = {
  'SIAP PAKAI': '#16A34A',
  DIPAKAI: '#38BDF8',
  'MENUNGGU ASAH': '#F59E0B',
  DIASAH: '#818CF8',
  'PERLU CEK': '#F97316',
  SCRAP: '#DC2626',
};

export const DashboardPage: React.FC<Props> = ({ onNavigate }) => {
  const {
    profile,
    loadingData,
    lastSyncedAt,
    settings,
    toolUnits,
    toolTypeMap,
    regrindRequests,
    regrindOrders,
    problemActions,
    approvalRequests,
    offlineDrafts,
    refreshAll,
  } = useApp();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ToolCategory>('ALL');

  const filteredUnits = useMemo(() => {
    if (categoryFilter === 'ALL') return toolUnits;
    return toolUnits.filter((u) => toolTypeMap[u.toolCode]?.toolType === categoryFilter);
  }, [toolUnits, toolTypeMap, categoryFilter]);

  const counts = useMemo(() => {
    const map: Record<ToolStatus, number> = {
      '(BELUM ADA)': 0,
      'SIAP PAKAI': 0,
      DIPAKAI: 0,
      'MENUNGGU ASAH': 0,
      DIASAH: 0,
      'PERLU CEK': 0,
      SCRAP: 0,
    };
    filteredUnits.forEach((u) => {
      if (map[u.currentStatus] !== undefined) map[u.currentStatus] += 1;
    });
    const activeTotal =
      map['SIAP PAKAI'] +
      map.DIPAKAI +
      map['MENUNGGU ASAH'] +
      map.DIASAH +
      map['PERLU CEK'];
    return { ...map, activeTotal };
  }, [filteredUnits]);

  const locCounts = useMemo(() => {
    let gudang = 0;
    let mesin = 0;
    let vendor = 0;
    let scrap = 0;
    filteredUnits.forEach((u) => {
      if (u.currentLocation === 'GUDANG') gudang += 1;
      else if (u.currentLocation === 'MESIN') mesin += 1;
      else if (u.currentLocation === 'VENDOR') vendor += 1;
      else if (u.currentLocation === 'SCRAP') scrap += 1;
    });
    return { gudang, mesin, vendor, scrap };
  }, [filteredUnits]);

  const agingAlerts = useMemo(() => {
    const waitingOverdue: Array<{ unitId: string; toolCode: string; days: number; lastDate: string }> = [];
    const vendorOverdue: Array<{ unitId: string; toolCode: string; days: number; vendorId: string }> = [];
    const nearMaxRegrind: Array<{ unitId: string; toolCode: string; regrind: number; max: number }> = [];

    filteredUnits.forEach((u) => {
      const days = daysBetween(u.lastEventDate) ?? 0;
      if (u.currentStatus === 'MENUNGGU ASAH' && days > settings.waitingAgingLimitDays) {
        waitingOverdue.push({ unitId: u.unitId, toolCode: u.toolCode, days, lastDate: u.lastEventDate });
      }
      if (u.currentStatus === 'DIASAH' && days > settings.vendorAgingLimitDays) {
        vendorOverdue.push({ unitId: u.unitId, toolCode: u.toolCode, days, vendorId: u.currentVendorId });
      }
      if (u.currentStatus !== 'SCRAP') {
        const maxR = toolTypeMap[u.toolCode]?.maxRegrind ?? 4;
        if (maxR > 0 && u.regrindCount >= maxR - 1) {
          nearMaxRegrind.push({ unitId: u.unitId, toolCode: u.toolCode, regrind: u.regrindCount, max: maxR });
        }
      }
    });

    waitingOverdue.sort((a, b) => b.days - a.days);
    vendorOverdue.sort((a, b) => b.days - a.days);
    nearMaxRegrind.sort((a, b) => b.regrind - b.max - (a.regrind - a.max));

    return { waitingOverdue, vendorOverdue, nearMaxRegrind };
  }, [filteredUnits, settings.waitingAgingLimitDays, settings.vendorAgingLimitDays, toolTypeMap]);

  const openProblems = useMemo(
    () => problemActions.filter((p) => p.status !== 'CLOSED'),
    [problemActions]
  );
  const pendingTickets = useMemo(
    () => regrindRequests.filter((r) => r.processStatus === 'BELUM_DICATAT'),
    [regrindRequests]
  );
  const activeOrders = useMemo(
    () => regrindOrders.filter((o) => o.status !== 'SELESAI'),
    [regrindOrders]
  );
  const discrepancyOrders = useMemo(
    () => regrindOrders.filter((o) => o.status === 'DISCREPANCY' || o.status === 'PARSIAL'),
    [regrindOrders]
  );
  const pendingApprovals = useMemo(
    () => approvalRequests.filter((a) => a.status === 'PENDING'),
    [approvalRequests]
  );
  const pendingOffline = useMemo(
    () => offlineDrafts.filter((d) => d.status === 'PENDING_SYNC' || d.status === 'NEEDS_REVIEW'),
    [offlineDrafts]
  );

  const chartData = useMemo(
    () => [
      { name: 'SIAP PAKAI', count: counts['SIAP PAKAI'] },
      { name: 'DIPAKAI', count: counts.DIPAKAI },
      { name: 'MENUNGGU ASAH', count: counts['MENUNGGU ASAH'] },
      { name: 'DIASAH', count: counts.DIASAH },
      { name: 'PERLU CEK', count: counts['PERLU CEK'] },
      { name: 'SCRAP', count: counts.SCRAP },
    ],
    [counts]
  );

  const isEmptyDb = !loadingData && toolUnits.length === 0;

  return (
    <div className="space-y-6">
      {/* Header row with category filter */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Dashboard Operasional
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cutover {settings.cutoverDate} · Sinkron terakhir {lastSyncedAt || '—'}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center rounded-md border border-slate-200 dark:border-[#1E2D45] bg-slate-100 dark:bg-[#111B2E] p-0.5">
            {(['ALL', 'Saw Blade', 'Cutter'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`px-3 py-1 text-xs font-medium rounded transition-colors whitespace-nowrap cursor-pointer ${
                  categoryFilter === cat
                    ? 'bg-white dark:bg-[#1E2D45] text-slate-900 dark:text-amber-400'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {cat === 'ALL' ? 'Semua Kategori' : cat}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={refreshAll}
            disabled={loadingData}
            className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-[#182640] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            Segarkan
          </button>
        </div>
      </div>

      {/* Empty database onboarding prompt */}
      {isEmptyDb && (
        <div className="rounded-lg border border-amber-500/40 bg-amber-50 dark:bg-amber-950/20 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Database className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Database Firestore siap — Master Data belum diimpor
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
                Paket Master Data bersih dari Google Sheets Anda (<strong>72 tipe alat</strong>,{' '}
                <strong>610 Unit_ID</strong>, <strong>18 mesin</strong>, <strong>73 relasi mesin</strong>,{' '}
                dan <strong>4 vendor</strong>) sudah siap diimpor sekali klik tanpa membawa histori
                transaksi lama yang bermasalah.
              </p>
            </div>
          </div>
          {canEditMaster(profile?.role) && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 whitespace-nowrap shrink-0 cursor-pointer"
            >
              Buka Impor Master Data
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Layer 1: Kondisi Saat Ini (KPI Strip) */}
      <section>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {[
            { label: 'Total Aktif', value: counts.activeTotal, sub: `${filteredUnits.length} total`, cls: 'text-slate-900 dark:text-slate-100' },
            { label: 'Siap Pakai', value: counts['SIAP PAKAI'], sub: 'GUDANG', cls: STATUS_META['SIAP PAKAI'].textClass },
            { label: 'Dipakai', value: counts.DIPAKAI, sub: 'MESIN', cls: STATUS_META.DIPAKAI.textClass },
            { label: 'Menunggu Asah', value: counts['MENUNGGU ASAH'], sub: 'GUDANG', cls: STATUS_META['MENUNGGU ASAH'].textClass },
            { label: 'Diasah', value: counts.DIASAH, sub: 'VENDOR', cls: STATUS_META.DIASAH.textClass },
            { label: 'Perlu Cek', value: counts['PERLU CEK'], sub: 'GUDANG', cls: STATUS_META['PERLU CEK'].textClass },
            { label: 'Scrap', value: counts.SCRAP, sub: 'Non-stok', cls: STATUS_META.SCRAP.textClass },
          ].map((k) => (
            <div
              key={k.label}
              className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-3.5"
            >
              <div className="text-xs text-slate-500 dark:text-slate-400 truncate">{k.label}</div>
              <div className={`mt-1.5 font-mono text-2xl font-semibold tabular-nums ${k.cls}`}>
                {loadingData ? '—' : k.value}
              </div>
              <div className="mt-1 text-[11px] text-slate-400 dark:text-slate-500 font-mono">
                {k.sub}
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Chart + Layer 2 Attention Summary */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-stretch">
        <div className="lg:col-span-2 rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Distribusi Status Unit
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Gudang {locCounts.gudang} · Mesin {locCounts.mesin} · Vendor {locCounts.vendor} · Scrap {locCounts.scrap}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline whitespace-nowrap cursor-pointer"
            >
              Lihat Stock Status →
            </button>
          </div>

          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 8, right: 12, left: -16, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.15)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 10, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 11, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(148,163,184,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#0F172A',
                    border: '1px solid #1E2D45',
                    borderRadius: '6px',
                    fontSize: '12px',
                    color: '#F1F5F9',
                  }}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry) => (
                    <Cell key={entry.name} fill={CHART_COLORS[entry.name] || '#64748B'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Layer 2: Masalah & Peringatan */}
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-5 flex flex-col justify-between">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Masalah & Aging
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Indikator operasional yang memerlukan perhatian
            </p>

            <div className="mt-4 divide-y divide-slate-200 dark:divide-[#1E2D45] text-sm">
              {[
                {
                  label: `Tunggu asah > ${settings.waitingAgingLimitDays} hari`,
                  val: agingAlerts.waitingOverdue.length,
                  warn: agingAlerts.waitingOverdue.length > 0,
                  page: 'units',
                },
                {
                  label: `Di vendor > ${settings.vendorAgingLimitDays} hari`,
                  val: agingAlerts.vendorOverdue.length,
                  warn: agingAlerts.vendorOverdue.length > 0,
                  page: 'orders',
                },
                {
                  label: 'Mendekati / maks regrind',
                  val: agingAlerts.nearMaxRegrind.length,
                  warn: agingAlerts.nearMaxRegrind.length > 0,
                  page: 'units',
                },
                {
                  label: 'Order aktif / parsial',
                  val: `${activeOrders.length} (${discrepancyOrders.length} parsial)`,
                  warn: discrepancyOrders.length > 0,
                  page: 'orders',
                },
                {
                  label: 'Tiket tumpul belum dicatat',
                  val: pendingTickets.length,
                  warn: pendingTickets.length > 0,
                  page: 'requests',
                },
                {
                  label: 'Problem & Action terbuka',
                  val: openProblems.length,
                  warn: openProblems.length > 0,
                  page: 'problems',
                },
                ...(settings.requireSpvApproval
                  ? [
                      {
                        label: 'Menunggu approval SPV',
                        val: pendingApprovals.length,
                        warn: pendingApprovals.length > 0,
                        page: 'approvals',
                      },
                    ]
                  : []),
                ...(settings.enableOfflineQueue
                  ? [
                      {
                        label: 'Antrean offline lokal',
                        val: pendingOffline.length,
                        warn: pendingOffline.length > 0,
                        page: 'offline-queue',
                      },
                    ]
                  : []),
              ].map((row) => (
                <button
                  key={row.label}
                  type="button"
                  onClick={() => onNavigate(row.page)}
                  className="w-full py-2.5 flex items-center justify-between text-left hover:text-amber-500 transition-colors cursor-pointer"
                >
                  <span className="text-xs text-slate-600 dark:text-slate-300">{row.label}</span>
                  <span
                    className={`font-mono text-xs font-semibold tabular-nums ${
                      row.warn
                        ? 'text-amber-600 dark:text-amber-400'
                        : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {row.val}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('scan')}
            className="mt-4 w-full inline-flex items-center justify-center gap-2 rounded-md bg-amber-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors cursor-pointer"
          >
            <QrCode className="h-4 w-4" />
            Mulai Scan / Transaksi
          </button>
        </div>
      </div>

      {/* Layer 3: Tindakan Prioritas */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E]">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1E2D45] px-5 py-3.5">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Prioritas Kirim Asah (Aging &gt; {settings.waitingAgingLimitDays} Hari)
            </h2>
            <span className="font-mono text-xs text-amber-500 tabular-nums">
              {agingAlerts.waitingOverdue.length} unit
            </span>
          </div>
          {agingAlerts.waitingOverdue.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Tidak ada unit MENUNGGU ASAH yang melewati batas aging.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-[#1E2D45] text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Unit_ID</th>
                    <th className="px-4 py-2.5 font-medium">Kode</th>
                    <th className="px-4 py-2.5 font-medium">Sejak</th>
                    <th className="px-4 py-2.5 font-medium text-right">Aging</th>
                    <th className="px-4 py-2.5 font-medium text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                  {agingAlerts.waitingOverdue.slice(0, 8).map((u) => (
                    <tr key={u.unitId} className="hover:bg-slate-50 dark:hover:bg-[#16233A]">
                      <td className="px-4 py-2.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                        {u.unitId}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400">
                        {u.toolCode}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                        {u.lastDate || '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono text-right font-semibold text-amber-600 dark:text-amber-400 tabular-nums">
                        {u.days} hr
                      </td>
                      <td className="px-4 py-2.5 text-right">
                        <button
                          type="button"
                          onClick={() => onNavigate('scan', u.unitId)}
                          className="text-amber-600 dark:text-amber-400 hover:underline font-medium cursor-pointer"
                        >
                          Proses
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E]">
          <div className="flex items-center justify-between border-b border-slate-200 dark:border-[#1E2D45] px-5 py-3.5">
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Problem & Action Terbuka
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('problems')}
              className="text-xs font-medium text-amber-600 dark:text-amber-400 hover:underline cursor-pointer"
            >
              Kelola →
            </button>
          </div>
          {openProblems.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Tidak ada masalah terbuka (karat, mismatch spek, discrepancy, atau unit hilang).
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {openProblems.slice(0, 6).map((p) => (
                <div key={p.issueId} className="px-5 py-3 flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <AlertTriangle className="h-3.5 w-3.5 text-orange-500 shrink-0" />
                      <span className="font-mono font-medium text-slate-900 dark:text-slate-100">
                        {p.unitId || p.orderId || p.issueId}
                      </span>
                      <span>·</span>
                      <span>{p.category}</span>
                      <span>·</span>
                      <span>PIC {p.pic}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 truncate">
                      {p.description}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-orange-500 whitespace-nowrap shrink-0">
                    {p.dueDate || p.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
