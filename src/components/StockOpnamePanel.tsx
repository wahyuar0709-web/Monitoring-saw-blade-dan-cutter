import React, { useId, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  Download,
  RotateCcw,
  Trash2,
} from 'lucide-react';
import { exportRowsToXlsx } from '../lib/excel';
import { STATUS_META, todayISO, type ToolType, type ToolUnit } from '../types/domain';

export type OpnameScope = 'BOTH' | 'SIAP PAKAI' | 'MENUNGGU ASAH';

export interface OpnameScanEntry {
  rawCode: string;
  resolvedUnitId: string;
  redirectedFrom?: string;
  scannedAt: string;
  unit?: ToolUnit;
  kind: 'MATCH' | 'WRONG_STATUS' | 'UNKNOWN';
}

interface Props {
  scope: OpnameScope;
  onScopeChange: (s: OpnameScope) => void;
  rackFilter: string;
  onRackFilterChange: (r: string) => void;
  toolUnits: ToolUnit[];
  toolTypeMap: Record<string, ToolType>;
  entries: OpnameScanEntry[];
  onRemoveEntry: (resolvedUnitId: string) => void;
  onReset: () => void;
  onInspectUnit: (unitId: string) => void;
}

export const StockOpnamePanel: React.FC<Props> = ({
  scope,
  onScopeChange,
  rackFilter,
  onRackFilterChange,
  toolUnits,
  toolTypeMap,
  entries,
  onRemoveEntry,
  onReset,
  onInspectUnit,
}) => {
  const [viewTab, setViewTab] = useState<'MISSING' | 'MATCH' | 'ANOMALY'>('MISSING');
  const scopeId = useId();
  const rackId = useId();

  const rackOptions = useMemo(() => {
    const set = new Set<string>();
    toolUnits.forEach((u) => {
      const r = (u.storageArea || toolTypeMap[u.toolCode]?.defaultRack || '').trim();
      if (r) set.add(r);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [toolUnits, toolTypeMap]);

  const expectedUnits = useMemo(() => {
    return toolUnits.filter((u) => {
      const statusOk =
        scope === 'BOTH'
          ? u.currentStatus === 'SIAP PAKAI' || u.currentStatus === 'MENUNGGU ASAH'
          : u.currentStatus === scope;
      if (!statusOk) return false;
      if (rackFilter !== 'ALL') {
        const r = (u.storageArea || toolTypeMap[u.toolCode]?.defaultRack || '').trim();
        if (r !== rackFilter) return false;
      }
      return true;
    });
  }, [toolUnits, toolTypeMap, scope, rackFilter]);

  const expectedIdSet = useMemo(
    () => new Set(expectedUnits.map((u) => u.unitId.toUpperCase())),
    [expectedUnits]
  );

  // Re-classify scanned entries dynamically whenever scope/rack changes
  const classified = useMemo(() => {
    return entries.map((e) => {
      if (!e.unit) return { ...e, kind: 'UNKNOWN' as const };
      if (expectedIdSet.has(e.unit.unitId.toUpperCase())) {
        return { ...e, kind: 'MATCH' as const };
      }
      return { ...e, kind: 'WRONG_STATUS' as const };
    });
  }, [entries, expectedIdSet]);

  const matchedEntries = classified.filter((e) => e.kind === 'MATCH');
  const anomalyEntries = classified.filter((e) => e.kind !== 'MATCH');
  const scannedIdSet = useMemo(
    () => new Set(matchedEntries.map((e) => e.resolvedUnitId.toUpperCase())),
    [matchedEntries]
  );
  const missingUnits = useMemo(
    () => expectedUnits.filter((u) => !scannedIdSet.has(u.unitId.toUpperCase())),
    [expectedUnits, scannedIdSet]
  );

  const exportOpnameXlsx = async () => {
    const rows = [
      ...matchedEntries.map((e) => {
        const tt = e.unit ? toolTypeMap[e.unit.toolCode] : undefined;
        return {
          Hasil_Opname: 'COCOK',
          Unit_ID: e.resolvedUnitId,
          Kode_Scan_Awal: e.redirectedFrom || e.rawCode,
          Kode_Alat: e.unit?.toolCode || '',
          Spesifikasi: tt?.specification || '',
          Rak_Sistem: e.unit?.storageArea || tt?.defaultRack || '',
          Status_Sistem: e.unit?.currentStatus || '',
          Lokasi_Sistem: e.unit?.currentLocation || '',
          Waktu_Scan: e.scannedAt,
        };
      }),
      ...missingUnits.map((u) => {
        const tt = toolTypeMap[u.toolCode];
        return {
          Hasil_Opname: 'BELUM_DITEMUKAN',
          Unit_ID: u.unitId,
          Kode_Scan_Awal: '',
          Kode_Alat: u.toolCode,
          Spesifikasi: tt?.specification || '',
          Rak_Sistem: u.storageArea || tt?.defaultRack || '',
          Status_Sistem: u.currentStatus,
          Lokasi_Sistem: u.currentLocation,
          Waktu_Scan: '',
        };
      }),
      ...anomalyEntries.map((e) => {
        const tt = e.unit ? toolTypeMap[e.unit.toolCode] : undefined;
        return {
          Hasil_Opname: e.kind === 'UNKNOWN' ? 'TIDAK_TERDAFTAR' : 'SALAH_STATUS_ATAU_RAK',
          Unit_ID: e.resolvedUnitId,
          Kode_Scan_Awal: e.redirectedFrom || e.rawCode,
          Kode_Alat: e.unit?.toolCode || '',
          Spesifikasi: tt?.specification || '',
          Rak_Sistem: e.unit?.storageArea || tt?.defaultRack || '',
          Status_Sistem: e.unit?.currentStatus || 'TIDAK TERDAFTAR',
          Lokasi_Sistem: e.unit?.currentLocation || '-',
          Waktu_Scan: e.scannedAt,
        };
      }),
    ];
    await exportRowsToXlsx(rows, 'Stock Opname', `Stock_Opname_${todayISO()}.xlsx`);
  };

  const progressPct =
    expectedUnits.length > 0
      ? Math.round((matchedEntries.length / expectedUnits.length) * 100)
      : 0;

  return (
    <div className="exec-card p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-200 dark:border-[var(--surface-border)] pb-3">
        <div>
          <h2 className="font-display text-base font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <ClipboardCheck className="h-4 w-4 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
            Sesi Stock Opname Rak
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            Kamera tetap aktif untuk scan beruntun. Cocokkan fisik rak terhadap status gudang di sistem.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportOpnameXlsx}
            disabled={expectedUnits.length === 0 && entries.length === 0}
            className="exec-btn-secondary exec-touch inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            XLSX
          </button>
          <button
            type="button"
            onClick={onReset}
            disabled={entries.length === 0}
            className="exec-btn-secondary exec-touch inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-40 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset
          </button>
        </div>
      </div>

      {/* Scope & Rack filters */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
        <div>
          <label htmlFor={scopeId} className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Target Status Sistem
          </label>
          <select
            id={scopeId}
            value={scope}
            onChange={(e) => onScopeChange(e.target.value as OpnameScope)}
            className="w-full rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-xs"
          >
            <option value="BOTH">Gudang (SIAP PAKAI + MENUNGGU ASAH)</option>
            <option value="SIAP PAKAI">Hanya SIAP PAKAI</option>
            <option value="MENUNGGU ASAH">Hanya MENUNGGU ASAH</option>
          </select>
        </div>
        <div>
          <label htmlFor={rackId} className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
            Filter Rak / Area
          </label>
          <select
            id={rackId}
            value={rackFilter}
            onChange={(e) => onRackFilterChange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 font-mono text-xs"
          >
            <option value="ALL">Semua Rak ({rackOptions.length})</option>
            {rackOptions.map((r) => (
              <option key={r} value={r}>
                Rak {r}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* KPI counters */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
        <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] p-3">
          <div className="text-xs text-slate-600 dark:text-slate-400">Target Rak</div>
          <div className="font-mono text-lg font-bold tabular-nums text-slate-900 dark:text-white">
            {expectedUnits.length}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-50/70 dark:bg-emerald-950/20 p-3">
          <div className="text-xs text-emerald-800 dark:text-emerald-300">Cocok</div>
          <div className="font-mono text-lg font-bold tabular-nums text-emerald-800 dark:text-emerald-300">
            {matchedEntries.length}{' '}
            <span className="text-xs font-medium">({progressPct}%)</span>
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-50/70 dark:bg-amber-950/20 p-3">
          <div className="text-xs text-amber-800 dark:text-amber-300">Belum Scan</div>
          <div className="font-mono text-lg font-bold tabular-nums text-amber-800 dark:text-amber-300">
            {missingUnits.length}
          </div>
        </div>
        <div className="rounded-xl border border-red-500/30 bg-red-50/70 dark:bg-red-950/20 p-3">
          <div className="text-xs text-red-800 dark:text-red-300">Anomali</div>
          <div className="font-mono text-lg font-bold tabular-nums text-red-800 dark:text-red-300">
            {anomalyEntries.length}
          </div>
        </div>
      </div>

      {/* Sub-tabs */}
      <div
        role="tablist"
        aria-label="Kategori hasil Stock Opname"
        className="inline-flex flex-wrap rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] p-1 text-xs"
      >
        {(
          [
            { id: 'MISSING', label: `Belum Scan (${missingUnits.length})` },
            { id: 'MATCH', label: `Cocok (${matchedEntries.length})` },
            { id: 'ANOMALY', label: `Anomali (${anomalyEntries.length})` },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={viewTab === t.id}
            onClick={() => setViewTab(t.id)}
            className={`exec-touch px-3 py-1.5 rounded-lg font-medium cursor-pointer ${
              viewTab === t.id
                ? 'bg-white dark:bg-[#1E2D45] text-blue-700 dark:text-cyan-300 shadow-2xs'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Result list */}
      <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-200 dark:divide-[var(--surface-border)] rounded-xl border border-slate-200 dark:border-[var(--surface-border)]">
        {viewTab === 'MISSING' &&
          (missingUnits.length === 0 ? (
            <div className="p-6 text-center text-xs text-emerald-700 dark:text-emerald-400 font-medium">
              Semua unit target sudah terpindai!
            </div>
          ) : (
            missingUnits.map((u) => {
              const tt = toolTypeMap[u.toolCode];
              const rack = u.storageArea || tt?.defaultRack || '—';
              return (
                <div key={u.unitId} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                      {u.unitId}{' '}
                      <span className="font-normal text-xs text-slate-600 dark:text-slate-400">
                        · Rak {rack}
                      </span>
                    </div>
                    <div className="font-mono text-xs text-blue-700 dark:text-cyan-300 truncate">
                      {tt?.specification || u.toolCode}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className={`font-mono text-xs font-semibold ${STATUS_META[u.currentStatus].textClass}`}>
                      {u.currentStatus}
                    </span>
                    <button
                      type="button"
                      onClick={() => onInspectUnit(u.unitId)}
                      className="exec-touch inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
                    >
                      <span>Buka</span>
                      <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          ))}

        {viewTab === 'MATCH' &&
          (matchedEntries.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-400">
              Belum ada unit yang terpindai cocok.
            </div>
          ) : (
            matchedEntries.map((e) => {
              const tt = e.unit ? toolTypeMap[e.unit.toolCode] : undefined;
              return (
                <div key={e.resolvedUnitId} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2 min-w-0">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {e.resolvedUnitId}
                        {e.redirectedFrom && (
                          <span className="ml-1.5 text-xs font-normal text-blue-700 dark:text-cyan-400">
                            (dari {e.redirectedFrom})
                          </span>
                        )}
                      </div>
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-400 truncate">
                        {tt?.specification || e.unit?.toolCode} · {e.scannedAt}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveEntry(e.resolvedUnitId)}
                    className="exec-touch inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer"
                    title="Hapus dari daftar scan"
                    aria-label={`Hapus ${e.resolvedUnitId} dari daftar scan`}
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>
              );
            })
          ))}

        {viewTab === 'ANOMALY' &&
          (anomalyEntries.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-400">
              Tidak ada anomali terdeteksi.
            </div>
          ) : (
            anomalyEntries.map((e) => {
              const tt = e.unit ? toolTypeMap[e.unit.toolCode] : undefined;
              return (
                <div key={e.resolvedUnitId} className="px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2 min-w-0">
                    <AlertTriangle className="h-4 w-4 text-red-700 dark:text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="min-w-0">
                      <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                        {e.resolvedUnitId}{' '}
                        <span className="text-xs font-semibold text-red-700 dark:text-red-400">
                          · {e.kind === 'UNKNOWN' ? 'TIDAK TERDAFTAR' : `STATUS: ${e.unit?.currentStatus}`}
                        </span>
                      </div>
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-400 truncate">
                        {e.unit
                          ? `${tt?.specification || e.unit.toolCode} · Rak ${e.unit.storageArea || tt?.defaultRack || '—'} · ${e.unit.currentLocation}`
                          : `Kode mentah: ${e.rawCode}`}{' '}
                        · {e.scannedAt}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {e.unit && (
                      <button
                        type="button"
                        onClick={() => onInspectUnit(e.unit!.unitId)}
                        className="exec-touch inline-flex items-center gap-1 rounded px-2 py-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
                      >
                        <span>Transaksi</span>
                        <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemoveEntry(e.resolvedUnitId)}
                      className="exec-touch inline-flex items-center justify-center rounded-lg p-2 text-slate-500 hover:text-red-700 dark:text-slate-400 dark:hover:text-red-400 cursor-pointer"
                      title="Hapus dari daftar scan"
                      aria-label={`Hapus ${e.resolvedUnitId} dari daftar anomali`}
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })
          ))}
      </div>
    </div>
  );
};
