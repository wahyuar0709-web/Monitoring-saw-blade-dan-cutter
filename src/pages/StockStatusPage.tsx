import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Boxes,
  CheckCircle2,
  Download,
} from 'lucide-react';
import {
  EmptyState,
  LoadingState,
  MobileSortBar,
  PageHeader,
  SearchInput,
  SortableTh,
} from '../components/ExecutiveUI';
import { Modal } from '../components/Modal';
import { ToolSpecSummaryBox } from '../components/ToolSpecDetails';
import { useApp } from '../context/AppContext';
import { useTableSort } from '../hooks/useTableSort';
import { formatUserError } from '../lib/errors';
import { exportRowsToXlsx } from '../lib/excel';
import { buildReservedPrUnitMap } from '../lib/regrindJourney';
import { sortByKey } from '../lib/tableSort';
import { getToolDetailFields } from '../lib/toolDetails';
import {
  classifyStockLevel,
  computeSafetyStock,
  daysBetween,
  isUnitAgingOverdue,
  STATUS_META,
  type StockLevel,
  type ToolStatus,
  type ToolType,
  type ToolUnit,
} from '../types/domain';

interface Props {
  initialLevelFilter?: 'ALL' | StockLevel;
  onNavigate?: (
    page: string,
    unitId?: string,
    statusFilter?: 'ALL' | ToolStatus,
    extraFilter?: string
  ) => void;
}

interface StockRow extends ToolType {
  brandDisplay: string;
  materialDisplay: string;
  defaultVendorName: string;
  compatibleMachines: Array<{ machineId: string; machineName: string; areaLine: string }>;
  ready: number;
  inUse: number;
  wait: number;
  waitInPr: number;
  waitUnplanned: number;
  vendor: number;
  check: number;
  activeTotal: number;
  scrap: number;
  overdueCount: number;
  atMaxRegrindCount: number;
  safetyStock: number;
  stockGap: number;
  stockLevel: StockLevel;
  unitsList: ToolUnit[];
}

