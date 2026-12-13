import React, { useState } from 'react';
import { AlertTriangle, ArrowRight, Check, RefreshCw, ShieldCheck, Trash2, WifiOff, X } from 'lucide-react';
import { EmptyState, PageHeader } from '../components/ExecutiveUI';
import { ToolSpecInline } from '../components/ToolSpecDetails';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/usePWA';
import { formatUserError } from '../lib/errors';
import {
  buildOfflineMovementSyncPayload,
  removeOfflineDraft,
  resolveOfflineDraftSnapshot,
  saveOfflineDraft,
  type OfflineMovementDraft,
} from '../lib/offlineQueue';
import { executeMovementTransaction, reviewApprovalRequest } from '../services/firestoreService';
import { canApprove, canEditMaster } from '../types/domain';

interface Props {
  mode: 'approvals' | 'offline';
  onNavigate: (page: string) => void;
}

export const QueuesPage: React.FC<Props> = ({ mode, onNavigate }) => {
  const {
    profile,
    settings,
    machineMap,
    toolTypeMap,
    toolUnits,
    approvalRequests,
    offlineDrafts,
    refreshAll,
    refreshApprovals,
    refreshOfflineDrafts,
    notify,
  } = useApp();
  const isOnline = useOnlineStatus();
  const isSpv = canApprove(profile?.role);
  const canOpenAdmin = canEditMaster(profile?.role);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [syncingAll, setSyncingAll] = useState(false);
  const [noteMap, setNoteMap] = useState<Record<string, string>>({});
  const [conflictMap, setConflictMap] = useState<Record<string, string>>({});

  const syncSingleDraft = async (draft: OfflineMovementDraft, silent = false): Promise<boolean> => {
    if (!isOnline) {
      if (!silent) notify('Masih offline. Tunggu koneksi pulih untuk sinkronisasi.', 'warning');
      return false;
    }
    setBusyId(draft.id);
    try {
      await saveOfflineDraft({ ...draft, status: 'SYNCING' });
      await refreshOfflineDrafts();
      const payload = buildOfflineMovementSyncPayload(draft, {
        toolUnits,
        toolTypeMap,
        machineMap,
        requireSpvApproval: settings.requireSpvApproval,
        isSpv,
      });
      const res = await executeMovementTransaction({
        ...payload,
        idempotentOnActorMatch: true,
      });
      await saveOfflineDraft({ ...draft, status: 'ACCEPTED', errorMessage: '' });
      if (!silent) {
        notify(
          res.mode === 'ALREADY_COMMITTED'
            ? `Transaksi ${draft.id} sudah tercatat sebelumnya di server.`
            : `Transaksi ${draft.id} berhasil dicatat.`,
          'success'
        );
        await refreshAll();
      }
      return true;
    } catch (err) {
      const msg = formatUserError(err, 'Gagal menyinkronkan transaksi tertunda.');
      await saveOfflineDraft({ ...draft, status: 'NEEDS_REVIEW', errorMessage: msg });
      await refreshOfflineDrafts();
      if (!silent) notify(`Transaksi ${draft.id} ditolak sistem: ${msg}`, 'error');
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const pendingDrafts = offlineDrafts.filter((d) => d.status !== 'ACCEPTED');

  const syncAllDrafts = async () => {
    if (!isOnline || syncingAll || pendingDrafts.length === 0) return;
    setSyncingAll(true);
    let ok = 0;
    let fail = 0;
    try {
      for (const d of pendingDrafts) {
        const res = await syncSingleDraft(d, true);
        if (res) ok += 1;
        else fail += 1;
      }
      await refreshAll();
      notify(
        `Sinkronisasi selesai: ${ok} diterima${fail > 0 ? `, ${fail} perlu dicek` : ''}.`,
        fail > 0 ? 'warning' : 'success'
      );
    } finally {
      setSyncingAll(false);
    }
  };

  if (mode === 'approvals') {
    return (
      <div className="space-y-4">
        <PageHeader
          title="Antrean Persetujuan Warehouse SPV"
          subtitle={`Status kebijakan: ${settings.requireSpvApproval ? 'Aktif' : 'Nonaktif (dapat diaktifkan kapan saja di Pengaturan)'}`}
          actions={
            canOpenAdmin ? (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="exec-touch inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Atur Kebijakan Sistem</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : undefined
          }
        />

        {!settings.requireSpvApproval && (
          <div className="exec-card p-4 flex items-center gap-3 text-xs text-slate-700 dark:text-slate-300">
            <ShieldCheck className="h-5 w-5 text-blue-700 dark:text-cyan-400 shrink-0" aria-hidden="true" />
            <span>
              Sesuai kebijakan operasional saat ini, Persetujuan SPV sedang <strong>nonaktif</strong> (operator bisa
              langsung menyimpan transaksi). Aktifkan kapan saja melalui menu{' '}
              <strong>Administrasi &gt; Pengaturan</strong>.
            </span>
          </div>
        )}

        {approvalRequests.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title="Belum ada pengajuan persetujuan SPV"
            description="Permintaan persetujuan transaksi khusus dari operator akan tampil di sini saat kebijakan aktif."
          />
        ) : (
          <div className="space-y-2.5">
            {approvalRequests.map((r) => {
              const matched = toolUnits.find((u) => u.unitId === r.unitId);
              const tt = matched ? toolTypeMap[matched.toolCode] : undefined;
              return (
              <div
                key={r.requestId}
                className="exec-card bg-white dark:bg-[#111B2E] p-4 text-xs flex flex-col md:flex-row md:items-center justify-between gap-3"
              >
                <div>
                  <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                    {r.requestId} · {r.unitId} ·{' '}
                    <span className="text-blue-700 dark:text-cyan-300">{r.activity}</span>
                  </div>
                  {matched && (
                    <ToolSpecInline toolType={tt} fallbackCode={matched.toolCode} className="mt-0.5" />
                  )}
                  <div className="text-slate-600 dark:text-slate-400 mt-0.5">
                    Pemohon: {r.requestedByName} · Alasan: {r.reason || '—'}
                  </div>
                  {r.reviewedByName && (
                    <div className="text-xs text-slate-600 dark:text-slate-400 mt-0.5">
                      {r.status} oleh {r.reviewedByName}: {r.reviewNote || '—'}
                    </div>
                  )}
                </div>

                {r.status === 'PENDING' && isSpv ? (
                  <div className="flex flex-col items-end gap-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <input
                        type="text"
                        aria-label={`Catatan SPV untuk ${r.requestId}`}
                        placeholder="Catatan SPV..."
                        value={noteMap[r.requestId] || ''}
                        onChange={(e) => setNoteMap((p) => ({ ...p, [r.requestId]: e.target.value }))}
                        className="rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
                      />
                      <button
                        type="button"
                        disabled={busyId === r.requestId}
                        onClick={async () => {
                          setBusyId(r.requestId);
                          try {
                            await reviewApprovalRequest(
                              r,
                              'APPROVED',
                              noteMap[r.requestId] || '',
                              profile?.displayName || 'SPV'
                            );
                            setConflictMap((prev) => {
                              const next = { ...prev };
                              delete next[r.requestId];
                              return next;
                            });
                            notify(`Pengajuan ${r.requestId} disetujui & transaksi dicatat.`, 'success');
                            await refreshAll();
                          } catch (err) {
                            const msg = formatUserError(err, 'Gagal menyetujui.');
                            if (/transisi ditolak|sudah berstatus|order|tidak ditemukan|duplikat/i.test(msg)) {
                              setConflictMap((prev) => ({ ...prev, [r.requestId]: msg }));
                            }
                            notify(msg, 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="exec-touch inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        Setujui
                      </button>
                      <button
                        type="button"
                        disabled={busyId === r.requestId}
                        onClick={async () => {
                          setBusyId(r.requestId);
                          try {
                            await reviewApprovalRequest(
                              r,
                              'REJECTED',
                              noteMap[r.requestId] || 'Ditolak',
                              profile?.displayName || 'SPV'
                            );
                            notify(`Pengajuan ${r.requestId} ditolak.`, 'info');
                            await refreshApprovals();
                          } catch (err) {
                            notify(formatUserError(err, 'Gagal menolak pengajuan.'), 'error');
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="exec-touch inline-flex items-center gap-1 rounded-lg border border-red-500/40 px-3 py-1.5 font-medium text-red-700 dark:text-red-400 hover:bg-red-500/10 disabled:opacity-50 cursor-pointer"
                      >
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        Tolak
                      </button>
                      {conflictMap[r.requestId] && (
                        <button
                          type="button"
                          disabled={busyId === r.requestId}
                          onClick={async () => {
                            setBusyId(r.requestId);
                            try {
                              await reviewApprovalRequest(
                                r,
                                'CONFLICT',
                                noteMap[r.requestId] || `Konflik status unit: ${conflictMap[r.requestId]}`.slice(0, 240),
                                profile?.displayName || 'SPV'
                              );
                              notify(`Pengajuan ${r.requestId} ditandai Konflik.`, 'warning');
                              await refreshApprovals();
                            } catch (err) {
                              notify(formatUserError(err, 'Gagal menandai konflik.'), 'error');
                            } finally {
                              setBusyId(null);
                            }
                          }}
                          className="exec-touch inline-flex items-center gap-1 rounded-lg border border-amber-500/50 bg-amber-500/10 px-3 py-1.5 font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-500/20 disabled:opacity-50 cursor-pointer"
                        >
                          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                          Tandai Konflik
                        </button>
                      )}
                    </div>
                    {conflictMap[r.requestId] && (
                      <div className="text-xs text-amber-800 dark:text-amber-300">
                        Bentrok status terkini: {conflictMap[r.requestId]}
                      </div>
                    )}
                  </div>
                ) : (
                  <span
                    className={`font-mono font-semibold ${
                      r.status === 'APPROVED'
                        ? 'text-emerald-700 dark:text-emerald-400'
                        : r.status === 'REJECTED'
                        ? 'text-red-700 dark:text-red-400'
                        : r.status === 'CONFLICT'
                        ? 'text-orange-700 dark:text-orange-400'
                        : 'text-amber-800 dark:text-amber-300'
                    }`}
                  >
                    {r.status}
                  </span>
                )}
              </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Transaksi Tertunda (Offline)"
        subtitle={`Penyimpanan offline: ${settings.enableOfflineQueue ? 'Aktif' : 'Nonaktif'} · Koneksi: ${isOnline ? 'Online' : 'Offline'}`}
        actions={
          <>
            {pendingDrafts.length > 0 && (
              <button
                type="button"
                disabled={!isOnline || syncingAll || Boolean(busyId)}
                onClick={syncAllDrafts}
                className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3.5 py-2 text-xs font-semibold disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncingAll ? 'animate-spin' : ''}`} aria-hidden="true" />
                {syncingAll ? 'Menyinkronkan...' : `Sinkronkan Semua (${pendingDrafts.length})`}
              </button>
            )}
            {canOpenAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('admin')}
                className="exec-touch inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer whitespace-nowrap shrink-0"
              >
                <span>Atur Kebijakan Sistem</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            )}
          </>
        }
      />

      <div className="exec-card p-4 flex items-center gap-3 text-xs text-slate-700 dark:text-slate-300">
        <WifiOff className="h-5 w-5 text-blue-700 dark:text-cyan-400 shrink-0" aria-hidden="true" />
        <span>
          Transaksi yang dibuat saat koneksi terputus disimpan lokal per akun dengan status{' '}
          <strong>menunggu sinkronisasi</strong>. Status resmi alat{' '}
          <strong>tidak berubah</strong> sebelum divalidasi ulang saat koneksi kembali.
        </span>
      </div>

      {offlineDrafts.length === 0 ? (
        <EmptyState
          icon={WifiOff}
          title="Tidak ada transaksi tertunda"
          description="Transaksi yang disimpan perangkat ini saat koneksi terputus akan muncul di sini."
        />
      ) : (
        <div className="space-y-2.5">
          {offlineDrafts.map((d) => {
            const snapshot = resolveOfflineDraftSnapshot(d, toolUnits, toolTypeMap);
            const tt = snapshot.toolCode ? toolTypeMap[snapshot.toolCode] : undefined;
            return (
            <div
              key={d.id}
              className="exec-card bg-white dark:bg-[#111B2E] p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="font-mono font-semibold text-slate-900 dark:text-slate-100">
                  {d.id} · {d.unitId} ·{' '}
                  <span className="text-blue-700 dark:text-cyan-300">{d.activity}</span>
                </div>
                <ToolSpecInline
                  toolType={
                    tt ||
                    (snapshot.specificationSnapshot
                      ? { specification: snapshot.specificationSnapshot }
                      : undefined)
                  }
                  fallbackCode={snapshot.toolCode || d.unitId}
                  className="mt-0.5"
                />
                <div className="text-slate-600 dark:text-slate-400 mt-0.5 font-mono text-xs">
                  {d.eventDate} · {d.createdByName} · {d.status}
                </div>
                {d.errorMessage && (
                  <div className="text-red-700 dark:text-red-400 mt-1">Konflik/Penolakan: {d.errorMessage}</div>
                )}
              </div>
              <div className="flex items-center gap-2">
                {d.status !== 'ACCEPTED' && (
                  <button
                    type="button"
                    disabled={!isOnline || busyId === d.id}
                    onClick={() => syncSingleDraft(d)}
                    className="exec-touch inline-flex items-center gap-1 rounded-xl exec-btn-primary px-3 py-1.5 font-semibold disabled:opacity-40 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${busyId === d.id ? 'animate-spin' : ''}`} aria-hidden="true" />
                    Sinkronkan
                  </button>
                )}
                <button
                  type="button"
                  aria-label={`Hapus transaksi tertunda ${d.id}`}
                  onClick={async () => {
                    await removeOfflineDraft(d.id);
                    await refreshOfflineDrafts();
                  }}
                  className="exec-touch exec-btn-secondary inline-flex items-center justify-center rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:text-red-700 dark:hover:text-red-400 cursor-pointer"
                  title="Hapus dari perangkat"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
