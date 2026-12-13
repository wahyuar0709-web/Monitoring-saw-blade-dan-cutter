import type { Machine, MovementLog, ToolType, ToolUnit } from '../types/domain';

export type MachineUsageWindow = '30D' | '90D' | 'ALL';

export interface MachineItemUsage {
  toolCode: string;
  toolName: string;
  brand: string;
  specification: string;
  mountCount: number;
  dullCount: number;
  totalActions: number;
  lastEventDate: string;
}

export interface MachineUsageSummary {
  machineId: string;
  machineName: string;
  areaLine: string;
  active: boolean;
  mountCount: number;
  dullCount: number;
  primaryCount: number;
  currentlyMounted: number;
  uniqueItemsCount: number;
  topItem: MachineItemUsage | null;
  items: MachineItemUsage[];
  series: number[];
  lastEventDate: string;
}

export interface MachineUsageBucketPoint {
  bucketKey: string;
  label: string;
  total: number;
  [machineKey: string]: string | number;
}

export interface MachineUsageSeriesMeta {
  machineId: string;
  machineName: string;
  areaLine: string;
  color: string;
  topItemLabel: string;
  primaryCount: number;
}

export interface MachineUsageAnalytics {
  window: MachineUsageWindow;
  metricActivity: 'DIPASANG KE MESIN' | 'KEMBALI KE GUDANG (TUMPUL)';
  granularity: 'month' | 'day' | 'single';
  bucketLabels: string[];
  chartPoints: MachineUsageBucketPoint[];
  chartSeries: MachineUsageSeriesMeta[];
  machines: MachineUsageSummary[];
  totalMounts: number;
  totalDulls: number;
}

const MACHINE_TREND_COLORS = ['#2563EB', '#10B981', '#F59E0B', '#7C3AED', '#06B6D4'];
const MONTH_SHORT_ID = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];

function formatMonthLabel(ym: string): string {
  const [y, m] = ym.split('-');
  const idx = Number(m) - 1;
  if (!y || Number.isNaN(idx) || idx < 0 || idx > 11) return ym;
  return `${MONTH_SHORT_ID[idx]} ${y.slice(-2)}`;
}

