import React, { useState } from 'react';
import { Download, WifiOff } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWA';
import { Modal } from './Modal';

export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) return null;

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={install}
        className="exec-touch inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Download className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
        <span>{compact ? 'Install' : 'Install PWA'}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className="exec-touch inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5 text-blue-700 dark:text-cyan-400" aria-hidden="true" />
          <span>Install iOS</span>
        </button>

        <Modal
          open={showIOSGuide}
          onClose={() => setShowIOSGuide(false)}
          title="Pasang di iPhone / iPad"
          size="sm"
          footer={
            <button
              type="button"
              onClick={() => setShowIOSGuide(false)}
              className="w-full exec-btn-primary rounded-xl py-2.5 text-sm font-semibold cursor-pointer"
            >
              Mengerti
            </button>
          }
        >
          <ol className="space-y-2 text-sm text-slate-700 dark:text-slate-300 list-decimal pl-5">
            <li>
              Ketuk tombol <strong>Share</strong> di bilah bawah Safari.
            </li>
            <li>
              Gulir ke bawah lalu pilih <strong>Add to Home Screen</strong>.
            </li>
            <li>
              Ketuk <strong>Add</strong> untuk memasang BladeTrack.
            </li>
          </ol>
        </Modal>
      </>
    );
  }

  return null;
};

export const OfflineIndicator: React.FC<{ pendingCount?: number }> = ({ pendingCount = 0 }) => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="no-print mb-4 flex items-center gap-2 rounded-xl border border-amber-500/50 bg-amber-50 dark:bg-amber-950/60 px-4 py-2.5 text-xs font-medium text-amber-900 dark:text-amber-100"
    >
      <WifiOff className="h-4 w-4 text-amber-700 dark:text-amber-400 shrink-0" aria-hidden="true" />
      <span>
        Mode Offline — menampilkan data tersimpan
        {pendingCount > 0 ? ` · ${pendingCount} transaksi menunggu sinkronisasi` : ''}
      </span>
    </div>
  );
};
