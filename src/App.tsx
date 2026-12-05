/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  CheckCircle2,
  ClipboardList,
  Cpu,
  Database,
  History,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  QrCode,
  Settings,
  ShieldCheck,
  Sun,
  Truck,
  WifiOff,
  Wrench,
  X,
} from 'lucide-react';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoginScreen } from './components/LoginScreen';
import { OfflineIndicator, PWAInstallButton } from './components/PWAControls';
import { AppProvider, useApp } from './context/AppContext';
import { AdminPage } from './pages/AdminPage';
import { DashboardPage } from './pages/DashboardPage';
import { MasterDataPage } from './pages/MasterDataPage';
import { MonitoringPage } from './pages/MonitoringPage';
import { MovementLogPage } from './pages/MovementLogPage';
import { ProblemActionPage } from './pages/ProblemActionPage';
import { QueuesPage } from './pages/QueuesPage';
import { RegrindOrdersPage } from './pages/RegrindOrdersPage';
import { RegrindRequestsPage } from './pages/RegrindRequestsPage';
import { ScanPage } from './pages/ScanPage';
import { StockStatusPage } from './pages/StockStatusPage';
import { ToolUnitsPage } from './pages/ToolUnitsPage';
import { ROLE_LABELS } from './types/domain';

type PageId =
  | 'dashboard'
  | 'scan'
  | 'units'
  | 'stock'
  | 'movements'
  | 'requests'
  | 'orders'
  | 'machines'
  | 'vendors'
  | 'problems'
  | 'master'
  | 'approvals'
  | 'offline-queue'
  | 'admin';

const PAGE_LABELS: Record<PageId, string> = {
  dashboard: 'Dashboard',
  scan: 'Scan QR & Transaksi',
  units: 'Tool Unit',
  stock: 'Stock Status',
  movements: 'Movement Log',
  requests: 'Tiket Asah',
  orders: 'Kontrol Asah',
  machines: 'Monitoring Mesin',
  vendors: 'Performa Vendor',
  problems: 'Problem & Action',
  master: 'Master Data',
  approvals: 'Approval SPV',
  'offline-queue': 'Antrean Offline',
  admin: 'Administrasi',
};

