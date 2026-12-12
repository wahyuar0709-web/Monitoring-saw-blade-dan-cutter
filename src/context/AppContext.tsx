import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  auth,
  clearSheetsAccessToken,
  db,
  getSheetsAccessToken,
  getSheetsAccountEmail,
  googleProvider,
  googleSheetsProvider,
  setSheetsAccessToken,
  testFirestoreConnection,
} from '../lib/firebase';
import { formatUserError } from '../lib/errors';
import {
  clearOfflineDraftsForUser,
  listOfflineDrafts,
  type OfflineMovementDraft,
} from '../lib/offlineQueue';
import {
  fetchAllMachines,
  fetchAllToolMachines,
  fetchAllToolTypes,
  fetchAllToolUnitsPaged,
  fetchAllVendors,
  fetchApprovalRequests,
  fetchProblemActions,
  fetchRegrindOrders,
  fetchRegrindRequests,
  fetchSystemSettings,
  updateOwnDisplayName,
} from '../services/firestoreService';
import {
  DEFAULT_SETTINGS,
  type ApprovalRequest,
  type Machine,
  type ProblemAction,
  type RegrindOrder,
  type RegrindRequest,
  type SystemSettings,
  type ToolMachine,
  type ToolType,
  type ToolUnit,
  type UserProfile,
  type Vendor,
} from '../types/domain';

export interface ToastItem {
  id: string;
  type: 'success' | 'error' | 'info' | 'warning';
  message: string;
}

interface AppContextValue {
  authReady: boolean;
  fbUser: User | null;
  profile: UserProfile | null;
  authError: string | null;
  clearAuthError: () => void;
  loginWithGoogle: () => Promise<void>;
  logout: () => Promise<void>;
  sheetsConnected: boolean;
  sheetsAccountEmail: string | null;
  connectGoogleSheets: () => Promise<string | null>;
  disconnectGoogleSheets: () => void;
  refreshUserProfile: () => Promise<boolean>;
  updateProfileDisplayName: (newName: string) => Promise<void>;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  // Data cache
  loadingData: boolean;
  lastSyncedAt: string | null;
  settings: SystemSettings;
  toolTypes: ToolType[];
  toolTypeMap: Record<string, ToolType>;
  toolUnits: ToolUnit[];
  machines: Machine[];
  machineMap: Record<string, Machine>;
  toolMachines: ToolMachine[];
  vendors: Vendor[];
  vendorMap: Record<string, Vendor>;
  regrindRequests: RegrindRequest[];
  regrindOrders: RegrindOrder[];
  problemActions: ProblemAction[];
  approvalRequests: ApprovalRequest[];
  offlineDrafts: OfflineMovementDraft[];
  refreshAll: () => Promise<void>;
  refreshUnits: () => Promise<void>;
  refreshOrders: () => Promise<void>;
  refreshTickets: () => Promise<void>;
  refreshApprovals: () => Promise<void>;
  refreshProblems: () => Promise<void>;
  refreshMaster: () => Promise<void>;
  refreshSettings: () => Promise<void>;
  refreshOfflineDrafts: () => Promise<void>;
  // Toast
  toasts: ToastItem[];
  notify: (message: string, type?: ToastItem['type']) => void;
  dismissToast: (id: string) => void;
  // Connection warning
  firestoreOffline: boolean;
}

