import React, { useEffect, useMemo, useRef, useState } from 'react';
import { BrowserQRCodeReader, type IScannerControls } from '@zxing/browser';
import {
  AlertCircle,
  ArrowRight,
  ArrowRightLeft,
  Camera,
  CameraOff,
  CheckCircle2,
  ClipboardCheck,
  QrCode,
  Search,
  ShieldCheck,
  WifiOff,
} from 'lucide-react';
import { Modal } from '../components/Modal';
import {
  StockOpnamePanel,
  type OpnameScanEntry,
  type OpnameScope,
} from '../components/StockOpnamePanel';
import { ToolSpecInline } from '../components/ToolSpecDetails';
import { useApp } from '../context/AppContext';
import { useOnlineStatus } from '../hooks/usePWA';
import { formatUserError } from '../lib/errors';
import { saveOfflineDraft } from '../lib/offlineQueue';
import { getToolDetailFields, matchesToolSearch } from '../lib/toolDetails';
import {
  executeMovementTransaction,
  fetchUnitById,
  resolveIdentifierCorrection,
} from '../services/firestoreService';
import {
  ACTIVITY_RULES,
  canApprove,
  canOperate,
  getValidActivitiesForStatus,
  makeId,
  STATUS_META,
  todayISO,
  type OfficialActivity,
  type ToolUnit,
} from '../types/domain';

interface Props {
  initialUnitId?: string;
  onNavigate: (page: string, unitId?: string) => void;
}

