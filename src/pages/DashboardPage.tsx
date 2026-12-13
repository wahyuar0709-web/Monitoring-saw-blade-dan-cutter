import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Cpu,
  Database,
  FileCheck2,
  FileText,
  FileWarning,
  PackageCheck,
  Printer,
  RefreshCw,
  ShieldAlert,
  Truck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  LabelList,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  GradientKpiCard,
  InlineSparkline,
  MobileSortBar,
  PageHeader,
  SegmentedTabs,
  SortableTh,
} from '../components/ExecutiveUI';
import { Modal } from '../components/Modal';
import { OrderJourneyModal } from '../components/OrderJourneyModal';
import { useApp } from '../context/AppContext';
import { useTableSort } from '../hooks/useTableSort';
import { formatUserError } from '../lib/errors';
import {
  buildMachineUsageAnalytics,
  type MachineUsageSummary,
  type MachineUsageWindow,
} from '../lib/machineUsage';
import { buildRegrindJourney, SOP_STAGE_LEAD_DAYS } from '../lib/regrindJourney';
import { sortByKey } from '../lib/tableSort';
import { fetchAllMovementLogsPaged } from '../services/firestoreService';
import {
  canEditMaster,
  classifyStockLevel,
  daysBetween,
  getVendorSlaLimit,
  type MovementLog,
  type RegrindOrder,
  type ToolCategory,
  type ToolStatus,
} from '../types/domain';