const AppContext = createContext<AppContextValue | null>(null);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [authReady, setAuthReady] = useState(false);
  const [fbUser, setFbUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [firestoreOffline, setFirestoreOffline] = useState(false);
  const [sheetsConnected, setSheetsConnected] = useState(() => Boolean(getSheetsAccessToken()));
  const [sheetsAccountEmail, setSheetsAccountEmail] = useState<string | null>(() =>
    getSheetsAccountEmail()
  );

  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    const saved = localStorage.getItem('bladetrack_theme');
    return saved === 'dark' ? 'dark' : 'light';
  });

  const [loadingData, setLoadingData] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [settings, setSettings] = useState<SystemSettings>({ ...DEFAULT_SETTINGS });
  const [toolTypes, setToolTypes] = useState<ToolType[]>([]);
  const [toolUnits, setToolUnits] = useState<ToolUnit[]>([]);
  const [machines, setMachines] = useState<Machine[]>([]);
  const [toolMachines, setToolMachines] = useState<ToolMachine[]>([]);
  const [vendors, setVendors] = useState<Vendor[]>([]);
  const [regrindRequests, setRegrindRequests] = useState<RegrindRequest[]>([]);
  const [regrindOrders, setRegrindOrders] = useState<RegrindOrder[]>([]);
  const [problemActions, setProblemActions] = useState<ProblemAction[]>([]);
  const [approvalRequests, setApprovalRequests] = useState<ApprovalRequest[]>([]);
  const [offlineDrafts, setOfflineDrafts] = useState<OfflineMovementDraft[]>([]);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    localStorage.setItem('bladetrack_theme', theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback(
    (message: string, type: ToastItem['type'] = 'info') => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
      window.setTimeout(() => dismissToast(id), 4500);
    },
    [dismissToast]
  );

  // Startup connection check
  useEffect(() => {
    testFirestoreConnection().then((res) => {
      if (res.offline) setFirestoreOffline(true);
    });
  }, []);

  const refreshOfflineDrafts = useCallback(async () => {
    const uid = auth.currentUser?.uid;
    if (!uid) {
      setOfflineDrafts([]);
      return;
    }
    try {
      const items = await listOfflineDrafts(uid);
      setOfflineDrafts(items);
    } catch {
      setOfflineDrafts([]);
    }
  }, []);

  const stampSync = () =>
    setLastSyncedAt(new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }));

  const refreshUnits = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const tu = await fetchAllToolUnitsPaged(500, 10);
      setToolUnits(tu);
      stampSync();
    } catch (err) {
      notify(`Gagal memuat unit: ${formatUserError(err)}`, 'error');
    }
  }, [notify]);

  const refreshOrders = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const ro = await fetchRegrindOrders(1000);
      setRegrindOrders(ro);
      stampSync();
    } catch (err) {
      notify(`Gagal memuat order asah: ${formatUserError(err)}`, 'error');
    }
  }, [notify]);

  const refreshTickets = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const rr = await fetchRegrindRequests(300);
      setRegrindRequests(rr);
      stampSync();
    } catch (err) {
      notify(`Gagal memuat tiket tumpul: ${formatUserError(err)}`, 'error');
    }
  }, [notify]);

  const refreshApprovals = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const ap = await fetchApprovalRequests(200);
      setApprovalRequests(ap);
      stampSync();
    } catch (err) {
      notify(`Gagal memuat antrean approval: ${formatUserError(err)}`, 'error');
    }
  }, [notify]);

  const refreshProblems = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const pa = await fetchProblemActions(300);
      setProblemActions(pa);
      stampSync();
    } catch (err) {
      notify(`Gagal memuat problem & action: ${formatUserError(err)}`, 'error');
    }
  }, [notify]);

  const refreshMaster = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const [tt, mc, tm, vn] = await Promise.all([
        fetchAllToolTypes(),
        fetchAllMachines(),
        fetchAllToolMachines(),
        fetchAllVendors(),
      ]);
      setToolTypes(tt);
      setMachines(mc);
      setToolMachines(tm);
      setVendors(vn);
      stampSync();
    } catch (err) {
      notify(`Gagal memuat master data: ${formatUserError(err)}`, 'error');
    }
  }, [notify]);

  const refreshSettings = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const st = await fetchSystemSettings();
      setSettings(st);
      stampSync();
    } catch (err) {
      notify(`Gagal memuat pengaturan: ${formatUserError(err)}`, 'error');
    }
  }, [notify]);

  const refreshAll = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoadingData(true);
    try {
      const [st, tt, tu, mc, tm, vn, rr, ro, pa, ap] = await Promise.all([
        fetchSystemSettings(),
        fetchAllToolTypes(),
        fetchAllToolUnitsPaged(500, 10),
        fetchAllMachines(),
        fetchAllToolMachines(),
        fetchAllVendors(),
        fetchRegrindRequests(300),
        fetchRegrindOrders(1000),
        fetchProblemActions(300),
        fetchApprovalRequests(200),
      ]);
      setSettings(st);
      setToolTypes(tt);
      setToolUnits(tu);
      setMachines(mc);
      setToolMachines(tm);
      setVendors(vn);
      setRegrindRequests(rr);
      setRegrindOrders(ro);
      setProblemActions(pa);
      setApprovalRequests(ap);
      stampSync();
      await refreshOfflineDrafts();
    } catch (err) {
      notify(`Gagal memuat data: ${formatUserError(err)}`, 'error');
    } finally {
      setLoadingData(false);
    }
  }, [notify, refreshOfflineDrafts]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFbUser(user);
      if (!user) {
        clearSheetsAccessToken();
        setSheetsConnected(false);
        setSheetsAccountEmail(null);
        setProfile(null);
        setToolTypes([]);
        setToolUnits([]);
        setMachines([]);
        setToolMachines([]);
        setVendors([]);
        setRegrindRequests([]);
        setRegrindOrders([]);
        setProblemActions([]);
        setApprovalRequests([]);
        setOfflineDrafts([]);
        setAuthReady(true);
        return;
      }

      try {
        const userRef = doc(db, 'users', user.uid);
        const snap = await getDoc(userRef);

        if (!snap.exists()) {
          const newProfile: UserProfile = {
            uid: user.uid,
            email: user.email || '',
            displayName: (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120),
            role: 'PENDING',
            plant: 'RDJ-01',
            active: false,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          };
          await setDoc(userRef, newProfile);
          setProfile(newProfile);
        } else {
          setProfile(snap.data() as UserProfile);
        }
      } catch (err) {
        console.error('Failed loading user profile:', err);
        setProfile({
          uid: user.uid,
          email: user.email || '',
          displayName: user.displayName || user.email || 'User',
          role: 'PENDING',
          plant: 'RDJ-01',
          active: false,
        });
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (authReady && fbUser && profile?.active && profile.role !== 'PENDING') {
      refreshAll();
    }
  }, [authReady, fbUser, profile?.active, profile?.role, refreshAll]);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  const loginWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : 'Login gagal.';
      if (code === 'auth/popup-closed-by-user' || rawMsg.includes('popup-closed-by-user')) {
        return;
      }
      let friendly = `Gagal masuk: ${rawMsg}`;
      if (code === 'auth/popup-blocked' || rawMsg.includes('popup-blocked')) {
        friendly = 'Popup login Google diblokir oleh browser. Izinkan popup untuk situs ini lalu coba lagi.';
      } else if (code === 'auth/unauthorized-domain' || rawMsg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '(unknown)';
        friendly = `Domain "${host}" belum terdaftar di Firebase Authentication (Authorized Domains) untuk proyek ${firebaseConfig.projectId}. Jika baru saja ditambahkan, muat ulang penuh (Ctrl+Shift+R) atau periksa tab Auth proyek tersebut.`;
      } else if (code === 'auth/network-request-failed') {
        friendly = 'Koneksi jaringan bermasalah saat menghubungi Google Sign-In. Coba lagi.';
      }
      setAuthError(friendly);
      notify(friendly, 'error');
    }
  }, [notify]);

  const disconnectGoogleSheets = useCallback(() => {
    clearSheetsAccessToken();
    setSheetsConnected(false);
    setSheetsAccountEmail(null);
  }, []);

  const connectGoogleSheets = useCallback(async (): Promise<string | null> => {
    try {
      if (auth.currentUser?.email) {
        googleSheetsProvider.setCustomParameters({
          prompt: 'consent select_account',
          login_hint: auth.currentUser.email,
        });
      }
      const result = auth.currentUser
        ? await reauthenticateWithPopup(auth.currentUser, googleSheetsProvider)
        : await signInWithPopup(auth, googleSheetsProvider);
      const credential = GoogleAuthProvider.credentialFromResult(result);
      const token = credential?.accessToken || null;
      if (!token) {
        throw new Error('Token akses Google Sheets tidak diterima. Coba ulangi persetujuan akses.');
      }
      const email = result.user.email || auth.currentUser?.email || null;
      setSheetsAccessToken(token, email);
      setSheetsConnected(true);
      setSheetsAccountEmail(email);
      return token;
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : 'Gagal menghubungkan Google Sheets.';
      if (code === 'auth/popup-closed-by-user' || rawMsg.includes('popup-closed-by-user')) {
        return null;
      }
      if (code === 'auth/user-mismatch') {
        throw new Error(
          'Pilih akun Google yang sama dengan akun BladeTrack Anda saat ini agar sesi Admin tetap aman.'
        );
      }
      if (code === 'auth/popup-blocked') {
        throw new Error('Popup diblokir browser. Izinkan popup untuk situs ini lalu coba lagi.');
      }
      if (code === 'auth/unauthorized-domain' || rawMsg.includes('unauthorized-domain')) {
        const host = typeof window !== 'undefined' ? window.location.hostname : '(unknown)';
        throw new Error(
          `Domain "${host}" belum terdaftar di Authorized Domains proyek ${firebaseConfig.projectId}. Muat ulang penuh (Ctrl+Shift+R) jika baru ditambahkan.`
        );
      }
      throw new Error(rawMsg);
    }
  }, []);

  const logout = useCallback(async () => {
    disconnectGoogleSheets();
    const uid = auth.currentUser?.uid;
    if (uid) {
      // Clear user-specific local draft queue on shared device logout if empty or accepted
      try {
        const drafts = await listOfflineDrafts(uid);
        if (drafts.every((d) => d.status === 'ACCEPTED')) {
          await clearOfflineDraftsForUser(uid);
        }
      } catch {
        // ignore
      }
    }
    await signOut(auth);
  }, [disconnectGoogleSheets]);

  const toolTypeMap = useMemo(() => {
    const m: Record<string, ToolType> = {};
    toolTypes.forEach((t) => {
      m[t.toolCode] = t;
    });
    return m;
  }, [toolTypes]);

  const machineMap = useMemo(() => {
    const m: Record<string, Machine> = {};
    machines.forEach((mc) => {
      m[mc.machineId] = mc;
    });
    return m;
  }, [machines]);

  const vendorMap = useMemo(() => {
    const m: Record<string, Vendor> = {};
    vendors.forEach((v) => {
      m[v.vendorId] = v;
    });
    return m;
  }, [vendors]);

  const refreshUserProfile = useCallback(async (): Promise<boolean> => {
    const user = auth.currentUser;
    if (!user) return false;
    try {
      const snap = await getDoc(doc(db, 'users', user.uid));
      if (!snap.exists()) return false;
      const data = snap.data() as UserProfile;
      setProfile(data);
      const isNowActive = Boolean(data.active && data.role && data.role !== 'PENDING');
      if (isNowActive) {
        notify(`Akun aktif sebagai ${data.role}. Memuat data...`, 'success');
      } else {
        notify('Status akun masih PENDING atau belum aktif.', 'info');
      }
      return isNowActive;
    } catch (err) {
      notify(`Gagal memeriksa status akun: ${formatUserError(err)}`, 'error');
      return false;
    }
  }, [notify]);

  const updateProfileDisplayName = useCallback(async (newName: string) => {
    const saved = await updateOwnDisplayName(newName);
    setProfile((prev) => (prev ? { ...prev, displayName: saved } : prev));
  }, []);

  const value: AppContextValue = {
    authReady,
    fbUser,
    profile,
    authError,
    clearAuthError,
    loginWithGoogle,
    logout,
    sheetsConnected,
    sheetsAccountEmail,
    connectGoogleSheets,
    disconnectGoogleSheets,
    refreshUserProfile,
    updateProfileDisplayName,
    theme,
    toggleTheme,
    loadingData,
    lastSyncedAt,
    settings,
    toolTypes,
    toolTypeMap,
    toolUnits,
    machines,
    machineMap,
    toolMachines,
    vendors,
    vendorMap,
    regrindRequests,
    regrindOrders,
    problemActions,
    approvalRequests,
    offlineDrafts,
    refreshAll,
    refreshUnits,
    refreshOrders,
    refreshTickets,
    refreshApprovals,
    refreshProblems,
    refreshMaster,
    refreshSettings,
    refreshOfflineDrafts,
    toasts,
    notify,
    dismissToast,
    firestoreOffline,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