const Shell: React.FC = () => {
  const {
    authReady,
    fbUser,
    profile,
    logout,
    theme,
    toggleTheme,
    settings,
    regrindRequests,
    problemActions,
    approvalRequests,
    offlineDrafts,
    toasts,
    dismissToast,
  } = useApp();

  const [page, setPage] = useState<PageId>('dashboard');
  const [scanUnitId, setScanUnitId] = useState<string | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const navigate = (nextPage: string, unitId?: string) => {
    setPage(nextPage as PageId);
    setScanUnitId(unitId);
    setMobileMenuOpen(false);
  };

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#0B1220] text-slate-300 text-xs font-mono">
        Memuat BladeTrack...
      </div>
    );
  }

  if (!fbUser || !profile || !profile.active || profile.role === 'PENDING') {
    return <LoginScreen />;
  }

  const pendingTickets = regrindRequests.filter((r) => r.processStatus === 'BELUM_DICATAT').length;
  const openProblems = problemActions.filter((p) => p.status !== 'CLOSED').length;
  const pendingApprovals = approvalRequests.filter((a) => a.status === 'PENDING').length;
  const pendingOffline = offlineDrafts.filter(
    (d) => d.status === 'PENDING_SYNC' || d.status === 'NEEDS_REVIEW'
  ).length;

  const navGroups = [
    {
      title: 'Operasional',
      items: [
        { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
        { id: 'scan', label: 'Scan QR', icon: QrCode },
        { id: 'units', label: 'Tool Unit', icon: Wrench },
        { id: 'stock', label: 'Stock Status', icon: Boxes },
        { id: 'movements', label: 'Movement Log', icon: History },
      ],
    },
    {
      title: 'Pengasahan & Kontrol',
      items: [
        { id: 'requests', label: 'Tiket Asah', icon: ClipboardList, count: pendingTickets },
        { id: 'orders', label: 'Kontrol Asah', icon: Truck },
        { id: 'machines', label: 'Mesin', icon: Cpu },
        { id: 'problems', label: 'Problem & Action', icon: AlertTriangle, count: openProblems },
      ],
    },
    {
      title: 'Master & Sistem',
      items: [
        { id: 'master', label: 'Master Data', icon: Database },
        {
          id: 'approvals',
          label: settings.requireSpvApproval ? 'Approval SPV' : 'Approval SPV (Off)',
          icon: ShieldCheck,
          count: pendingApprovals,
        },
        {
          id: 'offline-queue',
          label: settings.enableOfflineQueue ? 'Antrean Offline' : 'Antrean Offline (Off)',
          icon: WifiOff,
          count: pendingOffline,
        },
        { id: 'admin', label: 'Administrasi', icon: Settings },
      ],
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full">
      <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200 dark:border-[#1E2D45] shrink-0">
        <button
          type="button"
          onClick={() => navigate('dashboard')}
          className="flex items-center gap-2.5 text-left cursor-pointer"
        >
          <img src="/icon.svg" alt="BladeTrack" className="h-7 w-7 rounded" />
          <span className="font-display text-base font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap">
            BladeTrack
          </span>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="md:hidden p-1 text-slate-400"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((g) => (
          <div key={g.title}>
            <div className="px-2.5 mb-1.5 text-[11px] font-medium text-slate-400 dark:text-slate-500">
              {g.title}
            </div>
            <div className="space-y-0.5">
              {g.items.map((item) => {
                const Icon = item.icon;
                const active = page === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-xs font-medium transition-colors cursor-pointer ${
                      active
                        ? 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#16233A]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <Icon className="h-4 w-4 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count ? (
                      <span className="font-mono text-[11px] text-amber-500 tabular-nums">
                        {item.count}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-slate-200 dark:border-[#1E2D45] p-3 space-y-2 shrink-0">
        <div className="px-2">
          <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
            {profile.displayName}
          </div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
            {ROLE_LABELS[profile.role]} · {profile.plant || 'RDJ-01'}
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={toggleTheme}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-[#1E2D45] py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#16233A] cursor-pointer"
          >
            {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            {theme === 'dark' ? 'Terang' : 'Gelap'}
          </button>
          <button
            type="button"
            onClick={logout}
            className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-md border border-slate-200 dark:border-[#1E2D45] py-1.5 text-xs text-slate-600 dark:text-slate-300 hover:text-red-500 hover:bg-slate-100 dark:hover:bg-[#16233A] cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            Keluar
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-[#0B1220] text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:block w-[248px] shrink-0 border-r border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#0F172A] sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden flex">
          <div className="w-72 max-w-[85vw] bg-white dark:bg-[#0F172A] border-r border-slate-200 dark:border-[#1E2D45] h-full">
            {renderSidebarContent()}
          </div>
          <div
            className="flex-1 bg-black/60"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar (Clean breadcrumb + Install PWA + 1 primary CTA) */}
        <header className="no-print sticky top-0 z-30 h-14 border-b border-slate-200 dark:border-[#1E2D45] bg-white/95 dark:bg-[#0B1220]/95 backdrop-blur px-4 md:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <span className="md:hidden font-display text-sm font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
              BladeTrack
            </span>
            <span className="hidden md:inline whitespace-nowrap">BladeTrack</span>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-slate-900 dark:text-slate-100 truncate">
              {PAGE_LABELS[page]}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => navigate('scan')}
              className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3.5 py-1.5 text-xs font-semibold text-slate-950 hover:bg-amber-400 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Scan QR</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 md:px-6 py-5 pb-24 md:pb-8 max-w-[1400px] w-full mx-auto">
          {page === 'dashboard' && <DashboardPage onNavigate={navigate} />}
          {page === 'scan' && <ScanPage initialUnitId={scanUnitId} onNavigate={navigate} />}
          {page === 'units' && <ToolUnitsPage onNavigate={navigate} />}
          {page === 'stock' && <StockStatusPage />}
          {page === 'movements' && <MovementLogPage />}
          {page === 'requests' && <RegrindRequestsPage />}
          {page === 'orders' && <RegrindOrdersPage />}
          {page === 'machines' && <MonitoringPage initialTab="machines" onNavigate={navigate} />}
          {page === 'vendors' && <MonitoringPage initialTab="vendors" onNavigate={navigate} />}
          {page === 'problems' && <ProblemActionPage onNavigate={navigate} />}
          {page === 'master' && <MasterDataPage />}
          {page === 'approvals' && <QueuesPage mode="approvals" onNavigate={navigate} />}
          {page === 'offline-queue' && <QueuesPage mode="offline" onNavigate={navigate} />}
          {page === 'admin' && <AdminPage />}
        </main>
      </div>

      {/* Mobile Bottom Navigation (5 touch-friendly buttons, compact height <= 56px) */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#0F172A] grid grid-cols-5">
        {[
          { id: 'dashboard', label: 'Beranda', icon: LayoutDashboard },
          { id: 'units', label: 'Unit', icon: Wrench },
          { id: 'scan', label: 'Scan', icon: QrCode, accent: true },
          { id: 'orders', label: 'Asah', icon: Truck },
        ].map((b) => {
          const Icon = b.icon;
          const active = page === b.id;
          return (
            <button
              key={b.id}
              type="button"
              onClick={() => navigate(b.id)}
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium ${
                b.accent
                  ? 'text-amber-500'
                  : active
                  ? 'text-slate-900 dark:text-amber-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-4 w-4" />
              <span>{b.label}</span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileMenuOpen(true)}
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-slate-500 dark:text-slate-400"
        >
          <Menu className="h-4 w-4" />
          <span>Menu</span>
        </button>
      </nav>

      {/* Toasts */}
      <div className="no-print fixed top-16 right-4 z-50 space-y-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto flex items-start justify-between gap-2 rounded-md border px-3.5 py-2.5 text-xs shadow-lg ${
              t.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-100'
                : t.type === 'error'
                ? 'border-red-500/40 bg-red-950/95 text-red-100'
                : t.type === 'warning'
                ? 'border-amber-500/40 bg-amber-950/95 text-amber-100'
                : 'border-slate-700 bg-slate-900/95 text-slate-100'
            }`}
          >
            <span className="flex items-start gap-2">
              {t.type === 'success' && <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />}
              <span>{t.message}</span>
            </span>
            <button
              type="button"
              onClick={() => dismissToast(t.id)}
              className="text-white/60 hover:text-white cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      <OfflineIndicator pendingCount={pendingOffline} />
    </div>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <Shell />
      </AppProvider>
    </ErrorBoundary>
  );
}