interface Props {
  onNavigate: (
    page: string,
    unitId?: string,
    statusFilter?: 'ALL' | ToolStatus,
    extraFilter?: string
  ) => void;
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

const REGRIND_ACTIVITIES = new Set(['KIRIM KE VENDOR ASAH', 'SELESAI DIASAH']);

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
    machines,
    machineMap,
    toolMachines,
    vendors,
    vendorMap,
    regrindRequests,
    regrindOrders,
    problemActions,
    approvalRequests,
    refreshAll,
  } = useApp();

  const [categoryFilter, setCategoryFilter] = useState<'ALL' | ToolCategory>('ALL');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [barMode, setBarMode] = useState<'machine' | 'sku' | 'brand'>('machine');
  const [machineWindow, setMachineWindow] = useState<MachineUsageWindow>('ALL');
  const [selectedMachineUsage, setSelectedMachineUsage] = useState<MachineUsageSummary | null>(null);
  const [tableMode, setTableMode] = useState<'sku' | 'machine' | 'aging' | 'vendor' | 'brand'>('sku');
  const [journeyTab, setJourneyTab] = useState<'active' | 'returned'>('active');
  const [journeyOrder, setJourneyOrder] = useState<RegrindOrder | null>(null);
  const [recentLogs, setRecentLogs] = useState<MovementLog[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);

  const skuSort = useTableSort<'toolCode' | 'active' | 'ready' | 'used' | 'regrindCycle' | 'level'>();
  const machineSort = useTableSort<
    'machineId' | 'topItem' | 'mountCount' | 'dullCount' | 'currentlyMounted' | 'lastEventDate'
  >();
  const vendorSort = useTableSort<'label' | 'totalOrders' | 'openOrders' | 'inVendorUnits' | 'avgLead' | 'sla'>();
  const brandSort = useTableSort<'brand' | 'total' | 'readyCount' | 'avgRgVal' | 'cycle' | 'scrap'>();

  const orderMap = useMemo(() => {
    const map: Record<string, RegrindOrder> = {};
    regrindOrders.forEach((o) => {
      map[o.orderId] = o;
    });
    return map;
  }, [regrindOrders]);

  useEffect(() => {
    let active = true;
    if (toolUnits.length > 0) {
      setLogsError(null);
      fetchAllMovementLogsPaged(500, 12)
        .then((rows) => {
          if (active) setRecentLogs(rows);
        })
        .catch((err) => {
          if (active) {
            setRecentLogs([]);
            setLogsError(formatUserError(err, 'Gagal memuat histori aktivitas untuk grafik tren.'));
          }
        });
    } else {
      setLogsError(null);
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
    return (tt?.brand || toolCode.split('-')[0] || 'LAINNYA').trim().toUpperCase();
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

  // Active machines per toolCode from toolMachines mapping
  const machinesByToolCode = useMemo(() => {
    const map: Record<string, string[]> = {};
    toolMachines.forEach((tm) => {
      const mc = machineMap[tm.machineId];
      if (mc && !mc.active) return;
      if (!map[tm.toolCode]) map[tm.toolCode] = [];
      if (!map[tm.toolCode].includes(tm.machineId)) {
        map[tm.toolCode].push(tm.machineId);
      }
    });
    return map;
  }, [toolMachines, machineMap]);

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

  // Per-SKU (toolCode) stock health analysis — prevents aggregate readiness blind spots
  const skuHealthList = useMemo(() => {
    const agg: Record<
      string,
      {
        toolCode: string;
        active: number;
        ready: number;
        used: number;
        waiting: number;
        vendor: number;
        check: number;
        scrap: number;
      }
    > = {};

    filteredUnits.forEach((u) => {
      if (!agg[u.toolCode]) {
        agg[u.toolCode] = {
          toolCode: u.toolCode,
          active: 0,
          ready: 0,
          used: 0,
          waiting: 0,
          vendor: 0,
          check: 0,
          scrap: 0,
        };
      }
      const row = agg[u.toolCode];
      if (u.currentStatus === 'SCRAP') {
        row.scrap += 1;
      } else {
        row.active += 1;
        if (u.currentStatus === 'SIAP PAKAI') row.ready += 1;
        else if (u.currentStatus === 'DIPAKAI') row.used += 1;
        else if (u.currentStatus === 'MENUNGGU ASAH') row.waiting += 1;
        else if (u.currentStatus === 'DIASAH') row.vendor += 1;
        else if (u.currentStatus === 'PERLU CEK') row.check += 1;
      }
    });

    return Object.values(agg)
      .filter((r) => r.active > 0)
      .map((r) => {
        const mappedMachines = machinesByToolCode[r.toolCode] || [];
        const tt = toolTypeMap[r.toolCode];
        const readiness = r.active > 0 ? Math.round((r.ready / r.active) * 100) : 0;
        const level = classifyStockLevel(r.ready, r.used, settings.minSafetyStock);
        return {
          ...r,
          specification: tt?.specification || '',
          toolName: tt?.toolName || '',
          readiness,
          regrindCycle: r.waiting + r.vendor,
          level,
          machineIds: mappedMachines,
          machineCount: mappedMachines.length,
        };
      })
      .sort((a, b) => {
        const sev = { KRITIS: 0, TIPIS: 1, AMAN: 2 };
        if (sev[a.level] !== sev[b.level]) return sev[a.level] - sev[b.level];
        if (a.ready !== b.ready) return a.ready - b.ready;
        if (b.used !== a.used) return b.used - a.used;
        return b.active - a.active;
      });
  }, [filteredUnits, machinesByToolCode, settings.minSafetyStock, toolTypeMap]);

  const stockoutSkuCount = useMemo(
    () => skuHealthList.filter((s) => s.level === 'KRITIS').length,
    [skuHealthList]
  );
  const lowStockSkuCount = useMemo(
    () => skuHealthList.filter((s) => s.level === 'TIPIS').length,
    [skuHealthList]
  );

  // Per-vendor SLA aging + waiting aging + near max regrind
  const agingAlerts = useMemo(() => {
    const waitingOverdue: Array<{ unitId: string; toolCode: string; days: number; lastDate: string }> = [];
    const vendorOverdue: Array<{
      unitId: string;
      toolCode: string;
      days: number;
      slaDays: number;
      vendorId: string;
    }> = [];
    const nearMaxRegrind: Array<{ unitId: string; toolCode: string; regrind: number; max: number }> = [];

    filteredUnits.forEach((u) => {
      const days = daysBetween(u.lastEventDate) ?? 0;
      if (u.currentStatus === 'MENUNGGU ASAH' && days > settings.waitingAgingLimitDays) {
        waitingOverdue.push({ unitId: u.unitId, toolCode: u.toolCode, days, lastDate: u.lastEventDate });
      }
      if (u.currentStatus === 'DIASAH') {
        const limit = getVendorSlaLimit(
          u.currentVendorId,
          vendorMap,
          settings.vendorAgingLimitDays
        );
        if (days > limit) {
          vendorOverdue.push({
            unitId: u.unitId,
            toolCode: u.toolCode,
            days,
            slaDays: limit,
            vendorId: u.currentVendorId,
          });
        }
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
  }, [filteredUnits, settings.waitingAgingLimitDays, settings.vendorAgingLimitDays, toolTypeMap, vendorMap]);

  const openProblems = useMemo(
    () => problemActions.filter((p) => p.status !== 'CLOSED'),
    [problemActions]
  );
  const pendingTickets = useMemo(
    () => regrindRequests.filter((r) => r.processStatus === 'BELUM_DICATAT'),
    [regrindRequests]
  );
  const pendingApprovals = useMemo(
    () => approvalRequests.filter((a) => a.status === 'PENDING'),
    [approvalRequests]
  );
  const complianceOrders = useMemo(() => {
    const partialOrDisc = regrindOrders.filter(
      (o) => o.status === 'PARSIAL' || o.status === 'DISCREPANCY'
    );
    const missingBc = regrindOrders.filter(
      (o) =>
        (o.status === 'DI_VENDOR' || o.status === 'PARSIAL') &&
        !String(o.noBc || '').trim()
    );
    const uniqueIds = new Set([...partialOrDisc.map((o) => o.orderId), ...missingBc.map((o) => o.orderId)]);
    return {
      partialOrDiscCount: partialOrDisc.length,
      missingBcCount: missingBc.length,
      totalFlagged: uniqueIds.size,
    };
  }, [regrindOrders]);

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

  // Tren Pemakaian per Mesin (frekuensi pasang/lepas tumpul & item ukuran per mesin)
  const machineUsage = useMemo(
    () =>
      buildMachineUsageAnalytics({
        logs: recentLogs,
        machines,
        machineMap,
        toolTypeMap,
        toolUnits,
        window: machineWindow,
        matchesToolFilter: (code) => {
          if (categoryFilter !== 'ALL' && toolTypeMap[code]?.toolType !== categoryFilter) {
            return false;
          }
          if (brandFilter !== 'ALL' && getBrand(code) !== brandFilter) {
            return false;
          }
          return true;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [recentLogs, machines, machineMap, toolTypeMap, toolUnits, machineWindow, categoryFilter, brandFilter]
  );

  const machineSingleBarData = useMemo(() => {
    return machineUsage.machines
      .filter((m) => m.primaryCount > 0)
      .slice(0, 5)
      .map((m, idx) => ({
        name: m.machineId,
        fullName: `${m.machineId} · ${m.machineName}`,
        count: m.primaryCount,
        topItem: m.topItem
          ? `${m.topItem.specification || m.topItem.toolCode} (${m.topItem.mountCount || m.topItem.dullCount}×)`
          : '—',
        color: BAR_PALETTE[idx % BAR_PALETTE.length],
        summary: m,
      }));
  }, [machineUsage]);

  const skuBarData = useMemo(() => {
    return skuHealthList.slice(0, 5).map((s) => ({
      name: s.toolCode.length > 10 ? s.toolCode.slice(-9) : s.toolCode,
      fullName: s.specification ? `${s.toolCode} · ${s.specification}` : s.toolCode,
      readiness: s.readiness,
      ready: s.ready,
      total: s.active,
      color: s.level === 'KRITIS' ? '#EF4444' : s.level === 'TIPIS' ? '#F59E0B' : '#2563EB',
    }));
  }, [skuHealthList]);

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
        fullName: x.brand,
        readiness: x.total > 0 ? Math.round((x.ready / x.total) * 100) : 0,
        ready: x.ready,
        total: x.total,
        color: BAR_PALETTE[idx % BAR_PALETTE.length],
      }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredUnits, toolTypeMap]);

  const activeBarData = barMode === 'sku' ? skuBarData : brandBarData;

  const barChartTitle =
    barMode === 'machine'
      ? 'Tren Pemakaian per Mesin'
      : barMode === 'sku'
      ? 'Kesiapan SKU Terendah'
      : 'Kesiapan Stok per Brand';

  // Consolidated aging & near-max-regrind priority list for the summary table
  const agingPriorityRows = useMemo(() => {
    const overdue = [
      ...agingAlerts.waitingOverdue.map((u) => ({
        unitId: u.unitId,
        toolCode: u.toolCode,
        specification: toolTypeMap[u.toolCode]?.specification || '',
        statusLabel: 'Menunggu Asah',
        detail: `Sejak ${u.lastDate || '—'}`,
        metric: `${u.days} hari`,
        overdue: true,
        sort: u.days + 1000,
      })),
      ...agingAlerts.vendorOverdue.map((u) => ({
        unitId: u.unitId,
        toolCode: u.toolCode,
        specification: toolTypeMap[u.toolCode]?.specification || '',
        statusLabel: `Vendor ${u.vendorId || '—'}`,
        detail: `SLA ${u.slaDays} hari`,
        metric: `${u.days} hari`,
        overdue: true,
        sort: u.days + 1000,
      })),
    ].sort((a, b) => b.sort - a.sort);

    if (overdue.length > 0) return { isFallback: false, items: overdue.slice(0, 6) };

    return {
      isFallback: true,
      items: filteredUnits
        .filter((u) => u.currentStatus !== 'SCRAP')
        .slice()
        .sort((a, b) => b.regrindCount - a.regrindCount)
        .slice(0, 6)
        .map((u) => ({
          unitId: u.unitId,
          toolCode: u.toolCode,
          specification: toolTypeMap[u.toolCode]?.specification || '',
          statusLabel: u.currentStatus,
          detail: `Maks ${toolTypeMap[u.toolCode]?.maxRegrind ?? 4}x regrind`,
          metric: `RG ${u.regrindCount}x`,
          overdue: false,
          sort: u.regrindCount,
        })),
    };
  }, [agingAlerts, filteredUnits, toolTypeMap]);

  // Honest 6-month regrind volume sparklines (KIRIM KE VENDOR ASAH + SELESAI DIASAH only, neutral blue tone)
  const sparkBuckets = useMemo(() => {
    const regrindLogs = recentLogs.filter((l) => REGRIND_ACTIVITIES.has(l.activity));
    const months = Array.from(
      new Set(regrindLogs.map((l) => (l.eventDate || '').slice(0, 7)).filter(Boolean))
    )
      .sort()
      .slice(-6);
    const byBrand: Record<string, number[]> = {};
    const byVendor: Record<string, number[]> = {};
    if (months.length >= 2) {
      regrindLogs.forEach((l) => {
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
    return { byBrand, byVendor, monthCount: months.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recentLogs, toolTypeMap]);

  // Bottom Table Mode 2: Vendor SLA & Actual Lead Time
  const vendorOverviewRows = useMemo(() => {
    return vendors.map((v) => {
      const ords = regrindOrders.filter((o) => o.vendorId === v.vendorId);
      const doneOrds = ords.filter((o) => o.status === 'SELESAI');
      const open = ords.length - doneOrds.length;
      const inVendorUnits = filteredUnits.filter(
        (u) => u.currentStatus === 'DIASAH' && u.currentVendorId === v.vendorId
      ).length;

      const leadDays: number[] = [];
      doneOrds.forEach((o) => {
        if (o.tglKirim && o.tglTerima) {
          const d = daysBetween(o.tglKirim, o.tglTerima);
          if (d !== null && d >= 0) leadDays.push(d);
        }
      });
      const avgLead =
        leadDays.length > 0
          ? Math.round((leadDays.reduce((a, b) => a + b, 0) / leadDays.length) * 10) / 10
          : null;
      const sla = v.slaProcessDays > 0 ? v.slaProcessDays : settings.vendorAgingLimitDays;
      const onTime = avgLead !== null ? avgLead <= sla : null;
      const series = sparkBuckets.byVendor[v.vendorId] || [];
      const hasTrend = series.length >= 2 && series.some((val) => val > 0);

      return {
        vendorId: v.vendorId,
        label: `${v.vendorId} · ${v.vendorName.split(' ').slice(0, 2).join(' ')}`,
        totalOrders: ords.length,
        openOrders: open,
        inVendorUnits,
        avgLead,
        sla,
        onTime,
        series,
        hasTrend,
      };
    });
  }, [vendors, regrindOrders, filteredUnits, settings.vendorAgingLimitDays, sparkBuckets.byVendor]);

  // Bottom Table Mode 3: Brand Lifecycle & Regrind Quality
  const brandOverviewRows = useMemo(() => {
    const agg: Record<
      string,
      {
        brand: string;
        total: number;
        ready: number;
        waiting: number;
        vendor: number;
        scrap: number;
        rgSum: number;
        maxRgSum: number;
      }
    > = {};
    filteredUnits.forEach((u) => {
      const b = getBrand(u.toolCode);
      if (!agg[b]) {
        agg[b] = { brand: b, total: 0, ready: 0, waiting: 0, vendor: 0, scrap: 0, rgSum: 0, maxRgSum: 0 };
      }
      agg[b].total += 1;
      agg[b].rgSum += u.regrindCount || 0;
      agg[b].maxRgSum += toolTypeMap[u.toolCode]?.maxRegrind ?? 4;
      if (u.currentStatus === 'SIAP PAKAI') agg[b].ready += 1;
      else if (u.currentStatus === 'MENUNGGU ASAH') agg[b].waiting += 1;
      else if (u.currentStatus === 'DIASAH') agg[b].vendor += 1;
      else if (u.currentStatus === 'SCRAP') agg[b].scrap += 1;
    });
    return Object.values(agg)
      .sort((a, b) => b.total - a.total)
      .map((r) => {
        const avgRgNum = r.total > 0 ? r.rgSum / r.total : 0;
        const avgRg = avgRgNum.toFixed(1);
        const avgMax = r.total > 0 ? (r.maxRgSum / r.total).toFixed(1) : '4.0';
        const readyPct = r.total > 0 ? Math.round((r.ready / r.total) * 100) : 0;
        const series = sparkBuckets.byBrand[r.brand] || [];
        const hasTrend = series.length >= 2 && series.some((v) => v > 0);
        return {
          brand: r.brand,
          total: r.total,
          readyCount: r.ready,
          readyText: `${r.ready} (${readyPct}%)`,
          avgRgVal: avgRgNum,
          avgRgText: `${avgRg} / ${avgMax}`,
          scrap: r.scrap,
          cycle: r.waiting + r.vendor,
          series,
          hasTrend,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredUnits, sparkBuckets.byBrand, toolTypeMap]);

  const sortedSkuRows = useMemo(() => {
    const levelOrder = { KRITIS: 1, TIPIS: 2, AMAN: 3 };
    return sortByKey(skuHealthList, skuSort.sort, (s, key) => {
      switch (key) {
        case 'toolCode':
          return s.specification || s.toolCode;
        case 'active':
          return s.active;
        case 'ready':
          return s.ready;
        case 'used':
          return s.used;
        case 'regrindCycle':
          return s.regrindCycle;
        case 'level':
          return levelOrder[s.level];
      }
    }).slice(0, 6);
  }, [skuHealthList, skuSort.sort]);

  const sortedMachineUsageRows = useMemo(() => {
    return sortByKey(machineUsage.machines, machineSort.sort, (m, key) => {
      switch (key) {
        case 'machineId':
          return `${m.machineId} ${m.machineName}`;
        case 'topItem':
          return m.topItem ? `${m.topItem.specification} ${m.topItem.toolCode}` : '';
        case 'mountCount':
          return m.mountCount;
        case 'dullCount':
          return m.dullCount;
        case 'currentlyMounted':
          return m.currentlyMounted;
        case 'lastEventDate':
          return m.lastEventDate;
      }
    }).slice(0, 8);
  }, [machineUsage.machines, machineSort.sort]);

  const sortedVendorOverviewRows = useMemo(() => {
    return sortByKey(vendorOverviewRows, vendorSort.sort, (v, key) => {
      switch (key) {
        case 'label':
          return v.label;
        case 'totalOrders':
          return v.totalOrders;
        case 'openOrders':
          return v.openOrders;
        case 'inVendorUnits':
          return v.inVendorUnits;
        case 'avgLead':
          return v.avgLead;
        case 'sla':
          return v.sla;
      }
    });
  }, [vendorOverviewRows, vendorSort.sort]);

  const sortedBrandOverviewRows = useMemo(() => {
    return sortByKey(brandOverviewRows, brandSort.sort, (b, key) => {
      switch (key) {
        case 'brand':
          return b.brand;
        case 'total':
          return b.total;
        case 'readyCount':
          return b.readyCount;
        case 'avgRgVal':
          return b.avgRgVal;
        case 'cycle':
          return b.cycle;
        case 'scrap':
          return b.scrap;
      }
    }).slice(0, 6);
  }, [brandOverviewRows, brandSort.sort]);

  const totalDenom = Math.max(1, counts.activeTotal);
  const readyPctNum = ((counts['SIAP PAKAI'] / totalDenom) * 100).toFixed(1);
  const usedPctNum = ((counts.DIPAKAI / totalDenom) * 100).toFixed(1);
  const hasScrap = counts.SCRAP > 0;
  const hasActiveFilter = categoryFilter !== 'ALL' || brandFilter !== 'ALL';

  const regrindJourney = useMemo(
    () =>
      buildRegrindJourney({
        units: filteredUnits,
        allUnitsCount: toolUnits.length,
        toolTypeMap,
        requests: regrindRequests,
        orders: regrindOrders,
        logs: recentLogs,
        vendorMap,
        settings,
        hasActiveFilter,
        matchesToolFilter: (code) => {
          if (categoryFilter !== 'ALL' && toolTypeMap[code]?.toolType !== categoryFilter) {
            return false;
          }
          if (brandFilter !== 'ALL' && getBrand(code) !== brandFilter) {
            return false;
          }
          return true;
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      filteredUnits,
      toolUnits.length,
      toolTypeMap,
      regrindRequests,
      regrindOrders,
      recentLogs,
      vendorMap,
      settings,
      hasActiveFilter,
      categoryFilter,
      brandFilter,
    ]
  );

  const pieStroke = theme === 'dark' ? '#111B2E' : '#FFFFFF';
  const barLabelColor = theme === 'dark' ? '#E2E8F0' : '#334155';
  const isEmptyDb = !loadingData && toolUnits.length === 0;

  // Dynamic top priority CTA in Compliance & Action Queue footer
  const primaryAction = useMemo(() => {
    if (stockoutSkuCount > 0) {
      return {
        label: `Cek ${stockoutSkuCount} Kode Kritis`,
        icon: AlertOctagon,
        onClick: () => onNavigate('stock', undefined, undefined, 'KRITIS'),
      };
    }
    if (pendingApprovals.length > 0) {
      return {
        label: `Tinjau ${pendingApprovals.length} Persetujuan`,
        icon: ClipboardCheck,
        onClick: () => onNavigate('approvals'),
      };
    }
    if (counts['PERLU CEK'] > 0) {
      return {
        label: `Periksa ${counts['PERLU CEK']} Hold QC`,
        icon: ShieldAlert,
        onClick: () => onNavigate('units', undefined, 'PERLU CEK'),
      };
    }
    return {
      label: 'Unit Menunggu Asah',
      icon: Clock,
      onClick: () => onNavigate('units', undefined, 'MENUNGGU ASAH'),
    };
  }, [stockoutSkuCount, pendingApprovals.length, counts, onNavigate]);

  const PrimaryActionIcon = primaryAction.icon;

  // Compliance & Action Queue rows (consolidated)
  const actionQueueRows = [
    {
      key: 'stockout',
      label: 'Stok Siap = 0 (Risiko Line Stop)',
      count: stockoutSkuCount,
      sub: lowStockSkuCount > 0 ? `+${lowStockSkuCount} tipis` : undefined,
      icon: AlertOctagon,
      tone: stockoutSkuCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400',
      onClick: () => onNavigate('stock', undefined, undefined, stockoutSkuCount > 0 ? 'KRITIS' : 'ALL'),
    },
    {
      key: 'quarantine',
      label: 'Hold QC / Perlu Pemeriksaan',
      count: counts['PERLU CEK'],
      icon: ShieldAlert,
      tone: counts['PERLU CEK'] > 0 ? 'text-orange-700 dark:text-orange-400' : 'text-slate-600 dark:text-slate-400',
      onClick: () => onNavigate('units', undefined, 'PERLU CEK'),
    },
    {
      key: 'approvals',
      label: 'Menunggu Persetujuan SPV',
      count: pendingApprovals.length,
      icon: ClipboardCheck,
      tone: pendingApprovals.length > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400',
      onClick: () => onNavigate('approvals'),
    },
    {
      key: 'orders-bc',
      label: 'Order Parsial / Tanpa No. BC',
      count: complianceOrders.totalFlagged,
      sub:
        complianceOrders.missingBcCount > 0
          ? `${complianceOrders.missingBcCount} tanpa BC`
          : undefined,
      icon: FileWarning,
      tone:
        complianceOrders.totalFlagged > 0
          ? 'text-indigo-700 dark:text-cyan-400'
          : 'text-slate-600 dark:text-slate-400',
      onClick: () =>
        onNavigate(
          'orders',
          undefined,
          undefined,
          complianceOrders.totalFlagged > 0 ? 'COMPLIANCE' : 'OPEN'
        ),
    },
    {
      key: 'problems',
      label: 'Masalah & Tindakan Terbuka',
      count: openProblems.length,
      icon: AlertTriangle,
      tone: openProblems.length > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400',
      onClick: () => onNavigate('problems'),
    },
  ];

  return (
    <div className="space-y-5">
      {/* Header + Inline Filter Controls */}
      <PageHeader
        title="Ringkasan"
        subtitle="Ringkasan ketersediaan alat potong, progres pengasahan, dan tindak lanjut."
        actions={
          <div className="no-print flex flex-wrap items-center gap-2">
            <select
              id="dash-category"
              aria-label="Filter kategori alat"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ToolCategory)}
              className="h-10 rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <option value="ALL">Semua Kategori</option>
              <option value="Saw Blade">Saw Blade</option>
              <option value="Cutter">Cutter</option>
            </select>

            <select
              id="dash-brand"
              aria-label="Filter brand alat"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="h-10 rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
            >
              <option value="ALL">Semua Brand</option>
              {brands.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={refreshAll}
              disabled={loadingData}
              title="Segarkan data"
              className="exec-touch exec-btn-secondary h-10 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Segarkan</span>
            </button>

            <button
              type="button"
              onClick={() => window.print()}
              title="Cetak ringkasan"
              aria-label="Cetak ringkasan dashboard"
              className="exec-touch exec-btn-secondary h-10 w-10 rounded-xl inline-flex items-center justify-center cursor-pointer shrink-0"
            >
              <Printer className="h-4 w-4" />
            </button>
          </div>
        }
      />

      {logsError && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>{logsError}</span>
          </span>
          <button
            type="button"
            onClick={() => setLogsError(null)}
            className="exec-touch font-semibold hover:underline cursor-pointer px-2"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Empty database onboarding prompt */}
      {isEmptyDb && (
        <div className="exec-card p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 border-blue-500/30">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-500/15 text-blue-700 dark:text-cyan-400 flex items-center justify-center shrink-0">
              <Database className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Sistem Siap — Data Master Belum Dimuat
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
                Buka menu <strong>Administrasi — Impor Master</strong> untuk menarik data Google Sheets
                atau mengimpor data awal pabrik.
              </p>
            </div>
          </div>
          {canEditMaster(profile?.role) && (
            <button
              type="button"
              onClick={() => onNavigate('admin')}
              className="exec-touch exec-btn-primary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Buka Impor Data</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* 5 Core KPI Cards */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <GradientKpiCard
          tone="blue"
          icon={Boxes}
          label="Total Unit Aktif"
          value={counts.activeTotal.toLocaleString('id-ID')}
          sub={
            stockoutSkuCount > 0
              ? `${stockoutSkuCount} tipe siap 0 · ${counts['PERLU CEK']} hold QC`
              : `${skuHealthList.length} tipe aktif · ${counts.SCRAP} scrap`
          }
          trend={stockoutSkuCount > 0 ? 'down' : 'neutral'}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'ALL')}
        />
        <GradientKpiCard
          tone="green"
          icon={CheckCircle2}
          label="Siap Pakai"
          value={counts['SIAP PAKAI'].toLocaleString('id-ID')}
          sub={`${readyPctNum}% ${hasScrap ? 'dari unit aktif' : 'kesiapan gudang'}`}
          trend="up"
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'SIAP PAKAI')}
        />
        <GradientKpiCard
          tone="purple"
          icon={Cpu}
          label="Dipakai Mesin"
          value={counts.DIPAKAI.toLocaleString('id-ID')}
          sub={`${usedPctNum}% terpasang di mesin`}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'DIPAKAI')}
        />
        <GradientKpiCard
          tone="orange"
          icon={Clock}
          label="Menunggu Asah"
          value={counts['MENUNGGU ASAH'].toLocaleString('id-ID')}
          sub={`${agingAlerts.waitingOverdue.length} lewat > ${settings.waitingAgingLimitDays} hari`}
          trend={agingAlerts.waitingOverdue.length > 0 ? 'down' : 'neutral'}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'MENUNGGU ASAH')}
        />
        <GradientKpiCard
          tone="teal"
          icon={Truck}
          label="Diasah Vendor"
          value={counts.DIASAH.toLocaleString('id-ID')}
          sub={`${agingAlerts.vendorOverdue.length} melewati SLA vendor`}
          trend={agingAlerts.vendorOverdue.length > 0 ? 'down' : 'neutral'}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'DIASAH')}
        />
      </section>

      {/* Alur Pengasahan (6 Tahap Bersih) */}
      <section className="exec-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Alur Pengasahan
              </h2>
              {regrindJourney.summary.avgLeadTimeDays !== null && (
                <span className="font-mono text-xs font-semibold text-blue-700 dark:text-cyan-400">
                  Vendor {regrindJourney.summary.avgLeadTimeDays} hari
                </span>
              )}
              {regrindJourney.summary.avgTotalCycleDays !== null && (
                <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  · Siklus penuh {regrindJourney.summary.avgTotalCycleDays} hari
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Pantau jumlah unit di tiap tahapan dari gudang tumpul hingga kembali siap pakai. Klik tahap untuk filter atau baris order untuk melihat linimasa.
            </p>
          </div>

          <SegmentedTabs
            ariaLabel="Filter daftar perjalanan pengasahan"
            value={journeyTab}
            onChange={setJourneyTab}
            tabs={[
              { id: 'active', label: 'Berjalan', count: regrindJourney.activeItems.length },
              { id: 'returned', label: 'Kembali ke Pabrik', count: regrindJourney.returnedItems.length },
            ]}
          />
        </div>

        {/* 6 Clean Stage Tiles */}
        <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-2.5">
          {[
            {
              step: '01',
              title: 'Antrean Asah (Gudang)',
              value: regrindJourney.summary.antreAsahCount,
              unitLabel: 'unit',
              sub:
                regrindJourney.summary.antreOverdueCount > 0
                  ? `${regrindJourney.summary.antreOverdueCount} lewat batas tunggu`
                  : `${regrindJourney.summary.tiketTumpulCount} permintaan · ${regrindJourney.summary.antreUnplannedCount} belum PR`,
              icon: Clock,
              toneClass: 'text-amber-800 dark:text-amber-300',
              isAlert: regrindJourney.summary.antreOverdueCount > 0 || regrindJourney.summary.tiketTumpulCount > 0,
              onClick: () =>
                onNavigate(
                  regrindJourney.summary.tiketTumpulCount > 0 ? 'requests' : 'units',
                  undefined,
                  regrindJourney.summary.tiketTumpulCount > 0 ? undefined : 'MENUNGGU ASAH'
                ),
            },
            {
              step: '02',
              title: 'Tunggu No. PO',
              value: regrindJourney.summary.prToPoUnitCount,
              unitLabel: `unit · ${regrindJourney.summary.prToPoOrderCount} order`,
              sub:
                regrindJourney.summary.prToPoOverdueCount > 0
                  ? `${regrindJourney.summary.prToPoOverdueCount} lewat Std ${SOP_STAGE_LEAD_DAYS.PR_TO_PO} hr`
                  : regrindJourney.summary.prToPoMaxAgeDays !== null
                  ? `Terlama ${regrindJourney.summary.prToPoMaxAgeDays} hari`
                  : `Std ${SOP_STAGE_LEAD_DAYS.PR_TO_PO} hari`,
              icon: FileText,
              toneClass: 'text-slate-700 dark:text-slate-300',
              isAlert: regrindJourney.summary.prToPoOverdueCount > 0,
              onClick: () => onNavigate('orders', undefined, undefined, 'STAGE:PR_TO_PO'),
            },
            {
              step: '03',
              title: 'Proses Bea Cukai',
              value: regrindJourney.summary.eximBcUnitCount,
              unitLabel: `unit · ${regrindJourney.summary.eximBcOrderCount} order`,
              sub:
                regrindJourney.summary.eximBcOverdueCount > 0
                  ? `${regrindJourney.summary.eximBcOverdueCount} lewat Std ${SOP_STAGE_LEAD_DAYS.EXIM_BC} hr`
                  : regrindJourney.summary.eximBcMaxAgeDays !== null
                  ? `Terlama ${regrindJourney.summary.eximBcMaxAgeDays} hari`
                  : `Std ${SOP_STAGE_LEAD_DAYS.EXIM_BC} hari`,
              icon: FileCheck2,
              toneClass: 'text-indigo-700 dark:text-indigo-400',
              isAlert: regrindJourney.summary.eximBcOverdueCount > 0,
              onClick: () => onNavigate('orders', undefined, undefined, 'STAGE:EXIM_BC'),
            },
            {
              step: '04',
              title: 'Siap Diambil Vendor',
              value: regrindJourney.summary.pickupUnitCount,
              unitLabel: `unit · ${regrindJourney.summary.pickupOrderCount} order`,
              sub:
                regrindJourney.summary.pickupOverdueCount > 0
                  ? `${regrindJourney.summary.pickupOverdueCount} lewat Std ${SOP_STAGE_LEAD_DAYS.READY_PICKUP} hr`
                  : regrindJourney.summary.pickupMaxAgeDays !== null
                  ? `Terlama ${regrindJourney.summary.pickupMaxAgeDays} hari`
                  : `Std ${SOP_STAGE_LEAD_DAYS.READY_PICKUP} hari`,
              icon: ClipboardCheck,
              toneClass: 'text-violet-700 dark:text-violet-400',
              isAlert: regrindJourney.summary.pickupOverdueCount > 0,
              onClick: () => onNavigate('orders', undefined, undefined, 'STAGE:READY_PICKUP'),
            },
            {
              step: '05',
              title: 'Diasah Vendor',
              value: regrindJourney.summary.diasahVendorCount,
              unitLabel: `unit · ${regrindJourney.summary.openVendorOrdersCount} order`,
              sub:
                regrindJourney.summary.vendorOverdueCount > 0
                  ? `${regrindJourney.summary.vendorOverdueCount} unit lewat SLA`
                  : regrindJourney.summary.vendorMaxAgeDays !== null
                  ? `Terlama ${regrindJourney.summary.vendorMaxAgeDays} hari`
                  : `${regrindJourney.summary.openVendorOrdersCount} order aktif`,
              icon: Truck,
              toneClass: 'text-blue-700 dark:text-cyan-400',
              isAlert:
                regrindJourney.summary.vendorOverdueCount > 0 ||
                regrindJourney.summary.discrepancyOrderCount > 0,
              onClick: () => onNavigate('units', undefined, 'DIASAH'),
            },
            {
              step: '06',
              title: 'Kembali ke Pabrik',
              value:
                regrindJourney.summary.returnedUnitCount > 0
                  ? regrindJourney.summary.returnedUnitCount
                  : regrindJourney.summary.completedOrderCount,
              unitLabel: regrindJourney.summary.returnedUnitCount > 0 ? 'unit' : 'order',
              sub:
                regrindJourney.summary.returnedCheckCount > 0
                  ? `${regrindJourney.summary.returnedReadyCount} siap · ${regrindJourney.summary.returnedCheckCount} QC`
                  : `${regrindJourney.summary.completedOrderCount} order selesai`,
              icon: PackageCheck,
              toneClass: 'text-emerald-700 dark:text-emerald-400',
              isAlert: regrindJourney.summary.returnedCheckCount > 0,
              onClick: () => onNavigate('orders', undefined, undefined, 'SELESAI'),
            },
          ].map((st) => {
            const StepIcon = st.icon;
            return (
              <button
                key={st.step}
                type="button"
                onClick={st.onClick}
                className="w-full text-left rounded-xl border border-slate-200 dark:border-[var(--surface-border)] hover:border-blue-400/70 dark:hover:border-cyan-500/50 bg-slate-50/70 dark:bg-[#0B1220] hover:bg-white dark:hover:bg-[#16233A] p-3.5 transition-colors cursor-pointer space-y-1.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    {st.step}
                  </span>
                  <StepIcon className={`h-3.5 w-3.5 shrink-0 ${st.toneClass}`} aria-hidden="true" />
                </div>
                <div className="font-display text-xs font-bold text-slate-900 dark:text-white truncate">
                  {st.title}
                </div>
                <div className="flex items-baseline gap-1.5 flex-wrap pt-0.5">
                  <span className={`font-display text-lg font-extrabold tabular-nums ${st.toneClass}`}>
                    {st.value.toLocaleString('id-ID')}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                    {st.unitLabel}
                  </span>
                </div>
                <div
                  className={`text-[11px] truncate ${
                    st.isAlert
                      ? 'text-rose-700 dark:text-rose-400 font-semibold'
                      : 'text-slate-600 dark:text-slate-400'
                  }`}
                  title={st.sub}
                >
                  {st.sub}
                </div>
              </button>
            );
          })}
        </div>

        {/* Live Trace List: Active vs Returned to PT */}
        <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] overflow-hidden">
          {journeyTab === 'active' ? (
            regrindJourney.activeItems.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-600 dark:text-slate-400 bg-white dark:bg-[var(--surface-bg)]">
                Tidak ada unit atau order yang sedang dalam antrean pengasahan saat ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                {regrindJourney.activeItems.slice(0, 6).map((item) => {
                  const linkedOrder = item.orderId ? orderMap[item.orderId] : undefined;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        if (linkedOrder) {
                          setJourneyOrder(linkedOrder);
                        } else {
                          onNavigate(item.navPage, item.navUnitId, item.navStatusFilter);
                        }
                      }}
                      className="w-full px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`font-mono text-xs font-bold w-24 shrink-0 ${
                            item.stageStep === 1
                              ? 'text-rose-700 dark:text-rose-400'
                              : item.stageStep === 2
                              ? 'text-amber-800 dark:text-amber-300'
                              : item.stageStep === 3
                              ? 'text-indigo-700 dark:text-indigo-300'
                              : item.stageStep === 5
                              ? 'text-orange-700 dark:text-orange-400'
                              : 'text-blue-700 dark:text-cyan-400'
                          }`}
                        >
                          {item.stageLabel}
                        </span>
                        <div className="min-w-0">
                          <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {item.title}
                          </div>
                          <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                            {item.subtitle}
                          </div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3 shrink-0 font-mono text-xs sm:text-right">
                        <span className="text-slate-700 dark:text-slate-300 font-semibold">
                          {item.qtyText}
                        </span>
                        <span className="text-slate-600 dark:text-slate-400">{item.date || '—'}</span>
                        <span
                          className={`font-bold tabular-nums ${
                            item.isOverdue
                              ? 'text-rose-700 dark:text-rose-400'
                              : 'text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {item.overdueLabel || (item.ageDays !== null ? `${item.ageDays} hari` : '—')}
                        </span>
                        {linkedOrder && (
                          <span className="text-xs font-semibold text-blue-700 dark:text-cyan-400 hidden md:inline-flex items-center gap-1">
                            Alur
                            <ArrowRight className="h-3 w-3" aria-hidden="true" />
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )
          ) : regrindJourney.returnedItems.length === 0 ? (
            <div className="px-4 py-6 text-center text-xs text-slate-600 dark:text-slate-400 bg-white dark:bg-[var(--surface-bg)]">
              Belum ada riwayat unit kembali dari vendor atau order selesai yang tercatat.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
              {regrindJourney.returnedItems.slice(0, 6).map((item) => {
                const linkedOrder = item.orderId ? orderMap[item.orderId] : undefined;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      if (linkedOrder) {
                        setJourneyOrder(linkedOrder);
                      } else {
                        onNavigate(item.navPage, item.navUnitId);
                      }
                    }}
                    className="w-full px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors cursor-pointer"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {item.title}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 shrink-0 font-mono text-xs">
                      <span className="text-slate-700 dark:text-slate-300 font-semibold">
                        {item.qtyText}
                      </span>
                      <span className="text-slate-600 dark:text-slate-400">
                        {item.tumpulDate
                          ? `Tumpul ${item.tumpulDate} s/d Pabrik ${item.returnDate}`
                          : item.sentDate
                          ? `Kirim ${item.sentDate} s/d Pabrik ${item.returnDate}`
                          : `Kembali Pabrik ${item.returnDate}`}
                      </span>
                      {(item.leadTimeDays !== null || item.totalCycleDays !== null) && (
                        <span className="text-slate-700 dark:text-slate-200 font-semibold tabular-nums">
                          (
                          {item.leadTimeDays !== null ? `${item.leadTimeDays} hr vendor` : ''}
                          {item.leadTimeDays !== null && item.totalCycleDays !== null ? ' · ' : ''}
                          {item.totalCycleDays !== null ? `${item.totalCycleDays} hr siklus` : ''}
                          )
                        </span>
                      )}
                      <span
                        className={`font-bold ${
                          item.outcomeTone === 'ready' || item.outcomeTone === 'done'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : item.outcomeTone === 'check'
                            ? 'text-orange-700 dark:text-orange-400'
                            : 'text-rose-700 dark:text-rose-400'
                        }`}
                      >
                        {item.outcomeLabel}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {/* Row 1: Two Clear Charts (Status Distribution + Readiness) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Donut: Distribusi Status Unit */}
        <div className="lg:col-span-5 exec-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-3">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
              Distribusi Status Unit
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('stock')}
              className="exec-touch inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Lihat Stok</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>

          <div className="flex-1 flex flex-col sm:flex-row items-center gap-5 min-h-[220px]">
            <div className="relative w-44 h-44 shrink-0">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={statusDonutData.length ? statusDonutData : [{ name: 'Kosong', value: 1, color: '#E2E8F0' }]}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={50}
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
                <span className="mt-0.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  Total Unit
                </span>
              </div>
            </div>

            <div className="flex-1 w-full grid grid-cols-2 sm:grid-cols-1 gap-2.5 text-xs">
              {statusDonutData.length === 0 ? (
                <div className="text-slate-600 dark:text-slate-400">Belum ada unit.</div>
              ) : (
                statusDonutData.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => onNavigate('units', undefined, item.key as ToolStatus)}
                    className="flex items-center justify-between gap-2 text-left rounded-lg px-2 py-1 -mx-2 hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      <span className="font-medium text-slate-800 dark:text-slate-100 truncate">
                        {item.name}
                      </span>
                    </span>
                    <span className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                      {item.value} ({item.pct}%)
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Chart Card: Tren Pemakaian per Mesin | Kesiapan SKU | Kesiapan Brand */}
        <div className="lg:col-span-7 exec-card p-5 flex flex-col">
          <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
            <div className="min-w-0">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white truncate">
                {barChartTitle}
              </h2>
              {barMode === 'machine' && (
                <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                  {machineUsage.metricActivity === 'DIPASANG KE MESIN'
                    ? 'Frekuensi pasang alat ke mesin'
                    : 'Frekuensi lepas tumpul dari mesin'}{' '}
                  · {machineUsage.totalMounts} pasang · {machineUsage.totalDulls} tumpul
                </p>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {barMode === 'machine' && (
                <select
                  aria-label="Rentang waktu tren pemakaian mesin"
                  value={machineWindow}
                  onChange={(e) => setMachineWindow(e.target.value as MachineUsageWindow)}
                  className="h-8 rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[#0B1220] px-2.5 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
                >
                  <option value="ALL">Histori (6 Bln)</option>
                  <option value="90D">90 Hari</option>
                  <option value="30D">30 Hari</option>
                </select>
              )}
              <SegmentedTabs
                ariaLabel="Mode grafik analisis dashboard"
                value={barMode}
                onChange={setBarMode}
                tabs={[
                  { id: 'machine', label: 'Pemakaian Mesin' },
                  { id: 'sku', label: 'SKU' },
                  { id: 'brand', label: 'Brand' },
                ]}
              />
            </div>
          </div>

          {barMode === 'machine' ? (
            <div className="flex-1 flex flex-col justify-between gap-3">
              {machineUsage.machines.filter((m) => m.primaryCount > 0).length === 0 ? (
                <div className="min-h-[210px] flex items-center justify-center text-center px-4 text-xs text-slate-600 dark:text-slate-400">
                  Belum ada histori pasang atau lepas tumpul per mesin pada rentang waktu ini.
                </div>
              ) : (
                <>
                  <div className="h-[175px] w-full">
                    {machineUsage.granularity !== 'single' && machineUsage.chartSeries.length > 0 ? (
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={machineUsage.chartPoints}
                          margin={{ top: 10, right: 12, left: -20, bottom: 2 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="rgba(148,163,184,0.18)"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="label"
                            tick={{ fontSize: 11, fill: '#64748B', fontWeight: 600 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: '#64748B' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            content={({ active, label, payload }) => {
                              if (!active || !payload || payload.length === 0) return null;
                              const sortedPayload = payload
                                .slice()
                                .sort((a, b) => Number(b.value || 0) - Number(a.value || 0));
                              return (
                                <div className="rounded-xl bg-[#091432] px-3 py-2.5 text-xs text-slate-100 shadow-lg space-y-1 max-w-[280px]">
                                  <div className="font-mono font-bold text-cyan-300 border-b border-slate-700 pb-1">
                                    Periode {String(label)}
                                  </div>
                                  {sortedPayload.map((entry) => {
                                    const meta = machineUsage.chartSeries.find(
                                      (s) => s.machineId === entry.dataKey
                                    );
                                    return (
                                      <div key={String(entry.dataKey)} className="space-y-0.5">
                                        <div className="flex items-center justify-between gap-3">
                                          <span className="inline-flex items-center gap-1.5 font-mono font-semibold truncate">
                                            <span
                                              className="h-2 w-2 rounded-full shrink-0"
                                              style={{ backgroundColor: entry.color || '#38BDF8' }}
                                            />
                                            {meta ? `${meta.machineId} · ${meta.machineName}` : String(entry.name)}
                                          </span>
                                          <span className="font-mono font-bold tabular-nums shrink-0">
                                            {entry.value}×
                                          </span>
                                        </div>
                                        {meta && (
                                          <div className="font-mono text-[11px] text-slate-300 pl-3.5 truncate">
                                            Terbanyak: {meta.topItemLabel}
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                </div>
                              );
                            }}
                          />
                          {machineUsage.chartSeries.map((s) => (
                            <Line
                              key={s.machineId}
                              type="monotone"
                              dataKey={s.machineId}
                              name={s.machineId}
                              stroke={s.color}
                              strokeWidth={2.25}
                              dot={{ r: 3, strokeWidth: 1.5 }}
                              activeDot={{ r: 5 }}
                            />
                          ))}
                        </LineChart>
                      </ResponsiveContainer>
                    ) : (
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart
                          data={machineSingleBarData}
                          margin={{ top: 20, right: 8, left: -20, bottom: 2 }}
                        >
                          <CartesianGrid
                            strokeDasharray="3 3"
                            stroke="rgba(148,163,184,0.18)"
                            vertical={false}
                          />
                          <XAxis
                            dataKey="name"
                            tick={{ fontSize: 11, fill: '#64748B', fontWeight: 600 }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <YAxis
                            allowDecimals={false}
                            tick={{ fontSize: 11, fill: '#64748B' }}
                            axisLine={false}
                            tickLine={false}
                          />
                          <Tooltip
                            cursor={{ fill: 'rgba(37,99,235,0.06)' }}
                            labelFormatter={(_label, payload) => {
                              const p = payload?.[0]?.payload as { fullName?: string } | undefined;
                              return p?.fullName || String(_label);
                            }}
                            formatter={(val, _name, ctx) => {
                              const p = ctx?.payload as { topItem?: string } | undefined;
                              return [`${val}× · Item terbanyak: ${p?.topItem || '—'}`, 'Ganti'];
                            }}
                            contentStyle={{
                              backgroundColor: '#091432',
                              border: 'none',
                              borderRadius: '10px',
                              fontSize: '12px',
                              color: '#F8FAFC',
                            }}
                          />
                          <Bar dataKey="count" radius={[8, 8, 2, 2]} maxBarSize={42}>
                            {machineSingleBarData.map((entry) => (
                              <Cell key={entry.name} fill={entry.color} />
                            ))}
                            <LabelList
                              dataKey="count"
                              position="top"
                              formatter={(v: unknown) => `${v}×`}
                              style={{ fontSize: 11, fontWeight: 700, fill: barLabelColor }}
                            />
                          </Bar>
                        </BarChart>
                      </ResponsiveContainer>
                    )}
                  </div>

                  {/* Top Machines & Most Replaced Item/Size */}
                  <div className="border-t border-slate-200 dark:border-[var(--surface-border)] pt-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-400 px-1.5">
                      <span>Mesin Paling Sering Ganti &amp; Item/Ukuran Terbanyak</span>
                      <span>Klik mesin untuk rincian item</span>
                    </div>
                    <div className="divide-y divide-slate-100 dark:divide-[var(--surface-border)]">
                      {machineUsage.machines.slice(0, 4).map((m, idx) => {
                        const seriesMeta = machineUsage.chartSeries.find(
                          (s) => s.machineId === m.machineId
                        );
                        return (
                          <button
                            key={m.machineId}
                            type="button"
                            onClick={() => setSelectedMachineUsage(m)}
                            className="w-full px-1.5 py-1.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] rounded-lg transition-colors cursor-pointer text-xs"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span
                                className="h-2.5 w-2.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor:
                                    seriesMeta?.color || BAR_PALETTE[idx % BAR_PALETTE.length],
                                }}
                                aria-hidden="true"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                                    {m.machineId}
                                  </span>
                                  <span className="text-slate-600 dark:text-slate-400 truncate">
                                    {m.machineName}
                                  </span>
                                </div>
                                <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                  {m.topItem ? (
                                    <>
                                      <span className="font-semibold text-slate-800 dark:text-slate-200">
                                        {m.topItem.specification || m.topItem.toolCode}
                                      </span>
                                      {' · '}
                                      {m.topItem.toolCode} ({m.topItem.mountCount || m.topItem.dullCount}×)
                                      {m.uniqueItemsCount > 1
                                        ? ` +${m.uniqueItemsCount - 1} item lain`
                                        : ''}
                                    </>
                                  ) : (
                                    `Terpasang saat ini: ${m.currentlyMounted} unit`
                                  )}
                                </div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2.5 shrink-0">
                              {m.series.length >= 2 && (
                                <span className="hidden sm:inline-flex">
                                  <InlineSparkline values={m.series} tone="neutral" width={54} height={18} />
                                </span>
                              )}
                              <div className="text-right font-mono tabular-nums">
                                <div className="font-bold text-blue-700 dark:text-cyan-400">
                                  {m.mountCount}× pasang
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-400">
                                  {m.dullCount}× tumpul
                                </div>
                              </div>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="flex-1 min-h-[220px] w-full">
              {activeBarData.length === 0 ? (
                <div className="h-full flex items-center justify-center text-xs text-slate-600 dark:text-slate-400">
                  Belum ada data untuk ditampilkan.
                </div>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={activeBarData} margin={{ top: 22, right: 8, left: -22, bottom: 2 }}>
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
                      tick={{ fontSize: 11, fill: '#64748B' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(37,99,235,0.06)' }}
                      labelFormatter={(_label, payload) => {
                        const p = payload?.[0]?.payload as { fullName?: string } | undefined;
                        return p?.fullName || String(_label);
                      }}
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
                    <Bar dataKey="readiness" radius={[8, 8, 2, 2]} maxBarSize={42}>
                      {activeBarData.map((entry) => (
                        <Cell key={entry.fullName} fill={entry.color} />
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
              )}
            </div>
          )}
        </div>
      </section>

      {/* Row 2: Priority Summary Table (8 cols) + Action Queue (4 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        <div className="lg:col-span-8 exec-card p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div>
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {tableMode === 'sku'
                  ? 'Prioritas Stok per Kode Alat'
                  : tableMode === 'machine'
                  ? 'Rekap Pergantian Alat per Mesin'
                  : tableMode === 'aging'
                  ? agingPriorityRows.isFallback
                    ? 'Unit Mendekati Batas Maksimal Asah'
                    : 'Unit Terlambat (Lewat Batas Waktu)'
                  : tableMode === 'vendor'
                  ? 'Performa Vendor Asah'
                  : 'Evaluasi Umur Pakai per Brand'}
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {tableMode === 'sku'
                  ? `Safety Stock minimal ${settings.minSafetyStock} unit atau 50% unit terpasang.`
                  : tableMode === 'machine'
                  ? 'Urutan mesin paling sering ganti beserta item & ukuran terbanyak. Klik baris untuk daftar lengkap item.'
                  : tableMode === 'aging'
                  ? `Batas tunggu kirim ${settings.waitingAgingLimitDays} hari · SLA vendor standar ${settings.vendorAgingLimitDays} hari.`
                  : tableMode === 'vendor' && hasActiveFilter
                  ? 'Lead time global · jumlah unit di vendor mengikuti filter aktif.'
                  : 'Ringkasan volume dan performa pengasahan.'}
              </p>
            </div>
            <SegmentedTabs
              ariaLabel="Mode ringkasan tabel dashboard"
              value={tableMode}
              onChange={setTableMode}
              tabs={[
                { id: 'sku', label: 'Stok Kritis' },
                { id: 'machine', label: 'Mesin' },
                {
                  id: 'aging',
                  label: 'Keterlambatan',
                  count: agingAlerts.waitingOverdue.length + agingAlerts.vendorOverdue.length || undefined,
                },
                { id: 'vendor', label: 'Vendor' },
                { id: 'brand', label: 'Brand' },
              ]}
            />
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] flex-1 overflow-hidden">
            {tableMode === 'sku' ? (
              <>
                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                  {skuHealthList.length > 1 && (
                    <div className="p-2.5">
                      <MobileSortBar
                        ariaLabel="Urutkan prioritas stok alat"
                        sort={skuSort.sort}
                        onSelectKey={skuSort.setSortKey}
                        onToggleDir={() => skuSort.sort.key && skuSort.toggleSort(skuSort.sort.key)}
                        options={[
                          { key: 'toolCode', label: 'Kode / Spesifikasi' },
                          { key: 'ready', label: 'Siap Pakai' },
                          { key: 'active', label: 'Aktif' },
                          { key: 'used', label: 'Mesin' },
                          { key: 'regrindCycle', label: 'Asah' },
                          { key: 'level', label: 'Status' },
                        ]}
                      />
                    </div>
                  )}
                  {sortedSkuRows.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                      Belum ada data untuk ditampilkan.
                    </div>
                  ) : (
                    sortedSkuRows.map((s) => (
                      <button
                        key={s.toolCode}
                        type="button"
                        onClick={() =>
                          onNavigate('stock', undefined, undefined, s.level === 'AMAN' ? 'ALL' : s.level)
                        }
                        className="w-full p-3.5 text-left space-y-2 hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {s.specification || s.toolCode}
                            </div>
                            <div className="font-mono text-xs text-slate-600 dark:text-slate-400 truncate">
                              {s.toolCode}
                            </div>
                          </div>
                          <span
                            className={`font-mono text-xs font-bold shrink-0 ${
                              s.level === 'KRITIS'
                                ? 'text-rose-700 dark:text-rose-400'
                                : s.level === 'TIPIS'
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            {s.level}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2 text-xs font-mono">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Aktif</span>
                            <span className="font-semibold tabular-nums">{s.active}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Siap</span>
                            <span className="font-bold tabular-nums">{s.ready}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Mesin</span>
                            <span className="tabular-nums">{s.used}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Asah</span>
                            <span className="tabular-nums">{s.regrindCycle}</span>
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr>
                        <SortableTh label="Kode / Spesifikasi" sortKey="toolCode" sort={skuSort.sort} onSort={skuSort.toggleSort} className="px-4 py-3" />
                        <SortableTh label="Aktif" sortKey="active" sort={skuSort.sort} onSort={skuSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Siap" sortKey="ready" sort={skuSort.sort} onSort={skuSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Mesin" sortKey="used" sort={skuSort.sort} onSort={skuSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Asah" sortKey="regrindCycle" sort={skuSort.sort} onSort={skuSort.toggleSort} align="right" className="px-3 py-3" />
                        <th scope="col" className="px-3 py-3">Mesin Terkait</th>
                        <SortableTh label="Status" sortKey="level" sort={skuSort.sort} onSort={skuSort.toggleSort} align="right" className="px-4 py-3" />
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                      {sortedSkuRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                            Belum ada data untuk ditampilkan.
                          </td>
                        </tr>
                      ) : (
                        sortedSkuRows.map((s) => (
                          <tr
                            key={s.toolCode}
                            className="hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors"
                          >
                            <td
                              className="px-4 py-2.5 max-w-[260px]"
                              title={`${s.toolCode}${s.specification ? ` — ${s.specification}` : ''}`}
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  onNavigate('stock', undefined, undefined, s.level === 'AMAN' ? 'ALL' : s.level)
                                }
                                className="w-full text-left group cursor-pointer"
                              >
                                <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate group-hover:text-blue-700 dark:group-hover:text-cyan-300 group-hover:underline">
                                  {s.specification || s.toolCode}
                                </div>
                                <div className="font-mono text-xs text-slate-600 dark:text-slate-400 truncate">
                                  {s.toolCode}
                                  {s.toolName ? ` · ${s.toolName}` : ''}
                                </div>
                              </button>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                              {s.active}
                            </td>
                            <td
                              className={`px-3 py-2.5 font-mono text-right font-bold tabular-nums ${
                                s.level === 'KRITIS'
                                  ? 'text-rose-700 dark:text-rose-400'
                                  : s.level === 'TIPIS'
                                  ? 'text-amber-800 dark:text-amber-300'
                                  : 'text-emerald-700 dark:text-emerald-400'
                              }`}
                            >
                              {s.ready}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {s.used}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {s.regrindCycle}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-xs text-slate-600 dark:text-slate-400 truncate max-w-[140px]">
                              {s.machineCount === 0
                                ? '—'
                                : s.machineCount <= 2
                                ? s.machineIds.join(', ')
                                : `${s.machineIds.slice(0, 2).join(', ')} +${s.machineCount - 2}`}
                            </td>
                            <td className="px-4 py-2.5 text-right font-mono text-xs font-bold whitespace-nowrap">
                              <span
                                className={
                                  s.level === 'KRITIS'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : s.level === 'TIPIS'
                                    ? 'text-amber-800 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }
                              >
                                {s.level}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : tableMode === 'machine' ? (
              <>
                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                  {machineUsage.machines.length > 1 && (
                    <div className="p-2.5">
                      <MobileSortBar
                        ariaLabel="Urutkan rekap pemakaian per mesin"
                        sort={machineSort.sort}
                        onSelectKey={machineSort.setSortKey}
                        onToggleDir={() => machineSort.sort.key && machineSort.toggleSort(machineSort.sort.key)}
                        options={[
                          { key: 'machineId', label: 'Mesin' },
                          { key: 'topItem', label: 'Item / Ukuran' },
                          { key: 'mountCount', label: 'Pasang' },
                          { key: 'dullCount', label: 'Tumpul' },
                          { key: 'currentlyMounted', label: 'Terpasang' },
                          { key: 'lastEventDate', label: 'Terakhir Ganti' },
                        ]}
                      />
                    </div>
                  )}
                  {sortedMachineUsageRows.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                      Belum ada histori pemakaian per mesin pada rentang waktu ini.
                    </div>
                  ) : (
                    sortedMachineUsageRows.map((m) => (
                      <button
                        key={m.machineId}
                        type="button"
                        onClick={() => setSelectedMachineUsage(m)}
                        className="w-full p-3.5 text-left space-y-2 hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                              {m.machineId} · {m.machineName}
                            </div>
                            <div className="font-mono text-xs text-slate-600 dark:text-slate-400 truncate">
                              {m.topItem
                                ? `${m.topItem.specification || m.topItem.toolCode} · ${m.topItem.toolCode}`
                                : 'Belum ada transaksi item'}
                            </div>
                          </div>
                          <span className="font-mono text-xs font-bold text-blue-700 dark:text-cyan-400 shrink-0 tabular-nums">
                            {m.mountCount}× pasang
                          </span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Tumpul</span>
                            <span className="font-semibold">{m.dullCount}×</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Terpasang</span>
                            <span>{m.currentlyMounted} unit</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Terakhir</span>
                            <span>{m.lastEventDate || '—'}</span>
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr>
                        <SortableTh label="Mesin" sortKey="machineId" sort={machineSort.sort} onSort={machineSort.toggleSort} className="px-4 py-3" />
                        <SortableTh label="Item & Ukuran Terbanyak" sortKey="topItem" sort={machineSort.sort} onSort={machineSort.toggleSort} className="px-3 py-3" />
                        <SortableTh label="Pasang" sortKey="mountCount" sort={machineSort.sort} onSort={machineSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Tumpul" sortKey="dullCount" sort={machineSort.sort} onSort={machineSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Terpasang" sortKey="currentlyMounted" sort={machineSort.sort} onSort={machineSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Terakhir" sortKey="lastEventDate" sort={machineSort.sort} onSort={machineSort.toggleSort} align="right" className="px-3 py-3" />
                        <th scope="col" className="px-4 py-3 text-center">
                          Tren
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                      {sortedMachineUsageRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                            Belum ada histori pemakaian per mesin pada rentang waktu ini.
                          </td>
                        </tr>
                      ) : (
                        sortedMachineUsageRows.map((m) => (
                          <tr
                            key={m.machineId}
                            className="hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors"
                          >
                            <td className="px-4 py-2.5 max-w-[190px]">
                              <button
                                type="button"
                                onClick={() => setSelectedMachineUsage(m)}
                                className="w-full text-left group cursor-pointer"
                              >
                                <div className="font-mono font-bold text-slate-900 dark:text-slate-100 group-hover:text-blue-700 dark:group-hover:text-cyan-300 group-hover:underline truncate">
                                  {m.machineId}
                                </div>
                                <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
                                  {m.machineName}
                                  {m.areaLine ? ` · ${m.areaLine}` : ''}
                                </div>
                              </button>
                            </td>
                            <td className="px-3 py-2.5 max-w-[230px]">
                              {m.topItem ? (
                                <button
                                  type="button"
                                  onClick={() => setSelectedMachineUsage(m)}
                                  className="w-full text-left cursor-pointer"
                                >
                                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                                    {m.topItem.specification || m.topItem.toolCode}
                                  </div>
                                  <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate">
                                    {m.topItem.toolCode} ({m.topItem.mountCount || m.topItem.dullCount}×)
                                    {m.uniqueItemsCount > 1 ? ` · +${m.uniqueItemsCount - 1} item lain` : ''}
                                  </div>
                                </button>
                              ) : (
                                <span className="text-slate-600 dark:text-slate-400">—</span>
                              )}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right font-bold tabular-nums text-blue-700 dark:text-cyan-400 whitespace-nowrap">
                              {m.mountCount}×
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-amber-800 dark:text-amber-300 whitespace-nowrap">
                              {m.dullCount}×
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                              {m.currentlyMounted} unit
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-600 dark:text-slate-400 whitespace-nowrap">
                              {m.lastEventDate || '—'}
                            </td>
                            <td className="px-4 py-2 text-center">
                              {m.series.length >= 2 ? (
                                <InlineSparkline values={m.series} tone="neutral" width={64} height={20} />
                              ) : (
                                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : tableMode === 'aging' ? (
              <div className="divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                {agingPriorityRows.items.length === 0 ? (
                  <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                    Tidak ada unit yang melewati batas waktu tunggu atau SLA.
                  </div>
                ) : (
                  agingPriorityRows.items.map((u) => (
                    <button
                      key={u.unitId}
                      type="button"
                      onClick={() => onNavigate('scan', u.unitId)}
                      className="w-full px-4 py-3 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors cursor-pointer text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-bold text-slate-900 dark:text-slate-100 truncate">
                          {u.unitId}{' '}
                          <span className="font-normal text-slate-500 dark:text-slate-400">
                            · {u.specification || u.toolCode}
                          </span>
                        </div>
                        <div className="text-slate-600 dark:text-slate-400 truncate mt-0.5">
                          {u.statusLabel} · {u.detail}
                        </div>
                      </div>
                      <span
                        className={`font-mono font-bold tabular-nums shrink-0 ${
                          u.overdue
                            ? 'text-rose-700 dark:text-rose-400'
                            : 'text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {u.metric}
                      </span>
                    </button>
                  ))
                )}
              </div>
            ) : tableMode === 'vendor' ? (
              <>
                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                  {vendorOverviewRows.length > 1 && (
                    <div className="p-2.5">
                      <MobileSortBar
                        ariaLabel="Urutkan performa vendor"
                        sort={vendorSort.sort}
                        onSelectKey={vendorSort.setSortKey}
                        onToggleDir={() => vendorSort.sort.key && vendorSort.toggleSort(vendorSort.sort.key)}
                        options={[
                          { key: 'label', label: 'Vendor' },
                          { key: 'totalOrders', label: 'Order' },
                          { key: 'openOrders', label: 'Aktif' },
                          { key: 'inVendorUnits', label: 'Di Vendor' },
                          { key: 'avgLead', label: 'Lead Time' },
                          { key: 'sla', label: 'SLA' },
                        ]}
                      />
                    </div>
                  )}
                  {sortedVendorOverviewRows.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                      Belum ada data vendor.
                    </div>
                  ) : (
                    sortedVendorOverviewRows.map((v) => (
                      <button
                        key={v.vendorId}
                        type="button"
                        onClick={() => onNavigate('vendors')}
                        className="w-full p-3.5 text-left space-y-2 hover:bg-slate-50 dark:hover:bg-[#16233A] cursor-pointer"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                            {v.label}
                          </span>
                          <span
                            className={`font-mono text-xs font-semibold tabular-nums ${
                              v.onTime === null
                                ? 'text-slate-600 dark:text-slate-400'
                                : v.onTime
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : 'text-rose-700 dark:text-rose-400'
                            }`}
                          >
                            {v.avgLead !== null ? `${v.avgLead} hari` : '—'}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2 text-xs font-mono">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Order</span>
                            <span className="font-semibold tabular-nums">{v.totalOrders}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Aktif</span>
                            <span className="tabular-nums">{v.openOrders}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Vendor</span>
                            <span className="tabular-nums">{v.inVendorUnits}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">SLA</span>
                            <span className="tabular-nums">{v.sla} hari</span>
                          </div>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr>
                        <SortableTh label="Vendor" sortKey="label" sort={vendorSort.sort} onSort={vendorSort.toggleSort} className="px-4 py-3" />
                        <SortableTh label="Order" sortKey="totalOrders" sort={vendorSort.sort} onSort={vendorSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Aktif" sortKey="openOrders" sort={vendorSort.sort} onSort={vendorSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Di Vendor" sortKey="inVendorUnits" sort={vendorSort.sort} onSort={vendorSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Lead Time" sortKey="avgLead" sort={vendorSort.sort} onSort={vendorSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="SLA" sortKey="sla" sort={vendorSort.sort} onSort={vendorSort.toggleSort} align="right" className="px-3 py-3" />
                        <th scope="col" className="px-4 py-3 text-center" title="Volume kirim & selesai asah per bulan">
                          Vol. Asah
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                      {sortedVendorOverviewRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                            Belum ada data vendor.
                          </td>
                        </tr>
                      ) : (
                        sortedVendorOverviewRows.map((v) => (
                          <tr
                            key={v.vendorId}
                            className="h-10 hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors"
                          >
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => onNavigate('vendors')}
                                className="font-display font-bold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-cyan-300 hover:underline cursor-pointer text-left"
                              >
                                {v.label}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                              {v.totalOrders}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {v.openOrders}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {v.inVendorUnits} unit
                            </td>
                            <td
                              className={`px-3 py-2.5 font-mono text-right font-semibold tabular-nums ${
                                v.onTime === null
                                  ? 'text-slate-600 dark:text-slate-400'
                                  : v.onTime
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-rose-700 dark:text-rose-400'
                              }`}
                            >
                              {v.avgLead !== null ? `${v.avgLead} hari` : '—'}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-600 dark:text-slate-400">
                              {v.sla} hari
                            </td>
                            <td className="px-4 py-2 text-center">
                              {v.hasTrend ? (
                                <InlineSparkline values={v.series} tone="neutral" />
                              ) : (
                                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            ) : (
              <>
                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                  {brandOverviewRows.length > 1 && (
                    <div className="p-2.5">
                      <MobileSortBar
                        ariaLabel="Urutkan evaluasi brand"
                        sort={brandSort.sort}
                        onSelectKey={brandSort.setSortKey}
                        onToggleDir={() => brandSort.sort.key && brandSort.toggleSort(brandSort.sort.key)}
                        options={[
                          { key: 'brand', label: 'Brand' },
                          { key: 'total', label: 'Total Unit' },
                          { key: 'readyCount', label: 'Siap Pakai' },
                          { key: 'avgRgVal', label: 'Rata-rata Regrind' },
                          { key: 'cycle', label: 'Siklus Asah' },
                          { key: 'scrap', label: 'Scrap' },
                        ]}
                      />
                    </div>
                  )}
                  {sortedBrandOverviewRows.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                      Belum ada data brand.
                    </div>
                  ) : (
                    sortedBrandOverviewRows.map((b) => (
                      <div key={b.brand} className="p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-display font-bold text-slate-900 dark:text-slate-100">
                            {b.brand}
                          </span>
                          <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400 tabular-nums">
                            {b.readyText} siap
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2 font-mono">
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Total</span>
                            <span className="font-semibold tabular-nums">{b.total}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Avg RG</span>
                            <span className="tabular-nums">{b.avgRgText}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Asah</span>
                            <span className="tabular-nums">{b.cycle}</span>
                          </div>
                          <div>
                            <span className="text-slate-500 dark:text-slate-400 block">Scrap</span>
                            <span
                              className={`tabular-nums ${
                                b.scrap > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : ''
                              }`}
                            >
                              {b.scrap}
                            </span>
                          </div>
                        </div>
                      </div>
                    ))
                  )}
                </div>

                {/* Desktop table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr>
                        <SortableTh label="Brand" sortKey="brand" sort={brandSort.sort} onSort={brandSort.toggleSort} className="px-4 py-3" />
                        <SortableTh label="Total Unit" sortKey="total" sort={brandSort.sort} onSort={brandSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Siap Pakai" sortKey="readyCount" sort={brandSort.sort} onSort={brandSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Rata-rata Regrind" sortKey="avgRgVal" sort={brandSort.sort} onSort={brandSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Siklus Asah" sortKey="cycle" sort={brandSort.sort} onSort={brandSort.toggleSort} align="right" className="px-3 py-3" />
                        <SortableTh label="Scrap" sortKey="scrap" sort={brandSort.sort} onSort={brandSort.toggleSort} align="right" className="px-3 py-3" />
                        <th scope="col" className="px-4 py-3 text-center" title="Volume kirim & selesai asah per bulan">
                          Vol. Asah
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)]">
                      {sortedBrandOverviewRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                            Belum ada data brand.
                          </td>
                        </tr>
                      ) : (
                        sortedBrandOverviewRows.map((b) => (
                          <tr
                            key={b.brand}
                            className="h-10 hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors"
                          >
                            <td className="px-4 py-2.5 font-display font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                              {b.brand}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right font-semibold tabular-nums text-slate-700 dark:text-slate-200">
                              {b.total}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                              {b.readyText}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-700 dark:text-slate-200">
                              {b.avgRgText}
                            </td>
                            <td className="px-3 py-2.5 font-mono text-right tabular-nums text-slate-700 dark:text-slate-300">
                              {b.cycle}
                            </td>
                            <td
                              className={`px-3 py-2.5 font-mono text-right tabular-nums ${
                                b.scrap > 0 ? 'text-rose-700 dark:text-rose-400 font-semibold' : 'text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {b.scrap}
                            </td>
                            <td className="px-4 py-2 text-center">
                              {b.hasTrend ? (
                                <InlineSparkline values={b.series} tone="neutral" />
                              ) : (
                                <span className="font-mono text-xs text-slate-600 dark:text-slate-400">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
            <span>
              {tableMode === 'sku'
                ? `Menampilkan 6 dari ${skuHealthList.length} kode alat aktif · ${stockoutSkuCount} kritis, ${lowStockSkuCount} tipis.`
                : tableMode === 'machine'
                ? `Menampilkan ${sortedMachineUsageRows.length} dari ${machineUsage.machines.length} mesin · ${machineUsage.totalMounts} pasang & ${machineUsage.totalDulls} lepas tumpul.`
                : tableMode === 'aging'
                ? `Total ${agingAlerts.waitingOverdue.length} tunggu kirim asah & ${agingAlerts.vendorOverdue.length} terlambat di vendor.`
                : `Grafik Vol. Asah menampilkan tren ${sparkBuckets.monthCount} bulan terakhir.`}
            </span>
            <button
              type="button"
              onClick={() =>
                onNavigate(
                  tableMode === 'aging'
                    ? 'units'
                    : tableMode === 'machine'
                    ? 'monitoring'
                    : tableMode === 'vendor'
                    ? 'vendors'
                    : 'stock',
                  undefined,
                  'ALL',
                  tableMode === 'aging' ? 'AGING' : undefined
                )
              }
              className="exec-touch inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
            >
              <span>
                {tableMode === 'aging'
                  ? 'Lihat Unit Terlambat'
                  : tableMode === 'machine'
                  ? 'Lihat Monitoring Mesin'
                  : tableMode === 'vendor'
                  ? 'Detail Vendor'
                  : 'Lihat Semua Stok'}
              </span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Right Column: Action Queue */}
        <div className="lg:col-span-4 exec-card p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                Perlu Tindak Lanjut
              </h2>
              <span className="font-mono text-xs text-slate-500 dark:text-slate-400">Antrean</span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[var(--surface-border)]">
              {actionQueueRows.map((row) => {
                const Icon = row.icon;
                return (
                  <button
                    key={row.key}
                    type="button"
                    onClick={row.onClick}
                    className="w-full py-2.5 flex items-center justify-between gap-2 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] rounded-lg px-1.5 -mx-1.5 transition-colors cursor-pointer"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon className={`h-3.5 w-3.5 shrink-0 ${row.tone}`} />
                      <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                        {row.label}
                      </span>
                    </span>
                    <span className="flex items-center gap-1.5 shrink-0">
                      {row.sub && (
                        <span className="text-xs text-slate-500 dark:text-slate-400 font-mono hidden sm:inline">
                          ({row.sub})
                        </span>
                      )}
                      <span className={`font-mono text-xs font-extrabold tabular-nums ${row.tone}`}>
                        {row.count}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-[var(--surface-border)] pt-3.5 space-y-2.5">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <strong className="font-mono text-slate-900 dark:text-white">{pendingTickets.length}</strong> permintaan asah ·{' '}
              <strong className="font-mono text-slate-900 dark:text-white">{agingAlerts.nearMaxRegrind.length}</strong> unit mendekati batas maksimal asah.
            </p>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={primaryAction.onClick}
                className="exec-touch exec-btn-primary rounded-lg px-3 py-2 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <PrimaryActionIcon className="h-3.5 w-3.5" />
                <span>{primaryAction.label}</span>
              </button>
              <button
                type="button"
                onClick={() => onNavigate(openProblems.length > 0 ? 'problems' : 'orders')}
                className="exec-touch exec-btn-secondary rounded-lg px-3 py-2 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <span>{openProblems.length > 0 ? 'Lihat Masalah' : 'Kontrol Asah'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="pt-1 text-center text-xs text-slate-600 dark:text-slate-400">
        Sinkron terakhir {lastSyncedAt || '—'} · Tanggal cutover {settings.cutoverDate} · Plant RDJ-01 BladeTrack
      </footer>

      {journeyOrder && (
        <OrderJourneyModal
          order={journeyOrder}
          units={toolUnits}
          toolTypeMap={toolTypeMap}
          logs={recentLogs}
          vendorMap={vendorMap}
          settings={settings}
          onClose={() => setJourneyOrder(null)}
          onOpenOrderPage={(oid) => onNavigate('orders', undefined, undefined, `ORDER:${oid}`)}
          onInspectUnit={(uid) => onNavigate('scan', uid)}
        />
      )}

      <Modal
        open={Boolean(selectedMachineUsage)}
        onClose={() => setSelectedMachineUsage(null)}
        size="lg"
        title={
          selectedMachineUsage
            ? `${selectedMachineUsage.machineId} — ${selectedMachineUsage.machineName}`
            : ''
        }
        subtitle={
          selectedMachineUsage
            ? `${selectedMachineUsage.areaLine ? `Area ${selectedMachineUsage.areaLine} · ` : ''}${selectedMachineUsage.mountCount}× pasang · ${selectedMachineUsage.dullCount}× tumpul · ${selectedMachineUsage.currentlyMounted} unit terpasang saat ini`
            : undefined
        }
      >
        {selectedMachineUsage && (
          <div className="space-y-4 text-xs">
            {machineUsage.bucketLabels.length > 0 && selectedMachineUsage.series.length > 0 && (
              <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] p-3 space-y-2">
                <div className="font-semibold text-slate-700 dark:text-slate-300">
                  Tren Pergantian per Periode (
                  {machineUsage.metricActivity === 'DIPASANG KE MESIN' ? 'Pasang ke Mesin' : 'Lepas Tumpul'})
                </div>
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 font-mono tabular-nums text-center">
                  {machineUsage.bucketLabels.map((lbl, idx) => (
                    <div
                      key={lbl}
                      className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-2 py-1.5"
                    >
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">{lbl}</div>
                      <div className="font-bold text-slate-900 dark:text-slate-100">
                        {selectedMachineUsage.series[idx] ?? 0}×
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Item &amp; Ukuran yang Diganti ({selectedMachineUsage.items.length})
                </h3>
                <span className="text-[11px] text-slate-600 dark:text-slate-400">
                  Diurutkan paling sering
                </span>
              </div>
              {selectedMachineUsage.items.length === 0 ? (
                <p className="py-4 text-center text-slate-600 dark:text-slate-400">
                  Belum ada rincian item pada rentang waktu ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded-xl overflow-hidden">
                  {selectedMachineUsage.items.map((it) => (
                    <div
                      key={it.toolCode}
                      className="p-3 bg-white dark:bg-[#0D1526] flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">
                          {it.toolName}
                        </div>
                        <div className="font-mono text-xs font-semibold text-blue-700 dark:text-cyan-300 break-words">
                          {it.specification}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400">
                          {it.toolCode} · {it.brand} · Terakhir {it.lastEventDate || '—'}
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div className="font-mono tabular-nums font-bold text-slate-900 dark:text-slate-100">
                          {it.mountCount}× pasang
                          <span className="font-normal text-slate-600 dark:text-slate-400">
                            {' '}· {it.dullCount}× tumpul
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            const code = it.toolCode;
                            setSelectedMachineUsage(null);
                            onNavigate('units', undefined, 'ALL', `TOOL:${code}`);
                          }}
                          className="text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                        >
                          Lihat Unit Alat
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
