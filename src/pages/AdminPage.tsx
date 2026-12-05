import React, { useEffect, useState } from 'react';
import { CheckCircle2, Database, RefreshCw, Save, Shield, Users } from 'lucide-react';
import { useApp } from '../context/AppContext';
import {
  fetchAllUsers,
  fetchAuditLogs,
  fetchMasterSeedJson,
  importMasterDataBatched,
  saveSystemSettings,
  updateUserRole,
  type MasterSeedPayload,
} from '../services/firestoreService';
import {
  canEditMaster,
  isAdminRole,
  ROLE_LABELS,
  type AuditLog,
  type SystemSettings,
  type UserProfile,
  type UserRole,
} from '../types/domain';

type Tab = 'import' | 'settings' | 'users' | 'audit';

export const AdminPage: React.FC = () => {
  const { profile, settings, toolTypes, toolUnits, machines, toolMachines, vendors, refreshAll, notify } =
    useApp();
  const isAdmin = isAdminRole(profile?.role);
  const canEdit = canEditMaster(profile?.role);

  const [tab, setTab] = useState<Tab>('import');

  // Seed import state
  const [seedInfo, setSeedInfo] = useState<MasterSeedPayload | null>(null);
  const [importMode, setImportMode] = useState<'ACTUAL_STATUS' | 'RESET_READY'>('ACTUAL_STATUS');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; stage: string } | null>(
    null
  );

  // Settings form
  const [formSettings, setFormSettings] = useState<SystemSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  // Users & Audit
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [audits, setAudits] = useState<AuditLog[]>([]);
  const [loadingSub, setLoadingSub] = useState(false);

  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  useEffect(() => {
    fetchMasterSeedJson()
      .then(setSeedInfo)
      .catch(() => setSeedInfo(null));
  }, []);

  useEffect(() => {
    if (tab === 'users' && isAdmin) {
      setLoadingSub(true);
      fetchAllUsers()
        .then(setUsers)
        .catch(() => setUsers([]))
        .finally(() => setLoadingSub(false));
    } else if (tab === 'audit') {
      setLoadingSub(true);
      fetchAuditLogs(150)
        .then(setAudits)
        .catch(() => setAudits([]))
        .finally(() => setLoadingSub(false));
    }
  }, [tab, isAdmin]);

  const handleImportSeed = async () => {
    if (!seedInfo || importing) return;
    setImporting(true);
    setProgress({ done: 0, total: 778, stage: 'Menyiapkan batch Firestore...' });
    try {
      await importMasterDataBatched(
        seedInfo,
        importMode,
        (done, total, stage) => setProgress({ done, total, stage }),
        profile?.displayName
      );
      notify('Impor seluruh Master Data dari Google Sheets berhasil!', 'success');
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal impor Master Data.', 'error');
    } finally {
      setImporting(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveSystemSettings(formSettings, profile?.displayName);
      notify('Pengaturan sistem & feature flags disimpan.', 'success');
      await refreshAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Gagal menyimpan pengaturan.', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            Administrasi, Impor Master & Audit
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Kelola migrasi Master Data, parameter SLA/aging, feature flags, peran pengguna, dan audit trail.
          </p>
        </div>

        <div className="inline-flex rounded-md border border-slate-200 dark:border-[#1E2D45] bg-slate-100 dark:bg-[#111B2E] p-0.5 overflow-x-auto">
          {(
            [
              { id: 'import', label: 'Impor Master' },
              { id: 'settings', label: 'Pengaturan & Flags' },
              ...(isAdmin ? [{ id: 'users', label: 'User & Role' }] : []),
              { id: 'audit', label: 'Audit Log' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as Tab)}
              className={`px-3 py-1.5 text-xs font-medium rounded whitespace-nowrap cursor-pointer ${
                tab === t.id
                  ? 'bg-white dark:bg-[#1E2D45] text-slate-900 dark:text-amber-400'
                  : 'text-slate-500'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Tab: Impor Master */}
      {tab === 'import' && (
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-6 space-y-5 max-w-3xl">
          <div className="flex items-start gap-3">
            <Database className="h-5 w-5 text-amber-500 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Impor Paket Master Data (Google Sheets)
              </h2>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                Hanya <strong>data Master</strong> yang diimpor. Histori 1.730 baris{' '}
                <span className="font-mono">Tool Movements</span> lama tidak diikutkan agar
                transaksi sistem baru dimulai bersih dari nol sejak cutover.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
            {[
              { label: 'Master Tools', seed: seedInfo?.counts.toolTypes ?? 72, live: toolTypes.length },
              { label: 'Tool Units', seed: seedInfo?.counts.toolUnits ?? 610, live: toolUnits.length },
              { label: 'Mesin', seed: seedInfo?.counts.machines ?? 18, live: machines.length },
              { label: 'Relasi Mesin', seed: seedInfo?.counts.toolMachines ?? 73, live: toolMachines.length },
              { label: 'Vendor', seed: seedInfo?.counts.vendors ?? 4, live: vendors.length },
            ].map((c) => (
              <div
                key={c.label}
                className="rounded-md border border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] p-3"
              >
                <div className="text-slate-500 text-[11px]">{c.label}</div>
                <div className="mt-1 font-mono text-lg font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                  {c.live} <span className="text-xs font-normal text-slate-400">/ {c.seed}</span>
                </div>
              </div>
            ))}
          </div>

          {settings.masterImported && (
            <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400">
              <CheckCircle2 className="h-4 w-4" />
              <span>
                Master Data sudah pernah diimpor ({settings.masterImportMode} ·{' '}
                {settings.masterImportedAt || '—'}).
              </span>
            </div>
          )}

          {canEdit ? (
            <div className="space-y-4 border-t border-slate-200 dark:border-[#1E2D45] pt-4 text-xs">
              <div className="font-medium text-slate-900 dark:text-slate-100">
                Pilih Mode Saldo Awal untuk 610 Tool Unit:
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <label
                  className={`rounded-md border p-3.5 cursor-pointer ${
                    importMode === 'ACTUAL_STATUS'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-200 dark:border-[#1E2D45]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      checked={importMode === 'ACTUAL_STATUS'}
                      onChange={() => setImportMode('ACTUAL_STATUS')}
                      className="accent-amber-500"
                    />
                    Status Aktual Sheet (Disarankan)
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 pl-5">
                    Membawa status terakhir (435 SIAP PAKAI, 101 DIPAKAI, 37 DIASAH, 37 MENUNGGU
                    ASAH), jumlah Regrind, dan mesin/vendor terakhir.
                  </p>
                </label>

                <label
                  className={`rounded-md border p-3.5 cursor-pointer ${
                    importMode === 'RESET_READY'
                      ? 'border-amber-500 bg-amber-500/10'
                      : 'border-slate-200 dark:border-[#1E2D45]'
                  }`}
                >
                  <div className="flex items-center gap-2 font-semibold">
                    <input
                      type="radio"
                      checked={importMode === 'RESET_READY'}
                      onChange={() => setImportMode('RESET_READY')}
                      className="accent-amber-500"
                    />
                    Reset Semua ke SIAP PAKAI
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 pl-5">
                    Semua 610 unit dimulai di GUDANG (SIAP PAKAI, Regrind 0) — cocok jika akan
                    dilakukan stock opname ulang dari awal.
                  </p>
                </label>
              </div>

              {progress && (
                <div className="space-y-1.5">
                  <div className="flex justify-between font-mono text-[11px] text-slate-400">
                    <span>{progress.stage}</span>
                    <span>
                      {progress.done}/{progress.total} (
                      {Math.round((progress.done / Math.max(1, progress.total)) * 100)}%)
                    </span>
                  </div>
                  <div className="h-2 w-full rounded bg-slate-200 dark:bg-[#0B1220] overflow-hidden">
                    <div
                      className="h-full bg-amber-500 transition-all"
                      style={{
                        width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%`,
                      }}
                    />
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={importing || !seedInfo}
                onClick={handleImportSeed}
                className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-5 py-2.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-50 cursor-pointer"
              >
                <Database className="h-4 w-4" />
                {importing
                  ? 'Mengimpor ke Cloud Firestore...'
                  : settings.masterImported
                  ? 'Impor Ulang Master Data (777 record)'
                  : 'Mulai Impor Master Data (777 record)'}
              </button>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Hanya Admin / Warehouse Admin yang dapat mengimpor data.</p>
          )}
        </div>
      )}

      {/* Tab: Settings & Feature Flags */}
      {tab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-6 space-y-5 max-w-2xl text-xs"
        >
          <div className="space-y-3">
            <h2 className="font-display text-sm font-semibold flex items-center gap-2">
              <Shield className="h-4 w-4 text-amber-500" />
              Feature Flags (Aktifkan Bertahap)
            </h2>

            <label className="flex items-start justify-between gap-4 rounded-md border border-slate-200 dark:border-[#1E2D45] p-3.5 cursor-pointer">
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Wajib Approval Warehouse SPV (Keputusan B)
                </div>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  Jika aktif, transaksi SCRAP / RUSAK, LOLOS CEK KARAT, dan DIALIHKAN KE ASAH dari
                  operator akan masuk ke Antrean Approval SPV sebelum mengubah status resmi.
                </p>
              </div>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={formSettings.requireSpvApproval}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, requireSpvApproval: e.target.checked })
                }
                className="h-4 w-4 mt-1 accent-amber-500"
              />
            </label>

            <label className="flex items-start justify-between gap-4 rounded-md border border-slate-200 dark:border-[#1E2D45] p-3.5 cursor-pointer">
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Izinkan Antrean Transaksi Offline — PENDING_SYNC (Keputusan C)
                </div>
                <p className="text-slate-500 dark:text-slate-400 mt-0.5">
                  Jika aktif, operator dapat menyimpan draft transaksi ke IndexedDB saat internet
                  terputus. Status resmi baru berubah setelah sinkronisasi & validasi server.
                </p>
              </div>
              <input
                type="checkbox"
                disabled={!canEdit}
                checked={formSettings.enableOfflineQueue}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, enableOfflineQueue: e.target.checked })
                }
                className="h-4 w-4 mt-1 accent-amber-500"
              />
            </label>
          </div>

          <div className="border-t border-slate-200 dark:border-[#1E2D45] pt-4 space-y-3">
            <h2 className="font-display text-sm font-semibold">Parameter Operasional (Master Configuration)</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-500 mb-1">Batas Aging Menunggu Asah (hari)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={formSettings.waitingAgingLimitDays}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, waitingAgingLimitDays: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Batas Aging di Vendor (hari)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={formSettings.vendorAgingLimitDays}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, vendorAgingLimitDays: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Window Pemakaian (hari)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={formSettings.usageWindowDays}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, usageWindowDays: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Z Service Level (95% = 1.65)</label>
                <input
                  type="number"
                  step="0.01"
                  disabled={!canEdit}
                  value={formSettings.zServiceLevel}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, zServiceLevel: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Minimum Safety Stock (unit)</label>
                <input
                  type="number"
                  disabled={!canEdit}
                  value={formSettings.minSafetyStock}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, minSafetyStock: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-500 mb-1">Tanggal Cutover</label>
                <input
                  type="date"
                  disabled={!canEdit}
                  value={formSettings.cutoverDate}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, cutoverDate: e.target.value })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
          </div>

          {canEdit && (
            <button
              type="submit"
              disabled={savingSettings}
              className="inline-flex items-center gap-2 rounded-md bg-amber-500 px-4 py-2 font-semibold text-slate-950 hover:bg-amber-400 cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          )}
        </form>
      )}

      {/* Tab: Users & Roles */}
      {tab === 'users' && isAdmin && (
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] overflow-x-auto">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2D45] flex items-center justify-between text-xs">
            <span className="font-semibold flex items-center gap-2">
              <Users className="h-4 w-4 text-amber-500" />
              Pengguna Terdaftar ({users.length})
            </span>
            <button
              type="button"
              onClick={() => fetchAllUsers().then(setUsers)}
              className="text-slate-400 hover:text-amber-500 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingSub ? 'animate-spin' : ''}`} />
            </button>
          </div>
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Nama / Email</th>
                <th className="px-4 py-2.5 font-medium">Plant</th>
                <th className="px-4 py-2.5 font-medium">Role</th>
                <th className="px-4 py-2.5 font-medium">Aktif</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {users.map((u) => (
                <tr key={u.uid}>
                  <td className="px-4 py-2.5">
                    <div className="font-medium text-slate-900 dark:text-slate-100">{u.displayName}</div>
                    <div className="font-mono text-[11px] text-slate-500">{u.email}</div>
                  </td>
                  <td className="px-4 py-2.5 font-mono">{u.plant || 'RDJ-01'}</td>
                  <td className="px-4 py-2.5">
                    <select
                      value={u.role}
                      disabled={u.uid === profile?.uid}
                      onChange={async (e) => {
                        const newRole = e.target.value as UserRole;
                        await updateUserRole(
                          u.uid,
                          newRole,
                          newRole !== 'PENDING' ? true : false,
                          u.plant || 'RDJ-01',
                          profile?.displayName
                        );
                        notify(`Role ${u.email} diubah ke ${newRole}.`, 'success');
                        setUsers(await fetchAllUsers());
                      }}
                      className="rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2 py-1 text-xs disabled:opacity-50"
                    >
                      {(Object.keys(ROLE_LABELS) as UserRole[]).map((rk) => (
                        <option key={rk} value={rk}>
                          {ROLE_LABELS[rk]}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <input
                      type="checkbox"
                      disabled={u.uid === profile?.uid}
                      checked={u.active}
                      onChange={async (e) => {
                        await updateUserRole(
                          u.uid,
                          u.role,
                          e.target.checked,
                          u.plant || 'RDJ-01',
                          profile?.displayName
                        );
                        notify(`Status akun ${u.email} diperbarui.`, 'info');
                        setUsers(await fetchAllUsers());
                      }}
                      className="accent-amber-500"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Tab: Audit Logs */}
      {tab === 'audit' && (
        <div className="rounded-lg border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0F172A] text-slate-500 whitespace-nowrap">
              <tr>
                <th className="px-3 py-2.5 font-medium">Audit_ID</th>
                <th className="px-3 py-2.5 font-medium">Actor</th>
                <th className="px-3 py-2.5 font-medium">Action</th>
                <th className="px-3 py-2.5 font-medium">Target</th>
                <th className="px-3 py-2.5 font-medium">Outcome</th>
                <th className="px-3 py-2.5 font-medium">Ringkasan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {audits.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-slate-500">
                    {loadingSub ? 'Memuat audit log...' : 'Belum ada catatan audit.'}
                  </td>
                </tr>
              ) : (
                audits.map((a) => (
                  <tr key={a.auditId} className="h-9 hover:bg-slate-50 dark:hover:bg-[#16233A]">
                    <td className="px-3 py-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {a.auditId}
                    </td>
                    <td className="px-3 py-2 whitespace-nowrap">{a.actorName}</td>
                    <td className="px-3 py-2 font-mono whitespace-nowrap">{a.action}</td>
                    <td className="px-3 py-2 font-mono text-[11px] whitespace-nowrap">
                      {a.targetCollection}/{a.targetId}
                    </td>
                    <td
                      className={`px-3 py-2 font-mono whitespace-nowrap ${
                        a.outcome === 'SUCCESS' ? 'text-emerald-500' : 'text-red-500'
                      }`}
                    >
                      {a.outcome}
                    </td>
                    <td className="px-3 py-2 text-slate-600 dark:text-slate-300">{a.summary}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
