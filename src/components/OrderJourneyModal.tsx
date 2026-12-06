import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FastForward,
  PackageCheck,
  SkipForward,
  Truck,
  X,
} from 'lucide-react';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { buildOrderJourneyDetail } from '../lib/regrindJourney';
import type {
  MovementLog,
  RegrindOrder,
  SystemSettings,
  ToolType,
  ToolUnit,
  Vendor,
} from '../types/domain';

interface Props {
  order: RegrindOrder;
  units: ToolUnit[];
  toolTypeMap: Record<string, ToolType>;
  logs: MovementLog[];
  vendorMap: Record<string, Vendor>;
  settings: SystemSettings;
  today?: string;
  onClose: () => void;
  onOpenOrderPage?: (orderId: string) => void;
  onInspectUnit?: (unitId: string) => void;
}

export const OrderJourneyModal: React.FC<Props> = ({
  order,
  units,
  toolTypeMap,
  logs,
  vendorMap,
  settings,
  today,
  onClose,
  onOpenOrderPage,
  onInspectUnit,
}) => {
  useEscapeKey(true, onClose);

  const detail = useMemo(
    () =>
      buildOrderJourneyDetail({
        order,
        units,
        toolTypeMap,
        logs,
        vendorMap,
        settings,
        today,
      }),
    [order, units, toolTypeMap, logs, vendorMap, settings, today]
  );

  return (
    <div
      role="dialog"
      aria-modal="true"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-2 sm:p-4"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] overflow-hidden text-xs"
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-[#1E2D45] px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Alur Pengasahan — <span className="font-mono">{order.orderId}</span>
              </h3>
              <span
                className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded border ${
                  order.status === 'SELESAI'
                    ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                    : order.status === 'DISCREPANCY'
                    ? 'border-rose-500/30 bg-rose-500/10 text-rose-600 dark:text-rose-400'
                    : 'border-blue-500/30 bg-blue-500/10 text-blue-600 dark:text-cyan-300'
                }`}
              >
                {order.status} · {detail.classification.stageLabel}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 truncate">
              {order.vendorId} — {order.vendorName} ·{' '}
              {detail.classification.isNonBc
                ? 'Jalur Non-BC (Lokal)'
                : `${order.bcType || 'BC'}${order.noBc ? ` ${order.noBc}` : ''}`}
              {order.noPo ? ` · PO ${order.noPo}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2">
            {onOpenOrderPage && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrderPage(order.orderId);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 dark:border-[#1E2D45] px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-500 cursor-pointer"
              >
                Buka Kontrol Asah
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup diagram perjalanan"
              className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-50/70 dark:bg-[#0B1220]">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Qty Rencana / Kirim
              </div>
              <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                {detail.sentCount > 0 ? `${detail.sentCount} kirim` : `${detail.plannedCount} rencana`}
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                {detail.plannedCount > 0
                  ? `Rencana PR: ${detail.plannedCount} unit`
                  : 'Belum ada daftar unit rencana'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Kembali ke PT
              </div>
              <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-blue-600 dark:text-cyan-400">
                {detail.receivedCount} / {detail.sentCount}
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                {detail.outstandingCount > 0
                  ? `${detail.outstandingCount} unit masih di vendor`
                  : detail.sentCount > 0
                  ? 'Semua unit sudah kembali'
                  : 'Belum dikirim'}
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Siap Pakai / QC / Scrap
              </div>
              <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-emerald-600 dark:text-emerald-400">
                {detail.readyCount} Siap
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                {detail.qcCount} cek QC · {detail.scrapCount} scrap
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-3">
              <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                Sudah Berapa Lama
              </div>
              <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
                {detail.totalElapsedDays !== null ? `${detail.totalElapsedDays} hari` : '—'}
              </div>
              <div className="text-[10px] font-mono text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                {detail.cycleStartDate
                  ? `${detail.cycleStartDate} → ${detail.cycleEndDate || 'Berjalan'}`
                  : 'Menunggu tanggal awal'}
              </div>
            </div>
          </div>

          {/* 7-Phase SOP Journey Diagram */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Diagram Alur 7 Fase SOP (Tumpul → Warehouse Siap Pakai)
              </h4>
              <span className="text-[10px] font-mono text-slate-400">
                Input saat ini oleh Warehouse · Std sesuai Flow SOP Saw Blade & Cutter
              </span>
            </div>

            <div className="relative space-y-2.5 pl-4 before:absolute before:left-[19px] before:top-4 before:bottom-4 before:w-0.5 before:bg-slate-200 dark:before:bg-[#1E2D45]">
              {detail.phases.map((ph) => {
                const isDone = ph.status === 'DONE';
                const isActive = ph.status === 'ACTIVE';
                const isSkipped = ph.status === 'SKIPPED';

                const badgeTone = isDone
                  ? 'border-emerald-500 bg-emerald-500 text-white'
                  : isActive && ph.isOverdue
                  ? 'border-rose-500 bg-rose-500 text-white'
                  : isActive
                  ? 'border-blue-600 bg-blue-600 text-white'
                  : isSkipped
                  ? 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-[#0B1220] text-slate-400'
                  : 'border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] text-slate-400';

                const cardBorder =
                  isActive && ph.isOverdue
                    ? 'border-rose-400/70 dark:border-rose-500/50 bg-rose-50/40 dark:bg-rose-950/20'
                    : isActive
                    ? 'border-blue-400/70 dark:border-cyan-500/50 bg-blue-50/40 dark:bg-blue-950/20'
                    : isSkipped
                    ? 'border-dashed border-slate-200 dark:border-[#1E2D45] opacity-75'
                    : 'border-slate-200 dark:border-[#1E2D45]';

                return (
                  <div key={ph.code} className="relative pl-6">
                    <div
                      className={`absolute left-[-7px] top-3 h-6 w-6 rounded-full border-2 flex items-center justify-center font-mono text-[10px] font-bold z-10 ${badgeTone}`}
                    >
                      {isDone ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : isSkipped ? (
                        <SkipForward className="h-3 w-3" />
                      ) : isActive && ph.isOverdue ? (
                        <AlertTriangle className="h-3 w-3" />
                      ) : isActive ? (
                        ph.code === 'VENDOR_ASAH' ? (
                          <Truck className="h-3 w-3" />
                        ) : ph.code === 'KEMBALI_SIAP' ? (
                          <PackageCheck className="h-3 w-3" />
                        ) : (
                          <FastForward className="h-3 w-3" />
                        )
                      ) : (
                        ph.step
                      )}
                    </div>

                    <div className={`rounded-xl border p-3 ${cardBorder}`}>
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-display text-xs font-bold text-slate-900 dark:text-white">
                              {ph.title}
                            </span>
                            <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                              · {ph.pic}
                            </span>
                            {ph.docRef && (
                              <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0B1220] text-slate-700 dark:text-slate-200">
                                {ph.docRef}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                            {ph.detailText}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-3 shrink-0 font-mono text-[11px] sm:text-right">
                          <div>
                            <div className="text-[9px] uppercase text-slate-400">Tanggal</div>
                            <div className="font-semibold text-slate-800 dark:text-slate-100">
                              {ph.dateLabel}
                            </div>
                          </div>
                          <div>
                            <div className="text-[9px] uppercase text-slate-400">Qty</div>
                            <div className="font-semibold text-slate-800 dark:text-slate-100 tabular-nums">
                              {ph.qtyText}
                            </div>
                          </div>
                          <div className="min-w-[82px]">
                            <div className="text-[9px] uppercase text-slate-400">{ph.stdLabel}</div>
                            <div
                              className={`font-bold tabular-nums inline-flex items-center gap-1 ${
                                ph.isOverdue
                                  ? 'text-rose-600 dark:text-rose-400'
                                  : isDone
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : isActive
                                  ? 'text-blue-600 dark:text-cyan-400'
                                  : 'text-slate-400'
                              }`}
                            >
                              {ph.durationDays !== null ? (
                                <>
                                  <Clock className="h-3 w-3" />
                                  {ph.durationDays} hr
                                </>
                              ) : (
                                '—'
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Per-Unit Trace Table */}
          <div className="rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2D45] flex items-center justify-between">
              <h4 className="font-display text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                Jejak Per Unit ({detail.unitTraces.length} unit)
              </h4>
              <span className="text-[10px] font-mono text-slate-400">
                Tumpul → Kirim Vendor → Kembali PT → Siap Pakai
              </span>
            </div>

            {detail.unitTraces.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400">
                Belum ada Unit_ID yang direncanakan atau dikirim pada order ini. Isi{' '}
                <strong>Rencana Unit PR</strong> pada menu Edit Dokumen / Alur atau langsung jalankan{' '}
                <strong>Kirim Unit</strong>.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] text-[10px] uppercase tracking-wider text-slate-500">
                      <th className="px-3 py-2 font-semibold">Unit_ID / Ukuran</th>
                      <th className="px-3 py-2 font-semibold">Tumpul</th>
                      <th className="px-3 py-2 font-semibold">Kirim Vendor</th>
                      <th className="px-3 py-2 font-semibold">Kembali PT</th>
                      <th className="px-3 py-2 font-semibold text-right">Durasi</th>
                      <th className="px-3 py-2 font-semibold text-right">Hasil / Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[#1E2D45]">
                    {detail.unitTraces.map((ut) => {
                      const toneCls =
                        ut.outcomeTone === 'ready'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : ut.outcomeTone === 'check'
                          ? 'text-amber-600 dark:text-amber-400'
                          : ut.outcomeTone === 'scrap'
                          ? 'text-rose-600 dark:text-rose-400'
                          : ut.outcomeTone === 'vendor'
                          ? 'text-blue-600 dark:text-cyan-400'
                          : 'text-slate-500 dark:text-slate-400';

                      return (
                        <tr
                          key={ut.unitId}
                          className="hover:bg-slate-50/70 dark:hover:bg-[#16233A]/50"
                        >
                          <td className="px-3 py-2">
                            {onInspectUnit ? (
                              <button
                                type="button"
                                onClick={() => {
                                  onClose();
                                  onInspectUnit(ut.unitId);
                                }}
                                className="font-mono font-bold text-blue-600 dark:text-cyan-400 hover:underline cursor-pointer text-left"
                              >
                                {ut.unitId}
                              </button>
                            ) : (
                              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                                {ut.unitId}
                              </span>
                            )}
                            <div className="font-mono text-[10px] text-slate-500 dark:text-slate-400 truncate max-w-[220px]">
                              {ut.specification || ut.toolCode || '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                            {ut.tumpulDate || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                            {ut.sentDate || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-300">
                            {ut.readyDate || ut.returnDate || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono font-bold tabular-nums text-right text-slate-800 dark:text-slate-100">
                            {ut.totalDays !== null ? `${ut.totalDays} hr` : '—'}
                          </td>
                          <td className={`px-3 py-2 font-mono font-bold text-right ${toneCls}`}>
                            {ut.outcomeLabel}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
