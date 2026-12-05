import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Clock,
  Cpu,
  Database,
  Printer,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { GradientKpiCard, InlineSparkline, RankMedal } from '../components/ExecutiveUI';
import { useApp } from '../context/AppContext';
import { fetchMovementLogs } from '../services/firestoreService';
import {
  canEditMaster,
  daysBetween,
  type MovementLog,
  type ToolCategory,
  type ToolStatus,
} from '../types/domain';

interface Props {
  onNavigate: (page: string, unitId?: string, statusFilter?: 'ALL' | ToolStatus) => void;
}

const STATUS_PIE_COLORS: Record<string, string> = {
  'SIAP PAKAI': '#22C55E',
  DIPAKAI: '#7C3AED',
  'MENUNGGU ASAH': '#F59E0B',
  DIASAH: '#2563EB',
  'PERLU CEK': '#F97316',
  SCRAP: '#EF4444',
};

const BAR_PALETTE = ['#2563EB', '#22C55E', '#7C3AED', '#F59E0B', '#06B6D4', '#EC4899'];

const LOC_PIE_COLORS = ['#2563EB', '#22C55E', '#7C3AED', '#F59E0B', '#06B6D4'];

export const DashboardPage: React.FC<Props> = ({ onNavigate }) => {
  const {
    profile,
    theme,
    loadingData,
    lastSyncedAt,
    settings,
    toolUnits,
    toolTypes,
    toolTypeMap,
    machineMap,
    vendors,
    regrindRequests,
    regrindOrders,
    problemActions,
    refreshAll,
  } = useApp();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ToolCategory>('ALL');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [rankMode, setRankMode] = useState<'aging' | 'machines'>('aging');
  const [tableMode, setTableMode] = useState<'brand' | 'vendor'>('brand');
  const [recentLogs, setRecentLogs] = useState<MovementLog[]>([]);

  useEffect(() => {
    let active = true;
    if (toolUnits.length > 0) {
      fetchMovementLogs(450)
        .then((rows) => {
          if (active) setRecentLogs(rows);
        })
        .catch(() => {});
    } else {
      setRecentLogs([]);
    }
    return () => {
      active = false;
    };
  }, [toolUnits.length, lastSyncedAt]);

  const brands = useMemo(() => {
    const set = new Set<string>();
    toolTypes.forEach((t) => {
      const b = (t.brand || t.toolCode.split('-')[0] || 'LAINNYA').trim().toUpperCase();
      if (b) set.add(b);
    });
    return Array.from(set).sort();
  }, [toolTypes]);

  const getBrand = (toolCode: string) => {
    const tt = toolTypeMap[toolCode];
    return ((tt?.brand || toolCode.split('-')[0] || 'LAINNYA').trim().toUpperCase());
  };

  const filteredUnits = useMemo(() => {
    return toolUnits.filter((u) => {
      if (categoryFilter !== 'ALL' && toolTypeMap[u.toolCode]?.toolType !== categoryFilter) {
        return false;
      }
      if (brandFilter !== 'ALL' && getBrand(u.toolCode) !== brandFilter) {
        return false;
      }
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toolUnits, toolTypeMap, categoryFilter, brandFilter]);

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

  // Donut 1: Distribusi Status Unit
  const statusDonutData = useMemo(() => {
    const total = Math.max(1, filteredUnits.length);
    const items = [
      { name: 'Siap Pakai', key: 'SIAP PAKAI', value: counts['SIAP PAKAI'] },
      { name: 'Dipakai', key: 'DIPAKAI', value: counts.DIPAKAI },
      { name: 'Menunggu Asah', key: 'MENUNGGU ASAH', value: counts['MENUNGGU ASAH'] },
      { name: 'Diasah Vendor', key: 'DIASAH', value: counts.DIASAH },
      { name: 'Perlu Cek', key: 'PERLU CEK', value: counts['PERLU CEK'] },
      { name: 'Scrap', key: 'SCRAP', value: counts.SCRAP },
    ].filter((x) => x.value > 0);

    return items.map((it) => ({
      ...it,
      pct: ((it.value / total) * 100).toFixed(1),
      color: STATUS_PIE_COLORS[it.key] || '#64748B',
    }));
  }, [counts, filteredUnits.length]);

  // Bar Chart: Kesiapan Stok (%) per Top 5 Brand
  const brandBarData = useMemo(() => {
    const agg: Record<string, { brand: string; total: number; ready: number }> = {};
    filteredUnits.forEach((u) => {
      if (u.currentStatus === 'SCRAP') return;
      const b = getBrand(u.toolCode);
      if (!agg[b]) agg[b] = { brand: b, total: 0, ready: 0 };
      agg[b].total += 1;
      if (u.currentStatus === 'SIAP PAKAI') agg[b].ready += 1;
    });
    return Object.values(agg)
      .sort((a, b) => b.total - a.total)
      .slice(0, 5)
      .map((x, idx) => ({
        name: x.brand,
        readiness: x.total > 0 ? Math.round((x.ready / x.total) * 100) : 0,
        ready: x.ready,
        total: x.total,
        color: BAR_PALETTE[idx % BAR_PALETTE.length],
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredUnits, toolTypeMap]);

  // Ranked list: Top 5 Aging Units OR Top 5 Active Machines
  const topAgingList = useMemo(() => {
    const combined = [
      ...agingAlerts.waitingOverdue.map((u) => ({
        id: u.unitId,
        label: u.unitId,
        sub: `${u.toolCode} · Tunggu Asah`,
        metric: `${u.days} hr`,
        tone: 'text-amber-600 dark:text-amber-400',
        page: 'scan',
        unitId: u.unitId,
        sort: u.days,
      })),
      ...agingAlerts.vendorOverdue.map((u) => ({
        id: u.unitId,
        label: u.unitId,
        sub: `${u.toolCode} · Vendor ${u.vendorId || '-'}`,
        metric: `${u.days} hr`,
        tone: 'text-rose-600 dark:text-rose-400',
        page: 'scan',
        unitId: u.unitId,
        sort: u.days,
      })),
    ];
    if (combined.length > 0) {
      return combined.sort((a, b) => b.sort - a.sort).slice(0, 5);
    }
    // Fallback to highest regrind count active units when zero overdue
    return filteredUnits
      .filter((u) => u.currentStatus !== 'SCRAP')
      .slice()
      .sort((a, b) => b.regrindCount - a.regrindCount)
      .slice(0, 5)
      .map((u) => ({
        id: u.unitId,
        label: u.unitId,
        sub: `${u.toolCode} · ${u.currentStatus}`,
        metric: `RG ${u.regrindCount}x`,
        tone: 'text-emerald-600 dark:text-emerald-400',
        page: 'scan',
        unitId: u.unitId,
        sort: u.regrindCount,
      }));
  }, [agingAlerts, filteredUnits]);

  const topMachineList = useMemo(() => {
    const mc: Record<string, number> = {};
    filteredUnits.forEach((u) => {
      if (u.currentStatus === 'DIPAKAI' && u.currentMachineId) {
        mc[u.currentMachineId] = (mc[u.currentMachineId] || 0) + 1;
      }
    });
    return Object.entries(mc)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([mid, cnt]) => ({
        id: mid,
        label: mid,
        sub: machineMap[mid]?.machineName || 'Mesin Produksi',
        metric: `${cnt} unit`,
        tone: 'text-blue-600 dark:text-cyan-400',
        page: 'machines',
        unitId: undefined,
      }));
  }, [filteredUnits, machineMap]);

  // Donut 2: Distribusi Lokasi Unit
  const locationDonut = useMemo(() => {
    const map: Record<string, number> = {
      Gudang: 0,
      Mesin: 0,
      Vendor: 0,
      Scrap: 0,
    };
    filteredUnits.forEach((u) => {
      if (u.currentLocation === 'GUDANG') map.Gudang += 1;
      else if (u.currentLocation === 'MESIN') map.Mesin += 1;
      else if (u.currentLocation === 'VENDOR') map.Vendor += 1;
      else if (u.currentLocation === 'SCRAP') map.Scrap += 1;
    });
    const total = Math.max(1, filteredUnits.length);
    return Object.entries(map)
      .filter(([, v]) => v > 0)
      .map(([name, value], i) => ({
        name,
        value,
        pct: ((value / total) * 100).toFixed(1),
        color: LOC_PIE_COLORS[i % LOC_PIE_COLORS.length],
      }));
  }, [filteredUnits]);

  // Real 6-bucket trend sparklines from recentLogs per brand/vendor
  const sparkBuckets = useMemo(() => {
    const months = Array.from(new Set(recentLogs.map((l) => (l.eventDate || '').slice(0, 7)).filter(Boolean)))
      .sort()
      .slice(-6);
    const byBrand: Record<string, number[]> = {};
    const byVendor: Record<string, number[]> = {};
    if (months.length >= 2) {
      recentLogs.forEach((l) => {
        const m = (l.eventDate || '').slice(0, 7);
        const idx = months.indexOf(m);
        if (idx < 0) return;
        const b = getBrand(l.toolCode);
        if (!byBrand[b]) byBrand[b] = new Array(months.length).fill(0);
        byBrand[b][idx] += 1;
        if (l.vendorId) {
          if (!byVendor[l.vendorId]) byVendor[l.vendorId] = new Array(months.length).fill(0);
          byVendor[l.vendorId][idx] += 1;
        }
      });
    }
    return { byBrand, byVendor };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentLogs, toolTypeMap]);

  // Bottom Table: Brand Overview
  const brandOverviewRows = useMemo(() => {
    const agg: Record<
      string,
      { brand: string; total: number; ready: number; used: number; waiting: number; vendor: number; avgRgSum: number }
    > = {};
    filteredUnits.forEach((u) => {
      const b = getBrand(u.toolCode);
      if (!agg[b]) agg[b] = { brand: b, total: 0, ready: 0, used: 0, waiting: 0, vendor: 0, avgRgSum: 0 };
      agg[b].total += 1;
      agg[b].avgRgSum += u.regrindCount || 0;
      if (u.currentStatus === 'SIAP PAKAI') agg[b].ready += 1;
      else if (u.currentStatus === 'DIPAKAI') agg[b].used += 1;
      else if (u.currentStatus === 'MENUNGGU ASAH') agg[b].waiting += 1;
      else if (u.currentStatus === 'DIASAH') agg[b].vendor += 1;
    });
    return Object.values(agg)
      .sort((a, b) => b.total - a.total)
      .slice(0, 6)
      .map((r) => {
        const readyPct = r.total > 0 ? (r.ready / r.total) * 100 : 0;
        const series = sparkBuckets.byBrand[r.brand] || [];
        const hasTrend = series.length >= 2 && series.some((v) => v > 0);
        const positive = hasTrend ? series[series.length - 1] >= series[series.length - 2] : true;
        return {
          key: r.brand,
          col1: r.brand,
          total: r.total,
          col3: `${readyPct.toFixed(1)}%`,
          col4: `${r.ready} (${readyPct.toFixed(0)}%)`,
          col5: `${r.used}`,
          col6: `${r.waiting + r.vendor}`,
          series,
          hasTrend,
          positive,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredUnits, sparkBuckets.byBrand, toolTypeMap]);

  // Bottom Table: Vendor Overview
  const vendorOverviewRows = useMemo(() => {
    return vendors.map((v) => {
      const ords = regrindOrders.filter((o) => o.vendorId === v.vendorId);
      const done = ords.filter((o) => o.status === 'SELESAI').length;
      const open = ords.length - done;
      const inVendorUnits = filteredUnits.filter(
        (u) => u.currentStatus === 'DIASAH' && u.currentVendorId === v.vendorId
      ).length;
      const rate = ords.length > 0 ? (done / ords.length) * 100 : 100;
      const series = sparkBuckets.byVendor[v.vendorId] || [];
      const hasTrend = series.length >= 2 && series.some((val) => val > 0);
      const positive = hasTrend ? series[series.length - 1] >= series[series.length - 2] : true;
      return {
        key: v.vendorId,
        col1: `${v.vendorId} · ${v.vendorName.split(' ').slice(0, 2).join(' ')}`,
        total: ords.length,
        col3: `${rate.toFixed(1)}%`,
        col4: `${done} selesai`,
        col5: `${open} aktif`,
        col6: `${inVendorUnits} unit`,
        series,
        hasTrend,
        positive,
      };
    });
  }, [vendors, regrindOrders, filteredUnits, sparkBuckets.byVendor]);

  const totalDenom = Math.max(1, counts.activeTotal);
  const readyPctNum = ((counts['SIAP PAKAI'] / totalDenom) * 100).toFixed(1);
  const usedPctNum = ((counts.DIPAKAI / totalDenom) * 100).toFixed(1);
  const readyOfTotalPct = ((counts['SIAP PAKAI'] / Math.max(1, filteredUnits.length)) * 100).toFixed(1);
  const hasScrap = counts.SCRAP > 0;
  const hasActiveFilter = categoryFilter !== 'ALL' || brandFilter !== 'ALL';
  const pieStroke = theme === 'dark' ? '#111B2E' : '#FFFFFF';
  const barLabelColor = theme === 'dark' ? '#E2E8F0' : '#334155';
  const isEmptyDb = !loadingData && toolUnits.length === 0;
  const totalAlerts = agingAlerts.waitingOverdue.length + agingAlerts.vendorOverdue.length + openProblems.length;
  const activeRankItems = rankMode === 'aging' ? topAgingList : topMachineList;
  const activeTableRows = tableMode === 'brand' ? brandOverviewRows : vendorOverviewRows;

  return (
    <div className="space-y-5">
      {/* Executive Header Row (mirrors reference: OVERVIEW + subtitle | 2 filter dropdowns + print button) */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            OVERVIEW
          </h1>
          <span className="text-sm text-slate-500 dark:text-slate-400">
            Ringkasan Performa Alat Potong
          </span>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5">
          {/* Dropdown 1: Kategori */}
          <label className="inline-flex flex-col rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 shadow-2xs min-w-[140px]">
            <span className="text-[10px] font-medium text-slate-400 leading-none">Kategori</span>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ToolCategory)}
              className="mt-0.5 bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="ALL" className="dark:bg-[#111B2E]">Semua Alat</option>
              <option value="Saw Blade" className="dark:bg-[#111B2E]">Saw Blade</option>
              <option value="Cutter" className="dark:bg-[#111B2E]">Cutter</option>
            </select>
          </label>

          {/* Dropdown 2: Brand */}
          <label className="inline-flex flex-col rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 shadow-2xs min-w-[130px]">
            <span className="text-[10px] font-medium text-slate-400 leading-none">Brand</span>
            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="mt-0.5 bg-transparent text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none cursor-pointer"
            >
              <option value="ALL" className="dark:bg-[#111B2E]">Semua Brand</option>
              {brands.map((b) => (
                <option key={b} value={b} className="dark:bg-[#111B2E]">
                  {b}
                </option>
              ))}
            </select>
          </label>

          {/* Refresh */}
          <button
            type="button"
            onClick={refreshAll}
            disabled={loadingData}
            title="Segarkan data Firestore"
            className="h-10 px-3 rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[#182640] inline-flex items-center gap-1.5 text-xs font-semibold shadow-2xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Segarkan</span>
          </button>

          {/* Print Icon Button (indigo/violet square button matching reference top-right) */}
          <button
            type="button"
            onClick={() => window.print()}
            title="Cetak ringkasan dashboard"
            aria-label="Cetak ringkasan dashboard"
            className="h-10 w-10 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white inline-flex items-center justify-center shadow-sm transition-colors cursor-pointer shrink-0"
          >
            <Printer className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Empty database onboarding prompt */}
      {isEmptyDb && (
        <div className="exec-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border-blue-500/30">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Database Firestore siap — Data belum diimpor
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
                Buka menu <strong>Administrasi → Impor Master</strong> untuk mengunduh Excel bersih
                (0 error) atau langsung impor paket <strong>Full Clean (2.804 record)</strong> /{' '}
                <strong>Master Saja (777 record)</strong>.
              </p>
            </div>
          </div>
          {canEditMaster(profile?.role) && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="exec-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Buka Impor Data</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 5 Vibrant Gradient KPI Cards (exact 5-column strip from reference) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <GradientKpiCard
          tone="blue"
          icon={Boxes}
          label="TOTAL UNIT AKTIF"
          value={counts.activeTotal.toLocaleString('id-ID')}
          sub={`${filteredUnits.length} total · ${counts['PERLU CEK']} cek · ${counts.SCRAP} scrap`}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'ALL')}
        />
        <GradientKpiCard
          tone="green"
          icon={CheckCircle2}
          label="SIAP PAKAI"
          value={counts['SIAP PAKAI'].toLocaleString('id-ID')}
          sub={`${readyPctNum}% ${hasScrap ? 'dari aktif' : 'Kesiapan'} · GUDANG`}
          trend="up"
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'SIAP PAKAI')}
        />
        <GradientKpiCard
          tone="purple"
          icon={Cpu}
          label="DIPAKAI MESIN"
          value={counts.DIPAKAI.toLocaleString('id-ID')}
          sub={`${usedPctNum}% ${hasScrap ? 'dari aktif' : 'Terpasang'} · MESIN`}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'DIPAKAI')}
        />
        <GradientKpiCard
          tone="orange"
          icon={Clock}
          label="MENUNGGU ASAH"
          value={counts['MENUNGGU ASAH'].toLocaleString('id-ID')}
          sub={`${agingAlerts.waitingOverdue.length} aging > ${settings.waitingAgingLimitDays} hr`}
          trend={agingAlerts.waitingOverdue.length > 0 ? 'down' : 'neutral'}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'MENUNGGU ASAH')}
        />
        <GradientKpiCard
          tone="teal"
          icon={Truck}
          label="DIASAH VENDOR"
          value={counts.DIASAH.toLocaleString('id-ID')}
          sub={`${agingAlerts.vendorOverdue.length} aging > ${settings.vendorAgingLimitDays} hr`}
          trend={agingAlerts.vendorOverdue.length > 0 ? 'down' : 'neutral'}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'DIASAH')}
        />
      </section>

      {/* Middle 3-Column Analytics Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Donut 1: Distribusi Status Unit */}
        <div className="lg:col-span-4 exec-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100">
              DISTRIBUSI STATUS UNIT
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="text-[11px] font-semibold text-blue-600 dark:text-cyan-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              Detail →
            </button>
          </div>

          <div className="flex-1 flex flex-col sm:flex-row lg:flex-row items-center gap-3 min-h-[220px]">
            <div className="relative w-44 h-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusDonutData.length ? statusDonutData : [{ name: 'Kosong', value: 1, color: '#E2E8F0' }]}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={78}
                    paddingAngle={1.5}
                    stroke={pieStroke}
                    strokeWidth={2}
                  >
                    {(statusDonutData.length ? statusDonutData : [{ name: 'Kosong', value: 1, color: '#E2E8F0' }]).map(
                      (entry) => (
                        <Cell key={entry.name} fill={entry.color} />
                      )
                    )}
                  </Pie>
                  <Tooltip
                    formatter={(val, name) => [`${val} unit`, String(name)]}
                    contentStyle={{
                      backgroundColor: '#091432',
                      border: 'none',
                      borderRadius: '10px',
                      fontSize: '12px',
                      color: '#F8FAFC',
                    }}
                  />
                </PieChart>
              </ResponsiveContainer>
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-display text-xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
                  {filteredUnits.length}
                </span>
                <span className="mt-0.5 text-[10px] font-semibold tracking-wider text-slate-400">
                  TOTAL
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2 text-xs">
              {statusDonutData.length === 0 ? (
                <div className="text-slate-400 text-center sm:text-left">Belum ada unit.</div>
              ) : (
                statusDonutData.map((item) => (
                  <div key={item.name} className="flex items-start gap-2 leading-tight">
                    <span
                      className="h-2.5 w-2.5 rounded-full mt-1 shrink-0"
                      style={{ backgroundColor: item.color }}
                    />
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                        {item.name}
                      </div>
                      <div className="font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                        {item.value} ({item.pct}%)
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Vertical Bar Chart: Kesiapan Stok per Brand */}
        <div className="lg:col-span-4 exec-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100">
              KESIAPAN STOK PER BRAND
            </h2>
            <span className="text-[11px] text-slate-400 font-mono">Top 5 (%)</span>
          </div>

          <div className="flex-1 min-h-[220px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={brandBarData} margin={{ top: 22, right: 8, left: -22, bottom: 2 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" vertical={false} />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 11, fill: '#64748B', fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  domain={[0, 100]}
                  ticks={[0, 25, 50, 75, 100]}
                  tickFormatter={(v) => `${v}%`}
                  tick={{ fontSize: 10, fill: '#94A3B8' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  cursor={{ fill: 'rgba(37,99,235,0.06)' }}
                  formatter={(val, _name, ctx) => {
                    const p = ctx?.payload as { ready?: number; total?: number } | undefined;
                    return [`${val}% (${p?.ready ?? 0}/${p?.total ?? 0} siap)`, 'Kesiapan'];
                  }}
                  contentStyle={{
                    backgroundColor: '#091432',
                    border: 'none',
                    borderRadius: '10px',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Bar dataKey="readiness" radius={[8, 8, 2, 2]} maxBarSize={36}>
                  {brandBarData.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                  <LabelList
                    dataKey="readiness"
                    position="top"
                    formatter={(v: unknown) => `${v}%`}
                    style={{ fontSize: 11, fontWeight: 700, fill: barLabelColor }}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Ranked Top 5 Card (Aging / Mesin Aktif) */}
        <div className="lg:col-span-4 exec-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5">
              <Trophy className="h-4 w-4 text-blue-600 dark:text-cyan-400 shrink-0" />
              <span>{rankMode === 'aging' ? 'PRIORITAS AGING' : 'MESIN TERPADAT'}</span>
            </h2>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#0B1220] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setRankMode('aging')}
                className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer transition-colors ${
                  rankMode === 'aging'
                    ? 'bg-white dark:bg-[#1E2D45] text-blue-600 dark:text-cyan-300 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                Aging
              </button>
              <button
                type="button"
                onClick={() => setRankMode('machines')}
                className={`px-2 py-0.5 rounded-md font-semibold cursor-pointer transition-colors ${
                  rankMode === 'machines'
                    ? 'bg-white dark:bg-[#1E2D45] text-blue-600 dark:text-cyan-300 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                Mesin
              </button>
            </div>
          </div>

          <div className="flex-1 divide-y divide-slate-100 dark:divide-[#1E2D45]">
            {activeRankItems.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-400">
                Belum ada data untuk ditampilkan.
              </div>
            ) : (
              activeRankItems.map((it, idx) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => onNavigate(it.page, it.unitId)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] rounded-lg px-1.5 -mx-1.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <RankMedal rank={idx + 1} />
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-slate-800 dark:text-slate-100 truncate">
                        {it.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {it.sub}
                      </div>
                    </div>
                  </div>
                  <span className={`font-mono text-xs font-bold tabular-nums shrink-0 ${it.tone}`}>
                    {it.metric}
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Bottom Asymmetric Row: Performance Table (left 8 cols) + Secondary Donut & Health Card (right 4 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Executive Dark-Navy Header Table with Inline Sparklines */}
        <div className="lg:col-span-8 exec-card p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100">
                {tableMode === 'brand'
                  ? 'RINGKASAN PERFORMA PER BRAND ALAT'
                  : 'RINGKASAN PERFORMA VENDOR ASAH'}
              </h2>
              {tableMode === 'vendor' && hasActiveFilter && (
                <span className="text-[10px] text-slate-400 dark:text-slate-500">
                  (Order global · unit di vendor mengikuti filter)
                </span>
              )}
            </div>
            <div className="inline-flex rounded-lg bg-slate-100 dark:bg-[#0B1220] p-0.5 text-[11px]">
              <button
                type="button"
                onClick={() => setTableMode('brand')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  tableMode === 'brand'
                    ? 'bg-white dark:bg-[#1E2D45] text-blue-600 dark:text-cyan-300 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                Per Brand
              </button>
              <button
                type="button"
                onClick={() => setTableMode('vendor')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  tableMode === 'vendor'
                    ? 'bg-white dark:bg-[#1E2D45] text-blue-600 dark:text-cyan-300 shadow-2xs'
                    : 'text-slate-500'
                }`}
              >
                Per Vendor
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200/80 dark:border-[#1E2D45]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#091432] text-white">
                <tr>
                  <th className="px-4 py-3 font-semibold">
                    {tableMode === 'brand' ? 'BRAND' : 'VENDOR'}
                  </th>
                  <th className="px-3 py-3 font-semibold text-right">
                    {tableMode === 'brand' ? 'TOTAL UNIT' : 'TOTAL ORDER'}
                  </th>
                  <th className="px-3 py-3 font-semibold text-right">
                    {tableMode === 'brand' ? 'RASIO SIAP' : 'SELESAI %'}
                  </th>
                  <th className="px-3 py-3 font-semibold text-right">
                    {tableMode === 'brand' ? 'SIAP PAKAI' : 'ORDER SELESAI'}
                  </th>
                  <th className="px-3 py-3 font-semibold text-right">
                    {tableMode === 'brand' ? 'DIPAKAI' : 'ORDER AKTIF'}
                  </th>
                  <th className="px-3 py-3 font-semibold text-right">
                    {tableMode === 'brand' ? 'SIKLUS ASAH' : 'DI VENDOR'}
                  </th>
                  <th className="px-4 py-3 font-semibold text-center">TREND</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
                {activeTableRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                      Belum ada data untuk ditampilkan.
                    </td>
                  </tr>
                ) : (
                  activeTableRows.map((row) => (
                    <tr
                      key={row.key}
                      className="h-10 hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors"
                    >
                      <td className="px-4 py-2.5 font-display font-bold text-slate-800 dark:text-slate-100 whitespace-nowrap">
                        {row.col1}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                        {row.total}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                        {row.col3}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {row.col4}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {row.col5}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-600 dark:text-slate-300">
                        {row.col6}
                      </td>
                      <td className="px-4 py-2 text-center">
                        {row.hasTrend ? (
                          <InlineSparkline values={row.series} positive={row.positive} />
                        ) : (
                          <span className="font-mono text-[11px] text-slate-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Stacked Column: Secondary Donut + Health & Alert Card */}
        <div className="lg:col-span-4 flex flex-col gap-4">
          {/* Secondary Donut: Rasio Lokasi Unit */}
          <div className="exec-card p-5 flex-1 flex flex-col justify-center">
            <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100 mb-2">
              DISTRIBUSI LOKASI STOK
            </h2>
            <div className="flex items-center gap-4">
              <div className="relative w-32 h-32 shrink-0">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={locationDonut.length ? locationDonut : [{ name: 'Kosong', value: 1, color: '#E2E8F0' }]}
                      dataKey="value"
                      nameKey="name"
                      innerRadius={38}
                      outerRadius={56}
                      paddingAngle={2}
                      stroke={pieStroke}
                      strokeWidth={2}
                    >
                      {(locationDonut.length ? locationDonut : [{ name: 'Kosong', value: 1, color: '#E2E8F0' }]).map(
                        (entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        )
                      )}
                    </Pie>
                    <Tooltip
                      formatter={(val, name) => [`${val} unit`, String(name)]}
                      contentStyle={{
                        backgroundColor: '#091432',
                        border: 'none',
                        borderRadius: '10px',
                        fontSize: '12px',
                        color: '#F8FAFC',
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
                <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                  <span className="font-display text-sm font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
                    {readyOfTotalPct}%
                  </span>
                  <span className="mt-0.5 text-[8px] font-bold tracking-wider text-slate-400">
                    SIAP PAKAI
                  </span>
                </div>
              </div>

              <div className="flex-1 space-y-2 text-xs">
                {locationDonut.map((loc) => (
                  <div key={loc.name} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200 font-medium truncate">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: loc.color }}
                      />
                      <span>{loc.name}</span>
                    </span>
                    <span className="font-mono font-bold tabular-nums text-slate-800 dark:text-slate-100">
                      {loc.pct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Operational Health & Shortcut Card (confirmed preference) */}
          <div className="exec-card p-5 flex items-center justify-between gap-4 bg-gradient-to-br from-white via-white to-blue-50/70 dark:from-[#111B2E] dark:to-[#0F2142]">
            <div className="min-w-0 space-y-1.5">
              <div className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold text-slate-900 dark:text-white">
                {totalAlerts > 0 ? (
                  <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
                ) : (
                  <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0" />
                )}
                <span>{totalAlerts > 0 ? 'Perlu Tindak Lanjut' : 'Operasional Terkendali'}</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                {pendingTickets.length} tiket tumpul · {openProblems.length} problem terbuka ·{' '}
                {agingAlerts.nearMaxRegrind.length} unit mendekati maks regrind.
              </p>
              <div className="pt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('units', undefined, 'MENUNGGU ASAH')}
                  className="exec-btn-primary rounded-lg px-3 py-1.5 text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Clock className="h-3.5 w-3.5" />
                  <span>Unit Menunggu Asah</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate(openProblems.length > 0 ? 'problems' : 'orders')}
                  className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] px-3 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
                >
                  {openProblems.length > 0 ? 'Lihat Problem →' : 'Kontrol Asah →'}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer (matches reference bottom line) */}
      <footer className="pt-1 text-center text-[11px] text-slate-400 dark:text-slate-500">
        Sinkron terakhir {lastSyncedAt || '—'} · Cutover {settings.cutoverDate} · Sumber: Cloud Firestore BladeTrack
      </footer>
    </div>
  );
};
