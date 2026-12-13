import React, { useEffect, useMemo, useState } from 'react';
import { AlertCircle, AlertTriangle, Boxes, CheckCircle2, Download } from 'lucide-react';
import {
  EmptyState,
  LoadingState,
  MobileSortBar,
  PageHeader,
  SearchInput,
  SortableTh,
} from '../components/ExecutiveUI';
import { useApp } from '../context/AppContext';
import { useTableSort } from '../hooks/useTableSort';
import { formatUserError } from '../lib/errors';
import { exportRowsToXlsx } from '../lib/excel';
import { sortByKey } from '../lib/tableSort';
import { classifyStockLevel, computeSafetyStock, type StockLevel } from '../types/domain';

interface Props {
  initialLevelFilter?: 'ALL' | StockLevel;
}

const LEVEL_META: Record<
  StockLevel,
  { textCls: string; icon: React.ReactNode }
> = {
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

export const StockStatusPage: React.FC<Props> = ({ initialLevelFilter }) => {
  const { loadingData, settings, toolTypes, toolUnits, notify } = useApp();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'ALL' | 'Saw Blade' | 'Cutter'>('ALL');
  const [level, setLevel] = useState<'ALL' | StockLevel>(initialLevelFilter ?? 'ALL');
  type StockSortKey =
    | 'toolCode'
    | 'specification'
    | 'category'
    | 'ready'
    | 'inUse'
    | 'wait'
    | 'vendor'
    | 'check'
    | 'activeTotal'
    | 'scrap'
    | 'safetyStock'
    | 'stockLevel';
  const { sort, toggleSort, setSortKey } = useTableSort<StockSortKey>();

  useEffect(() => {
    if (initialLevelFilter !== undefined) {
      setLevel(initialLevelFilter);
    }
  }, [initialLevelFilter]);

  const rows = useMemo(() => {
    const byCode: Record<
      string,
      {
        ready: number;
        inUse: number;
        wait: number;
        vendor: number;
        check: number;
        scrap: number;
      }
    > = {};

    toolUnits.forEach((u) => {
      if (!byCode[u.toolCode]) {
        byCode[u.toolCode] = { ready: 0, inUse: 0, wait: 0, vendor: 0, check: 0, scrap: 0 };
      }
      const b = byCode[u.toolCode];
      if (u.currentStatus === 'SIAP PAKAI') b.ready += 1;
      else if (u.currentStatus === 'DIPAKAI') b.inUse += 1;
      else if (u.currentStatus === 'MENUNGGU ASAH') b.wait += 1;
      else if (u.currentStatus === 'DIASAH') b.vendor += 1;
      else if (u.currentStatus === 'PERLU CEK') b.check += 1;
      else if (u.currentStatus === 'SCRAP') b.scrap += 1;
    });

    const minSS = settings.minSafetyStock || 1;
    const q = search.trim().toLowerCase();

    return toolTypes
      .map((t) => {
        const b = byCode[t.toolCode] || { ready: 0, inUse: 0, wait: 0, vendor: 0, check: 0, scrap: 0 };
        const activeTotal = b.ready + b.inUse + b.wait + b.vendor + b.check;
        const safetyStock = computeSafetyStock(b.inUse, minSS);
        const stockLevel = classifyStockLevel(b.ready, b.inUse, minSS);
        return { ...t, ...b, activeTotal, safetyStock, stockLevel };
      })
      .filter((r) => {
        if (category !== 'ALL' && r.toolType !== category) return false;
        if (level !== 'ALL' && r.stockLevel !== level) return false;
        if (!q) return true;
        return (
          r.toolCode.toLowerCase().includes(q) ||
          r.toolName.toLowerCase().includes(q) ||
          r.specification.toLowerCase().includes(q)
        );
      });
  }, [toolTypes, toolUnits, settings.minSafetyStock, search, category, level]);

  const sortedRows = useMemo(
    () =>
      sortByKey(rows, sort, (r, key) => {
        switch (key) {
          case 'toolCode':
            return r.toolCode;
          case 'specification':
            return r.specification;
          case 'category':
            return `${r.toolType} ${r.defaultRack || ''}`;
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
          case 'scrap':
            return r.scrap;
          case 'safetyStock':
            return r.safetyStock;
          case 'stockLevel':
            return r.stockLevel === 'KRITIS' ? 1 : r.stockLevel === 'TIPIS' ? 2 : 3;
        }
      }),
    [rows, sort]
  );

  const exportXlsx = async () => {
    const data = sortedRows.map((r) => ({
      Kode_Alat: r.toolCode,
      Nama: r.toolName,
      Kategori: r.toolType,
      Spesifikasi: r.specification,
      Rak: r.defaultRack,
      SIAP_PAKAI: r.ready,
      DIPAKAI: r.inUse,
      MENUNGGU_ASAH: r.wait,
      DIASAH: r.vendor,
      PERLU_CEK: r.check,
      Total_Aktif: r.activeTotal,
      SCRAP: r.scrap,
      Min_Safety_Stock: r.safetyStock,
      Status_Stok: r.stockLevel,
    }));
    try {
      await exportRowsToXlsx(data, 'Stock Status', `Stock_Status_${new Date().toISOString().slice(0, 10)}.xlsx`);
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengekspor Excel.'), 'error');
    }
  };

  return (
    <div className="space-y-4">
      <PageHeader
        title={`Stok Alat (${rows.length})`}
        subtitle={`Ringkasan ketersediaan per Kode Alat · Stok pengaman minimal ${settings.minSafetyStock} unit.`}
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

      <div className="flex flex-col sm:flex-row gap-2.5">
        <SearchInput
          className="flex-1"
          value={search}
          onChange={setSearch}
          placeholder="Cari Kode Alat, Nama, Spesifikasi..."
          ariaLabel="Cari Kode Alat, Nama, atau Spesifikasi"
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
          description="Ubah kata kunci pencarian atau filter kategori/kondisi stok."
        />
      ) : (
        <>
          <MobileSortBar
            ariaLabel="Urutkan daftar stok alat"
            sort={sort}
            onSelectKey={setSortKey}
            onToggleDir={() => sort.key && toggleSort(sort.key)}
            options={[
              { key: 'toolCode', label: 'Kode Alat' },
              { key: 'specification', label: 'Spesifikasi' },
              { key: 'ready', label: 'Siap Pakai' },
              { key: 'inUse', label: 'Dipakai' },
              { key: 'wait', label: 'Menunggu Asah' },
              { key: 'vendor', label: 'Di Vendor' },
              { key: 'activeTotal', label: 'Total Aktif' },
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
                      <div className="font-mono font-bold text-slate-900 dark:text-slate-100">
                        {r.toolCode}
                      </div>
                      <div className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200 break-words">
                        {r.specification || '—'}
                      </div>
                      <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                        {r.toolType} · Rak {r.defaultRack || '—'}
                      </div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 font-mono text-xs font-bold shrink-0 ${badge.textCls}`}
                    >
                      {badge.icon}
                      {r.stockLevel}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-2 rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] p-2 text-center font-mono tabular-nums">
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Siap</div>
                      <div className="font-bold text-emerald-700 dark:text-emerald-400">{r.ready}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Dipakai</div>
                      <div className="font-semibold text-sky-700 dark:text-sky-400">{r.inUse}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Tunggu</div>
                      <div className="font-semibold text-amber-800 dark:text-amber-300">{r.wait}</div>
                    </div>
                    <div>
                      <div className="text-xs text-slate-500 dark:text-slate-400">Vendor</div>
                      <div className="font-semibold text-indigo-700 dark:text-indigo-400">{r.vendor}</div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-xs text-slate-600 dark:text-slate-400">
                    <span>
                      Aktif: <strong className="text-slate-900 dark:text-slate-100">{r.activeTotal}</strong> · Cek: {r.check}
                    </span>
                    <span>
                      Min. Stok: {r.safetyStock} · Scrap: {r.scrap}
                    </span>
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
                  <SortableTh label="Kode Alat" sortKey="toolCode" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Spesifikasi / Ukuran" sortKey="specification" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Kategori / Rak" sortKey="category" sort={sort} onSort={toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Siap" sortKey="ready" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Dipakai" sortKey="inUse" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Tunggu" sortKey="wait" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Vendor" sortKey="vendor" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Cek" sortKey="check" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Aktif" sortKey="activeTotal" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Scrap" sortKey="scrap" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                  <SortableTh label="Min. Stok" sortKey="safetyStock" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" title="Stok Pengaman Minimal" />
                  <SortableTh label="Kondisi" sortKey="stockLevel" sort={sort} onSort={toggleSort} align="right" className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[var(--surface-border)]">
                {sortedRows.map((r) => {
                  const badge = LEVEL_META[r.stockLevel];
                  return (
                    <tr key={r.toolCode} className="h-10 hover:bg-slate-50 dark:hover:bg-[#16233A] whitespace-nowrap">
                      <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {r.toolCode}
                      </td>
                      <td
                        className="px-3 py-2 font-mono text-xs font-medium text-slate-800 dark:text-slate-100 max-w-[260px] truncate"
                        title={r.specification}
                      >
                        {r.specification || '—'}
                      </td>
                      <td className="px-3 py-2 text-slate-600 dark:text-slate-400">
                        {r.toolType} · {r.defaultRack || '—'}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                        {r.ready}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums text-sky-700 dark:text-sky-400 font-medium">
                        {r.inUse}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums text-amber-800 dark:text-amber-300 font-medium">
                        {r.wait}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums text-indigo-700 dark:text-indigo-400 font-medium">
                        {r.vendor}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums text-orange-700 dark:text-orange-400 font-medium">
                        {r.check}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">
                        {r.activeTotal}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {r.scrap}
                      </td>
                      <td className="px-3 py-2 font-mono text-right tabular-nums text-slate-600 dark:text-slate-400">
                        {r.safetyStock}
                      </td>
                      <td className="px-3 py-2 text-right">
                        <span className={`inline-flex items-center gap-1 font-mono text-xs font-bold ${badge.textCls}`}>
                          {badge.icon}
                          {r.stockLevel}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
};
