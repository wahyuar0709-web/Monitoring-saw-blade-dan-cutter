import React, { useEffect, useMemo, useState } from 'react';
import { Download, Search } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { formatUserError } from '../lib/errors';
import { exportRowsToXlsx } from '../lib/excel';
import { classifyStockLevel, computeSafetyStock, type StockLevel } from '../types/domain';

interface Props {
  initialLevelFilter?: 'ALL' | StockLevel;
}

export const StockStatusPage: React.FC<Props> = ({ initialLevelFilter }) => {
  const { loadingData, settings, toolTypes, toolUnits, notify } = useApp();
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<'ALL' | 'Saw Blade' | 'Cutter'>('ALL');
  const [level, setLevel] = useState<'ALL' | StockLevel>(initialLevelFilter ?? 'ALL');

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

  const exportXlsx = async () => {
    const data = rows.map((r) => ({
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
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Stock Status ({rows.length} tipe)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Agregasi stok aktif per Kode Alat · Safety stock min {settings.minSafetyStock} unit (Z = {settings.zServiceLevel})
          </p>
        </div>
        <button
          type="button"
          onClick={exportXlsx}
          disabled={rows.length === 0}
          className="inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" />
          Ekspor XLSX
        </button>
      </div>

      <div className="flex flex-col sm:flex-row gap-2.5">
        <div className="relative flex-1">
          <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari Kode Alat, Nama, Spesifikasi..."
            className="w-full rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] pl-9 pr-3 py-2 text-xs"
          />
        </div>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value as 'ALL' | 'Saw Blade' | 'Cutter')}
          className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs"
        >
          <option value="ALL">Semua Kategori</option>
          <option value="Saw Blade">Saw Blade</option>
          <option value="Cutter">Cutter</option>
        </select>
        <select
          value={level}
          onChange={(e) => setLevel(e.target.value as 'ALL' | StockLevel)}
          className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] px-3 py-2 text-xs"
        >
          <option value="ALL">Semua Kondisi Stok</option>
          <option value="KRITIS">KRITIS (Siap = 0)</option>
          <option value="TIPIS">TIPIS (≤ Safety Stock)</option>
          <option value="AMAN">AMAN</option>
        </select>
      </div>

      <div className="exec-card bg-white dark:bg-[#111B2E] overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500 whitespace-nowrap">
            <tr>
              <th className="px-3 py-2.5 font-medium">Kode Alat</th>
              <th className="px-3 py-2.5 font-medium">Spesifikasi / Ukuran</th>
              <th className="px-3 py-2.5 font-medium">Kategori / Rak</th>
              <th className="px-3 py-2.5 font-medium text-right">Siap</th>
              <th className="px-3 py-2.5 font-medium text-right">Dipakai</th>
              <th className="px-3 py-2.5 font-medium text-right">Tunggu</th>
              <th className="px-3 py-2.5 font-medium text-right">Vendor</th>
              <th className="px-3 py-2.5 font-medium text-right">Cek</th>
              <th className="px-3 py-2.5 font-medium text-right">Aktif</th>
              <th className="px-3 py-2.5 font-medium text-right">Scrap</th>
              <th className="px-3 py-2.5 font-medium text-right">SS</th>
              <th className="px-3 py-2.5 font-medium text-right">Level</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
            {rows.map((r) => (
              <tr key={r.toolCode} className="h-9 hover:bg-slate-50 dark:hover:bg-[#16233A] whitespace-nowrap">
                <td className="px-3 py-2 font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {r.toolCode}
                </td>
                <td
                  className="px-3 py-2 font-mono text-xs font-medium text-slate-800 dark:text-slate-100 max-w-[260px] truncate"
                  title={r.specification}
                >
                  {r.specification || '—'}
                </td>
                <td className="px-3 py-2 text-slate-500">
                  {r.toolType} · {r.defaultRack || '—'}
                </td>
                <td className="px-3 py-2 font-mono text-right tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                  {r.ready}
                </td>
                <td className="px-3 py-2 font-mono text-right tabular-nums text-sky-700 dark:text-sky-400 font-medium">{r.inUse}</td>
                <td className="px-3 py-2 font-mono text-right tabular-nums text-amber-700 dark:text-amber-400 font-medium">{r.wait}</td>
                <td className="px-3 py-2 font-mono text-right tabular-nums text-indigo-700 dark:text-indigo-400 font-medium">{r.vendor}</td>
                <td className="px-3 py-2 font-mono text-right tabular-nums text-orange-700 dark:text-orange-400 font-medium">{r.check}</td>
                <td className="px-3 py-2 font-mono text-right tabular-nums font-semibold text-slate-900 dark:text-slate-100">{r.activeTotal}</td>
                <td className="px-3 py-2 font-mono text-right tabular-nums text-slate-500 dark:text-slate-400">{r.scrap}</td>
                <td className="px-3 py-2 font-mono text-right tabular-nums text-slate-600 dark:text-slate-400">{r.safetyStock}</td>
                <td
                  className={`px-3 py-2 font-mono text-right font-semibold ${
                    r.stockLevel === 'KRITIS'
                      ? 'text-red-600 dark:text-red-400'
                      : r.stockLevel === 'TIPIS'
                      ? 'text-amber-600 dark:text-amber-400'
                      : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                >
                  {r.stockLevel}
                </td>
              </tr>
            ))}
            {loadingData && toolTypes.length === 0 && (
              <tr>
                <td colSpan={12} className="px-4 py-10 text-center text-slate-400">
                  Memuat data Stock Status...
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
