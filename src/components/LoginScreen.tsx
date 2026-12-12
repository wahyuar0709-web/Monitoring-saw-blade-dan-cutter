import React, { useState } from 'react';
import { Check, Copy, ExternalLink, LogOut, RefreshCw, ShieldAlert, X } from 'lucide-react';
import firebaseConfig from '../../firebase-applet-config.json';
import { useApp } from '../context/AppContext';
import { isSafeHttpUrl } from '../lib/security';
import { PWAInstallButton } from './PWAControls';

const ICON_SRC = `${import.meta.env.BASE_URL || '/'}icon.svg`;

export const LoginScreen: React.FC = () => {
  const { fbUser, profile, authError, clearAuthError, loginWithGoogle, refreshUserProfile, logout } = useApp();
  const [busy, setBusy] = useState(false);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [copiedUid, setCopiedUid] = useState(false);

  const handleLogin = async () => {
    setBusy(true);
    try {
      await loginWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  const handleCopyUid = async () => {
    const uid = profile?.uid || fbUser?.uid || '';
    if (!uid || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(true);
      window.setTimeout(() => setCopiedUid(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleRefreshStatus = async () => {
    setCheckingStatus(true);
    try {
      await refreshUserProfile();
    } finally {
      setCheckingStatus(false);
    }
  };

  const isPending = Boolean(fbUser && profile && (!profile.active || profile.role === 'PENDING'));
  const firestoreDbId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId || '(default)';
  const consoleUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firestoreDbId}/data`;

  return (
    <div className="min-h-screen flex flex-col justify-between exec-sidebar-bg text-white p-6">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-3">
          <div className="h-9 w-9 rounded-xl bg-white/10 ring-1 ring-white/15 flex items-center justify-center">
            <img src={ICON_SRC} alt="BladeTrack" className="h-7 w-7 rounded-md" />
          </div>
          <div className="leading-tight">
            <div className="font-display text-sm font-extrabold tracking-tight text-white">
              BLADETRACK
            </div>
            <div className="font-display text-xs font-semibold tracking-wide text-cyan-300">
              TOOL CONTROL TOWER
            </div>
          </div>
        </div>
        <PWAInstallButton compact />
      </div>

      <main className="flex-1 flex items-center justify-center py-12">
        <div className="w-full max-w-md rounded-2xl bg-white dark:bg-[var(--surface-bg)] text-slate-900 dark:text-slate-100 border border-slate-200 dark:border-[var(--surface-border)] shadow-2xl p-6 sm:p-8">
          {isPending ? (
            <>
              <div className="flex items-center gap-3 text-amber-700 dark:text-amber-400">
                <ShieldAlert className="h-6 w-6 shrink-0" aria-hidden="true" />
                <h1 className="font-display text-xl font-bold text-slate-900 dark:text-white">
                  Menunggu Aktivasi Akun
                </h1>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                Akun <span className="font-mono font-medium text-slate-900 dark:text-white">{profile?.email}</span> sudah
                tercatat dengan status <span className="font-mono font-semibold">PENDING</span>. Hubungi{' '}
                <strong>Admin Sistem</strong> untuk menetapkan peran dan mengaktifkan akses Anda.
              </p>

              <div className="mt-4 rounded-xl border border-slate-200 dark:border-[var(--surface-border)] bg-slate-50 dark:bg-slate-900/60 p-3.5 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-slate-600 dark:text-slate-400">UID Akun</span>
                  <button
                    type="button"
                    onClick={handleCopyUid}
                    aria-label="Salin UID akun"
                    className="inline-flex items-center gap-1 font-mono text-xs font-medium text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
                  >
                    <span>{profile?.uid || fbUser?.uid}</span>
                    {copiedUid ? (
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
                <div className="pt-2 border-t border-slate-200 dark:border-[var(--surface-border)] text-slate-700 dark:text-slate-300 leading-relaxed">
                  <strong>Admin Pertama (Database Baru):</strong> Buka koleksi{' '}
                  <code className="font-mono">users/{profile?.uid || fbUser?.uid}</code> di Firebase Console proyek{' '}
                  <code className="font-mono">{firebaseConfig.projectId}</code>, lalu ubah{' '}
                  <code className="font-mono">role: &quot;ADMIN&quot;</code> dan{' '}
                  <code className="font-mono">active: true</code>.{' '}
                  {isSafeHttpUrl(consoleUrl) && (
                    <a
                      href={consoleUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-blue-700 dark:text-cyan-400 font-semibold hover:underline"
                    >
                      <span>Buka Firebase Console</span>
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>

              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  disabled={checkingStatus}
                  onClick={handleRefreshStatus}
                  className="w-full exec-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-60 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className={`h-4 w-4 ${checkingStatus ? 'animate-spin' : ''}`} aria-hidden="true" />
                  <span>{checkingStatus ? 'Memeriksa Status...' : 'Periksa Status Akun'}</span>
                </button>
                <button
                  type="button"
                  onClick={logout}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Keluar & Ganti Akun</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3.5">
                <div className="h-12 w-12 rounded-xl bg-[#0B1324] flex items-center justify-center shadow-sm shrink-0">
                  <img src={ICON_SRC} alt="BladeTrack Emblem" className="h-9 w-9 rounded-lg" />
                </div>
                <div>
                  <h1 className="font-display text-xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                    Monitoring Saw Blade & Cutter
                  </h1>
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Plant RDJ-01 · Warehouse Tool Control
                  </p>
                </div>
              </div>

              <p className="mt-5 text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                Sistem pelacakan siklus hidup alat potong berbasis <strong>Unit_ID</strong>, pemindaian
                QR Code, Movement Log append-only, dan kontrol pengasahan vendor.
              </p>

              <div className="mt-6 border-t border-slate-200 dark:border-[var(--surface-border)] pt-6">
                {authError && (
                  <div
                    role="alert"
                    className="mb-4 flex items-start justify-between gap-2 rounded-xl border border-rose-300 dark:border-rose-500/40 bg-rose-50 dark:bg-rose-950/50 px-3.5 py-2.5 text-xs text-rose-800 dark:text-rose-200"
                  >
                    <span>{authError}</span>
                    <button
                      type="button"
                      onClick={clearAuthError}
                      className="inline-flex items-center justify-center rounded p-1 text-rose-700 hover:text-rose-900 dark:text-rose-300 dark:hover:text-rose-100 shrink-0 cursor-pointer"
                      aria-label="Tutup pesan error"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                )}
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleLogin}
                  className="w-full exec-btn-primary inline-flex items-center justify-center gap-3 rounded-xl px-4 py-3 text-sm font-semibold disabled:opacity-60 cursor-pointer"
                >
                  <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="currentColor"
                      d="M21.35 11.1h-9.18v2.92h5.27c-.23 1.24-.92 2.29-1.97 3l3.18 2.47c1.86-1.71 2.93-4.23 2.93-7.21 0-.69-.06-1.36-.23-1.18z"
                    />
                    <path
                      fill="currentColor"
                      d="M12.17 22c2.65 0 4.88-.88 6.51-2.39l-3.18-2.47c-.88.59-2.01.94-3.33.94-2.56 0-4.73-1.73-5.51-4.06l-3.28 2.53C5.01 19.77 8.33 22 12.17 22z"
                    />
                    <path
                      fill="currentColor"
                      d="M6.66 14.02A5.99 5.99 0 0 1 6.34 12c0-.7.12-1.38.32-2.02L3.38 7.45A9.97 9.97 0 0 0 2.17 12c0 1.61.39 3.14 1.21 4.55l3.28-2.53z"
                    />
                    <path
                      fill="currentColor"
                      d="M12.17 5.92c1.44 0 2.74.5 3.76 1.47l2.82-2.82C17.04 2.99 14.82 2 12.17 2 8.33 2 5.01 4.23 3.38 7.45l3.28 2.53c.78-2.33 2.95-4.06 5.51-4.06z"
                    />
                  </svg>
                  <span>{busy ? 'Membuka Google Sign-In...' : 'Masuk dengan Akun Google'}</span>
                </button>
                <p className="mt-3 text-center text-xs text-slate-600 dark:text-slate-400">
                  Gunakan akun individual untuk pencatatan audit trail yang sah.
                </p>
              </div>
            </>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-300">
        BladeTrack · 10 Aktivitas Resmi · Cloud Firestore
      </footer>
    </div>
  );
};
