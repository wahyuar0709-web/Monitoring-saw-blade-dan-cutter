/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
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
  Pencil,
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
import { useEscapeKey } from './hooks/useEscapeKey';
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
import {
  canApprove,
  canEditMaster,
  canOperate,
  isUnitAgingOverdue,
  ROLE_LABELS,
  type StockLevel,
  type ToolStatus,
} from './types/domain';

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
  dashboard: 'Overview',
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

const ICON_SRC = `${import.meta.env.BASE_URL || '/'}icon.svg`;

const VALID_PAGES = new Set<PageId>(Object.keys(PAGE_LABELS) as PageId[]);

function parseHashRoute(): { page: PageId; unitId?: string } {
  if (typeof window === 'undefined') return { page: 'dashboard' };
  const raw = window.location.hash.replace(/^#\/?/, '').trim();
  if (!raw) return { page: 'dashboard' };
  const [first, ...rest] = raw.split('/');
  const page = VALID_PAGES.has(first as PageId) ? (first as PageId) : 'dashboard';
  let unitId: string | undefined;
  if (rest.length > 0) {
    try {
      unitId = decodeURIComponent(rest.join('/'));
    } catch {
      unitId = undefined;
    }
  }
  return { page, unitId };
}

const Shell: React.FC = () => {
  const {
    authReady,
    fbUser,
    profile,
    logout,
    updateProfileDisplayName,
    theme,
    toggleTheme,
    settings,
    toolUnits,
    vendorMap,
    regrindRequests,
    regrindOrders,
    problemActions,
    approvalRequests,
    offlineDrafts,
    toasts,
    notify,
    dismissToast,
  } = useApp();

  const initialRoute = useMemo(() => parseHashRoute(), []);
  const [page, setPage] = useState<PageId>(initialRoute.page);
  const [scanUnitId, setScanUnitId] = useState<string | undefined>(initialRoute.unitId);
  const [unitStatusFilter, setUnitStatusFilter] = useState<'ALL' | ToolStatus | undefined>(undefined);
  const [unitAgingOnly, setUnitAgingOnly] = useState(false);
  const [stockLevelFilter, setStockLevelFilter] = useState<'ALL' | StockLevel | undefined>(undefined);
  const [orderFilter, setOrderFilter] = useState<'ALL' | 'OPEN' | 'COMPLIANCE' | 'SELESAI' | undefined>(undefined);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [logoutConfirm, setLogoutConfirm] = useState(false);
  const [editNameOpen, setEditNameOpen] = useState(false);
  const [draftName, setDraftName] = useState('');
  const [savingName, setSavingName] = useState(false);

  useEscapeKey(mobileMenuOpen, () => setMobileMenuOpen(false));
  useEscapeKey(logoutConfirm, () => setLogoutConfirm(false));
  useEscapeKey(editNameOpen && !savingName, () => setEditNameOpen(false));

  useEffect(() => {
    const onHashChange = () => {
      const next = parseHashRoute();
      setPage(next.page);
      setScanUnitId(next.unitId);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = (
    nextPage: string,
    unitId?: string,
    statusFilter?: 'ALL' | ToolStatus,
    extraFilter?: string
  ) => {
    const target = VALID_PAGES.has(nextPage as PageId) ? (nextPage as PageId) : 'dashboard';
    setPage(target);
    setScanUnitId(unitId);
    setUnitStatusFilter(target === 'units' ? statusFilter ?? 'ALL' : undefined);
    setUnitAgingOnly(target === 'units' && extraFilter === 'AGING');
    setStockLevelFilter(
      target === 'stock'
        ? ((extraFilter as 'ALL' | StockLevel | undefined) ?? 'ALL')
        : undefined
    );
    setOrderFilter(
      target === 'orders'
        ? ((extraFilter as 'ALL' | 'OPEN' | 'COMPLIANCE' | 'SELESAI' | undefined) ?? 'ALL')
        : undefined
    );
    setMobileMenuOpen(false);
    const nextHash = unitId ? `#${target}/${encodeURIComponent(unitId)}` : `#${target}`;
    if (window.location.hash !== nextHash) {
      window.location.hash = nextHash;
    }
  };

  const agingCount = useMemo(() => {
    let n = 0;
    toolUnits.forEach((u) => {
      if (isUnitAgingOverdue(u, vendorMap, settings)) n += 1;
    });
    return n;
  }, [toolUnits, vendorMap, settings]);

  if (!authReady) {
    return (
      <div className="min-h-screen flex items-center justify-center exec-sidebar-bg text-slate-200 text-xs font-mono">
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

  const showAdminNav = canEditMaster(profile.role) || profile.role === 'AUDITOR';
  const showApprovalsNav =
    settings.requireSpvApproval || canApprove(profile.role) || pendingApprovals > 0;
  const showOfflineNav =
    settings.enableOfflineQueue || canOperate(profile.role) || pendingOffline > 0;

  const systemItems: Array<{
    id: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count?: number;
  }> = [{ id: 'master', label: 'Master Data', icon: Database }];

  if (showApprovalsNav) {
    systemItems.push({
      id: 'approvals',
      label: settings.requireSpvApproval ? 'Approval SPV' : 'Approval SPV (Off)',
      icon: ShieldCheck,
      count: pendingApprovals,
    });
  }
  if (showOfflineNav) {
    systemItems.push({
      id: 'offline-queue',
      label: settings.enableOfflineQueue ? 'Antrean Offline' : 'Antrean Offline (Off)',
      icon: WifiOff,
      count: pendingOffline,
    });
  }
  if (showAdminNav) {
    systemItems.push({ id: 'admin', label: 'Administrasi', icon: Settings });
  }

  const navGroups = [
    {
      title: 'Operasional',
      items: [
        { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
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
        { id: 'machines', label: 'Mesin & Vendor', icon: Cpu },
        { id: 'problems', label: 'Problem & Action', icon: AlertTriangle, count: openProblems },
      ],
    },
    {
      title: 'Master & Sistem',
      items: systemItems,
    },
  ];

  const renderSidebarContent = () => (
    <div className="flex flex-col h-full text-slate-200 select-none">
      {/* Brand Lockup */}
      <div className="h-16 px-5 flex items-center justify-between shrink-0">
        <button
          type="button"
          onClick={() => navigate('dashboard')}
          className="flex items-center gap-3 text-left cursor-pointer min-w-0"
        >
          <div className="h-9 w-9 rounded-xl bg-white/10 ring-1 ring-white/15 flex items-center justify-center shrink-0 overflow-hidden">
            <img src={ICON_SRC} alt="BladeTrack" className="h-7 w-7 rounded-md" />
          </div>
          <div className="min-w-0 leading-tight">
            <div className="font-display text-[15px] font-extrabold tracking-tight text-white truncate">
              BLADETRACK
            </div>
            <div className="font-display text-[10px] font-bold tracking-wider text-cyan-400 truncate">
              TOOL DASHBOARD
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen(false)}
          className="md:hidden p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
          aria-label="Tutup menu"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto px-3.5 py-2 space-y-4">
        {navGroups.map((g) => (
          <div key={g.title}>
            <div className="px-3 mb-1.5 text-[10px] font-semibold tracking-wider text-slate-400/80 uppercase">
              {g.title}
            </div>
            <div className="space-y-1">
              {g.items.map((item) => {
                const Icon = item.icon;
                const active = page === item.id || (item.id === 'machines' && page === 'vendors');
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => navigate(item.id)}
                    className={`w-full flex items-center justify-between gap-2.5 rounded-xl px-3.5 py-2.5 text-[13px] font-medium transition-all cursor-pointer ${
                      active
                        ? 'exec-nav-active text-white font-semibold'
                        : 'text-slate-300 hover:text-white hover:bg-white/[0.07]'
                    }`}
                  >
                    <span className="flex items-center gap-3 truncate">
                      <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-white' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {item.count ? (
                      <span
                        className={`font-mono text-[11px] font-semibold tabular-nums ${
                          active ? 'text-white' : 'text-cyan-300'
                        }`}
                      >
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

      {/* Bottom Quick Status & Scan QR Card (confirmed preference) */}
      <div className="px-3.5 pb-3 pt-1 shrink-0 space-y-3">
        <div className="rounded-2xl border border-white/10 bg-white/[0.06] backdrop-blur-sm p-3.5 space-y-2.5">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-semibold text-white">Status Cepat</span>
            {agingCount > 0 ? (
              <button
                type="button"
                onClick={() => navigate('units', undefined, 'ALL', 'AGING')}
                className="font-mono font-semibold tabular-nums text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer"
                title="Lihat daftar unit aging"
              >
                {agingCount} aging →
              </button>
            ) : openProblems > 0 ? (
              <button
                type="button"
                onClick={() => navigate('problems')}
                className="font-mono font-semibold tabular-nums text-amber-300 hover:text-amber-200 underline underline-offset-2 cursor-pointer"
                title="Lihat daftar Problem & Action"
              >
                {openProblems} problem →
              </button>
            ) : (
              <span className="font-mono font-semibold tabular-nums text-emerald-300">Aman</span>
            )}
          </div>
          <p className="text-[11px] leading-snug text-slate-300/90">
            {agingCount > 0
              ? `${agingCount} unit melewati batas aging asah/vendor. Klik angka di atas untuk menindaklanjuti.`
              : `${toolUnits.length} unit termonitor aktif di Plant ${profile.plant || 'RDJ-01'}.`}
          </p>
          <button
            type="button"
            onClick={() => navigate('scan')}
            className="w-full exec-btn-primary rounded-xl py-2 px-3 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <QrCode className="h-3.5 w-3.5" />
            <span>Scan QR Sekarang</span>
          </button>
        </div>

        {/* User Footer + Theme Toggle + Logout */}
        <div className="border-t border-white/10 pt-2.5 space-y-2">
          <div className="px-1.5 flex items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate">{profile.displayName}</div>
              <div className="text-[11px] text-slate-400 truncate">
                {ROLE_LABELS[profile.role]} · {profile.plant || 'RDJ-01'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                setDraftName(profile.displayName || '');
                setEditNameOpen(true);
              }}
              className="rounded-lg p-1.5 text-slate-400 hover:text-cyan-300 hover:bg-white/10 transition-colors cursor-pointer shrink-0"
              title="Ubah nama tampilan"
              aria-label="Ubah nama tampilan"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] py-2 text-[11px] font-medium text-slate-200 hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-amber-300" /> : <Moon className="h-3.5 w-3.5 text-cyan-300" />}
              <span>{theme === 'dark' ? 'Terang' : 'Gelap'}</span>
            </button>
            <button
              type="button"
              onClick={() => setLogoutConfirm(true)}
              className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-white/[0.04] py-2 text-[11px] font-medium text-slate-200 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span>Keluar</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex exec-sidebar-bg text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden md:block w-[248px] shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="no-print fixed inset-0 z-50 md:hidden flex">
          <div className="w-72 max-w-[85vw] exec-sidebar-bg h-full shadow-2xl">
            {renderSidebarContent()}
          </div>
          <div
            className="flex-1 bg-slate-950/60 backdrop-blur-[2px]"
            onClick={() => setMobileMenuOpen(false)}
          />
        </div>
      )}

      {/* Main Content Curved Executive Canvas */}
      <div className="flex-1 min-w-0 flex flex-col bg-[#F3F6FB] dark:bg-[#0B1220] md:rounded-l-[28px] md:my-2 md:mr-2 md:rounded-r-[22px] shadow-2xl overflow-x-clip exec-canvas">
        {/* Compact Top Bar (shown cleanly on subpages & mobile) */}
        <header className="no-print sticky top-0 z-30 h-14 border-b border-slate-200/80 dark:border-[#1E2D45] bg-white/85 dark:bg-[#0B1220]/90 backdrop-blur-md px-4 md:px-7 flex items-center justify-between gap-4 md:rounded-tl-[28px] md:rounded-tr-[22px]">
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 min-w-0">
            <img src={ICON_SRC} alt="" className="md:hidden h-6 w-6 rounded-md shrink-0" />
            <span className="md:hidden font-display text-sm font-extrabold text-slate-900 dark:text-white whitespace-nowrap">
              BladeTrack
            </span>
            <span className="hidden md:inline font-medium text-slate-400 whitespace-nowrap">
              BladeTrack
            </span>
            <span aria-hidden="true" className="text-slate-300 dark:text-slate-600">/</span>
            <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
              {PAGE_LABELS[page]}
            </span>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => navigate('scan')}
              className="md:hidden exec-btn-primary inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <QrCode className="h-3.5 w-3.5" />
              <span>Scan QR</span>
            </button>
          </div>
        </header>

        <main className="flex-1 px-4 md:px-7 py-5 pb-24 md:pb-8 max-w-[1440px] w-full mx-auto">
          {(toolUnits.length >= 2000 || regrindOrders.length >= 1000) && (
            <div className="no-print mb-4 flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <span>
                Sebagian data mendekati batas muat aplikasi (
                {toolUnits.length >= 2000 ? `${toolUnits.length} unit` : ''}
                {toolUnits.length >= 2000 && regrindOrders.length >= 1000 ? ', ' : ''}
                {regrindOrders.length >= 1000 ? `${regrindOrders.length} order asah` : ''}
                ). Hubungi admin untuk menaikkan batas muat atau mengarsipkan data historis.
              </span>
            </div>
          )}
          {page === 'dashboard' && <DashboardPage onNavigate={navigate} />}
          {page === 'scan' && <ScanPage initialUnitId={scanUnitId} onNavigate={navigate} />}
          {page === 'units' && (
            <ToolUnitsPage
              initialStatusFilter={unitStatusFilter}
              initialAgingOnly={unitAgingOnly}
              onNavigate={navigate}
            />
          )}
          {page === 'stock' && <StockStatusPage initialLevelFilter={stockLevelFilter} />}
          {page === 'movements' && <MovementLogPage />}
          {page === 'requests' && <RegrindRequestsPage />}
          {page === 'orders' && <RegrindOrdersPage initialFilter={orderFilter} />}
          {page === 'machines' && <MonitoringPage initialTab="machines" onNavigate={navigate} />}
          {page === 'vendors' && <MonitoringPage initialTab="vendors" onNavigate={navigate} />}
          {page === 'problems' && <ProblemActionPage onNavigate={navigate} />}
          {page === 'master' && <MasterDataPage />}
          {page === 'approvals' && <QueuesPage mode="approvals" onNavigate={navigate} />}
          {page === 'offline-queue' && <QueuesPage mode="offline" onNavigate={navigate} />}
          {page === 'admin' &&
            (showAdminNav ? (
              <AdminPage />
            ) : (
              <div className="exec-card bg-white dark:bg-[#111B2E] p-8 max-w-md mx-auto mt-10 text-center space-y-3">
                <ShieldCheck className="h-8 w-8 text-amber-500 mx-auto" />
                <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Akses Terbatas
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Halaman Administrasi hanya dapat diakses oleh Admin, Warehouse Admin/SPV, atau Auditor.
                </p>
                <button
                  type="button"
                  onClick={() => navigate('dashboard')}
                  className="exec-btn-primary rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer"
                >
                  Kembali ke Overview
                </button>
              </div>
            ))}
        </main>
      </div>

      {/* Mobile Bottom Navigation (5 touch-friendly buttons, height 56px <= 15% viewport) */}
      <nav className="no-print md:hidden fixed bottom-0 inset-x-0 z-40 h-14 border-t border-slate-200 dark:border-[#1E2D45] bg-white/95 dark:bg-[#09122F]/95 backdrop-blur grid grid-cols-5">
        {[
          { id: 'dashboard', label: 'Overview', icon: LayoutDashboard },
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
              className={`flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold cursor-pointer ${
                b.accent
                  ? 'text-blue-600 dark:text-cyan-400'
                  : active
                  ? 'text-blue-600 dark:text-cyan-400'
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
          className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-slate-500 dark:text-slate-400 cursor-pointer"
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
            className={`pointer-events-auto flex items-start justify-between gap-2 rounded-xl border px-4 py-3 text-xs shadow-xl backdrop-blur ${
              t.type === 'success'
                ? 'border-emerald-500/40 bg-emerald-950/95 text-emerald-50'
                : t.type === 'error'
                ? 'border-rose-500/40 bg-rose-950/95 text-rose-50'
                : t.type === 'warning'
                ? 'border-amber-500/40 bg-amber-950/95 text-amber-50'
                : 'border-blue-500/40 bg-[#091432]/95 text-slate-50'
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
              aria-label="Tutup notifikasi"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>

      <OfflineIndicator pendingCount={pendingOffline} />

      {logoutConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => setLogoutConfirm(false)}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm exec-card bg-white dark:bg-[#111B2E] p-6 space-y-4 text-xs"
          >
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              Keluar dari BladeTrack?
            </h3>
            <p className="text-slate-600 dark:text-slate-300">
              Anda masuk sebagai <strong>{profile.displayName}</strong> ({ROLE_LABELS[profile.role]}).
              {pendingOffline > 0
                ? ` Masih ada ${pendingOffline} draft offline yang belum disinkronkan di perangkat ini.`
                : ''}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLogoutConfirm(false)}
                className="rounded-xl border border-slate-300 dark:border-[#1E2D45] px-4 py-2 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#16233A] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={() => {
                  setLogoutConfirm(false);
                  void logout();
                }}
                className="rounded-xl bg-rose-600 hover:bg-rose-700 text-white px-4 py-2 font-semibold cursor-pointer"
              >
                Ya, Keluar
              </button>
            </div>
          </div>
        </div>
      )}
      {editNameOpen && (
        <div
          role="dialog"
          aria-modal="true"
          onClick={() => !savingName && setEditNameOpen(false)}
          className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <form
            onClick={(e) => e.stopPropagation()}
            onSubmit={async (e) => {
              e.preventDefault();
              const clean = draftName.trim();
              if (!clean) return;
              setSavingName(true);
              try {
                await updateProfileDisplayName(clean);
                notify('Nama tampilan berhasil diperbarui.', 'success');
                setEditNameOpen(false);
              } catch (err) {
                notify(
                  err instanceof Error ? err.message : 'Gagal mengubah nama tampilan.',
                  'error'
                );
              } finally {
                setSavingName(false);
              }
            }}
            className="w-full max-w-sm exec-card bg-white dark:bg-[#111B2E] p-6 space-y-4 text-xs"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Ubah Nama Tampilan
              </h3>
              <button
                type="button"
                disabled={savingName}
                onClick={() => setEditNameOpen(false)}
                className="text-slate-400 hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Nama PIC yang tercatat di transaksi & log (maks. 120)
              </label>
              <input
                type="text"
                required
                maxLength={120}
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Nama lengkap Anda"
                className="w-full rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={savingName}
                onClick={() => setEditNameOpen(false)}
                className="rounded-xl border border-slate-300 dark:border-[#1E2D45] px-4 py-2 font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#16233A] cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingName || !draftName.trim()}
                className="rounded-xl exec-btn-primary px-4 py-2 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {savingName ? 'Menyimpan...' : 'Simpan'}
              </button>
            </div>
          </form>
        </div>
      )}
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