function formatDayLabel(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

function shiftIsoDays(baseIso: string, deltaDays: number): string {
  const d = new Date(`${baseIso}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return baseIso;
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return d.toISOString().slice(0, 10);
}

export function buildMachineUsageAnalytics(params: {
  logs: MovementLog[];
  machines: Machine[];
  machineMap: Record<string, Machine>;
  toolTypeMap: Record<string, ToolType>;
  toolUnits: ToolUnit[];
  window: MachineUsageWindow;
  todayIso?: string;
  matchesToolFilter?: (toolCode: string) => boolean;
}): MachineUsageAnalytics {
  const {
    logs,
    machines,
    machineMap,
    toolTypeMap,
    toolUnits,
    window,
    todayIso = new Date().toISOString().slice(0, 10),
    matchesToolFilter,
  } = params;

  const cutoffDate =
    window === '30D'
      ? shiftIsoDays(todayIso, -30)
      : window === '90D'
      ? shiftIsoDays(todayIso, -90)
      : '';

  // Count currently mounted units per machine (filtered)
  const mountedByMachine: Record<string, number> = {};
  toolUnits.forEach((u) => {
    if (u.currentStatus !== 'DIPAKAI' || !u.currentMachineId) return;
    if (matchesToolFilter && !matchesToolFilter(u.toolCode)) return;
    mountedByMachine[u.currentMachineId] = (mountedByMachine[u.currentMachineId] || 0) + 1;
  });

  // Collect relevant logs
  const relevantLogs = logs.filter((l) => {
    if (l.activity !== 'DIPASANG KE MESIN' && l.activity !== 'KEMBALI KE GUDANG (TUMPUL)') {
      return false;
    }
    const mId = (l.machineId || '').trim();
    if (!mId) return false;
    if (matchesToolFilter && !matchesToolFilter(l.toolCode)) return false;
    if (cutoffDate) {
      const dateStr = (l.eventDate || '').slice(0, 10);
      if (!dateStr || dateStr < cutoffDate) return false;
    }
    return true;
  });

  let totalMounts = 0;
  let totalDulls = 0;
  relevantLogs.forEach((l) => {
    if (l.activity === 'DIPASANG KE MESIN') totalMounts += 1;
    else if (l.activity === 'KEMBALI KE GUDANG (TUMPUL)') totalDulls += 1;
  });

  const metricActivity: 'DIPASANG KE MESIN' | 'KEMBALI KE GUDANG (TUMPUL)' =
    totalMounts > 0 ? 'DIPASANG KE MESIN' : 'KEMBALI KE GUDANG (TUMPUL)';

  const primaryLogs = relevantLogs.filter((l) => l.activity === metricActivity);

  // Determine time buckets from primaryLogs
  const distinctMonths = Array.from(
    new Set(
      primaryLogs
        .map((l) => (l.eventDate || '').slice(0, 7))
        .filter((ym) => /^\d{4}-\d{2}$/.test(ym))
    )
  ).sort();

  const distinctDates = Array.from(
    new Set(
      primaryLogs
        .map((l) => (l.eventDate || '').slice(0, 10))
        .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    )
  ).sort();

  let granularity: 'month' | 'day' | 'single' = 'single';
  let bucketKeys: string[] = [];
  let bucketLabels: string[] = [];

  if (distinctMonths.length >= 2) {
    granularity = 'month';
    bucketKeys = distinctMonths.slice(-6);
    bucketLabels = bucketKeys.map(formatMonthLabel);
  } else if (distinctDates.length >= 2) {
    granularity = 'day';
    bucketKeys = distinctDates.slice(-10);
    bucketLabels = bucketKeys.map(formatDayLabel);
  } else {
    granularity = 'single';
    bucketKeys = distinctDates;
    bucketLabels = distinctDates.map(formatDayLabel);
  }

  const bucketIndex = new Map<string, number>();
  bucketKeys.forEach((k, idx) => bucketIndex.set(k, idx));

  // Aggregate per machine and per toolCode
  interface MutableMachineAgg {
    machineId: string;
    machineName: string;
    areaLine: string;
    active: boolean;
    mountCount: number;
    dullCount: number;
    lastEventDate: string;
    items: Record<string, MachineItemUsage>;
    series: number[];
  }

  const machineAgg: Record<string, MutableMachineAgg> = {};

  const ensureMachine = (machineId: string, fallbackName = ''): MutableMachineAgg => {
    if (!machineAgg[machineId]) {
      const m = machineMap[machineId];
      machineAgg[machineId] = {
        machineId,
        machineName: m?.machineName || fallbackName || machineId,
        areaLine: m?.areaLine || '',
        active: m ? m.active : true,
        mountCount: 0,
        dullCount: 0,
        lastEventDate: '',
        items: {},
        series: new Array(bucketKeys.length).fill(0),
      };
    }
    return machineAgg[machineId];
  };

  relevantLogs.forEach((l) => {
    const mId = l.machineId.trim();
    const agg = ensureMachine(mId, l.machineName);
    const evDate = (l.eventDate || '').slice(0, 10);
    if (evDate && evDate > agg.lastEventDate) {
      agg.lastEventDate = evDate;
    }

    const tt = toolTypeMap[l.toolCode];
    const spec = tt?.specification || l.specificationSnapshot || l.toolCode;
    const brand = (tt?.brand || l.toolCode.split('-')[0] || 'LAINNYA').trim().toUpperCase();
    const toolName = tt?.toolName || l.toolCode;

    if (!agg.items[l.toolCode]) {
      agg.items[l.toolCode] = {
        toolCode: l.toolCode,
        toolName,
        brand,
        specification: spec,
        mountCount: 0,
        dullCount: 0,
        totalActions: 0,
        lastEventDate: evDate,
      };
    }
    const item = agg.items[l.toolCode];
    if (evDate && evDate > item.lastEventDate) {
      item.lastEventDate = evDate;
    }

    if (l.activity === 'DIPASANG KE MESIN') {
      agg.mountCount += 1;
      item.mountCount += 1;
    } else if (l.activity === 'KEMBALI KE GUDANG (TUMPUL)') {
      agg.dullCount += 1;
      item.dullCount += 1;
    }
    item.totalActions += 1;

    if (l.activity === metricActivity && bucketKeys.length > 0) {
      const bKey = granularity === 'month' ? evDate.slice(0, 7) : evDate;
      const bIdx = bucketIndex.get(bKey);
      if (bIdx !== undefined) {
        agg.series[bIdx] += 1;
      }
    }
  });

  // Also include known active machines with currently mounted tools if they weren't in logs yet
  machines.forEach((m) => {
    if (!m.active) return;
    if ((mountedByMachine[m.machineId] || 0) > 0 && !machineAgg[m.machineId]) {
      ensureMachine(m.machineId, m.machineName);
    }
  });

  const machineList: MachineUsageSummary[] = Object.values(machineAgg)
    .map((agg) => {
      const items = Object.values(agg.items).sort((a, b) => {
        const aScore = metricActivity === 'DIPASANG KE MESIN' ? a.mountCount : a.dullCount;
        const bScore = metricActivity === 'DIPASANG KE MESIN' ? b.mountCount : b.dullCount;
        if (bScore !== aScore) return bScore - aScore;
        if (b.totalActions !== a.totalActions) return b.totalActions - a.totalActions;
        return a.toolCode.localeCompare(b.toolCode, 'id');
      });
      const primaryCount =
        metricActivity === 'DIPASANG KE MESIN' ? agg.mountCount : agg.dullCount;
      return {
        machineId: agg.machineId,
        machineName: agg.machineName,
        areaLine: agg.areaLine,
        active: agg.active,
        mountCount: agg.mountCount,
        dullCount: agg.dullCount,
        primaryCount,
        currentlyMounted: mountedByMachine[agg.machineId] || 0,
        uniqueItemsCount: items.length,
        topItem: items[0] || null,
        items,
        series: agg.series,
        lastEventDate: agg.lastEventDate,
      };
    })
    .sort((a, b) => {
      if (b.primaryCount !== a.primaryCount) return b.primaryCount - a.primaryCount;
      if (b.dullCount !== a.dullCount) return b.dullCount - a.dullCount;
      if (b.currentlyMounted !== a.currentlyMounted) return b.currentlyMounted - a.currentlyMounted;
      return a.machineId.localeCompare(b.machineId, 'id', { numeric: true });
    });

  const topMachinesForChart = machineList.filter((m) => m.primaryCount > 0).slice(0, 5);

  const chartSeries: MachineUsageSeriesMeta[] = topMachinesForChart.map((m, idx) => ({
    machineId: m.machineId,
    machineName: m.machineName,
    areaLine: m.areaLine,
    color: MACHINE_TREND_COLORS[idx % MACHINE_TREND_COLORS.length],
    topItemLabel: m.topItem
      ? `${m.topItem.specification || m.topItem.toolCode} (${m.topItem.mountCount || m.topItem.dullCount}×)`
      : '—',
    primaryCount: m.primaryCount,
  }));

  const chartPoints: MachineUsageBucketPoint[] = bucketKeys.map((key, idx) => {
    const point: MachineUsageBucketPoint = {
      bucketKey: key,
      label: bucketLabels[idx],
      total: 0,
    };
    let sum = 0;
    topMachinesForChart.forEach((m) => {
      const val = m.series[idx] || 0;
      point[m.machineId] = val;
      sum += val;
    });
    point.total = sum;
    return point;
  });

  return {
    window,
    metricActivity,
    granularity,
    bucketLabels,
    chartPoints,
    chartSeries,
    machines: machineList,
    totalMounts,
    totalDulls,
  };
}
