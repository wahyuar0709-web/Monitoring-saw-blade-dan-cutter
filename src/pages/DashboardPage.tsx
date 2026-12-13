import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  ChevronRight,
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
import { OrderJourneyModal } from '../components/OrderJourneyModal';
import { useApp } from '../context/AppContext';
import { formatUserError } from '../lib/errors';
import { buildRegrindJourney, SOP_STAGE_LEAD_DAYS } from '../lib/regrindJourney';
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
  const [barMode, setBarMode] = useState<'line' | 'sku' | 'brand'>('line');
  const [rankMode, setRankMode] = useState<'critical' | 'aging' | 'machines'>('critical');
  const [tableMode, setTableMode] = useState<'sku' | 'vendor' | 'brand'>('sku');
  const [journeyTab, setJourneyTab] = useState<'active' | 'returned'>('active');
  const [journeyOrder, setJourneyOrder] = useState<RegrindOrder | null>(null);
  const [recentLogs, setRecentLogs] = useState<MovementLog[]>([]);
  const [logsError, setLogsError] = useState<string | null>(null);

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

  // Bar Chart data: Per Area/Line Mesin | Top 5 SKU Kritis | Per Brand
  const lineBarData = useMemo(() => {
    const areaToolCodes: Record<string, Set<string>> = {};
    const activeMachines = machines.filter((m) => m.active);
    const areaSet = new Set(activeMachines.map((m) => (m.areaLine || '').trim()).filter(Boolean));
    const groupByArea = areaSet.size >= 2;

    toolMachines.forEach((tm) => {
      const mc = machineMap[tm.machineId];
      if (!mc || !mc.active) return;
      const key = groupByArea ? (mc.areaLine || 'LAINNYA').trim() : mc.machineId;
      if (!areaToolCodes[key]) areaToolCodes[key] = new Set();
      areaToolCodes[key].add(tm.toolCode);
    });

    const skuMap: Record<string, { ready: number; active: number }> = {};
    skuHealthList.forEach((s) => {
      skuMap[s.toolCode] = { ready: s.ready, active: s.active };
    });

    const rows = Object.entries(areaToolCodes)
      .map(([name, codes]) => {
        let ready = 0;
        let total = 0;
        codes.forEach((code) => {
          const stat = skuMap[code];
          if (stat) {
            ready += stat.ready;
            total += stat.active;
          }
        });
        return {
          name: name.length > 10 ? name.slice(0, 10) : name,
          fullName: name,
          readiness: total > 0 ? Math.round((ready / total) * 100) : 0,
          ready,
          total,
        };
      })
      .filter((r) => r.total > 0)
      .sort((a, b) => a.readiness - b.readiness || b.total - a.total)
      .slice(0, 5);

    return {
      groupByArea,
      items: rows.map((x, idx) => ({
        ...x,
        color:
          x.readiness < 35
            ? '#EF4444'
            : x.readiness < 60
            ? '#F59E0B'
            : BAR_PALETTE[idx % BAR_PALETTE.length],
      })),
    };
  }, [machines, machineMap, toolMachines, skuHealthList]);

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

  const activeBarData =
    barMode === 'line'
      ? lineBarData.items.length > 0
        ? lineBarData.items
        : skuBarData
      : barMode === 'sku'
      ? skuBarData
      : brandBarData;

  const barChartTitle =
    barMode === 'line'
      ? lineBarData.items.length > 0
        ? lineBarData.groupByArea
          ? 'KESIAPAN PER AREA / LINE'
          : 'KESIAPAN PER MESIN (TERENDAH)'
        : 'TOP 5 SKU KESIAPAN TERENDAH'
      : barMode === 'sku'
      ? 'TOP 5 SKU KESIAPAN TERENDAH'
      : 'KESIAPAN STOK PER BRAND';

  // Ranked Top 5 Lists: Kritis | Aging | Mesin
  const topCriticalList = useMemo(() => {
    const risky = skuHealthList.filter((s) => s.level !== 'AMAN');
    const source = risky.length > 0 ? risky.slice(0, 5) : skuHealthList.slice(0, 5);
    return {
      isFallback: risky.length === 0 && source.length > 0,
      items: source.map((s) => ({
        id: s.toolCode,
        label: s.specification || s.toolCode,
        sub: `${s.toolCode} · ${s.used} msn · ${s.regrindCycle} asah`,
        metric: `${s.ready} siap`,
        tone:
          s.level === 'KRITIS'
            ? 'text-rose-700 dark:text-rose-400'
            : s.level === 'TIPIS'
            ? 'text-amber-800 dark:text-amber-300'
            : 'text-emerald-700 dark:text-emerald-400',
        page: 'stock',
        unitId: undefined,
      })),
    };
  }, [skuHealthList]);

  const topAgingList = useMemo(() => {
    const combined = [
      ...agingAlerts.waitingOverdue.map((u) => {
        const sp = toolTypeMap[u.toolCode]?.specification;
        return {
          id: u.unitId,
          label: u.unitId,
          sub: `${sp ? `${sp} · ` : ''}${u.toolCode} · Tunggu Asah`,
          metric: `${u.days} hari`,
          tone: 'text-amber-800 dark:text-amber-300',
          page: 'scan',
          unitId: u.unitId,
          sort: u.days,
        };
      }),
      ...agingAlerts.vendorOverdue.map((u) => {
        const sp = toolTypeMap[u.toolCode]?.specification;
        return {
          id: u.unitId,
          label: u.unitId,
          sub: `${sp ? `${sp} · ` : ''}${u.vendorId || 'Vendor'} (SLA ${u.slaDays} hari)`,
          metric: `${u.days} hari`,
          tone: 'text-rose-700 dark:text-rose-400',
          page: 'scan',
          unitId: u.unitId,
          sort: u.days,
        };
      }),
    ];
    if (combined.length > 0) {
      return {
        isFallback: false,
        items: combined.sort((a, b) => b.sort - a.sort).slice(0, 5),
      };
    }
    return {
      isFallback: true,
      items: filteredUnits
        .filter((u) => u.currentStatus !== 'SCRAP')
        .slice()
        .sort((a, b) => b.regrindCount - a.regrindCount)
        .slice(0, 5)
        .map((u) => {
          const sp = toolTypeMap[u.toolCode]?.specification;
          return {
            id: u.unitId,
            label: u.unitId,
            sub: `${sp ? `${sp} · ` : ''}${u.toolCode} · ${u.currentStatus}`,
            metric: `RG ${u.regrindCount}x`,
            tone: 'text-slate-700 dark:text-slate-300',
            page: 'scan',
            unitId: u.unitId,
          };
        }),
    };
  }, [agingAlerts, filteredUnits, toolTypeMap]);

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
        tone: 'text-blue-700 dark:text-cyan-400',
        page: 'machines',
        unitId: undefined,
      }));
  }, [filteredUnits, machineMap]);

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
      .slice(0, 6)
      .map((r) => {
        const avgRg = r.total > 0 ? (r.rgSum / r.total).toFixed(1) : '0.0';
        const avgMax = r.total > 0 ? (r.maxRgSum / r.total).toFixed(1) : '4.0';
        const readyPct = r.total > 0 ? Math.round((r.ready / r.total) * 100) : 0;
        const series = sparkBuckets.byBrand[r.brand] || [];
        const hasTrend = series.length >= 2 && series.some((v) => v > 0);
        return {
          brand: r.brand,
          total: r.total,
          readyText: `${r.ready} (${readyPct}%)`,
          avgRgText: `${avgRg} / ${avgMax}`,
          scrap: r.scrap,
          cycle: r.waiting + r.vendor,
          series,
          hasTrend,
        };
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filteredUnits, sparkBuckets.byBrand, toolTypeMap]);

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
        label: `Cek ${stockoutSkuCount} SKU Kritis`,
        icon: AlertOctagon,
        onClick: () => onNavigate('stock', undefined, undefined, 'KRITIS'),
      };
    }
    if (pendingApprovals.length > 0) {
      return {
        label: `Tinjau ${pendingApprovals.length} Approval`,
        icon: ClipboardCheck,
        onClick: () => onNavigate('approvals'),
      };
    }
    if (counts['PERLU CEK'] > 0) {
      return {
        label: `Periksa ${counts['PERLU CEK']} Karantina`,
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
      label: 'SKU Siap = 0 (Risiko Line Stop)',
      count: stockoutSkuCount,
      sub: lowStockSkuCount > 0 ? `+${lowStockSkuCount} tipis` : undefined,
      icon: AlertOctagon,
      tone: stockoutSkuCount > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400',
      onClick: () => onNavigate('stock', undefined, undefined, stockoutSkuCount > 0 ? 'KRITIS' : 'ALL'),
    },
    {
      key: 'quarantine',
      label: 'Karantina / Perlu Cek (ISO)',
      count: counts['PERLU CEK'],
      icon: ShieldAlert,
      tone: counts['PERLU CEK'] > 0 ? 'text-orange-700 dark:text-orange-400' : 'text-slate-600 dark:text-slate-400',
      onClick: () => onNavigate('units', undefined, 'PERLU CEK'),
    },
    {
      key: 'approvals',
      label: 'Approval SPV Tertunda',
      count: pendingApprovals.length,
      icon: ClipboardCheck,
      tone: pendingApprovals.length > 0 ? 'text-amber-800 dark:text-amber-300' : 'text-slate-600 dark:text-slate-400',
      onClick: () => onNavigate('approvals'),
    },
    {
      key: 'orders-bc',
      label: 'Order Parsial / Tanpa No BC',
      count: complianceOrders.totalFlagged,
      sub:
        complianceOrders.missingBcCount > 0
          ? `${complianceOrders.missingBcCount} no BC`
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
      label: 'Problem Action Terbuka',
      count: openProblems.length,
      icon: AlertTriangle,
      tone: openProblems.length > 0 ? 'text-rose-700 dark:text-rose-400' : 'text-slate-600 dark:text-slate-400',
      onClick: () => onNavigate('problems'),
    },
  ];

  const activeRankMeta =
    rankMode === 'critical'
      ? {
          title: 'STOK SKU KRITIS',
          hint: topCriticalList.isFallback ? 'Semua SKU aman · kesiapan terendah' : undefined,
          items: topCriticalList.items,
        }
      : rankMode === 'aging'
      ? {
          title: 'PRIORITAS AGING',
          hint: topAgingList.isFallback ? '0 overdue · regrind tertinggi' : undefined,
          items: topAgingList.items,
        }
      : {
          title: 'MESIN TERPADAT',
          hint: undefined,
          items: topMachineList,
        };

  return (
    <div className="space-y-5">
      {/* Executive Header Row */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            OVERVIEW
          </h1>
          <span className="text-sm text-slate-600 dark:text-slate-400">
            Control Tower Alat Potong & Kepatuhan Operasional
          </span>
        </div>

        <div className="no-print flex flex-wrap items-center gap-2.5">
          {/* Dropdown 1: Kategori */}
          <div className="inline-flex flex-col rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 shadow-2xs min-w-[140px]">
            <label
              htmlFor="dash-category"
              className="text-xs font-medium text-slate-600 dark:text-slate-400 leading-none"
            >
              Kategori
            </label>
            <select
              id="dash-category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'ALL' | ToolCategory)}
              className="mt-1 bg-transparent text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="ALL" className="dark:bg-[#111B2E]">Semua Alat</option>
              <option value="Saw Blade" className="dark:bg-[#111B2E]">Saw Blade</option>
              <option value="Cutter" className="dark:bg-[#111B2E]">Cutter</option>
            </select>
          </div>

          {/* Dropdown 2: Brand */}
          <div className="inline-flex flex-col rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-1.5 shadow-2xs min-w-[130px]">
            <label
              htmlFor="dash-brand"
              className="text-xs font-medium text-slate-600 dark:text-slate-400 leading-none"
            >
              Brand
            </label>
            <select
              id="dash-brand"
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="mt-1 bg-transparent text-xs font-semibold text-slate-900 dark:text-slate-100 cursor-pointer"
            >
              <option value="ALL" className="dark:bg-[#111B2E]">Semua Brand</option>
              {brands.map((b) => (
                <option key={b} value={b} className="dark:bg-[#111B2E]">
                  {b}
                </option>
              ))}
            </select>
          </div>

          {/* Refresh */}
          <button
            type="button"
            onClick={refreshAll}
            disabled={loadingData}
            title="Segarkan data Firestore"
            className="exec-touch exec-btn-secondary h-10 px-3 rounded-xl inline-flex items-center gap-1.5 text-xs font-semibold shadow-2xs disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loadingData ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">Segarkan</span>
          </button>

          {/* Print Icon Button */}
          <button
            type="button"
            onClick={() => window.print()}
            title="Cetak ringkasan dashboard"
            aria-label="Cetak ringkasan dashboard"
            className="exec-touch exec-btn-secondary h-10 w-10 rounded-xl inline-flex items-center justify-center shadow-2xs cursor-pointer shrink-0"
          >
            <Printer className="h-4 w-4" />
          </button>
        </div>
      </div>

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
                Database Firestore siap — Data belum diimpor
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 max-w-2xl">
                Buka menu <strong>Administrasi — Impor Master</strong> untuk mengunduh Excel bersih
                (0 error) atau langsung impor paket <strong>Full Clean (2.804 record)</strong> /{' '}
                <strong>Master Saja (777 record)</strong>.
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

      {/* 5 Vibrant Gradient KPI Cards (Manufacturing Control Tower) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <GradientKpiCard
          tone="blue"
          icon={Boxes}
          label="TOTAL UNIT AKTIF"
          value={counts.activeTotal.toLocaleString('id-ID')}
          sub={
            stockoutSkuCount > 0
              ? `${stockoutSkuCount} SKU siap 0 · ${counts['PERLU CEK']} cek`
              : `${skuHealthList.length} SKU aman · ${counts.SCRAP} scrap`
          }
          trend={stockoutSkuCount > 0 ? 'down' : 'neutral'}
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
          sub={`${agingAlerts.waitingOverdue.length} aging > ${settings.waitingAgingLimitDays} hari`}
          trend={agingAlerts.waitingOverdue.length > 0 ? 'down' : 'neutral'}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'MENUNGGU ASAH')}
        />
        <GradientKpiCard
          tone="teal"
          icon={Truck}
          label="DIASAH VENDOR"
          value={counts.DIASAH.toLocaleString('id-ID')}
          sub={`${agingAlerts.vendorOverdue.length} lewat SLA vendor`}
          trend={agingAlerts.vendorOverdue.length > 0 ? 'down' : 'neutral'}
          loading={loadingData}
          onClick={() => onNavigate('units', undefined, 'DIASAH')}
        />
      </section>

      {/* Perjalanan Pengasahan: Dari Tumpul s/d Warehouse Siap Pakai (6 Fase SOP) */}
      <section className="exec-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100">
                PERJALANAN PENGASAHAN (TUMPUL KE WAREHOUSE SIAP PAKAI)
              </h2>
              {regrindJourney.summary.avgLeadTimeDays !== null && (
                <span className="font-mono text-xs font-semibold text-blue-700 dark:text-cyan-400">
                  · Rata² Vendor {regrindJourney.summary.avgLeadTimeDays} hari
                </span>
              )}
              {regrindJourney.summary.avgTotalCycleDays !== null && (
                <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                  · Siklus Tumpul–PT {regrindJourney.summary.avgTotalCycleDays} hari
                </span>
              )}
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
              Pantau qty, tanggal mulai/terlama, dan durasi setiap tahapan SOP hingga unit kembali siap dipakai. Klik baris order untuk membuka diagram 7 fase lengkap.
            </p>
          </div>

          <div
            role="tablist"
            aria-label="Filter daftar perjalanan pengasahan"
            className="inline-flex rounded-lg bg-slate-100 dark:bg-[#0B1220] p-0.5 text-xs self-start md:self-auto"
          >
            <button
              type="button"
              role="tab"
              aria-selected={journeyTab === 'active'}
              onClick={() => setJourneyTab('active')}
              className={`exec-touch px-3 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                journeyTab === 'active'
                  ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Berjalan ({regrindJourney.activeItems.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={journeyTab === 'returned'}
              onClick={() => setJourneyTab('returned')}
              className={`exec-touch px-3 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                journeyTab === 'returned'
                  ? 'bg-white dark:bg-[#1E2D45] text-emerald-700 dark:text-emerald-300 shadow-2xs'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Kembali ke PT ({regrindJourney.returnedItems.length})
            </button>
          </div>
        </div>

        {/* 6-Stage Connected SOP Pipeline Stepper */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-2.5">
          {[
            {
              step: '1',
              title: 'Tumpul di Gudang',
              place: 'Produksi ke WH · Belum PR',
              value: regrindJourney.summary.antreAsahCount,
              unitLabel: 'unit',
              metaLine: `Tgl: ${regrindJourney.summary.antreEarliestDate || '—'} · ${
                regrindJourney.summary.antreMaxAgeDays !== null
                  ? `${regrindJourney.summary.antreMaxAgeDays} hari`
                  : '0 hari'
              }`,
              sub: `${regrindJourney.summary.tiketTumpulCount} tiket · ${regrindJourney.summary.antreUnplannedCount} belum PR · ${regrindJourney.summary.antreOverdueCount} aging`,
              icon: Clock,
              toneClass: 'text-amber-800 dark:text-amber-300',
              dotClass: 'bg-amber-500',
              isAlert: regrindJourney.summary.antreOverdueCount > 0 || regrindJourney.summary.tiketTumpulCount > 0,
              onClick: () =>
                onNavigate(
                  regrindJourney.summary.tiketTumpulCount > 0 ? 'requests' : 'units',
                  undefined,
                  regrindJourney.summary.tiketTumpulCount > 0 ? undefined : 'MENUNGGU ASAH'
                ),
            },
            {
              step: '2',
              title: 'PR ke PO Purchasing',
              place: `SOP #3–7 · Std ${SOP_STAGE_LEAD_DAYS.PR_TO_PO} hari`,
              value: regrindJourney.summary.prToPoUnitCount,
              unitLabel: `unit (${regrindJourney.summary.prToPoOrderCount} ord)`,
              metaLine: `PR: ${regrindJourney.summary.prToPoEarliestDate || '—'} · ${
                regrindJourney.summary.prToPoMaxAgeDays !== null
                  ? `${regrindJourney.summary.prToPoMaxAgeDays} hari`
                  : '—'
              }`,
              sub:
                regrindJourney.summary.prToPoOverdueCount > 0
                  ? `${regrindJourney.summary.prToPoOverdueCount} order lewat Std ${SOP_STAGE_LEAD_DAYS.PR_TO_PO} hari`
                  : `${regrindJourney.summary.prToPoOrderCount} draft tunggu No. PO`,
              icon: FileText,
              toneClass: 'text-slate-700 dark:text-slate-300',
              dotClass: 'bg-slate-500',
              isAlert: regrindJourney.summary.prToPoOverdueCount > 0,
              onClick: () => onNavigate('orders', undefined, undefined, 'STAGE:PR_TO_PO'),
            },
            {
              step: '3',
              title: 'EXIM / Bea Cukai',
              place: `SOP #8–10 · Std ${SOP_STAGE_LEAD_DAYS.EXIM_BC} hari`,
              value: regrindJourney.summary.eximBcUnitCount,
              unitLabel: `unit (${regrindJourney.summary.eximBcOrderCount} ord)`,
              metaLine: `Ajukan: ${regrindJourney.summary.eximBcEarliestDate || '—'} · ${
                regrindJourney.summary.eximBcMaxAgeDays !== null
                  ? `${regrindJourney.summary.eximBcMaxAgeDays} hari`
                  : '—'
              }`,
              sub:
                regrindJourney.summary.eximBcOverdueCount > 0
                  ? `${regrindJourney.summary.eximBcOverdueCount} order lewat Std ${SOP_STAGE_LEAD_DAYS.EXIM_BC} hari`
                  : `${regrindJourney.summary.eximBcOrderCount} order proses BC`,
              icon: FileCheck2,
              toneClass: 'text-indigo-700 dark:text-indigo-400',
              dotClass: 'bg-indigo-500',
              isAlert: regrindJourney.summary.eximBcOverdueCount > 0,
              onClick: () => onNavigate('orders', undefined, undefined, 'STAGE:EXIM_BC'),
            },
            {
              step: '4',
              title: 'Jadwal & Pickup',
              place: `SOP #11–17 · Std ${SOP_STAGE_LEAD_DAYS.READY_PICKUP} hari`,
              value: regrindJourney.summary.pickupUnitCount,
              unitLabel: `unit (${regrindJourney.summary.pickupOrderCount} ord)`,
              metaLine: `Tgl: ${regrindJourney.summary.pickupEarliestDate || '—'} · ${
                regrindJourney.summary.pickupMaxAgeDays !== null
                  ? `${regrindJourney.summary.pickupMaxAgeDays} hari`
                  : '—'
              }`,
              sub:
                regrindJourney.summary.pickupOverdueCount > 0
                  ? `${regrindJourney.summary.pickupOverdueCount} order lewat Std ${SOP_STAGE_LEAD_DAYS.READY_PICKUP} hari`
                  : `${regrindJourney.summary.pickupOrderCount} siap keluar RDI`,
              icon: ClipboardCheck,
              toneClass: 'text-violet-700 dark:text-violet-400',
              dotClass: 'bg-violet-500',
              isAlert: regrindJourney.summary.pickupOverdueCount > 0,
              onClick: () => onNavigate('orders', undefined, undefined, 'STAGE:READY_PICKUP'),
            },
            {
              step: '5',
              title: 'Asah di Vendor',
              place: `SOP #18–20 · SLA / ${SOP_STAGE_LEAD_DAYS.VENDOR_PROCESS} hari`,
              value: regrindJourney.summary.diasahVendorCount,
              unitLabel: `unit (${regrindJourney.summary.openVendorOrdersCount} ord)`,
              metaLine: `Kirim: ${regrindJourney.summary.vendorEarliestDate || '—'} · ${
                regrindJourney.summary.vendorMaxAgeDays !== null
                  ? `${regrindJourney.summary.vendorMaxAgeDays} hari`
                  : '—'
              }`,
              sub:
                regrindJourney.summary.vendorOverdueCount > 0
                  ? `${regrindJourney.summary.vendorOverdueCount} unit lewat SLA${
                      regrindJourney.summary.discrepancyOrderCount > 0
                        ? ` · ${regrindJourney.summary.discrepancyOrderCount} disc`
                        : ''
                    }`
                  : `${regrindJourney.summary.openVendorOrdersCount} order aktif${
                      regrindJourney.summary.partialOrderCount > 0
                        ? ` (${regrindJourney.summary.partialOrderCount} parsial)`
                        : ''
                    }`,
              icon: Truck,
              toneClass: 'text-blue-700 dark:text-cyan-400',
              dotClass: 'bg-blue-600',
              isAlert: regrindJourney.summary.vendorOverdueCount > 0 || regrindJourney.summary.discrepancyOrderCount > 0,
              onClick: () => onNavigate('units', undefined, 'DIASAH'),
            },
            {
              step: '6',
              title: 'Kembali PT ke Siap',
              place: 'SOP #21–23 · Std 90 mnt',
              value:
                regrindJourney.summary.returnedUnitCount > 0
                  ? regrindJourney.summary.returnedUnitCount
                  : regrindJourney.summary.completedOrderCount,
              unitLabel: regrindJourney.summary.returnedUnitCount > 0 ? 'unit' : 'order',
              metaLine: `Terakhir: ${regrindJourney.summary.returnedLatestDate || '—'} · ${
                regrindJourney.summary.avgTotalCycleDays !== null
                  ? `${regrindJourney.summary.avgTotalCycleDays} hari siklus`
                  : regrindJourney.summary.avgLeadTimeDays !== null
                  ? `${regrindJourney.summary.avgLeadTimeDays} hari vendor`
                  : '—'
              }`,
              sub:
                regrindJourney.summary.returnedUnitCount > 0
                  ? `${regrindJourney.summary.returnedReadyCount} siap · ${regrindJourney.summary.returnedCheckCount} QC · ${regrindJourney.summary.completedOrderCount} order`
                  : `${regrindJourney.summary.completedOrderCount} order SELESAI`,
              icon: PackageCheck,
              toneClass: 'text-emerald-700 dark:text-emerald-400',
              dotClass: 'bg-emerald-500',
              isAlert: regrindJourney.summary.returnedCheckCount > 0,
              onClick: () => onNavigate('orders', undefined, undefined, 'SELESAI'),
            },
          ].map((st, idx) => {
            const StepIcon = st.icon;
            const connectorVisibility =
              idx < 5
                ? (idx + 1) % 3 !== 0
                  ? 'hidden lg:block'
                  : 'hidden xl:block'
                : 'hidden';
            return (
              <div key={st.step} className="relative flex items-stretch">
                <button
                  type="button"
                  onClick={st.onClick}
                  className="w-full text-left rounded-xl border border-slate-200 dark:border-[#1E2D45] hover:border-blue-400/70 dark:hover:border-cyan-500/50 bg-slate-50/70 dark:bg-[#0B1220] hover:bg-white dark:hover:bg-[#16233A] p-3 transition-colors cursor-pointer"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                      <span className={`h-1.5 w-1.5 rounded-full ${st.dotClass}`} />
                      Tahap {st.step}
                    </span>
                    <StepIcon className={`h-3.5 w-3.5 shrink-0 ${st.toneClass}`} />
                  </div>
                  <div className="mt-1 font-display text-xs font-bold text-slate-900 dark:text-white truncate">
                    {st.title}
                  </div>
                  <div className="text-xs font-mono text-slate-600 dark:text-slate-400 truncate">
                    {st.place}
                  </div>
                  <div className="mt-2 flex items-baseline gap-1.5 flex-wrap">
                    <span className={`font-display text-lg font-extrabold tabular-nums ${st.toneClass}`}>
                      {st.value.toLocaleString('id-ID')}
                    </span>
                    <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
                      {st.unitLabel}
                    </span>
                  </div>
                  <div
                    className={`mt-1 font-mono text-xs truncate ${
                      st.isAlert
                        ? 'text-rose-700 dark:text-rose-400 font-semibold'
                        : 'text-slate-600 dark:text-slate-300'
                    }`}
                    title={st.metaLine}
                  >
                    {st.metaLine}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate" title={st.sub}>
                    {st.sub}
                  </div>
                </button>
                {idx < 5 && (
                  <ChevronRight
                    className={`${connectorVisibility} h-4 w-4 text-slate-400 dark:text-slate-600 absolute -right-2.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none`}
                    aria-hidden="true"
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Live Trace List: Active vs Returned to PT */}
        <div className="rounded-xl border border-slate-200/80 dark:border-[#1E2D45] overflow-hidden">
          {journeyTab === 'active' ? (
            regrindJourney.activeItems.length === 0 ? (
              <div className="px-4 py-6 text-center text-xs text-slate-600 dark:text-slate-400 bg-white dark:bg-[#111B2E]">
                Tidak ada unit atau order yang sedang dalam antrean pengasahan saat ini.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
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
                          className={`font-mono text-xs font-bold px-2 py-0.5 rounded border shrink-0 ${
                            item.stageStep === 1
                              ? 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-400'
                              : item.stageStep === 2
                              ? 'border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300'
                              : item.stageStep === 3
                              ? 'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                              : item.stageStep === 5
                              ? 'border-orange-500/30 bg-orange-500/10 text-orange-700 dark:text-orange-400'
                              : 'border-blue-500/30 bg-blue-500/10 text-blue-700 dark:text-cyan-400'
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
                            Diagram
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
            <div className="px-4 py-6 text-center text-xs text-slate-600 dark:text-slate-400 bg-white dark:bg-[#111B2E]">
              Belum ada riwayat unit kembali dari vendor (`SELESAI DIASAH`) atau order `SELESAI` yang tercatat.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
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
                          ? `Tumpul ${item.tumpulDate} s/d PT ${item.returnDate}`
                          : item.sentDate
                          ? `Kirim ${item.sentDate} s/d PT ${item.returnDate}`
                          : `Kembali PT ${item.returnDate}`}
                      </span>
                      {(item.leadTimeDays !== null || item.totalCycleDays !== null) && (
                        <span className="text-slate-700 dark:text-slate-200 font-semibold tabular-nums">
                          (
                          {item.leadTimeDays !== null ? `${item.leadTimeDays} hari vendor` : ''}
                          {item.leadTimeDays !== null && item.totalCycleDays !== null ? ' · ' : ''}
                          {item.totalCycleDays !== null ? `${item.totalCycleDays} hari siklus` : ''}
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
              className="exec-touch inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer whitespace-nowrap"
            >
              <span>Detail</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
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
                <span className="mt-0.5 text-xs font-semibold tracking-wider text-slate-600 dark:text-slate-400">
                  TOTAL
                </span>
              </div>
            </div>

            <div className="flex-1 w-full space-y-2 text-xs">
              {statusDonutData.length === 0 ? (
                <div className="text-slate-600 dark:text-slate-400 text-center sm:text-left">Belum ada unit.</div>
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
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        {item.value} ({item.pct}%)
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Vertical Bar Chart: Kesiapan per Area/Line Mesin | SKU | Brand */}
        <div className="lg:col-span-4 exec-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100 truncate">
              {barChartTitle}
            </h2>
            <div
              role="tablist"
              aria-label="Mode grafik kesiapan"
              className="inline-flex rounded-lg bg-slate-100 dark:bg-[#0B1220] p-0.5 text-xs shrink-0"
            >
              {(['line', 'sku', 'brand'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={barMode === m}
                  onClick={() => setBarMode(m)}
                  className={`px-2 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    barMode === m
                      ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {m === 'line' ? 'Line' : m === 'sku' ? 'SKU' : 'Brand'}
                </button>
              ))}
            </div>
          </div>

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
                  <Bar dataKey="readiness" radius={[8, 8, 2, 2]} maxBarSize={36}>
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
        </div>

        {/* Ranked Top 5 Card (3 Tabs: Kritis | Aging | Mesin) */}
        <div className="lg:col-span-4 exec-card p-5 flex flex-col">
          <div className="flex items-center justify-between gap-2 mb-1">
            <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100 inline-flex items-center gap-1.5 truncate">
              <Trophy className="h-4 w-4 text-blue-700 dark:text-cyan-400 shrink-0" />
              <span className="truncate">{activeRankMeta.title}</span>
            </h2>
            <div
              role="tablist"
              aria-label="Filter daftar peringkat"
              className="inline-flex rounded-lg bg-slate-100 dark:bg-[#0B1220] p-0.5 text-xs shrink-0"
            >
              {(['critical', 'aging', 'machines'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={rankMode === m}
                  onClick={() => setRankMode(m)}
                  className={`px-2 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                    rankMode === m
                      ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {m === 'critical' ? 'Kritis' : m === 'aging' ? 'Aging' : 'Mesin'}
                </button>
              ))}
            </div>
          </div>

          {activeRankMeta.hint && (
            <p className="text-xs text-slate-600 dark:text-slate-400 mb-1.5">
              {activeRankMeta.hint}
            </p>
          )}

          <div className="flex-1 divide-y divide-slate-100 dark:divide-[#1E2D45] mt-1">
            {activeRankMeta.items.length === 0 ? (
              <div className="py-10 text-center text-xs text-slate-600 dark:text-slate-400">
                Belum ada data untuk ditampilkan.
              </div>
            ) : (
              activeRankMeta.items.map((it, idx) => (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => onNavigate(it.page, it.unitId)}
                  className="w-full py-2.5 flex items-center justify-between gap-3 text-left hover:bg-slate-50 dark:hover:bg-[#16233A] rounded-lg px-1.5 -mx-1.5 transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <RankMedal rank={idx + 1} />
                    <div className="min-w-0">
                      <div className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 truncate">
                        {it.label}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 truncate">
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

      {/* Bottom Asymmetric Row: Manufacturing Table (left 8 cols) + Consolidated Action Queue (right 4 cols) */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
        {/* Executive Dark-Navy Header Table (3 Modes: SKU Kritis | Per Vendor | Per Brand) */}
        <div className="lg:col-span-8 exec-card p-5 flex flex-col">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100">
                {tableMode === 'sku'
                  ? 'PRIORITAS KODE ALAT (STOK KRITIS HARIAN)'
                  : tableMode === 'vendor'
                  ? 'PERFORMA VENDOR ASAH (SLA & LEAD TIME)'
                  : 'EVALUASI UMUR REGRIND PER BRAND'}
              </h2>
              {tableMode === 'vendor' && hasActiveFilter && (
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  (Order &amp; lead time global · unit di vendor mengikuti filter)
                </span>
              )}
              {tableMode === 'sku' && (
                <span className="text-xs text-slate-600 dark:text-slate-400">
                  (SS = max({settings.minSafetyStock}, 50% dipakai))
                </span>
              )}
            </div>
            <div
              role="tablist"
              aria-label="Mode ringkasan tabel dashboard"
              className="inline-flex rounded-lg bg-slate-100 dark:bg-[#0B1220] p-0.5 text-xs"
            >
              <button
                type="button"
                role="tab"
                aria-selected={tableMode === 'sku'}
                onClick={() => setTableMode('sku')}
                className={`exec-touch px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  tableMode === 'sku'
                    ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Kode Alat
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tableMode === 'vendor'}
                onClick={() => setTableMode('vendor')}
                className={`exec-touch px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  tableMode === 'vendor'
                    ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Per Vendor
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tableMode === 'brand'}
                onClick={() => setTableMode('brand')}
                className={`exec-touch px-2.5 py-1 rounded-md font-semibold cursor-pointer transition-colors ${
                  tableMode === 'brand'
                    ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                Per Brand
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-slate-200/80 dark:border-[#1E2D45] flex-1 overflow-hidden">
            {tableMode === 'sku' ? (
              <>
                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
                  {skuHealthList.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                      Belum ada data untuk ditampilkan.
                    </div>
                  ) : (
                    skuHealthList.slice(0, 6).map((s) => (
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
                            className={`inline-flex items-center gap-1.5 font-mono text-xs font-bold shrink-0 ${
                              s.level === 'KRITIS'
                                ? 'text-rose-700 dark:text-rose-400'
                                : s.level === 'TIPIS'
                                ? 'text-amber-800 dark:text-amber-300'
                                : 'text-emerald-700 dark:text-emerald-400'
                            }`}
                          >
                            <span
                              className={`h-2 w-2 rounded-full ${
                                s.level === 'KRITIS'
                                  ? 'bg-rose-500'
                                  : s.level === 'TIPIS'
                                  ? 'bg-amber-500'
                                  : 'bg-emerald-500'
                              }`}
                            />
                            {s.level}
                          </span>
                        </div>
                        <div className="grid grid-cols-4 gap-2 text-xs font-mono">
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Aktif</span>
                            <span className="font-semibold tabular-nums">{s.active}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Siap</span>
                            <span className="font-bold tabular-nums">{s.ready}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Mesin</span>
                            <span className="tabular-nums">{s.used}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Asah</span>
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
                    <thead className="bg-[#091432] text-white">
                      <tr>
                        <th className="px-4 py-3 font-semibold">KODE / SPESIFIKASI (UKURAN)</th>
                        <th className="px-3 py-3 font-semibold text-right">AKTIF</th>
                        <th className="px-3 py-3 font-semibold text-right">SIAP</th>
                        <th className="px-3 py-3 font-semibold text-right">MESIN</th>
                        <th className="px-3 py-3 font-semibold text-right">ASAH</th>
                        <th className="px-3 py-3 font-semibold">MESIN TERKAIT</th>
                        <th className="px-4 py-3 font-semibold text-right">STATUS</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
                      {skuHealthList.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                            Belum ada data untuk ditampilkan.
                          </td>
                        </tr>
                      ) : (
                        skuHealthList.slice(0, 6).map((s) => (
                          <tr
                            key={s.toolCode}
                            className="hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors"
                          >
                            <td className="px-4 py-2 max-w-[260px]" title={`${s.toolCode}${s.specification ? ` — ${s.specification}` : ''}`}>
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
                                  {s.toolCode}{s.toolName ? ` · ${s.toolName}` : ''}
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
                                className={`inline-flex items-center gap-1.5 ${
                                  s.level === 'KRITIS'
                                    ? 'text-rose-700 dark:text-rose-400'
                                    : s.level === 'TIPIS'
                                    ? 'text-amber-800 dark:text-amber-300'
                                    : 'text-emerald-700 dark:text-emerald-400'
                                }`}
                              >
                                <span
                                  className={`h-2 w-2 rounded-full ${
                                    s.level === 'KRITIS'
                                      ? 'bg-rose-500'
                                      : s.level === 'TIPIS'
                                      ? 'bg-amber-500'
                                      : 'bg-emerald-500'
                                  }`}
                                />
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
            ) : tableMode === 'vendor' ? (
              <>
                {/* Mobile cards */}
                <div className="md:hidden divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
                  {vendorOverviewRows.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                      Belum ada data vendor.
                    </div>
                  ) : (
                    vendorOverviewRows.map((v) => (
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
                            <span className="text-slate-600 dark:text-slate-400 block">Order</span>
                            <span className="font-semibold tabular-nums">{v.totalOrders}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Aktif</span>
                            <span className="tabular-nums">{v.openOrders}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Vendor</span>
                            <span className="tabular-nums">{v.inVendorUnits}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">SLA</span>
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
                    <thead className="bg-[#091432] text-white">
                      <tr>
                        <th className="px-4 py-3 font-semibold">VENDOR</th>
                        <th className="px-3 py-3 font-semibold text-right">ORDER</th>
                        <th className="px-3 py-3 font-semibold text-right">AKTIF</th>
                        <th className="px-3 py-3 font-semibold text-right">DI VENDOR</th>
                        <th className="px-3 py-3 font-semibold text-right">LEAD TIME</th>
                        <th className="px-3 py-3 font-semibold text-right">SLA</th>
                        <th className="px-4 py-3 font-semibold text-center" title="Volume kirim & selesai asah per bulan">
                          VOL. ASAH
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
                      {vendorOverviewRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                            Belum ada data vendor.
                          </td>
                        </tr>
                      ) : (
                        vendorOverviewRows.map((v) => (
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
                <div className="md:hidden divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
                  {brandOverviewRows.length === 0 ? (
                    <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                      Belum ada data brand.
                    </div>
                  ) : (
                    brandOverviewRows.map((b) => (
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
                            <span className="text-slate-600 dark:text-slate-400 block">Total</span>
                            <span className="font-semibold tabular-nums">{b.total}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Avg RG</span>
                            <span className="tabular-nums">{b.avgRgText}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Asah</span>
                            <span className="tabular-nums">{b.cycle}</span>
                          </div>
                          <div>
                            <span className="text-slate-600 dark:text-slate-400 block">Scrap</span>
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
                    <thead className="bg-[#091432] text-white">
                      <tr>
                        <th className="px-4 py-3 font-semibold">BRAND</th>
                        <th className="px-3 py-3 font-semibold text-right">TOTAL UNIT</th>
                        <th className="px-3 py-3 font-semibold text-right">SIAP PAKAI</th>
                        <th className="px-3 py-3 font-semibold text-right">RATA² REGRIND</th>
                        <th className="px-3 py-3 font-semibold text-right">SIKLUS ASAH</th>
                        <th className="px-3 py-3 font-semibold text-right">SCRAP</th>
                        <th className="px-4 py-3 font-semibold text-center" title="Volume kirim & selesai asah per bulan">
                          VOL. ASAH
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D45] bg-white dark:bg-[#111B2E]">
                      {brandOverviewRows.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                            Belum ada data brand.
                          </td>
                        </tr>
                      ) : (
                        brandOverviewRows.map((b) => (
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
                : `Grafik Vol. Asah menampilkan aktivitas kirim & selesai asah (${sparkBuckets.monthCount} bln terakhir, netral).`}
            </span>
            {tableMode === 'sku' && (
              <button
                type="button"
                onClick={() => onNavigate('stock')}
                className="exec-touch inline-flex items-center gap-1 font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
              >
                <span>Lihat Semua Stok</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Right Column: Consolidated Compliance, Action Queue & Priority Shortcut */}
        <div className="lg:col-span-4 exec-card p-5 flex flex-col justify-between gap-4">
          <div>
            <div className="flex items-center justify-between gap-2 mb-2.5">
              <h2 className="font-display text-xs font-extrabold tracking-wide text-slate-800 dark:text-slate-100">
                KEPATUHAN &amp; ANTREAN AKSI
              </h2>
              <span className="font-mono text-xs text-slate-600 dark:text-slate-400">ISO · Exim</span>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-[#1E2D45]">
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
                        <span className="text-xs text-slate-600 dark:text-slate-400 font-mono hidden sm:inline">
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

          <div className="border-t border-slate-200 dark:border-[#1E2D45] pt-3.5 space-y-2.5">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
              <strong className="font-mono text-slate-900 dark:text-white">{pendingTickets.length}</strong> tiket tumpul ·{' '}
              <strong className="font-mono text-slate-900 dark:text-white">{agingAlerts.nearMaxRegrind.length}</strong> unit mendekati
              maks regrind.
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
                <span>{openProblems.length > 0 ? 'Lihat Problem' : 'Kontrol Asah'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Footer */}
      <footer className="pt-1 text-center text-xs text-slate-600 dark:text-slate-400">
        Sinkron terakhir {lastSyncedAt || '—'} · Cutover {settings.cutoverDate} · Sumber: Cloud Firestore BladeTrack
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
    </div>
  );
};
