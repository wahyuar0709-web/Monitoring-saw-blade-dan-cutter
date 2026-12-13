import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  FastForward,
  PackageCheck,
  Pencil,
  SkipForward,
  Truck,
} from 'lucide-react';
import { useTableSort } from '../hooks/useTableSort';
import { buildOrderJourneyDetail } from '../lib/regrindJourney';
import { sortByKey } from '../lib/tableSort';
import type {
  MovementLog,
  RegrindOrder,
  SystemSettings,
  ToolType,
  ToolUnit,
  Vendor,
} from '../types/domain';
import { MobileSortBar, SortableTh } from './ExecutiveUI';
import { Modal } from './Modal';

type UnitTraceSortKey =
  | 'unitId'
  | 'tumpulDate'
  | 'sentDate'
  | 'returnDate'
  | 'totalDays'
  | 'outcomeLabel';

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
  onEditOrder?: (order: RegrindOrder) => void;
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
  onEditOrder,
  onInspectUnit,
}) => {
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

  const unitSort = useTableSort<UnitTraceSortKey>();

  const sortedTraces = useMemo(() => {
    return sortByKey(detail.unitTraces, unitSort.sort, (ut, key) => {
      switch (key) {
        case 'unitId':
          return ut.unitId;
        case 'tumpulDate':
          return ut.tumpulDate || '';
        case 'sentDate':
          return ut.sentDate || '';
        case 'returnDate':
          return ut.readyDate || ut.returnDate || '';
        case 'totalDays':
          return ut.totalDays;
        case 'outcomeLabel':
          return ut.outcomeLabel;
      }
    });
  }, [detail.unitTraces, unitSort.sort]);

  return (
    <Modal
      open={true}
      onClose={onClose}
      size="4xl"
      closeLabel="Tutup diagram perjalanan"
      title={
        <span className="flex flex-wrap items-center gap-2">
          <span>
            Alur Pengasahan — <span className="font-mono">{order.orderId}</span>
          </span>
          <span
            className={`font-mono text-xs font-bold px-2 py-0.5 rounded border ${
              order.status === 'SELESAI'
                ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                : order.status === 'DISCREPANCY'
                ? 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-400'
                : 'border-blue-500/40 bg-blue-500/10 text-blue-700 dark:text-cyan-300'
            }`}
          >
            {order.status} · {detail.classification.stageLabel}
          </span>
        </span>
      }
      subtitle={`${order.vendorId} — ${order.vendorName} · ${
        detail.classification.isNonBc
          ? 'Jalur Non-BC (Lokal)'
          : `${order.bcType || 'BC'}${order.noBc ? ` ${order.noBc}` : ''}`
      }${order.noPo ? ` · PO ${order.noPo}` : ''}`}
      headerExtra={
        onEditOrder || onOpenOrderPage ? (
          <div className="flex items-center gap-1.5">
            {onEditOrder && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onEditOrder(order);
                }}
                className="exec-btn-secondary exec-touch inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <Pencil className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
                <span>Edit</span>
              </button>
            )}
            {onOpenOrderPage && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenOrderPage(order.orderId);
                }}
                className="exec-btn-secondary exec-touch inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
              >
                <span>Buka Kontrol Asah</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
        ) : undefined
      }
    >
      <div className="space-y-5 text-xs">
        {/* Summary Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] p-3">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Qty Rencana / Kirim
            </div>
            <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
              {detail.sentCount > 0 ? `${detail.sentCount} kirim` : `${detail.plannedCount} rencana`}
            </div>
            <div className="text-xs font-mono text-slate-600 dark:text-slate-400 mt-0.5">
              {detail.plannedCount > 0
                ? `Rencana PR: ${detail.plannedCount} unit`
                : 'Belum ada daftar unit rencana'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] p-3">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Kembali ke Pabrik
            </div>
            <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-blue-700 dark:text-cyan-400">
              {detail.receivedCount} / {detail.sentCount}
            </div>
            <div className="text-xs font-mono text-slate-600 dark:text-slate-400 mt-0.5">
              {detail.outstandingCount > 0
                ? `${detail.outstandingCount} unit masih di vendor`
                : detail.sentCount > 0
                ? 'Semua unit sudah kembali'
                : 'Belum dikirim'}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] p-3">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Siap Pakai / QC / Scrap
            </div>
            <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-emerald-700 dark:text-emerald-400">
              {detail.readyCount} Siap
            </div>
            <div className="text-xs font-mono text-slate-600 dark:text-slate-400 mt-0.5">
              {detail.qcCount} cek QC · {detail.scrapCount} scrap
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] p-3">
            <div className="text-xs font-semibold text-slate-600 dark:text-slate-400">
              Total Durasi Siklus
            </div>
            <div className="mt-1 font-display text-lg font-extrabold tabular-nums text-slate-900 dark:text-white">
              {detail.totalElapsedDays !== null ? `${detail.totalElapsedDays} hari` : '—'}
            </div>
            <div className="text-xs font-mono text-slate-600 dark:text-slate-400 mt-0.5 truncate">
              {detail.cycleStartSource === 'TUMPUL'
                ? `Sejak Tumpul: ${detail.cycleStartDate} → ${detail.cycleEndDate || 'Berjalan'}`
                : detail.cycleStartSource === 'PR'
                ? `Sejak PR: ${detail.cycleStartDate} → ${detail.cycleEndDate || 'Berjalan'}`
                : detail.cycleStartSource === 'SEND'
                ? `Sejak Kirim: ${detail.cycleStartDate} → ${detail.cycleEndDate || 'Berjalan'}`
                : 'Menunggu tanggal awal'}
            </div>
          </div>
        </div>

        {/* 7-Phase SOP Journey Diagram */}
        <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xs font-bold tracking-wide text-slate-800 dark:text-slate-100">
              Alur 7 Tahap SOP Pengasahan (Tumpul → Siap Pakai)
            </h3>
            <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
              Diperbarui Gudang · Standar Alur Saw Blade &amp; Cutter
            </span>
          </div>

          <div className="relative space-y-2.5 pl-4 before:absolute before:left-[19px] before:top-4 before:bottom-4 before:w-0.5 before:bg-slate-200 dark:before:bg-[var(--surface-border)]">
            {detail.phases.map((ph) => {
              const isDone = ph.status === 'DONE';
              const isActive = ph.status === 'ACTIVE';
              const isSkipped = ph.status === 'SKIPPED';

              const badgeTone = isDone
                ? 'border-emerald-600 bg-emerald-600 text-white'
                : isActive && ph.isOverdue
                ? 'border-rose-600 bg-rose-600 text-white'
                : isActive
                ? 'border-blue-700 bg-blue-700 text-white'
                : isSkipped
                ? 'border-slate-300 dark:border-slate-600 bg-slate-100 dark:bg-[#0B1220] text-slate-600 dark:text-slate-400'
                : 'border-slate-300 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] text-slate-600 dark:text-slate-300';

              const cardBorder =
                isActive && ph.isOverdue
                  ? 'border-rose-400/70 dark:border-rose-500/50 bg-rose-50/50 dark:bg-rose-950/20'
                  : isActive
                  ? 'border-blue-500/60 dark:border-cyan-500/50 bg-blue-50/50 dark:bg-blue-950/20'
                  : isSkipped
                  ? 'border-dashed border-slate-300 dark:border-[var(--surface-border)] opacity-80'
                  : 'border-slate-200 dark:border-[var(--surface-border)]';

              return (
                <div key={ph.code} className="relative pl-6">
                  <div
                    className={`absolute left-[-7px] top-3 h-6 w-6 rounded-full border-2 flex items-center justify-center font-mono text-xs font-bold z-10 ${badgeTone}`}
                    aria-hidden="true"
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
                          <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                            · {ph.pic}
                          </span>
                          {ph.docRef && (
                            <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#0B1220] text-slate-800 dark:text-slate-200">
                              {ph.docRef}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                          {ph.detailText}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 shrink-0 font-mono text-xs sm:text-right">
                        <div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">Tanggal</div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100">
                            {ph.dateLabel}
                          </div>
                        </div>
                        <div>
                          <div className="text-xs text-slate-600 dark:text-slate-400">Qty</div>
                          <div className="font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                            {ph.qtyText}
                          </div>
                        </div>
                        <div className="min-w-[84px]">
                          <div className="text-xs text-slate-600 dark:text-slate-400">{ph.stdLabel}</div>
                          <div
                            className={`font-bold tabular-nums inline-flex items-center gap-1 ${
                              ph.isOverdue
                                ? 'text-rose-700 dark:text-rose-400'
                                : isDone
                                ? 'text-emerald-700 dark:text-emerald-400'
                                : isActive
                                ? 'text-blue-700 dark:text-cyan-400'
                                : 'text-slate-600 dark:text-slate-400'
                            }`}
                          >
                            {ph.durationDays !== null ? (
                              <>
                                <Clock className="h-3 w-3" aria-hidden="true" />
                                {ph.durationDays} hari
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

        {/* Per-Unit Trace */}
        <div className="rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-white dark:bg-[var(--surface-bg)] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[var(--surface-border)] flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-xs font-bold tracking-wide text-slate-800 dark:text-slate-100">
              Jejak Per Unit ({detail.unitTraces.length} unit)
            </h3>
            <span className="text-xs font-mono text-slate-600 dark:text-slate-400">
              Tumpul → Kirim Vendor → Kembali Pabrik → Siap Pakai
            </span>
          </div>

          {detail.unitTraces.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-600 dark:text-slate-400">
              Belum ada ID Unit yang direncanakan atau dikirim pada order ini. Isi{' '}
              <strong>Rencana Unit PR</strong> lewat tombol <strong>Edit</strong> atau langsung jalankan{' '}
              <strong>Kirim Unit</strong>.
            </div>
          ) : (
            <>
              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-slate-200 dark:divide-[var(--surface-border)]">
                {detail.unitTraces.length > 1 && (
                  <div className="p-2.5">
                    <MobileSortBar
                      ariaLabel="Urutkan jejak per unit"
                      sort={unitSort.sort}
                      onSelectKey={unitSort.setSortKey}
                      onToggleDir={() => unitSort.sort.key && unitSort.toggleSort(unitSort.sort.key)}
                      options={[
                        { key: 'unitId', label: 'ID Unit' },
                        { key: 'tumpulDate', label: 'Tgl Tumpul' },
                        { key: 'sentDate', label: 'Kirim Vendor' },
                        { key: 'returnDate', label: 'Kembali Pabrik' },
                        { key: 'totalDays', label: 'Durasi' },
                        { key: 'outcomeLabel', label: 'Hasil / Status' },
                      ]}
                    />
                  </div>
                )}
                {sortedTraces.map((ut) => {
                  const toneCls =
                    ut.outcomeTone === 'ready'
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : ut.outcomeTone === 'check'
                      ? 'text-amber-800 dark:text-amber-300'
                      : ut.outcomeTone === 'scrap'
                      ? 'text-rose-700 dark:text-rose-400'
                      : ut.outcomeTone === 'vendor'
                      ? 'text-blue-700 dark:text-cyan-400'
                      : 'text-slate-600 dark:text-slate-400';
                  return (
                    <div key={ut.unitId} className="p-3.5 space-y-2 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          {onInspectUnit ? (
                            <button
                              type="button"
                              onClick={() => {
                                onClose();
                                onInspectUnit(ut.unitId);
                              }}
                              className="font-mono font-bold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer text-left"
                            >
                              {ut.unitId}
                            </button>
                          ) : (
                            <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                              {ut.unitId}
                            </span>
                          )}
                          <div className="font-mono text-xs text-slate-600 dark:text-slate-400 truncate">
                            {ut.specification || ut.toolCode || '—'}
                          </div>
                        </div>
                        <span className={`font-mono font-bold shrink-0 ${toneCls}`}>
                          {ut.outcomeLabel}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 font-mono text-xs text-slate-700 dark:text-slate-300">
                        <div>Tumpul: {ut.tumpulDate || '—'}</div>
                        <div>Kirim: {ut.sentDate || '—'}</div>
                        <div>Kembali: {ut.readyDate || ut.returnDate || '—'}</div>
                        <div className="font-bold tabular-nums">
                          Durasi: {ut.totalDays !== null ? `${ut.totalDays} hari` : '—'}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Desktop table */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-[#0B1220] text-slate-600 dark:text-slate-300">
                      <SortableTh label="ID Unit / Spesifikasi" sortKey="unitId" sort={unitSort.sort} onSort={unitSort.toggleSort} className="px-3 py-2" />
                      <SortableTh label="Tgl Tumpul" sortKey="tumpulDate" sort={unitSort.sort} onSort={unitSort.toggleSort} className="px-3 py-2" />
                      <SortableTh label="Kirim Vendor" sortKey="sentDate" sort={unitSort.sort} onSort={unitSort.toggleSort} className="px-3 py-2" />
                      <SortableTh label="Kembali Pabrik" sortKey="returnDate" sort={unitSort.sort} onSort={unitSort.toggleSort} className="px-3 py-2" />
                      <SortableTh label="Durasi" sortKey="totalDays" sort={unitSort.sort} onSort={unitSort.toggleSort} align="right" className="px-3 py-2" />
                      <SortableTh label="Hasil / Status" sortKey="outcomeLabel" sort={unitSort.sort} onSort={unitSort.toggleSort} align="right" className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-[var(--surface-border)]">
                    {sortedTraces.map((ut) => {
                      const toneCls =
                        ut.outcomeTone === 'ready'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : ut.outcomeTone === 'check'
                          ? 'text-amber-800 dark:text-amber-300'
                          : ut.outcomeTone === 'scrap'
                          ? 'text-rose-700 dark:text-rose-400'
                          : ut.outcomeTone === 'vendor'
                          ? 'text-blue-700 dark:text-cyan-400'
                          : 'text-slate-600 dark:text-slate-400';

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
                                className="font-mono font-bold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer text-left"
                              >
                                {ut.unitId}
                              </button>
                            ) : (
                              <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                                {ut.unitId}
                              </span>
                            )}
                            <div className="font-mono text-xs text-slate-600 dark:text-slate-400 truncate max-w-[220px]">
                              {ut.specification || ut.toolCode || '—'}
                            </div>
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                            {ut.tumpulDate || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                            {ut.sentDate || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono text-slate-700 dark:text-slate-300">
                            {ut.readyDate || ut.returnDate || '—'}
                          </td>
                          <td className="px-3 py-2 font-mono font-bold tabular-nums text-right text-slate-900 dark:text-slate-100">
                            {ut.totalDays !== null ? `${ut.totalDays} hari` : '—'}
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
            </>
          )}
        </div>
      </div>
    </Modal>
  );
};