export const ScanPage: React.FC<Props> = ({ initialUnitId, onNavigate }) => {
  const {
    fbUser,
    profile,
    settings,
    toolUnits,
    toolTypeMap,
    machines,
    machineMap,
    toolMachines,
    vendors,
    regrindOrders,
    refreshAll,
    refreshApprovals,
    refreshOfflineDrafts,
    notify,
  } = useApp();
  const isOnline = useOnlineStatus();

  // Camera state
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string>('');

  // Mode toggle: Transaksi Alat vs Stock Opname Rak
  const [scanMode, setScanMode] = useState<'TRANSACTION' | 'OPNAME'>('TRANSACTION');
  const scanModeRef = useRef<'TRANSACTION' | 'OPNAME'>('TRANSACTION');
  scanModeRef.current = scanMode;
  const [opnameScope, setOpnameScope] = useState<OpnameScope>('BOTH');
  const [opnameRack, setOpnameRack] = useState<string>('ALL');
  const [opnameEntries, setOpnameEntries] = useState<OpnameScanEntry[]>([]);
  const lastOpnameScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });

  // Manual search / active unit
  const [searchInput, setSearchInput] = useState(initialUnitId || '');
  const [unit, setUnit] = useState<ToolUnit | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [redirectNotice, setRedirectNotice] = useState<{
    oldId: string;
    canonicalId: string;
    reason?: string;
  } | null>(null);

  // Transaction form
  const [activity, setActivity] = useState<OfficialActivity | ''>('');
  const [eventDate, setEventDate] = useState(todayISO());
  const [machineId, setMachineId] = useState('');
  const [vendorId, setVendorId] = useState('');
  const [orderId, setOrderId] = useState('');
  const [counter, setCounter] = useState('');
  const [remark, setRemark] = useState('');
  const [receiptOutcome, setReceiptOutcome] = useState<'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP'>('SIAP PAKAI');
  const [isMissingScrap, setIsMissingScrap] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [intentTxId, setIntentTxId] = useState<string>(() => makeId('TRX'));
  const [lastResult, setLastResult] = useState<{
    mode: 'COMMITTED' | 'PENDING_APPROVAL' | 'OFFLINE_QUEUED';
    id: string;
    unitId: string;
    activity: string;
    toStatus: string;
    cycleId?: string;
  } | null>(null);

  const hasOperatePerm = canOperate(profile?.role);
  const userIsSpv = canApprove(profile?.role);

  const stopCamera = () => {
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore
    }
    controlsRef.current = null;
    setCameraActive(false);
  };

  useEffect(() => {
    return () => stopCamera();
  }, []);

  const loadUnit = async (rawCode: string) => {
    const cleaned = rawCode.trim().toUpperCase();
    if (!cleaned) return;
    setLookupError(null);
    setRedirectNotice(null);
    setLastResult(null);
    setFormError(null);
    setActivity('');
    setConfirmOpen(false);
    setSearching(true);
    try {
      // Try local cache first (also works offline and supports Ident_Nr lookup)
      const localMatch = toolUnits.find(
        (u) =>
          u.unitId.toUpperCase() === cleaned ||
          (u.identNr && u.identNr.toUpperCase() === cleaned)
      );
      if (!isOnline) {
        if (localMatch) {
          setUnit(localMatch);
          setSearchInput(localMatch.unitId);
          setIntentTxId(makeId('TRX'));
        } else {
          setUnit(null);
          setLookupError(`Unit "${cleaned}" tidak ditemukan di cache lokal.`);
        }
        return;
      }

      const applyLoadedUnit = (loaded: ToolUnit) => {
        setUnit(loaded);
        setSearchInput(loaded.unitId);
        const tt = toolTypeMap[loaded.toolCode];
        setVendorId(tt?.defaultVendorId || vendors.find((v) => v.active)?.vendorId || '');
        setOrderId(loaded.currentOrderId || '');
        setMachineId('');
        setRemark('');
        setCounter('');
        setReceiptOutcome('SIAP PAKAI');
        setIsMissingScrap(false);
        setIntentTxId(makeId('TRX'));
      };

      const fresh = await fetchUnitById(localMatch ? localMatch.unitId : cleaned);
      if (fresh) {
        applyLoadedUnit(fresh);
      } else if (!localMatch) {
        const corr = await resolveIdentifierCorrection(cleaned);
        if (corr?.canonicalId) {
          const redirected = await fetchUnitById(corr.canonicalId);
          if (redirected) {
            applyLoadedUnit(redirected);
            setRedirectNotice({
              oldId: cleaned,
              canonicalId: redirected.unitId,
              reason: corr.reason || undefined,
            });
            notify(
              `ID lama ${cleaned} dialihkan ke ${redirected.unitId}${corr.reason ? ` (${corr.reason})` : ''}.`,
              'info'
            );
            return;
          }
          setUnit(null);
          setLookupError(
            `ID lama "${cleaned}" tercatat dialihkan ke "${corr.canonicalId}", tetapi unit tujuan tidak ditemukan.`
          );
          return;
        }
        setUnit(null);
        setLookupError(`Unit_ID "${cleaned}" tidak terdaftar di database.`);
      } else {
        setUnit(null);
        setLookupError(`Unit_ID "${cleaned}" tidak terdaftar di database.`);
      }
    } catch (err) {
      setLookupError(formatUserError(err, 'Gagal membaca unit.'));
    } finally {
      setSearching(false);
    }
  };

  useEffect(() => {
    if (initialUnitId) {
      loadUnit(initialUnitId);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialUnitId]);

  const handleOpnameScan = async (rawCode: string) => {
    const cleaned = rawCode.trim().toUpperCase();
    if (!cleaned) return;
    const now = Date.now();
    if (
      lastOpnameScanRef.current.code === cleaned &&
      now - lastOpnameScanRef.current.at < 1600
    ) {
      return;
    }
    lastOpnameScanRef.current = { code: cleaned, at: now };

    let matched = toolUnits.find(
      (u) =>
        u.unitId.toUpperCase() === cleaned ||
        (u.identNr && u.identNr.toUpperCase() === cleaned)
    );
    let redirectedFrom: string | undefined;
    if (!matched && isOnline) {
      const corr = await resolveIdentifierCorrection(cleaned);
      if (corr?.canonicalId) {
        matched = toolUnits.find(
          (u) => u.unitId.toUpperCase() === corr.canonicalId.toUpperCase()
        );
        if (matched) redirectedFrom = cleaned;
      }
    }

    const resolvedUnitId = matched ? matched.unitId : cleaned;
    const already = opnameEntries.some(
      (e) => e.resolvedUnitId.toUpperCase() === resolvedUnitId.toUpperCase()
    );
    if (already) {
      notify(`${resolvedUnitId} sudah discan pada sesi ini.`, 'info');
      setSearchInput('');
      return;
    }

    const timeStr = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });

    const entry: OpnameScanEntry = {
      rawCode: cleaned,
      resolvedUnitId,
      redirectedFrom,
      scannedAt: timeStr,
      unit: matched,
      kind: matched ? 'MATCH' : 'UNKNOWN',
    };
    setOpnameEntries((prev) => [entry, ...prev]);
    setSearchInput('');
    if (!matched) {
      notify(`Anomali: ${cleaned} tidak terdaftar di database.`, 'warning');
    } else {
      const statusOk =
        opnameScope === 'BOTH'
          ? matched.currentStatus === 'SIAP PAKAI' || matched.currentStatus === 'MENUNGGU ASAH'
          : matched.currentStatus === opnameScope;
      const unitRack = (
        matched.storageArea ||
        toolTypeMap[matched.toolCode]?.defaultRack ||
        ''
      ).trim();
      const rackOk = opnameRack === 'ALL' || unitRack === opnameRack;
      if (statusOk && rackOk) {
        notify(
          `Cocok: ${matched.unitId}${redirectedFrom ? ` (dari ${redirectedFrom})` : ''}`,
          'success'
        );
      } else {
        notify(
          `Anomali: ${matched.unitId} berstatus ${matched.currentStatus}${unitRack ? ` · Rak ${unitRack}` : ''}.`,
          'warning'
        );
      }
    }
  };

  const opnameHandlerRef = useRef(handleOpnameScan);
  opnameHandlerRef.current = handleOpnameScan;

  const startCamera = async (deviceId?: string) => {
    setCameraError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError('Kamera tidak tersedia di browser ini. Gunakan input manual di samping.');
      return;
    }
    stopCamera();
    try {
      const reader = new BrowserQRCodeReader();
      const videoDevices = await BrowserQRCodeReader.listVideoInputDevices();
      setDevices(videoDevices);
      const chosen =
        deviceId ||
        selectedDeviceId ||
        videoDevices.find((d) => /back|rear|environment/i.test(d.label))?.deviceId ||
        videoDevices[0]?.deviceId;
      if (chosen) setSelectedDeviceId(chosen);

      setCameraActive(true);
      await new Promise((r) => setTimeout(r, 80));
      if (!videoRef.current) return;

      const controls = await reader.decodeFromVideoDevice(
        chosen || undefined,
        videoRef.current,
        (result) => {
          if (result) {
            const text = result.getText().trim();
            // Extract Unit_ID safely (supports plain ID or URL ending with ?unit=...)
            let extracted = text;
            try {
              if (text.startsWith('http')) {
                const url = new URL(text);
                extracted = url.searchParams.get('unit') || url.pathname.split('/').pop() || text;
              }
            } catch {
              extracted = text;
            }
            if (scanModeRef.current === 'OPNAME') {
              void opnameHandlerRef.current(extracted);
            } else {
              stopCamera();
              setSearchInput(extracted);
              void loadUnit(extracted);
            }
          }
        }
      );
      controlsRef.current = controls;
    } catch (err) {
      setCameraActive(false);
      const msg = err instanceof Error ? err.message : String(err);
      if (/denied|permission/i.test(msg)) {
        setCameraError('Izin kamera ditolak. Aktifkan izin kamera browser atau gunakan input manual.');
      } else {
        setCameraError(`Kamera gagal dibuka: ${msg}`);
      }
    }
  };

  const suggestions = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    if (!q || (unit && unit.unitId.toLowerCase() === q)) return [];
    return toolUnits
      .filter((u) => matchesToolSearch(searchInput, toolTypeMap[u.toolCode], u))
      .slice(0, 8);
  }, [searchInput, toolUnits, toolTypeMap, unit]);

  const validActivities = useMemo(
    () => (unit ? getValidActivitiesForStatus(unit.currentStatus) : []),
    [unit]
  );

  const compatibleMachineIds = useMemo(() => {
    if (!unit) return new Set<string>();
    return new Set(
      toolMachines.filter((tm) => tm.toolCode === unit.toolCode).map((tm) => tm.machineId)
    );
  }, [unit, toolMachines]);

  const activeVendors = useMemo(() => vendors.filter((v) => v.active), [vendors]);
  const openOrders = useMemo(() => {
    const base = regrindOrders.filter((o) => o.status !== 'SELESAI');
    if (activity === 'KIRIM KE VENDOR ASAH' && vendorId) {
      return base.filter((o) => o.vendorId === vendorId);
    }
    if (activity === 'SELESAI DIASAH' && unit) {
      return base.slice().sort((a, b) => {
        const aMatch =
          a.orderId === unit.currentOrderId || (a.unitIdsSent || []).includes(unit.unitId) ? 0 : 1;
        const bMatch =
          b.orderId === unit.currentOrderId || (b.unitIdsSent || []).includes(unit.unitId) ? 0 : 1;
        return aMatch - bMatch;
      });
    }
    return base;
  }, [regrindOrders, activity, vendorId, unit]);

  const activeRule = activity ? ACTIVITY_RULES[activity] : null;
  const spec = unit ? toolTypeMap[unit.toolCode] : undefined;
  const willNeedApproval = Boolean(
    activeRule &&
      settings.requireSpvApproval &&
      (activeRule.spvApprovalEligible ||
        (activity === 'SELESAI DIASAH' && receiptOutcome === 'SCRAP')) &&
      !userIsSpv
  );

  const validateBeforeConfirm = (): string | null => {
    if (!unit) return 'Pilih atau scan Unit_ID terlebih dahulu.';
    if (!activity || !activeRule) return 'Pilih aktivitas resmi terlebih dahulu.';
    if (activeRule.needMachine && !machineId) return 'Pilih mesin tujuan pemasangan.';
    if (activeRule.needVendor && !vendorId) return 'Pilih vendor pengasahan.';
    if (activeRule.needOrder && !orderId) return 'Pilih Order_ID pengasahan (buat dulu di menu Kontrol Asah bila belum ada).';
    if (activity === 'SCRAP / RUSAK' && !remark.trim()) {
      return 'Alasan scrap / nomor berita acara wajib diisi.';
    }
    if (activity === 'KARAT' && !remark.trim()) {
      return 'Deskripsi temuan karat wajib diisi.';
    }
    return null;
  };

  const handleOpenConfirm = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateBeforeConfirm();
    if (err) {
      setFormError(err);
      notify(err, 'warning');
      return;
    }
    setFormError(null);
    setConfirmOpen(true);
  };

  const handleCommit = async () => {
    if (!unit || !activity || !fbUser || submitting) return;
    setSubmitting(true);
    const picName = profile?.displayName || fbUser.email || 'Operator';
    const finalRemark =
      activity === 'SCRAP / RUSAK' && isMissingScrap
        ? `HILANG / TIDAK KEMBALI: ${remark.trim()}`
        : remark.trim();

    try {
      // Offline queue path (only if offline & feature flag enabled)
      if (!isOnline) {
        if (!settings.enableOfflineQueue) {
          notify('Koneksi terputus. Fitur antrean offline saat ini nonaktif di Pengaturan Sistem.', 'error');
          setConfirmOpen(false);
          return;
        }
        const draftId = makeId('TRX');
        await saveOfflineDraft({
          id: draftId,
          unitId: unit.unitId,
          toolCode: unit.toolCode,
          specificationSnapshot: spec?.specification || '',
          snapshotCaptured: true,
          activity,
          eventDate,
          machineId: machineId || undefined,
          vendorId: vendorId || undefined,
          orderId: orderId || undefined,
          counter: counter || undefined,
          remark: finalRemark,
          receiptOutcome: activity === 'SELESAI DIASAH' ? receiptOutcome : undefined,
          createIssueCategory: activity === 'SCRAP / RUSAK' && isMissingScrap ? 'HILANG' : undefined,
          createdByUid: fbUser.uid,
          createdByName: picName,
          createdAtIso: new Date().toISOString(),
          status: 'PENDING_SYNC',
        });
        await refreshOfflineDrafts();
        setLastResult({
          mode: 'OFFLINE_QUEUED',
          id: draftId,
          unitId: unit.unitId,
          activity,
          toStatus: 'PENDING_SYNC (status resmi belum berubah)',
        });
        setConfirmOpen(false);
        notify(`Disimpan ke antrean offline (${draftId}).`, 'warning');
        return;
      }

      const res = await executeMovementTransaction({
        transactionId: intentTxId,
        idempotentOnActorMatch: true,
        unitId: unit.unitId,
        activity,
        eventDate,
        machineId: machineId || undefined,
        machineName: machineId ? machineMap[machineId]?.machineName : undefined,
        vendorId: vendorId || undefined,
        orderId: orderId || undefined,
        counter: counter || undefined,
        remark: finalRemark,
        pic: picName,
        specificationSnapshot: spec?.specification || '',
        receiptOutcome: activity === 'SELESAI DIASAH' ? receiptOutcome : undefined,
        createIssueCategory: activity === 'SCRAP / RUSAK' && isMissingScrap ? 'HILANG' : undefined,
        requireSpvApproval: settings.requireSpvApproval,
        isSpv: userIsSpv,
      });

      const normalizedMode = res.mode === 'ALREADY_COMMITTED' ? 'COMMITTED' : res.mode;
      setLastResult({
        mode: normalizedMode,
        id: res.id,
        unitId: unit.unitId,
        activity,
        toStatus: res.toStatus,
        cycleId: res.cycleId,
      });
      setConfirmOpen(false);
      setActivity('');
      setRemark('');
      setCounter('');
      setIntentTxId(makeId('TRX'));
      notify(
        res.mode === 'PENDING_APPROVAL'
          ? `Pengajuan approval SPV dibuat (${res.id}).`
          : `Transaksi berhasil (${res.id}) → ${res.toStatus}`,
        'success'
      );
      if (res.mode === 'PENDING_APPROVAL') {
        await refreshApprovals();
      } else {
        await refreshAll();
      }
      const updated = await fetchUnitById(unit.unitId);
      if (updated) setUnit(updated);
    } catch (err) {
      notify(formatUserError(err, 'Transaksi gagal.'), 'error');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Scan QR & Transaksi Alat
          </h1>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {scanMode === 'OPNAME'
              ? 'Mode Stock Opname: pindai QR beruntun untuk mencocokkan fisik rak gudang dengan status sistem.'
              : 'Pindai QR Unit_ID atau masukkan kode manual. Hanya aktivitas yang sah untuk status terkini yang ditampilkan.'}
          </p>
        </div>
        <div
          role="tablist"
          aria-label="Mode Pemindaian"
          className="inline-flex rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-white dark:bg-[#111B2E] p-1 shadow-2xs self-start"
        >
          <button
            type="button"
            role="tab"
            aria-selected={scanMode === 'TRANSACTION'}
            onClick={() => setScanMode('TRANSACTION')}
            className={`exec-touch inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              scanMode === 'TRANSACTION'
                ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-2xs'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            Transaksi Alat
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={scanMode === 'OPNAME'}
            onClick={() => setScanMode('OPNAME')}
            className={`exec-touch inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer transition-colors ${
              scanMode === 'OPNAME'
                ? 'bg-slate-900 dark:bg-blue-600 text-white shadow-2xs'
                : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" aria-hidden="true" />
            Stock Opname{opnameEntries.length > 0 ? ` (${opnameEntries.length})` : ''}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Scanner + Manual Lookup */}
        <div className="lg:col-span-5 space-y-4">
          <div className="exec-card bg-white dark:bg-[#111B2E] p-4">
            <div className="flex items-center justify-between gap-2 mb-3">
              <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Pemindai Kamera QR
              </span>
              {cameraActive ? (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="exec-touch inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-500/20 cursor-pointer"
                >
                  <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
                  Hentikan
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => startCamera()}
                  className="exec-touch inline-flex items-center gap-1.5 rounded-xl exec-btn-primary px-3 py-1.5 text-xs font-semibold cursor-pointer"
                >
                  <Camera className="h-3.5 w-3.5" aria-hidden="true" />
                  Aktifkan Kamera
                </button>
              )}
            </div>

            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-md border border-slate-200 dark:border-[#1E2D45] bg-slate-950 flex items-center justify-center">
              <video
                ref={videoRef}
                className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
                muted
                playsInline
              />
              {!cameraActive && (
                <div className="text-center p-6 text-slate-300">
                  <QrCode className="h-10 w-10 mx-auto mb-2 opacity-75" aria-hidden="true" />
                  <p className="text-xs font-medium">Kamera belum aktif.</p>
                  <p className="text-xs text-slate-400 mt-1">
                    Arahkan label QR Unit_ID di pencahayaan cukup atau gunakan input manual di bawah.
                  </p>
                </div>
              )}
              {cameraActive && (
                <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                  <div className="h-44 w-44 rounded-xl border-2 border-cyan-400/90" />
                </div>
              )}
            </div>

            {devices.length > 1 && cameraActive && (
              <div className="mt-3">
                <label
                  htmlFor="scan-camera-select"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Pilih Kamera
                </label>
                <select
                  id="scan-camera-select"
                  value={selectedDeviceId}
                  onChange={(e) => {
                    setSelectedDeviceId(e.target.value);
                    startCamera(e.target.value);
                  }}
                  className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                >
                  {devices.map((d, idx) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.label || `Kamera ${idx + 1}`}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {cameraError && (
              <p role="alert" className="mt-3 flex items-start gap-2 text-xs text-amber-800 dark:text-amber-300">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>{cameraError}</span>
              </p>
            )}
          </div>

          {/* Manual Fallback */}
          <div className="exec-card bg-white dark:bg-[#111B2E] p-4">
            <label
              htmlFor="scan-manual-input"
              className="block font-display text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2"
            >
              Cari Manual Unit_ID / Ukuran / Ident Nr
            </label>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (scanMode === 'OPNAME') {
                  void handleOpnameScan(searchInput);
                } else {
                  void loadUnit(searchInput);
                }
              }}
              className="flex gap-2"
            >
              <input
                id="scan-manual-input"
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  scanMode === 'OPNAME'
                    ? 'Scan barcode / ketik Unit_ID lalu Enter...'
                    : 'Contoh: 300x3.2 atau AKE-SB-01-001'
                }
                className="flex-1 rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={searching}
                className="exec-touch inline-flex items-center gap-1.5 rounded-md bg-slate-900 dark:bg-[#1E2D45] px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Search className="h-3.5 w-3.5" aria-hidden="true" />
                {scanMode === 'OPNAME' ? 'Catat' : 'Cari'}
              </button>
            </form>

            {suggestions.length > 0 && (
              <div className="mt-2 divide-y divide-slate-200 dark:divide-[#1E2D45] rounded-xl border border-slate-200 dark:border-[#1E2D45] bg-slate-50/90 dark:bg-[#0B1220]">
                {suggestions.map((s) => {
                  const tt = toolTypeMap[s.toolCode];
                  return (
                    <button
                      key={s.unitId}
                      type="button"
                      onClick={() => {
                        if (scanMode === 'OPNAME') {
                          void handleOpnameScan(s.unitId);
                        } else {
                          void loadUnit(s.unitId);
                        }
                      }}
                      className="exec-touch w-full px-3 py-2 flex items-start justify-between gap-2 text-left text-xs hover:bg-slate-100 dark:hover:bg-[#16233A] cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {s.unitId}
                        </div>
                        <ToolSpecInline toolType={tt} fallbackCode={s.toolCode} className="mt-0.5" />
                      </div>
                      <span className={`font-mono text-xs shrink-0 ${STATUS_META[s.currentStatus].textClass}`}>
                        {s.currentStatus}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {lookupError && (
              <p role="alert" className="mt-3 text-xs text-red-700 dark:text-red-400">{lookupError}</p>
            )}
          </div>
        </div>

        {/* Right: Unit Summary & Transaction Form OR Stock Opname Panel */}
        <div className="lg:col-span-7 space-y-4">
          {scanMode === 'OPNAME' ? (
            <StockOpnamePanel
              scope={opnameScope}
              onScopeChange={setOpnameScope}
              rackFilter={opnameRack}
              onRackFilterChange={setOpnameRack}
              toolUnits={toolUnits}
              toolTypeMap={toolTypeMap}
              entries={opnameEntries}
              onRemoveEntry={(uid) =>
                setOpnameEntries((prev) =>
                  prev.filter((x) => x.resolvedUnitId.toUpperCase() !== uid.toUpperCase())
                )
              }
              onReset={() => setOpnameEntries([])}
              onInspectUnit={(uid) => {
                setScanMode('TRANSACTION');
                setSearchInput(uid);
                void loadUnit(uid);
              }}
            />
          ) : (
            <>
          {lastResult && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-50 dark:bg-emerald-950/20 p-4 flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="h-5 w-5 text-emerald-500 shrink-0 mt-0.5" />
                <div className="text-xs">
                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                    {lastResult.mode === 'COMMITTED'
                      ? 'Transaksi resmi tercatat'
                      : lastResult.mode === 'PENDING_APPROVAL'
                      ? 'Menunggu persetujuan Warehouse SPV'
                      : 'Masuk antrean offline (PENDING_SYNC)'}
                  </div>
                  <div className="mt-1 font-mono text-slate-600 dark:text-slate-300">
                    ID: {lastResult.id} · {lastResult.unitId} · {lastResult.activity} →{' '}
                    {lastResult.toStatus}
                    {lastResult.cycleId ? ` · Cycle ${lastResult.cycleId}` : ''}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    lastResult.mode === 'PENDING_APPROVAL'
                      ? 'approvals'
                      : lastResult.mode === 'OFFLINE_QUEUED'
                      ? 'offline-queue'
                      : 'movements'
                  )
                }
                className="exec-touch inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline whitespace-nowrap cursor-pointer"
              >
                <span>Lihat</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          )}

          {redirectNotice && unit && (
            <div className="rounded-lg border border-blue-500/40 bg-blue-50 dark:bg-cyan-950/30 dark:border-cyan-500/40 p-3.5 flex items-start gap-2.5 text-xs">
              <ArrowRightLeft className="h-4 w-4 text-blue-600 dark:text-cyan-400 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  ID lama dialihkan otomatis:{' '}
                  <span className="font-mono">{redirectNotice.oldId}</span> →{' '}
                  <span className="font-mono text-blue-700 dark:text-cyan-300">
                    {redirectNotice.canonicalId}
                  </span>
                </div>
                {redirectNotice.reason && (
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300">
                    Alasan koreksi: {redirectNotice.reason}
                  </p>
                )}
              </div>
            </div>
          )}

          {!unit ? (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-[#1E2D45] bg-white/50 dark:bg-[#111B2E]/50 p-10 text-center">
              <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
                Belum ada unit dipilih
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Pindai QR Code atau cari <span className="font-mono">Unit_ID</span> di sebelah kiri
                untuk menampilkan detail alat dan menjalankan transaksi.
              </p>
            </div>
          ) : (
            <div className="exec-card bg-white dark:bg-[#111B2E] p-5 space-y-5">
              {/* Unit Header */}
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-slate-200 dark:border-[#1E2D45] pb-4">
                <div>
                  <div className="font-mono text-lg font-bold text-slate-900 dark:text-slate-100">
                    {unit.unitId}
                  </div>
                  <div className="mt-0.5 font-mono text-xs text-slate-600 dark:text-slate-400">
                    {unit.toolCode}
                    {spec?.toolName ? ` · ${spec.toolName}` : ''}
                  </div>
                  <ToolSpecInline toolType={spec} fallbackCode={unit.toolCode} className="mt-1" />
                </div>
                <div className="sm:text-right">
                  <div className={`font-mono text-sm font-semibold ${STATUS_META[unit.currentStatus].textClass}`}>
                    {unit.currentStatus}
                  </div>
                  <div className="text-xs text-slate-600 dark:text-slate-400 font-mono">
                    Lokasi: {unit.currentLocation}
                    {unit.currentMachineId ? ` · ${unit.currentMachineId}` : ''}
                    {unit.currentVendorId ? ` · ${unit.currentVendorId}` : ''}
                  </div>
                  <div className="mt-1 text-xs font-mono text-slate-600 dark:text-slate-400 tabular-nums">
                    Regrind {unit.regrindCount}/{spec?.maxRegrind ?? 4} · Rak {spec?.defaultRack || '—'}
                  </div>
                </div>
              </div>

              {unit.regrindCount >= (spec?.maxRegrind ?? 4) && unit.currentStatus !== 'SCRAP' && (
                <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  Peringatan: Jumlah asah ({unit.regrindCount}) telah mencapai batas{' '}
                  <strong>Max_Regrind ({spec?.maxRegrind ?? 4})</strong>. Evaluasi kelayakan / scrap.
                </div>
              )}

              {!hasOperatePerm ? (
                <div className="text-xs text-slate-600 dark:text-slate-400 py-4">
                  Peran Anda bersifat baca saja (read-only). Tidak dapat mencatat transaksi.
                </div>
              ) : validActivities.length === 0 ? (
                <div className="text-xs text-red-700 dark:text-red-400 py-4">
                  Unit ini berstatus <strong>{unit.currentStatus}</strong> (terminal) dan tidak dapat
                  dijalankan aktivitas lagi.
                </div>
              ) : (
                <form onSubmit={handleOpenConfirm} className="space-y-4">
                  <div role="group" aria-labelledby="scan-activity-label">
                    <span
                      id="scan-activity-label"
                      className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-2"
                    >
                      1. Pilih Aktivitas Resmi yang Valid
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {validActivities.map((act) => {
                        const r = ACTIVITY_RULES[act];
                        const selected = activity === act;
                        return (
                          <button
                            key={act}
                            type="button"
                            aria-pressed={selected}
                            onClick={() => {
                              setActivity(act);
                              setFormError(null);
                              setIntentTxId(makeId('TRX'));
                            }}
                            className={`exec-touch rounded-md border px-3 py-2.5 text-left transition-colors cursor-pointer ${
                              selected
                                ? 'border-blue-600 bg-blue-500/10 dark:bg-cyan-500/10 text-blue-800 dark:text-cyan-300'
                                : 'border-slate-200 dark:border-[#1E2D45] hover:border-slate-400 dark:hover:border-slate-600 text-slate-800 dark:text-slate-200'
                            }`}
                          >
                            <div className="text-xs font-semibold">{act}</div>
                            <div className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                              → {r.toStatus} ({r.toLocation})
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {activeRule && (
                    <div className="space-y-3 border-t border-slate-200 dark:border-[#1E2D45] pt-4">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label
                            htmlFor="scan-event-date"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Tanggal Transaksi
                          </label>
                          <input
                            id="scan-event-date"
                            type="date"
                            required
                            value={eventDate}
                            onChange={(e) => {
                              setEventDate(e.target.value);
                              setFormError(null);
                            }}
                            className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>

                        <div>
                          <label
                            htmlFor="scan-counter"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Counter / Pemakaian (opsional)
                          </label>
                          <input
                            id="scan-counter"
                            type="text"
                            value={counter}
                            onChange={(e) => setCounter(e.target.value)}
                            placeholder="Mis. 1 Hari / 450 pcs"
                            className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                          />
                        </div>
                      </div>

                      {activeRule.needMachine && (
                        <div>
                          <label
                            htmlFor="scan-machine-id"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Mesin Tujuan *{' '}
                            {compatibleMachineIds.size > 0 && (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                ({compatibleMachineIds.size} mesin kompatibel dipetakan)
                              </span>
                            )}
                          </label>
                          <select
                            id="scan-machine-id"
                            required
                            aria-invalid={Boolean(formError && !machineId)}
                            value={machineId}
                            onChange={(e) => {
                              setMachineId(e.target.value);
                              setFormError(null);
                            }}
                            className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="">— Pilih Mesin —</option>
                            {machines
                              .filter((m) => m.active)
                              .sort((a, b) => {
                                const ac = compatibleMachineIds.has(a.machineId) ? 0 : 1;
                                const bc = compatibleMachineIds.has(b.machineId) ? 0 : 1;
                                return ac - bc || a.machineId.localeCompare(b.machineId);
                              })
                              .map((m) => (
                                <option key={m.machineId} value={m.machineId}>
                                  {m.machineId} — {m.machineName}
                                  {compatibleMachineIds.has(m.machineId) ? ' (Kompatibel)' : ' (belum dipetakan)'}
                                </option>
                              ))}
                          </select>
                        </div>
                      )}

                      {activeRule.needVendor && (
                        <div>
                          <label
                            htmlFor="scan-vendor-id"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Vendor Pengasahan *
                          </label>
                          <select
                            id="scan-vendor-id"
                            required
                            aria-invalid={Boolean(formError && !vendorId)}
                            value={vendorId}
                            onChange={(e) => {
                              const nextVendor = e.target.value;
                              setVendorId(nextVendor);
                              setFormError(null);
                              if (orderId) {
                                const ord = regrindOrders.find((o) => o.orderId === orderId);
                                if (ord && ord.vendorId !== nextVendor) setOrderId('');
                              }
                            }}
                            className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="">— Pilih Vendor Aktif —</option>
                            {activeVendors.map((v) => (
                              <option key={v.vendorId} value={v.vendorId}>
                                {v.vendorId} — {v.vendorName} (SLA {v.slaProcessDays} hari)
                              </option>
                            ))}
                          </select>
                        </div>
                      )}

                      {activeRule.needOrder && (
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label
                              htmlFor="scan-order-id"
                              className="text-xs font-medium text-slate-700 dark:text-slate-300"
                            >
                              Order_ID Pengasahan *
                              {activity === 'KIRIM KE VENDOR ASAH' && vendorId && (
                                <span className="ml-1 text-blue-700 dark:text-cyan-400">
                                  (khusus {vendorId})
                                </span>
                              )}
                            </label>
                            <button
                              type="button"
                              onClick={() => onNavigate('orders')}
                              className="text-xs text-blue-700 dark:text-cyan-400 hover:underline font-medium cursor-pointer"
                            >
                              + Buat Order Baru
                            </button>
                          </div>
                          <select
                            id="scan-order-id"
                            required
                            aria-invalid={Boolean(formError && !orderId)}
                            value={orderId}
                            onChange={(e) => {
                              const nextOrd = e.target.value;
                              setOrderId(nextOrd);
                              setFormError(null);
                              if (activity === 'KIRIM KE VENDOR ASAH' && nextOrd && !vendorId) {
                                const found = regrindOrders.find((o) => o.orderId === nextOrd);
                                if (found) setVendorId(found.vendorId);
                              }
                            }}
                            className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="">
                              {openOrders.length === 0
                                ? '— Belum ada order terbuka untuk vendor ini —'
                                : '— Pilih Order Terbuka —'}
                            </option>
                            {openOrders.map((o) => {
                              const isUnitOrder =
                                unit &&
                                (o.orderId === unit.currentOrderId ||
                                  (o.unitIdsSent || []).includes(unit.unitId));
                              return (
                                <option key={o.orderId} value={o.orderId}>
                                  {isUnitOrder ? '[Order Unit] ' : ''}
                                  {o.orderId} · {o.vendorId} ({o.status} · {o.qtyReceived}/{o.qtySent})
                                </option>
                              );
                            })}
                          </select>
                        </div>
                      )}

                      {activity === 'SELESAI DIASAH' && (
                        <div role="group" aria-labelledby="scan-receipt-label">
                          <span
                            id="scan-receipt-label"
                            className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                          >
                            Hasil Pemeriksaan Kedatangan *
                          </span>
                          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                            {(
                              [
                                { val: 'SIAP PAKAI', label: 'Layak (Regrind +1)' },
                                { val: 'PERLU CEK', label: 'Perlu Cek QC' },
                                { val: 'SCRAP', label: 'Rusak / Scrap' },
                              ] as const
                            ).map((opt) => (
                              <button
                                key={opt.val}
                                type="button"
                                aria-pressed={receiptOutcome === opt.val}
                                onClick={() => setReceiptOutcome(opt.val)}
                                className={`exec-touch rounded-md border px-2.5 py-2 text-xs font-medium cursor-pointer ${
                                  receiptOutcome === opt.val
                                    ? 'border-blue-600 bg-blue-500/10 dark:bg-cyan-500/10 text-blue-800 dark:text-cyan-300'
                                    : 'border-slate-200 dark:border-[#1E2D45] text-slate-700 dark:text-slate-300'
                                }`}
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {activity === 'SCRAP / RUSAK' && (
                        <label
                          htmlFor="scan-missing-scrap"
                          className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                        >
                          <input
                            id="scan-missing-scrap"
                            type="checkbox"
                            checked={isMissingScrap}
                            onChange={(e) => setIsMissingScrap(e.target.checked)}
                            className="h-4 w-4 rounded border-slate-400 accent-blue-600"
                          />
                          Tandai sebagai <strong>HILANG / TIDAK KEMBALI</strong> (sertakan nomor BA di keterangan)
                        </label>
                      )}

                      <div>
                        <label
                          htmlFor="scan-remark"
                          className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                        >
                          Keterangan / Remark{' '}
                          {activity === 'SCRAP / RUSAK' || activity === 'KARAT' ? '*' : '(opsional)'}
                        </label>
                        <textarea
                          id="scan-remark"
                          rows={2}
                          aria-invalid={Boolean(formError && !remark.trim() && (activity === 'SCRAP / RUSAK' || activity === 'KARAT'))}
                          value={remark}
                          onChange={(e) => {
                            setRemark(e.target.value);
                            setFormError(null);
                          }}
                          placeholder={
                            activity === 'SCRAP / RUSAK'
                              ? 'Alasan kerusakan / hilang & nomor berita acara...'
                              : 'Catatan kondisi alat, PIC lapangan, atau referensi...'
                          }
                          className="w-full rounded-md border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
                        />
                      </div>

                      {willNeedApproval && (
                        <div className="flex items-center gap-2 rounded-md border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                          <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            Mode Approval SPV aktif — transaksi ini akan masuk antrean persetujuan Warehouse SPV sebelum mengubah stok resmi.
                          </span>
                        </div>
                      )}

                      {!isOnline && (
                        <div className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-xs text-amber-800 dark:text-amber-300">
                          <WifiOff className="h-4 w-4 shrink-0" aria-hidden="true" />
                          <span>
                            {settings.enableOfflineQueue
                              ? 'Sedang offline — transaksi akan disimpan sebagai PENDING_SYNC dan divalidasi saat online.'
                              : 'Sedang offline — aktifkan fitur antrean offline di Pengaturan untuk menyimpan draft.'}
                          </span>
                        </div>
                      )}

                      {formError && (
                        <div
                          id="scan-form-error"
                          role="alert"
                          className="flex items-start gap-2 rounded-lg border border-red-500/40 bg-red-50 dark:bg-red-950/30 px-3 py-2 text-xs text-red-700 dark:text-red-300"
                        >
                          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{formError}</span>
                        </div>
                      )}

                      <div className="flex items-center justify-end gap-2 pt-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActivity('');
                            setFormError(null);
                          }}
                          className="exec-touch exec-btn-secondary rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
                        >
                          Batal
                        </button>
                        <button
                          type="submit"
                          disabled={submitting}
                          className="exec-touch rounded-xl exec-btn-primary px-5 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
                        >
                          Tinjau & Konfirmasi
                        </button>
                      </div>
                    </div>
                  )}
                </form>
              )}
            </div>
          )}
            </>
          )}
        </div>
      </div>

      {/* Confirmation Modal */}
      <Modal
        open={Boolean(confirmOpen && unit && activity)}
        onClose={() => setConfirmOpen(false)}
        closeDisabled={submitting}
        size="md"
        title="Konfirmasi Transaksi"
        subtitle="Movement Log bersifat append-only (tidak dapat dihapus operator). Pastikan detail benar."
        footer={
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setConfirmOpen(false)}
              className="exec-touch exec-btn-secondary rounded-xl px-4 py-2 text-xs font-medium cursor-pointer disabled:opacity-50"
            >
              Kembali
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={handleCommit}
              className="exec-touch rounded-xl exec-btn-primary px-5 py-2 text-xs font-semibold disabled:opacity-60 cursor-pointer"
            >
              {submitting
                ? 'Memproses...'
                : !isOnline
                ? 'Simpan ke Antrean Offline'
                : willNeedApproval
                ? 'Ajukan Approval SPV'
                : 'Simpan Transaksi'}
            </button>
          </>
        }
      >
        {unit && activity && (() => {
          const d = getToolDetailFields(spec, unit.toolCode);
          return (
          <dl className="space-y-2.5 text-xs">
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400 shrink-0">Unit_ID</dt>
              <dd className="font-mono font-semibold text-slate-900 dark:text-slate-100 text-right">
                {unit.unitId}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400 shrink-0">Brand</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100 text-right">{d.brand}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400 shrink-0">Tipe Alat</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100 text-right">{d.toolType}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400 shrink-0">Material</dt>
              <dd className="font-semibold text-slate-900 dark:text-slate-100 text-right">{d.material}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400 shrink-0">Spesifikasi</dt>
              <dd className="font-mono font-semibold text-blue-700 dark:text-cyan-300 text-right">
                {d.specification}
              </dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400 shrink-0">Aktivitas</dt>
              <dd className="font-semibold text-blue-700 dark:text-cyan-300 text-right">{activity}</dd>
            </div>
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400 shrink-0">Perubahan Status</dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100 text-right">
                {unit.currentStatus} →{' '}
                {activity === 'SELESAI DIASAH' ? receiptOutcome : ACTIVITY_RULES[activity].toStatus}
              </dd>
            </div>
            {machineId && (
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600 dark:text-slate-400 shrink-0">Mesin</dt>
                <dd className="font-mono text-right">{machineId}</dd>
              </div>
            )}
            {vendorId && (
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600 dark:text-slate-400 shrink-0">Vendor</dt>
                <dd className="font-mono text-right">{vendorId}</dd>
              </div>
            )}
            {orderId && (
              <div className="flex justify-between gap-2">
                <dt className="text-slate-600 dark:text-slate-400 shrink-0">Order_ID</dt>
                <dd className="font-mono text-right">{orderId}</dd>
              </div>
            )}
            <div className="flex justify-between gap-2">
              <dt className="text-slate-600 dark:text-slate-400 shrink-0">Tanggal / PIC</dt>
              <dd className="font-mono text-right">
                {eventDate} · {profile?.displayName}
              </dd>
            </div>
          </dl>
          );
        })()}
      </Modal>
    </div>
  );
};
