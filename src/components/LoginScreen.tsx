import React, { useState } from 'react';
import { LogOut, ShieldAlert } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { PWAInstallButton } from './PWAControls';

export const LoginScreen: React.FC = () => {
  const { fbUser, profile, loginWithGoogle, logout } = useApp();
  const [busy, setBusy] = useState(false);

  const handleLogin = async () => {
    setBusy(true);
    try {
      await loginWithGoogle();
    } finally {
      setBusy(false);
    }
  };

  const isPending = Boolean(fbUser && profile && (!profile.active || profile.role === 'PENDING'));

  return (
    <div className="min-h-screen flex flex-col justify-between bg-[#0B1220] text-slate-100 p-6">
      <div className="flex items-center justify-between max-w-5xl w-full mx-auto">
        <div className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="BladeTrack" className="h-7 w-7 rounded" />
          <span className="font-display text-base font-bold tracking-tight whitespace-nowrap">
            BladeTrack
          </span>
        </div>
        <PWAInstallButton compact />
      </div>

      <main className="flex-1 flex items-center justify-center py-12">
        <div className="w-full max-w-md rounded-lg border border-[#1E2D45] bg-[#111B2E] p-8">
          {isPending ? (
            <>
              <div className="flex items-center gap-3 text-amber-400">
                <ShieldAlert className="h-6 w-6 shrink-0" />
                <h1 className="font-display text-xl font-bold text-slate-100">
                  Menunggu Aktivasi Akun
                </h1>
              </div>
              <p className="mt-3 text-sm leading-relaxed text-slate-300">
                Akun <span className="font-mono text-slate-100">{profile?.email}</span> sudah
                tercatat. Hubungi <strong>Admin Sistem</strong> untuk menetapkan peran (role) dan
                mengaktifkan akses Anda.
              </p>
              <button
                type="button"
                onClick={logout}
                className="mt-6 w-full inline-flex items-center justify-center gap-2 rounded-md border border-slate-700 bg-slate-800/60 px-4 py-2.5 text-sm font-medium text-slate-200 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <LogOut className="h-4 w-4" />
                Keluar & Ganti Akun
              </button>
            </>
          ) : (
            <>
              <div className="flex items-center gap-3">
                <img src="/icon.svg" alt="BladeTrack Emblem" className="h-11 w-11 rounded-md" />
                <div>
                  <h1 className="font-display text-xl font-bold tracking-tight text-slate-100">
                    Monitoring Saw Blade & Cutter
                  </h1>
                  <p className="text-xs text-slate-400">
                    Plant RDJ-01 · Warehouse Tool Control
                  </p>
                </div>
              </div>

              <p className="mt-5 text-sm leading-relaxed text-slate-300">
                Sistem pelacakan siklus hidup alat potong berbasis <strong>Unit_ID</strong>, pemindaian
                QR Code, Movement Log append-only, dan kontrol pengasahan vendor.
              </p>

              <div className="mt-6 border-t border-[#1E2D45] pt-6">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleLogin}
                  className="w-full inline-flex items-center justify-center gap-3 rounded-md bg-amber-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-amber-400 disabled:opacity-60 transition-colors cursor-pointer"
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
                <p className="mt-3 text-center text-xs text-slate-400">
                  Gunakan akun individual untuk pencatatan audit trail yang sah.
                </p>
              </div>
            </>
          )}
        </div>
      </main>

      <footer className="max-w-5xl w-full mx-auto text-center text-xs text-slate-500">
        BladeTrack · 10 Aktivitas Resmi · Cloud Firestore
      </footer>
    </div>
  );
};