const LEVEL_META: Record<StockLevel, { textCls: string; icon: React.ReactNode }> = {
  KRITIS: {
    textCls: 'text-rose-700 dark:text-rose-400',
    icon: <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  TIPIS: {
    textCls: 'text-amber-800 dark:text-amber-300',
    icon: <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
  AMAN: {
    textCls: 'text-emerald-700 dark:text-emerald-400',
    icon: <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />,
  },
};

export const StockStatusPage: React.FC<Props> = ({ initialLevelFilter, onNavigate }) => {
  const {
    loadingData,
    settings,
    toolTypes,
    toolUnits,
    toolMachines,
    machineMap,
    vendorMap,
    regrindOrders,
    notify,
  } = useApp();

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'ALL' | 'Saw Blade' | 'Cutter'>('ALL');
  const [brandFilter, setBrandFilter] = useState<string>('ALL');
  const [level, setLevel] = useState<'ALL' | StockLevel>(initialLevelFilter ?? 'ALL');

  const [detailToolCode, setDetailToolCode] = useState<string | null>(null);
  const [drawerStatusFilter, setDrawerStatusFilter] = useState<'ALL' | ToolStatus>('ALL');

  type StockSortKey =
    | 'toolCode'
    | 'specification'
    | 'vendorDefault'
    | 'ready'
    | 'inUse'
    | 'wait'
    | 'vendor'
    | 'check'
    | 'activeTotal'
    | 'safetyStock'
    | 'stockLevel';
  const { sort, toggleSort, setSortKey } = useTableSort<StockSortKey>();

  useEffect(() => {
    if (initialLevelFilter !== undefined) {
      setLevel(initialLevelFilter);
    }
  }, [initialLevelFilter]);

  const reservedPrMap = useMemo(() => buildReservedPrUnitMap(regrindOrders), [regrindOrders]);

  const brandOptions = useMemo(
    () =>
      Array.from(
        new Set(toolTypes.map((t) => t.brand?.trim()).filter((b): b is string => Boolean(b)))
      ).sort((a, b) => a.localeCompare(b, 'id')),
    [toolTypes]
  );

  const machinesByToolCode = useMemo(() => {
    const map: Record<string, Array<{ machineId: string; machineName: string; areaLine: string }>> =
      {};
    toolMachines.forEach((tm) => {
      const m = machineMap[tm.machineId];
      if (!map[tm.toolCode]) map[tm.toolCode] = [];
      if (!map[tm.toolCode].some((x) => x.machineId === tm.machineId)) {
        map[tm.toolCode].push({
          machineId: tm.machineId,
          machineName: m?.machineName || tm.machineId,
          areaLine: m?.areaLine || '',
        });
      }
    });
    Object.values(map).forEach((list) =>
      list.sort((a, b) =>
        a.machineId.localeCompare(b.machineId, 'id', { numeric: true, sensitivity: 'base' })
      )
    );
    return map;
  }, [toolMachines, machineMap]);

  const allRows = useMemo<StockRow[]>(() => {
    const unitsByCode: Record<string, ToolUnit[]> = {};
    toolUnits.forEach((u) => {
      if (!unitsByCode[u.toolCode]) unitsByCode[u.toolCode] = [];
      unitsByCode[u.toolCode].push(u);
    });

    const minSS = settings.minSafetyStock || 1;

    return toolTypes.map((t) => {
      const unitsList = (unitsByCode[t.toolCode] || [])
        .slice()
        .sort((a, b) =>
          a.unitId.localeCompare(b.unitId, 'id', { numeric: true, sensitivity: 'base' })
        );

      let ready = 0;
      let inUse = 0;
      let wait = 0;
      let waitInPr = 0;
      let vendor = 0;
      let check = 0;
      let scrap = 0;
      let overdueCount = 0;
      let atMaxRegrindCount = 0;
      const maxR = t.maxRegrind || 4;

      unitsList.forEach((u) => {
        if (u.currentStatus === 'SIAP PAKAI') ready += 1;
        else if (u.currentStatus === 'DIPAKAI') inUse += 1;
        else if (u.currentStatus === 'MENUNGGU ASAH') {
          wait += 1;
          if (reservedPrMap[u.unitId]) waitInPr += 1;
        } else if (u.currentStatus === 'DIASAH') vendor += 1;
        else if (u.currentStatus === 'PERLU CEK') check += 1;
        else if (u.currentStatus === 'SCRAP') scrap += 1;

        if (u.currentStatus !== 'SCRAP' && u.regrindCount >= maxR) {
          atMaxRegrindCount += 1;
        }
        if (isUnitAgingOverdue(u, vendorMap, settings)) {
          overdueCount += 1;
        }
      });

      const activeTotal = ready + inUse + wait + vendor + check;
      const safetyStock = computeSafetyStock(inUse, minSS);
      const stockGap = ready - safetyStock;
      const stockLevel = classifyStockLevel(ready, inUse, minSS);
      const d = getToolDetailFields(t, t.toolCode);
      const defaultVendorName = t.defaultVendorId
        ? vendorMap[t.defaultVendorId]?.vendorName || ''
        : '';

      return {
        ...t,
        brandDisplay: d.brand,
        materialDisplay: d.material,
        defaultVendorName,
        compatibleMachines: machinesByToolCode[t.toolCode] || [],
        ready,
        inUse,
        wait,
        waitInPr,
        waitUnplanned: Math.max(0, wait - waitInPr),
        vendor,
        check,
        activeTotal,
        scrap,
        overdueCount,
        atMaxRegrindCount,
        safetyStock,
        stockGap,
        stockLevel,
        unitsList,
      };
    });
  }, [toolTypes, toolUnits, machinesByToolCode, vendorMap, settings, reservedPrMap]);

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return allRows.filter((r) => {
      if (category !== 'ALL' && r.toolType !== category) return false;
      if (brandFilter !== 'ALL' && (r.brand?.trim() || '') !== brandFilter) return false;
      if (level !== 'ALL' && r.stockLevel !== level) return false;
      if (!q) return true;
      const machineHaystack = r.compatibleMachines
        .map((m) => `${m.machineId} ${m.machineName} ${m.areaLine}`)
        .join(' ');
      const haystack = [
        r.toolCode,
        r.toolName,
        r.brand,
        r.material,
        r.toolType,
        r.specification,
        r.defaultRack,
        r.defaultVendorId,
        r.defaultVendorName,
        machineHaystack,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return q
        .split(/\s+/)
        .filter(Boolean)
        .every((tok) => haystack.includes(tok));
    });
  }, [allRows, category, brandFilter, level, search]);

  const sortedRows = useMemo(
    () =>
      sortByKey(rows, sort, (r, key) => {
        switch (key) {
          case 'toolCode':
            return `${r.toolName} ${r.toolCode} ${r.brandDisplay}`;
          case 'specification':
            return `${r.specification} ${r.defaultRack || ''}`;
          case 'vendorDefault':
            return `${r.defaultVendorId || ''} ${r.defaultVendorName || ''}`.trim();
          case 'ready':
            return r.ready;
          case 'inUse':
            return r.inUse;
          case 'wait':
            return r.wait;
          case 'vendor':
            return r.vendor;
          case 'check':
            return r.check;
          case 'activeTotal':
            return r.activeTotal;
          case 'safetyStock':
            return r.stockGap;
          case 'stockLevel':
            return r.stockLevel === 'KRITIS' ? 1 : r.stockLevel === 'TIPIS' ? 2 : 3;
        }
      }),
    [rows, sort]
  );

  const detailRow = useMemo(
    () => (detailToolCode ? allRows.find((r) => r.toolCode === detailToolCode) || null : null),
    [allRows, detailToolCode]
  );

  const drawerFilteredUnits = useMemo(() => {
    if (!detailRow) return [];
    if (drawerStatusFilter === 'ALL') return detailRow.unitsList;
    return detailRow.unitsList.filter((u) => u.currentStatus === drawerStatusFilter);
  }, [detailRow, drawerStatusFilter]);

  const openRowDetail = (toolCode: string) => {
    setDrawerStatusFilter('ALL');
    setDetailToolCode(toolCode);
  };

  const exportXlsx = async () => {
    const data = sortedRows.map((r) => ({
      Kode_Alat: r.toolCode,
      Nama: r.toolName,
      Brand: r.brand || '',
      Kategori: r.toolType,
      Material: r.material || '',
      Spesifikasi: r.specification,
      Satuan: r.uom || 'Pcs',
      Rak: r.defaultRack,
      Max_Asah: r.maxRegrind,
      Vendor_Utama: r.defaultVendorId
        ? `${r.defaultVendorId}${r.defaultVendorName ? ` — ${r.defaultVendorName}` : ''}`
        : '',
      Mesin_Kompatibel: r.compatibleMachines
        .map((m) => `${m.machineId} (${m.machineName})`)
        .join(', '),
      SIAP_PAKAI: r.ready,
      DIPAKAI: r.inUse,
      MENUNGGU_ASAH: r.wait,
      Tunggu_Sudah_PR: r.waitInPr,
      Tunggu_Belum_PR: r.waitUnplanned,
      DIASAH: r.vendor,
      PERLU_CEK: r.check,
      Total_Aktif: r.activeTotal,
      SCRAP: r.scrap,
      Min_Safety_Stock: r.safetyStock,
      Selisih_Min_Stok: r.stockGap,
      Lewat_Batas_Waktu: r.overdueCount,
      Mencapai_Batas_Asah: r.atMaxRegrindCount,
      Status_Stok: r.stockLevel,
    }));
    try {
      await exportRowsToXlsx(
        data,
        'Stock Status',
        `Stock_Status_${new Date().toISOString().slice(0, 10)}.xlsx`
      );
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengekspor Excel.'), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Stok Alat (${rows.length})`}
        subtitle={`Ringkasan ketersediaan per Kode Alat · Stok pengaman minimal ${settings.minSafetyStock} unit. Klik baris atau Rincian untuk melihat daftar unit.`}
        actions={
          <button
            type="button"
            onClick={exportXlsx}
            disabled={rows.length === 0}
            className="exec-touch inline-flex items-center justify-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Ekspor XLSX</span>
          </button>
        }
      />

      <div className="flex flex-col lg:flex-row gap-2.5">
        <SearchInput
          className="flex-1"
          value={search}
          onChange={setSearch}
          placeholder="Cari Kode Alat, Nama, Brand, Material, Spesifikasi, Vendor, atau Mesin..."
          ariaLabel="Cari Kode Alat, Nama, Brand, Material, Spesifikasi, Vendor, atau Mesin"
        />
        <select
          aria-label="Filter kategori alat"
          value={category}
          onChange={(e) => setCategory(e.target.value as 'ALL' | 'Saw Blade' | 'Cutter')}
          className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="Saw Blade">Saw Blade</option>
          <option value="Cutter">Cutter</option>
        </select>
        {brandOptions.length > 0 && (
          <select
            aria-label="Filter brand alat"
            value={brandFilter}
            onChange={(e) => setBrandFilter(e.target.value)}
            className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
          >
            <option value="ALL">Semua Brand</option>
            {brandOptions.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        )}
        <select
          aria-label="Filter kondisi stok"
          value={level}
          onChange={(e) => setLevel(e.target.value as 'ALL' | StockLevel)}
          className="exec-touch rounded-xl border border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] px-3 py-2 text-xs font-medium text-slate-900 dark:text-slate-100"
        >
          <option value="ALL">Semua Kondisi Stok</option>
          <option value="KRITIS">KRITIS (Siap = 0)</option>
          <option value="TIPIS">TIPIS (≤ Batas Pengaman)</option>
          <option value="AMAN">AMAN</option>
        </select>
      </div>

      {loadingData && toolTypes.length === 0 ? (
        <LoadingState label="Memuat data stok alat..." />
      ) : rows.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="Tidak ada tipe alat yang cocok"
          description="Ubah kata kunci pencarian atau filter kategori/brand/kondisi stok."
        />
      ) : (
        <>
          <MobileSortBar
            ariaLabel="Urutkan daftar stok alat"
            sort={sort}
            onSelectKey={setSortKey}
            onToggleDir={() => sort.key && toggleSort(sort.key)}
            options={[
              { key: 'toolCode', label: 'Alat & Brand' },
              { key: 'specification', label: 'Spesifikasi' },
              { key: 'vendorDefault', label: 'Vendor Utama' },
              { key: 'ready', label: 'Siap Pakai' },
              { key: 'inUse', label: 'Dipakai' },
              { key: 'wait', label: 'Menunggu Asah' },
              { key: 'vendor', label: 'Di Vendor' },
              { key: 'activeTotal', label: 'Total Aktif' },
              { key: 'safetyStock', label: 'Selisih Min. Stok' },
              { key: 'stockLevel', label: 'Kondisi Stok' },
            ]}
          />

          {/* Mobile card list */}
          <div className="md:hidden space-y-2.5">
            {sortedRows.map((r) => {
              const badge = LEVEL_META[r.stockLevel];
              return (
                <div key={r.toolCode} className="exec-card p-3.5 text-xs space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => openRowDetail(r.toolCode)}
                        className="font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-cyan-400 hover:underline text-left cursor-pointer"
                      >
                        {r.toolName || r.toolCode}
                      </button>
                      <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        <span className="font-mono font-medium">{r.toolCode}</span> · {r.brandDisplay} · {r.toolType} · {r.materialDisplay}
                      </div>
                      <div className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 break-words mt-1">
                        {r.specification || '—'}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-xs font-bold shrink-0 ${badge.textCls}`}
                    >
                      {badge.icon}
                      {r.stockLevel}
                    </span>
                  </div>

                  <div className="text-xs text-slate-600 dark:text-slate-400 flex flex-wrap gap-x-3 gap-y-0.5">
                    <span>
                      Rak: <strong className="font-mono text-slate-800 dark:text-slate-200">{r.defaultRack || '—'}</strong>
                    </span>
                    <span>
                      Maks Asah: <strong className="font-mono text-slate-800 dark:text-slate-200">{r.maxRegrind}x</strong>
                    </span>
                    <span>
                      Mesin: <strong className="font-mono text-slate-800 dark:text-slate-200">{r.compatibleMachines.length}</strong>
                    </span>
                    {r.defaultVendorId && (
                      <span>
                        Vendor: <strong className="font-mono text-slate-800 dark:text-slate-200">{r.defaultVendorId}</strong>
                      </span>
                    )}
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] p-2 text-center font-mono tabular-nums">
                    <div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Siap</div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">{r.ready}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Dipakai</div>
                      <div className="font-semibold text-sky-700 dark:text-sky-400">{r.inUse}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Tunggu</div>
                      <div className="font-semibold text-amber-800 dark:text-amber-300">{r.wait}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Vendor</div>
                      <div className="font-semibold text-indigo-700 dark:text-indigo-400">{r.vendor}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Cek</div>
                      <div className="font-semibold text-orange-700 dark:text-orange-400">{r.check}</div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-600 dark:text-slate-400">Scrap</div>
                      <div className="font-semibold text-slate-600 dark:text-slate-400">{r.scrap}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="font-mono text-slate-600 dark:text-slate-400 tabular-nums space-x-2">
                      <span>
                        Aktif: <strong className="text-slate-900 dark:text-slate-100">{r.activeTotal}</strong>
                      </span>
                      <span>·</span>
                      <span>
                        Min {r.safetyStock} (
                        <strong
                          className={
                            r.stockGap < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : r.stockGap === 0
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }
                        >
                          {r.stockGap >= 0 ? `+${r.stockGap}` : r.stockGap}
                        </strong>
                        )
                      </span>
                      {r.wait > 0 && (
                        <>
                          <span>·</span>
                          <span>
                            PR: {r.waitInPr}/{r.wait}
                          </span>
                        </>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => openRowDetail(r.toolCode)}
                      className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-medium text-blue-700 dark:text-cyan-400 cursor-pointer"
                    >
                      Rincian ({r.unitsList.length})
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block exec-card overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="Alat & Brand" sortKey="toolCode" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Spesifikasi, Rak & Mesin" sortKey="specification" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Vendor Utama" sortKey="vendorDefault" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Siap" sortKey="ready" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Dipakai" sortKey="inUse" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Tunggu / PR" sortKey="wait" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Vendor" sortKey="vendor" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Cek" sortKey="check" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Aktif / Scrap" sortKey="activeTotal" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Min. Stok & Selisih" sortKey="safetyStock" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" title="Stok Pengaman Minimal & Selisih terhadap stok Siap Pakai" />
                  <SortableTh label="Kondisi" sortKey="stockLevel" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <th className="px-3 py-2.5 text-right">Rincian</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[var(--surface-border)]">
                {sortedRows.map((r) => {
                  const badge = LEVEL_META[r.stockLevel];
                  return (
                    <tr
                      key={r.toolCode}
                      className="hover:bg-slate-50 dark:hover:bg-[#16233A] transition-colors align-top"
                    >
                      <td className="px-3 py-2.5 min-w-[185px] max-w-[240px]">
                        <button
                          type="button"
                          onClick={() => openRowDetail(r.toolCode)}
                          className="font-semibold text-slate-900 dark:text-slate-100 hover:text-blue-700 dark:hover:text-cyan-400 hover:underline text-left truncate block max-w-full cursor-pointer"
                          title={r.toolName || r.toolCode}
                        >
                          {r.toolName || r.toolCode}
                        </button>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          <span className="font-mono">{r.toolCode}</span> · {r.brandDisplay} · {r.toolType} · {r.materialDisplay}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[185px] max-w-[245px]">
                        <div
                          className="font-mono text-xs font-medium text-slate-800 dark:text-slate-100 break-words"
                          title={r.specification}
                        >
                          {r.specification || '—'}
                        </div>
                        <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          Rak {r.defaultRack || '—'} · Maks {r.maxRegrind}x · {r.compatibleMachines.length} mesin
                        </div>
                      </td>
                      <td className="px-3 py-2.5 min-w-[125px] max-w-[175px]">
                        <div className="font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                          {r.defaultVendorId || '—'}
                        </div>
                        <div
                          className="text-[11px] text-slate-600 dark:text-slate-400 truncate mt-0.5"
                          title={r.defaultVendorName}
                        >
                          {r.defaultVendorName || 'Belum diatur'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                        <div className="font-bold text-emerald-700 dark:text-emerald-400">{r.ready}</div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          {r.uom || 'Pcs'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums text-sky-700 dark:text-sky-400 font-medium whitespace-nowrap">
                        {r.inUse}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                        <div className="text-amber-800 dark:text-amber-300 font-medium">{r.wait}</div>
                        {r.wait > 0 && (
                          <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                            {r.waitInPr} PR · {r.waitUnplanned} blm
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums text-indigo-700 dark:text-indigo-400 font-medium whitespace-nowrap">
                        {r.vendor}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums text-orange-700 dark:text-orange-400 font-medium whitespace-nowrap">
                        {r.check}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{r.activeTotal}</div>
                        <div className="text-[11px] text-slate-600 dark:text-slate-400 mt-0.5">
                          Scrap: {r.scrap}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-right tabular-nums whitespace-nowrap">
                        <div className="text-slate-700 dark:text-slate-300">Min {r.safetyStock}</div>
                        <div
                          className={`text-[11px] font-semibold mt-0.5 ${
                            r.stockGap < 0
                              ? 'text-rose-700 dark:text-rose-400'
                              : r.stockGap === 0
                              ? 'text-amber-800 dark:text-amber-300'
                              : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          {r.stockGap >= 0 ? `+${r.stockGap}` : r.stockGap}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <span className={`inline-flex items-center gap-1 font-mono text-xs font-bold ${badge.textCls}`}>
                          {badge.icon}
                          {r.stockLevel}
                        </span>
                        {(r.overdueCount > 0 || r.atMaxRegrindCount > 0) && (
                          <div className="font-mono text-[11px] text-amber-800 dark:text-amber-300 mt-0.5">
                            {r.overdueCount > 0 ? `${r.overdueCount} lewat batas` : ''}
                            {r.overdueCount > 0 && r.atMaxRegrindCount > 0 ? ' · ' : ''}
                            {r.atMaxRegrindCount > 0 ? `${r.atMaxRegrindCount} batas asah` : ''}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openRowDetail(r.toolCode)}
                          className="text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                        >
                          Rincian ({r.unitsList.length})
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Stock Detail & Unit Breakdown Drawer */}
      <Modal
        open={Boolean(detailRow)}
        onClose={() => setDetailToolCode(null)}
        size="drawer-right"
        title={detailRow ? `${detailRow.toolCode} — ${detailRow.toolName}` : ''}
        subtitle={
          detailRow
            ? `${detailRow.brandDisplay} · ${detailRow.toolType} · ${detailRow.materialDisplay}`
            : undefined
        }
        headerExtra={
          detailRow && onNavigate ? (
            <button
              type="button"
              onClick={() => {
                const tc = detailRow.toolCode;
                setDetailToolCode(null);
                onNavigate('units', undefined, 'ALL', `TOOL:${tc}`);
              }}
              className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-blue-700 dark:text-cyan-400 cursor-pointer whitespace-nowrap"
            >
              <span>Buka Unit Alat</span>
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          ) : undefined
        }
      >
        {detailRow && (
          <div className="space-y-4 text-xs">
            <ToolSpecSummaryBox
              toolType={detailRow}
              toolCode={detailRow.toolCode}
              extraNote={`Rak ${detailRow.defaultRack || '—'} · Maks Asah ${detailRow.maxRegrind}x · Satuan ${detailRow.uom || 'Pcs'}${
                detailRow.defaultVendorId
                  ? ` · Vendor Utama ${detailRow.defaultVendorId}${
                      detailRow.defaultVendorName ? ` (${detailRow.defaultVendorName})` : ''
                    }`
                  : ''
              }`}
            />

            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] p-2.5 text-center font-mono tabular-nums">
              <div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">Siap</div>
                <div className="font-bold text-emerald-700 dark:text-emerald-400">{detailRow.ready}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">Dipakai</div>
                <div className="font-semibold text-sky-700 dark:text-sky-400">{detailRow.inUse}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">Tunggu</div>
                <div className="font-semibold text-amber-800 dark:text-amber-300">{detailRow.wait}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">Vendor</div>
                <div className="font-semibold text-indigo-700 dark:text-indigo-400">{detailRow.vendor}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">Cek</div>
                <div className="font-semibold text-orange-700 dark:text-orange-400">{detailRow.check}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-600 dark:text-slate-400">Scrap</div>
                <div className="font-semibold text-slate-600 dark:text-slate-400">{detailRow.scrap}</div>
              </div>
            </div>

            <div className="space-y-1">
              <div className="font-semibold text-slate-800 dark:text-slate-200">
                Mesin Kompatibel ({detailRow.compatibleMachines.length})
              </div>
              {detailRow.compatibleMachines.length === 0 ? (
                <p className="text-slate-600 dark:text-slate-400">
                  Belum ada pemetaan mesin di Master Data.
                </p>
              ) : (
                <div className="text-slate-700 dark:text-slate-300 leading-relaxed">
                  {detailRow.compatibleMachines.map((m, idx) => (
                    <span key={m.machineId}>
                      {idx > 0 ? ' · ' : ''}
                      <span className="font-mono font-medium">{m.machineId}</span> ({m.machineName})
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 border-t border-slate-200 dark:border-[#1E2D45] pt-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                  Daftar Unit ({drawerFilteredUnits.length})
                </h3>
                <select
                  aria-label="Filter status unit pada rincian stok"
                  value={drawerStatusFilter}
                  onChange={(e) => setDrawerStatusFilter(e.target.value as 'ALL' | ToolStatus)}
                  className="rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1 text-xs"
                >
                  <option value="ALL">Semua Status ({detailRow.unitsList.length})</option>
                  <option value="SIAP PAKAI">SIAP PAKAI ({detailRow.ready})</option>
                  <option value="DIPAKAI">DIPAKAI ({detailRow.inUse})</option>
                  <option value="MENUNGGU ASAH">MENUNGGU ASAH ({detailRow.wait})</option>
                  <option value="DIASAH">DIASAH ({detailRow.vendor})</option>
                  <option value="PERLU CEK">PERLU CEK ({detailRow.check})</option>
                  <option value="SCRAP">SCRAP ({detailRow.scrap})</option>
                </select>
              </div>

              {drawerFilteredUnits.length === 0 ? (
                <p className="py-4 text-center text-slate-600 dark:text-slate-400">
                  Tidak ada unit pada status ini.
                </p>
              ) : (
                <div className="divide-y divide-slate-200 dark:divide-[#1E2D45] border border-slate-200 dark:border-[#1E2D45] rounded-xl overflow-hidden">
                  {drawerFilteredUnits.map((u) => {
                    const days = daysBetween(u.lastEventDate);
                    const isOverdue = isUnitAgingOverdue(u, vendorMap, settings);
                    const machineName = u.currentMachineId
                      ? machineMap[u.currentMachineId]?.machineName
                      : '';
                    const vendorName = u.currentVendorId
                      ? vendorMap[u.currentVendorId]?.vendorName
                      : '';
                    const prOrderId = reservedPrMap[u.unitId];
                    return (
                      <div
                        key={u.unitId}
                        className="p-3 bg-white dark:bg-[#0D1526] flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                              {u.unitId}
                            </span>
                            <span className={`font-mono font-semibold ${STATUS_META[u.currentStatus].textClass}`}>
                              {u.currentStatus}
                            </span>
                            {prOrderId && (
                              <span className="font-mono text-[11px] font-medium text-blue-700 dark:text-cyan-400">
                                · PR {prOrderId}
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-600 dark:text-slate-400">
                            {u.identNr ? `Ident: ${u.identNr} · ` : ''}
                            {u.currentLocation === 'MESIN' && u.currentMachineId
                              ? `Mesin ${u.currentMachineId}${machineName ? ` (${machineName})` : ''}`
                              : u.currentLocation === 'VENDOR'
                              ? `Vendor ${u.currentVendorId || '—'}${vendorName ? ` (${vendorName})` : ''}${
                                  u.currentOrderId ? ` · ${u.currentOrderId}` : ''
                                }`
                              : `${u.currentLocation} · Rak ${u.storageArea || detailRow.defaultRack || '—'}`}
                          </div>
                          <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                            Asah {u.regrindCount}/{detailRow.maxRegrind}x (Siklus #{u.lifeNo}) ·{' '}
                            <span className={isOverdue ? 'text-amber-800 dark:text-amber-300 font-semibold' : ''}>
                              {days !== null ? `${days} hari` : '—'}
                            </span>
                            {u.lastEventDate ? ` (${u.lastEventDate})` : ''}
                          </div>
                        </div>
                        {onNavigate && (
                          <button
                            type="button"
                            onClick={() => {
                              setDetailToolCode(null);
                              onNavigate('scan', u.unitId);
                            }}
                            className="text-blue-700 dark:text-cyan-400 hover:underline font-medium shrink-0 cursor-pointer"
                          >
                            Scan / Aksi
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
};
