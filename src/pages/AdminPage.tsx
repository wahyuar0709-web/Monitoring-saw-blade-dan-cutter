import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Database,
  Download,
  FileSpreadsheet,
  History,
  Link2,
  RefreshCw,
  Save,
  Shield,
  Sparkles,
  Trash2,
  Unlink,
  Users,
} from 'lucide-react';
import {
  MobileSortBar,
  PageHeader,
  SearchInput,
  SegmentedTabs,
  SortableTh,
} from '../components/ExecutiveUI';
import { useApp } from '../context/AppContext';
import { Modal } from '../components/Modal';
import { useTableSort } from '../hooks/useTableSort';
import { formatUserError } from '../lib/errors';
import { sortByKey } from '../lib/tableSort';
import { buildMultiSheetWorkbookBytes, exportRowsToXlsx } from '../lib/excel';
import { getSheetsAccessToken } from '../lib/firebase';
import {
  extractSpreadsheetId,
  fetchSheetRangesBatch,
  fetchSpreadsheetMetadata,
  GoogleSheetsAuthExpiredError,
  type SpreadsheetMetadata,
} from '../lib/googleSheets';
import {
  auditAndReconstructLegacySheets,
  detectLegacySheetMapping,
  type LegacyAuditResult,
  type SheetRoleMapping,
} from '../lib/legacyAudit';
import {
  deleteUserAccount,
  fetchAllUsers,
  fetchAuditLogs,
  fetchFullMigrationJson,
  fetchIdentifierCorrections,
  fetchMasterSeedJson,
  fetchMigrationLiveCounts,
  importFullMigrationBatched,
  importMasterDataBatched,
  saveIdentifierCorrection,
  saveSystemSettings,
  updateUserRole,
  type FullMigrationPayload,
  type IdentifierCorrection,
  type MasterSeedPayload,
} from '../services/firestoreService';
import {
  canApprove,
  canEditMaster,
  isAdminRole,
  ROLE_LABELS,
  todayISO,
  type AuditLog,
  type SystemSettings,
  type UserProfile,
  type UserRole,
} from '../types/domain';

type Tab = 'import' | 'settings' | 'users' | 'audit' | 'id-corrections';

export const AdminPage: React.FC = () => {
  const {
    profile,
    settings,
    toolTypes,
    toolUnits,
    machines,
    toolMachines,
    vendors,
    sheetsConnected,
    sheetsAccountEmail,
    connectGoogleSheets,
    disconnectGoogleSheets,
    refreshAll,
    refreshSettings,
    notify,
  } = useApp();
  const isAdmin = isAdminRole(profile?.role);
  const isSpv = canApprove(profile?.role);
  const canEdit = canEditMaster(profile?.role);
  const canViewAudit = isSpv || profile?.role === 'AUDITOR';

  const [tab, setTab] = useState<Tab>('import');

  // Seed & Full migration import state
  const [seedInfo, setSeedInfo] = useState<MasterSeedPayload | null>(null);
  const [fullInfo, setFullInfo] = useState<FullMigrationPayload | null>(null);
  const [liveCounts, setLiveCounts] = useState<{ movementLogs: number; regrindOrders: number }>({
    movementLogs: 0,
    regrindOrders: 0,
  });
  const [importMode, setImportMode] = useState<'ACTUAL_STATUS' | 'RESET_READY'>('ACTUAL_STATUS');
  const [importing, setImporting] = useState<'master' | 'full' | 'sheets' | null>(null);
  const [confirmImport, setConfirmImport] = useState<'master' | 'full' | 'sheets' | null>(null);
  const [deleteUserTarget, setDeleteUserTarget] = useState<UserProfile | null>(null);
  const [deletingUser, setDeletingUser] = useState(false);
  const [downloadingExcel, setDownloadingExcel] = useState(false);

  // Google Sheets Direct Sync & Audit state
  const [sheetUrlInput, setSheetUrlInput] = useState('');
  const [connectingSheets, setConnectingSheets] = useState(false);
  const [loadingSheetMeta, setLoadingSheetMeta] = useState(false);
  const [auditingSheets, setAuditingSheets] = useState(false);
  const [sheetMeta, setSheetMeta] = useState<SpreadsheetMetadata | null>(null);
  const [sheetMapping, setSheetMapping] = useState<SheetRoleMapping>({
    movementsTab: '',
    toolsTab: '',
    unitsTab: '',
    regrindTab: '',
    machinesTab: '',
    toolMachinesTab: '',
    vendorsTab: '',
    dashboardTab: '',
  });
  const [sheetsAuditResult, setSheetsAuditResult] = useState<LegacyAuditResult | null>(null);
  const [auditSearch, setAuditSearch] = useState('');

  const [progress, setProgress] = useState<{ done: number; total: number; stage: string } | null>(
    null
  );
  const [showFullCleanPkg, setShowFullCleanPkg] = useState(false);
  const [showMasterOnlyPkg, setShowMasterOnlyPkg] = useState(false);

  // Settings form
  const [formSettings, setFormSettings] = useState<SystemSettings>(settings);
  const [savingSettings, setSavingSettings] = useState(false);

  // Users, Audit & ID Corrections
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [audits, setAudits] = useState<AuditLog[]>([]);
  const [idCorrections, setIdCorrections] = useState<IdentifierCorrection[]>([]);
  const [corrOldId, setCorrOldId] = useState('');
  const [corrNewId, setCorrNewId] = useState('');
  const [corrReason, setCorrReason] = useState('');
  const [savingCorr, setSavingCorr] = useState(false);
  const [loadingSub, setLoadingSub] = useState(false);

  const auditChangesSort = useTableSort<'category' | 'unitId' | 'action' | 'detail'>();
  const usersSort = useTableSort<'displayName' | 'plant' | 'role' | 'active'>();
  const auditLogSort = useTableSort<'auditId' | 'actorName' | 'action' | 'target' | 'outcome' | 'summary'>();
  const corrSort = useTableSort<'oldId' | 'canonicalId' | 'reason' | 'correctedDate' | 'approvedBy'>();

  const sortedUsers = useMemo(() => {
    return sortByKey(users, usersSort.sort, (u, key) => {
      switch (key) {
        case 'displayName':
          return `${u.displayName} ${u.email}`;
        case 'plant':
          return u.plant || 'RDJ-01';
        case 'role':
          return ROLE_LABELS[u.role] || u.role;
        case 'active':
          return u.active ? 'Aktif' : 'Nonaktif';
      }
    });
  }, [users, usersSort.sort]);

  const sortedAudits = useMemo(() => {
    return sortByKey(audits, auditLogSort.sort, (a, key) => {
      switch (key) {
        case 'auditId':
          return a.auditId;
        case 'actorName':
          return a.actorName;
        case 'action':
          return a.action;
        case 'target':
          return `${a.targetCollection}/${a.targetId}`;
        case 'outcome':
          return a.outcome;
        case 'summary':
          return a.summary;
      }
    });
  }, [audits, auditLogSort.sort]);

  const sortedIdCorrections = useMemo(() => {
    return sortByKey(idCorrections, corrSort.sort, (c, key) => {
      switch (key) {
        case 'oldId':
          return c.oldId;
        case 'canonicalId':
          return c.canonicalId;
        case 'reason':
          return c.reason;
        case 'correctedDate':
          return c.correctedDate || '';
        case 'approvedBy':
          return c.approvedBy || '';
      }
    });
  }, [idCorrections, corrSort.sort]);

  useEffect(() => {
    setFormSettings(settings);
  }, [settings]);

  useEffect(() => {
    fetchMasterSeedJson()
      .then(setSeedInfo)
      .catch(() => setSeedInfo(null));
    fetchFullMigrationJson()
      .then(setFullInfo)
      .catch(() => setFullInfo(null));
    fetchMigrationLiveCounts()
      .then(setLiveCounts)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (tab === 'users' && isAdmin) {
      setLoadingSub(true);
      fetchAllUsers()
        .then(setUsers)
        .catch((err) => {
          setUsers([]);
          notify(formatUserError(err, 'Gagal memuat daftar pengguna.'), 'error');
        })
        .finally(() => setLoadingSub(false));
    } else if (tab === 'audit' && canViewAudit) {
      setLoadingSub(true);
      fetchAuditLogs(150)
        .then(setAudits)
        .catch((err) => {
          setAudits([]);
          notify(formatUserError(err, 'Gagal memuat riwayat audit.'), 'error');
        })
        .finally(() => setLoadingSub(false));
    } else if (tab === 'id-corrections') {
      setLoadingSub(true);
      fetchIdentifierCorrections(200)
        .then(setIdCorrections)
        .catch((err) => {
          setIdCorrections([]);
          notify(formatUserError(err, 'Gagal memuat koreksi ID.'), 'error');
        })
        .finally(() => setLoadingSub(false));
    }
  }, [tab, isAdmin, canViewAudit, notify]);

  const handleSaveIdCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!corrOldId.trim() || !corrNewId.trim() || !corrReason.trim() || savingCorr) return;
    setSavingCorr(true);
    try {
      await saveIdentifierCorrection({
        oldId: corrOldId.trim().toUpperCase(),
        canonicalId: corrNewId.trim().toUpperCase(),
        reason: corrReason.trim(),
        correctedDate: todayISO(),
        approvedBy: profile?.displayName || '',
      });
      notify(`Pemetaan koreksi ID ${corrOldId.trim().toUpperCase()} → ${corrNewId.trim().toUpperCase()} disimpan.`, 'success');
      setCorrOldId('');
      setCorrNewId('');
      setCorrReason('');
      setIdCorrections(await fetchIdentifierCorrections(200));
    } catch (err) {
      notify(formatUserError(err, 'Gagal menyimpan koreksi ID.'), 'error');
    } finally {
      setSavingCorr(false);
    }
  };

  const handleUserRoleChange = async (u: UserProfile, newRole: UserRole) => {
    try {
      await updateUserRole(
        u.uid,
        newRole,
        newRole !== 'PENDING',
        u.plant || 'RDJ-01',
        profile?.displayName
      );
      notify(`Role ${u.email} diubah ke ${newRole}.`, 'success');
      setUsers(await fetchAllUsers());
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengubah role pengguna.'), 'error');
    }
  };

  const handleUserActiveToggle = async (u: UserProfile, active: boolean) => {
    try {
      await updateUserRole(u.uid, u.role, active, u.plant || 'RDJ-01', profile?.displayName);
      notify(`Status akun ${u.email} diperbarui.`, 'info');
      setUsers(await fetchAllUsers());
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengubah status akun.'), 'error');
    }
  };

  const handleImportSeed = async () => {
    if (!seedInfo || importing) return;
    setImporting('master');
    setProgress({ done: 0, total: 778, stage: 'Menyiapkan batch Master Data...' });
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
      notify(formatUserError(err, 'Gagal impor Master Data.'), 'error');
    } finally {
      setImporting(null);
    }
  };

  const handleImportFullClean = async () => {
    if (!fullInfo || importing) return;
    setImporting('full');
    const estTotal =
      fullInfo.counts.vendors +
      fullInfo.counts.machines +
      fullInfo.counts.toolTypes +
      fullInfo.counts.toolMachines +
      fullInfo.counts.toolUnits +
      fullInfo.counts.regrindOrders +
      fullInfo.counts.movementLogs +
      1;
    setProgress({ done: 0, total: estTotal, stage: 'Menyiapkan batch Full Clean Migration...' });
    try {
      const res = await importFullMigrationBatched(
        fullInfo,
        (done, total, stage) => setProgress({ done, total, stage }),
        profile?.displayName
      );
      if (res.skippedLogs > 0) {
        notify(
          `Impor selesai sebagian: ${res.writtenLogs} log baru ditulis, ${res.skippedLogs} log dilewati karena ID transaksi sudah ada di movementLogs (append-only). Hapus koleksi movementLogs di Firebase Console jika ingin mengganti total histori.`,
          'warning'
        );
      } else {
        notify(
          `Impor Full Clean selesai: ${res.writtenLogs} movement log ditulis.`,
          'success'
        );
      }
      const nextCounts = await fetchMigrationLiveCounts();
      setLiveCounts(nextCounts);
      await refreshAll();
    } catch (err) {
      notify(formatUserError(err, 'Gagal impor Full Clean Migration.'), 'error');
    } finally {
      setImporting(null);
    }
  };

  const handleConnectSheets = async () => {
    if (connectingSheets) return;
    setConnectingSheets(true);
    try {
      const token = await connectGoogleSheets();
      if (token) {
        notify('Google Sheets berhasil terhubung (akses baca).', 'success');
      }
    } catch (err) {
      notify(formatUserError(err, 'Gagal menghubungkan akun Google Sheets.'), 'error');
    } finally {
      setConnectingSheets(false);
    }
  };

  const handleLoadSpreadsheetTabs = async () => {
    const spreadsheetId = extractSpreadsheetId(sheetUrlInput);
    if (!spreadsheetId) {
      notify('Masukkan link atau ID Google Spreadsheet yang valid.', 'warning');
      return;
    }
    const token = getSheetsAccessToken();
    if (!token) {
      notify('Hubungkan akun Google Sheets terlebih dahulu.', 'warning');
      return;
    }
    setLoadingSheetMeta(true);
    try {
      const meta = await fetchSpreadsheetMetadata(spreadsheetId, token);
      setSheetMeta(meta);
      setSheetMapping(detectLegacySheetMapping(meta.sheets.map((s) => s.title)));
      setSheetsAuditResult(null);
      notify(`Berhasil memuat ${meta.sheets.length} tab dari "${meta.title}".`, 'success');
    } catch (err) {
      if (err instanceof GoogleSheetsAuthExpiredError) {
        disconnectGoogleSheets();
      }
      notify(formatUserError(err, 'Gagal membaca metadata Google Spreadsheet.'), 'error');
    } finally {
      setLoadingSheetMeta(false);
    }
  };

  const handleRunSheetsAudit = async () => {
    if (!sheetMeta || auditingSheets) return;
    const token = getSheetsAccessToken();
    if (!token) {
      notify('Token akses Google Sheets tidak aktif. Silakan hubungkan ulang.', 'warning');
      return;
    }
    const tabsToFetch = Array.from(
      new Set(Object.values(sheetMapping).filter((v): v is string => Boolean(v)))
    );
    if (!sheetMapping.movementsTab) {
      notify('Pilih tab "Tool Movements" terlebih dahulu untuk audit transaksi.', 'warning');
      return;
    }
    setAuditingSheets(true);
    try {
      const [sheetRows, existingCorrections] = await Promise.all([
        fetchSheetRangesBatch(sheetMeta.spreadsheetId, tabsToFetch, token),
        fetchIdentifierCorrections(200).catch(() => []),
      ]);
      const result = auditAndReconstructLegacySheets({
        spreadsheetTitle: `${sheetMeta.title} (Google Sheets)`,
        sheetRows,
        mapping: sheetMapping,
        baseline: {
          toolTypes: fullInfo?.toolTypes || toolTypes,
          machines: fullInfo?.machines || machines,
          toolMachines: fullInfo?.toolMachines || toolMachines,
          vendors: fullInfo?.vendors || vendors,
          toolUnits: fullInfo?.toolUnits || toolUnits,
          identifierCorrections: existingCorrections,
        },
      });
      setSheetsAuditResult(result);
      notify(
        `Audit selesai: ${result.payload.counts.movementLogs} log valid, ${result.payload.counts.auditChanges} perubahan tercatat (${result.payload.verifierErrors} error).`,
        result.payload.verifierErrors === 0 ? 'success' : 'warning'
      );
    } catch (err) {
      if (err instanceof GoogleSheetsAuthExpiredError) {
        disconnectGoogleSheets();
      }
      notify(formatUserError(err, 'Gagal menarik & mengaudit data Google Sheets.'), 'error');
    } finally {
      setAuditingSheets(false);
    }
  };

  const handleImportSheetsAudit = async () => {
    if (!sheetsAuditResult || importing) return;
    if (sheetsAuditResult.payload.verifierErrors > 0) {
      notify('Hasil audit masih memiliki error verifikasi dan tidak dapat diimpor.', 'error');
      return;
    }
    setImporting('sheets');
    const p = sheetsAuditResult.payload;
    const estTotal =
      p.counts.vendors +
      p.counts.machines +
      p.counts.toolTypes +
      p.counts.toolMachines +
      p.counts.toolUnits +
      p.counts.regrindOrders +
      p.counts.movementLogs +
      1;
    setProgress({ done: 0, total: estTotal, stage: 'Mengimpor hasil audit Google Sheets...' });
    try {
      const res = await importFullMigrationBatched(
        p,
        (done, total, stage) => setProgress({ done, total, stage }),
        profile?.displayName
      );
      if (res.skippedLogs > 0) {
        notify(
          `Impor Google Sheets selesai sebagian: ${res.writtenLogs} log baru ditulis, ${res.skippedLogs} log dilewati karena ID transaksi sudah ada di movementLogs (append-only). Jika sebelumnya ada data lama (mis. 5 Des), hapus koleksi movementLogs di Firebase Console lalu impor ulang.`,
          'warning'
        );
      } else {
        notify(
          `Impor dari Google Sheets selesai: ${res.writtenLogs} movement log ditulis.`,
          'success'
        );
      }
      const nextCounts = await fetchMigrationLiveCounts();
      setLiveCounts(nextCounts);
      await refreshAll();
    } catch (err) {
      notify(formatUserError(err, 'Gagal mengimpor hasil audit Google Sheets.'), 'error');
    } finally {
      setImporting(null);
    }
  };

  const handleDownloadAuditedExcel = async () => {
    if (!sheetsAuditResult || downloadingExcel) return;
    setDownloadingExcel(true);
    try {
      const bytes = await buildWorkbookBytesFromPayload(sheetsAuditResult.payload);
      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = sheetsAuditResult.payload.excelFileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      notify(
        `File ${sheetsAuditResult.payload.excelFileName} berhasil diunduh (${Math.round(bytes.byteLength / 1024)} KB).`,
        'success'
      );
    } catch (err) {
      notify(formatUserError(err, 'Gagal membuat Excel hasil audit.'), 'error');
    } finally {
      setDownloadingExcel(false);
    }
  };

  const buildWorkbookBytesFromPayload = async (data: FullMigrationPayload): Promise<Uint8Array> => {
    const summaryRows = [
      { Metrik: 'Tanggal Generate', Nilai: data.generatedAt, Keterangan: 'Snapshot migrasi bersih terverifikasi' },
      { Metrik: 'Strict Verifier Errors', Nilai: data.verifierErrors, Keterangan: '0 = 100% lolos state-machine & aturan Firestore' },
      { Metrik: 'Baris Tool Movements Lama (Raw)', Nilai: data.summary.rawLegacyMovements, Keterangan: 'Sumber: sheet Tool Movements Google Sheets' },
      { Metrik: 'Baris Dihapus (Drop)', Nilai: data.summary.droppedLegacyRows, Keterangan: 'Baris E2E test & duplikat' },
      { Metrik: 'Baris Disisipkan (Rekonstruksi)', Nilai: data.summary.bySource.MIGRASI_REKONSTRUKSI || 0, Keterangan: 'Bridge event agar transisi status valid' },
      { Metrik: 'Total Tool Movements Clean', Nilai: data.summary.cleanMovementsTotal, Keterangan: 'Total transaksi bersih' },
      { Metrik: 'MIGRASI_ASLI', Nilai: data.summary.bySource.MIGRASI_ASLI || 0, Keterangan: 'Tidak diubah dari sheet lama' },
      { Metrik: 'MIGRASI_DILENGKAPI', Nilai: data.summary.bySource.MIGRASI_DILENGKAPI || 0, Keterangan: 'Field kosong dilengkapi / tanggal disesuaikan' },
      { Metrik: 'MIGRASI_REKONSTRUKSI', Nilai: data.summary.bySource.MIGRASI_REKONSTRUKSI || 0, Keterangan: 'Transaksi jembatan yang disisipkan' },
      { Metrik: 'Tanggal ACTUAL', Nilai: data.summary.byDateSource.ACTUAL || 0, Keterangan: 'Tanggal asli dari sheet lama' },
      { Metrik: 'Tanggal ESTIMATED', Nilai: data.summary.byDateSource.ESTIMATED || 0, Keterangan: 'Tanggal estimasi/interpolasi/disesuaikan' },
      { Metrik: 'Total Master Tools', Nilai: data.counts.toolTypes, Keterangan: 'Saw Blade & Cutter' },
      { Metrik: 'Total Master Tool Units', Nilai: data.counts.toolUnits, Keterangan: JSON.stringify(data.summary.unitFinalStatus) },
      { Metrik: 'Total Master Mesin', Nilai: data.counts.machines, Keterangan: '18 mesin aktif + 1 LEGACY-UNKNOWN (non-aktif)' },
      { Metrik: 'Total Relasi Tool-Mesin', Nilai: data.counts.toolMachines, Keterangan: `Termasuk ${data.summary.autoToolMachinesAdded} AUTO_FROM_LEGACY` },
      { Metrik: 'Total Master Vendor', Nilai: data.counts.vendors, Keterangan: 'Vendor asah terdaftar' },
      { Metrik: 'Total Regrind Orders Clean', Nilai: data.counts.regrindOrders, Keterangan: JSON.stringify(data.summary.regrindOrderStatus) },
      { Metrik: 'Total Catatan Audit Perubahan', Nilai: data.counts.auditChanges, Keterangan: 'Lihat sheet Audit_Perubahan' },
      { Metrik: '', Nilai: '', Keterangan: '' },
      { Metrik: 'RINCIAN KATEGORI AUDIT PERUBAHAN', Nilai: 'Jumlah', Keterangan: 'Kategori' },
      ...Object.entries(data.summary.auditByCategory)
        .sort((a, b) => b[1] - a[1])
        .map(([k, v]) => ({ Metrik: k, Nilai: v, Keterangan: 'Lihat detail di sheet Audit_Perubahan' })),
    ];

    return buildMultiSheetWorkbookBytes([
      { name: 'Ringkasan_Audit', rows: summaryRows },
      {
        name: 'Audit_Perubahan',
        rows: (data.auditChanges || []).map((a, idx) => ({
          No: idx + 1,
          Kategori: a.category,
          Aksi: a.action,
          Unit_ID: a.unitId,
          Baris_Sheet_Lama: a.legacyRow,
          Transaction_ID: a.transactionId,
          Keterangan_Perubahan: a.detail,
        })),
      },
      {
        name: 'Tool_Movements_Clean',
        rows: data.movementLogs.map((l) => ({
          Transaction_ID: l.transactionId,
          Tanggal: l.eventDate,
          Unit_ID: l.unitId,
          Kode_Alat: l.toolCode,
          Spesifikasi: l.specificationSnapshot,
          Aktivitas: l.activity,
          Qty: l.qty,
          Dari_Lokasi: l.fromLocation,
          Ke_Lokasi: l.toLocation,
          Mesin: l.machineId,
          Counter: l.counter,
          PIC: l.pic,
          Keterangan: l.remark,
          Order_ID: l.orderId,
          Vendor_ID: l.vendorId,
          Cycle_ID: l.cycleId,
          From_Status: l.fromStatus,
          To_Status: l.toStatus,
          Regrind_After: l.regrindCountAfter,
          Date_Source: l.dateSource,
          Source: l.source,
        })),
      },
      {
        name: 'Regrind_Orders_Clean',
        rows: data.regrindOrders.map((o) => ({
          Order_ID: o.orderId,
          Vendor_ID: o.vendorId,
          Vendor_Name: o.vendorName,
          Status: o.status,
          Tgl_PR: o.tglPr,
          No_PO: o.noPo || '',
          Tgl_PO: o.tglPo || '',
          Tgl_BC: o.tglBc,
          BC_Type: o.bcType,
          No_SJ: o.noSj,
          Tgl_Kirim: o.tglKirim,
          Tgl_Terima: o.tglTerima,
          Qty_Plan: (o.unitIdsPlanned || []).length,
          Qty_Kirim: o.qtySent,
          Qty_Terima: o.qtyReceived,
          Biaya_Total: o.totalCost,
          Unit_IDs_Planned: (o.unitIdsPlanned || []).join(', '),
          Unit_IDs_Sent: (o.unitIdsSent || []).join(', '),
          Unit_IDs_Received: (o.unitIdsReceived || []).join(', '),
          Catatan: o.notes,
        })),
      },
      {
        name: 'Unit_Status_Final',
        rows: data.toolUnits.map((u) => ({
          Unit_ID: u.unitId,
          Tool_Code: u.toolCode,
          Purchase_Date: u.purchaseDate,
          Current_Status: u.currentStatus,
          Current_Location: u.currentLocation,
          Storage_Area: u.storageArea,
          Current_Machine_ID: u.currentMachineId,
          Current_Vendor_ID: u.currentVendorId,
          Current_Order_ID: u.currentOrderId,
          Current_Cycle_ID: u.currentCycleId,
          Regrind_Count: u.regrindCount,
          Life_No: u.lifeNo,
          Last_Activity: u.lastActivity,
          Last_Event_Date: u.lastEventDate,
          Source: u.source,
          Notes: u.notes,
        })),
      },
      { name: 'Master_Tool', rows: data.toolTypes as unknown as Record<string, unknown>[] },
      { name: 'Master_Machine', rows: data.machines as unknown as Record<string, unknown>[] },
      { name: 'Master_Tool_Machine', rows: data.toolMachines as unknown as Record<string, unknown>[] },
      { name: 'Master_Vendor', rows: data.vendors as unknown as Record<string, unknown>[] },
    ]);
  };

  const handleDownloadExcel = async () => {
    if (downloadingExcel) return;
    setDownloadingExcel(true);
    try {
      const fileName = 'BladeTrack_Migrasi_Clean_2026-12-05.xlsx';
      let bytes: Uint8Array | null = null;

      try {
        const base = import.meta.env.BASE_URL || '/';
        const res = await fetch(`${base}data/${fileName}?v=2`, { cache: 'no-store' });
        if (res.ok) {
          const buf = new Uint8Array(await res.arrayBuffer());
          // Valid XLSX is a ZIP archive starting with PK (0x50 0x4B)
          if (buf.length > 1024 && buf[0] === 0x50 && buf[1] === 0x4b) {
            bytes = buf;
          }
        }
      } catch {
        bytes = null;
      }

      if (!bytes) {
        const payload = fullInfo || (await fetchFullMigrationJson());
        bytes = await buildWorkbookBytesFromPayload(payload);
      }

      const copy = new Uint8Array(bytes.byteLength);
      copy.set(bytes);
      const blob = new Blob([copy.buffer], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      notify(`File ${fileName} berhasil diunduh (${Math.round(bytes.byteLength / 1024)} KB).`, 'success');
    } catch (err) {
      notify(formatUserError(err, 'Gagal membuat file Excel.'), 'error');
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await saveSystemSettings(formSettings, profile?.displayName);
      notify('Pengaturan sistem & kebijakan operasional disimpan.', 'success');
      await refreshSettings();
    } catch (err) {
      notify(formatUserError(err, 'Gagal menyimpan pengaturan.'), 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  return (
    <div className="space-y-5">
      <PageHeader
        title="Administrasi & Data"
        subtitle="Kelola sinkronisasi Google Sheets, batas waktu & SLA, kebijakan persetujuan/offline, pengguna, dan riwayat audit."
        actions={
          <SegmentedTabs
            ariaLabel="Navigasi Administrasi"
            value={tab}
            onChange={(next) => setTab(next)}
            tabs={[
              { id: 'import', label: 'Impor Master' },
              { id: 'settings', label: 'Pengaturan' },
              ...(isAdmin ? [{ id: 'users' as const, label: 'Pengguna' }] : []),
              { id: 'id-corrections', label: 'Koreksi ID' },
              ...(canViewAudit ? [{ id: 'audit' as const, label: 'Riwayat Audit' }] : []),
            ]}
          />
        }
      />

      {/* Tab: Impor Master & Full Clean Migration */}
      {tab === 'import' && (
        <div className="space-y-4 max-w-4xl">
          {/* Compact Firestore Record Summary Bar */}
          <div className="exec-card p-5 space-y-3.5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Ringkasan Data Sistem Saat Ini
              </div>
              {settings.masterImported && (
                <div className="flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    Impor terakhir: <span className="font-mono">{settings.masterImportMode}</span> ·{' '}
                    {settings.masterImportedAt || '—'}
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 border-t border-slate-100 dark:border-[#1E2D45] pt-3 text-xs">
              {[
                { label: 'Jenis Alat', seed: fullInfo?.counts.toolTypes ?? 72, live: toolTypes.length },
                { label: 'Unit', seed: fullInfo?.counts.toolUnits ?? 610, live: toolUnits.length },
                { label: 'Mesin', seed: fullInfo?.counts.machines ?? 19, live: machines.length },
                { label: 'Relasi', seed: fullInfo?.counts.toolMachines ?? 87, live: toolMachines.length },
                { label: 'Vendor', seed: fullInfo?.counts.vendors ?? 4, live: vendors.length },
                { label: 'Order Asah', seed: fullInfo?.counts.regrindOrders ?? 251, live: liveCounts.regrindOrders },
                { label: 'Riwayat Transaksi', seed: fullInfo?.counts.movementLogs ?? 1761, live: liveCounts.movementLogs },
              ].map((c) => (
                <div key={c.label}>
                  <div className="text-slate-500 dark:text-slate-400 text-[11px] truncate">{c.label}</div>
                  <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                    {c.live}{' '}
                    <span className="text-xs font-normal text-slate-500 dark:text-slate-400">
                      / {c.seed}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {liveCounts.movementLogs > 0 && (
              <div className="flex items-start gap-2 border-t border-slate-100 dark:border-[#1E2D45] pt-3 text-xs text-amber-800 dark:text-amber-300">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <strong>Catatan Snapshot:</strong> Koleksi{' '}
                  <span className="font-mono">movementLogs</span> bersifat append-only ({liveCounts.movementLogs}{' '}
                  log aktif). Untuk mengganti histori lama secara total, hapus koleksi{' '}
                  <span className="font-mono">movementLogs</span>,{' '}
                  <span className="font-mono">regrindOrders</span>, dan{' '}
                  <span className="font-mono">toolUnits</span> di Firebase Console sebelum menjalankan Impor Hasil.
                </div>
              </div>
            )}

            {progress && (
              <div className="space-y-1.5 border-t border-slate-100 dark:border-[#1E2D45] pt-3">
                <div className="flex justify-between font-mono text-xs text-slate-600 dark:text-slate-400">
                  <span>{progress.stage}</span>
                  <span className="tabular-nums">
                    {progress.done}/{progress.total} (
                    {Math.round((progress.done / Math.max(1, progress.total)) * 100)}%)
                  </span>
                </div>
                <div className="h-2 w-full rounded bg-slate-200 dark:bg-[#0B1220] overflow-hidden">
                  <div
                    className="h-full bg-[var(--accent-primary)] transition-all"
                    style={{
                      width: `${Math.min(100, Math.round((progress.done / Math.max(1, progress.total)) * 100))}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Card 1 (Primary): Tarik & Audit Langsung dari Google Sheets */}
          <div className="exec-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <Sparkles className="h-5 w-5 text-blue-600 dark:text-cyan-400 mt-0.5 shrink-0" aria-hidden="true" />
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      1. Tarik &amp; Audit Langsung dari Google Sheets
                    </h2>
                    <span className="font-mono text-xs font-medium text-blue-700 dark:text-cyan-400">
                      · Akses Baca Saja
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600 dark:text-slate-300">
                    Ambil tab spreadsheet lama langsung dari akun Google Anda, audit &amp; rekonsiliasi status hingga 0 error, lalu unduh Excel bersih atau impor ke BladeTrack.
                  </p>
                </div>
              </div>

              {sheetsConnected ? (
                <div className="flex items-center gap-2 text-xs shrink-0">
                  <span className="inline-flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400 font-medium">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span className="max-w-[180px] truncate">{sheetsAccountEmail || 'Google Terhubung'}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      disconnectGoogleSheets();
                      setSheetMeta(null);
                      setSheetsAuditResult(null);
                    }}
                    className="exec-touch exec-btn-secondary inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap"
                    title="Putuskan koneksi Google Sheets"
                  >
                    <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
                    Putuskan
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={connectingSheets}
                  onClick={handleConnectSheets}
                  className="exec-touch gsi-material-button inline-flex items-center gap-2.5 rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-white dark:bg-[#0B1220] px-4 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 shadow-2xs hover:bg-slate-50 dark:hover:bg-[#16233A] disabled:opacity-50 shrink-0 cursor-pointer whitespace-nowrap"
                >
                  <svg className="h-4 w-4 shrink-0" viewBox="0 0 48 48" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
                    />
                    <path
                      fill="#34A853"
                      d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
                    />
                  </svg>
                  <span>
                    {connectingSheets ? 'Menghubungkan...' : 'Hubungkan Google Sheets'}
                  </span>
                </button>
              )}
            </div>

            {sheetsConnected && (
              <div className="space-y-4 border-t border-slate-200 dark:border-[#1E2D45] pt-4 text-xs">
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    type="text"
                    aria-label="Link atau ID Google Spreadsheet"
                    value={sheetUrlInput}
                    onChange={(e) => setSheetUrlInput(e.target.value)}
                    placeholder="Tempel link Google Sheets (https://docs.google.com/spreadsheets/d/...) atau ID Spreadsheet"
                    className="flex-1 rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="button"
                    disabled={loadingSheetMeta || !sheetUrlInput.trim()}
                    onClick={handleLoadSpreadsheetTabs}
                    className="exec-touch inline-flex items-center justify-center gap-2 rounded-xl exec-btn-primary px-4 py-2 font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {loadingSheetMeta ? 'Memuat Tab...' : 'Muat Daftar Tab'}
                  </button>
                </div>

                {sheetMeta && (
                  <div className="space-y-4 border-t border-slate-200 dark:border-[#1E2D45] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {sheetMeta.title}
                        </div>
                        <div className="text-xs text-slate-600 dark:text-slate-400">
                          {sheetMeta.sheets.length} tab terdeteksi · Sesuaikan pemetaan tab bila diperlukan:
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={auditingSheets || !sheetMapping.movementsTab}
                        onClick={handleRunSheetsAudit}
                        className="exec-touch inline-flex items-center gap-2 rounded-xl exec-btn-primary px-4 py-2 font-semibold whitespace-nowrap disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${auditingSheets ? 'animate-spin' : ''}`} />
                        {auditingSheets ? 'Mengaudit Data...' : 'Tarik & Audit Seluruh Data'}
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      {(
                        [
                          { key: 'movementsTab', label: 'Tool Movements *' },
                          { key: 'toolsTab', label: 'Master Tools' },
                          { key: 'unitsTab', label: 'Master Tool Units' },
                          { key: 'regrindTab', label: 'Pengajuan / Kontrol Asah' },
                          { key: 'machinesTab', label: 'Master Mesin' },
                          { key: 'toolMachinesTab', label: 'Relasi Tool–Mesin' },
                          { key: 'vendorsTab', label: 'Master Vendor' },
                          { key: 'dashboardTab', label: 'Dashboard Stok (Verifikasi Saldo)' },
                        ] as const
                      ).map((field) => (
                        <div key={field.key}>
                          <label
                            htmlFor={`sheet-map-${field.key}`}
                            className="block text-xs text-slate-600 dark:text-slate-400 mb-1"
                          >
                            {field.label}
                          </label>
                          <select
                            id={`sheet-map-${field.key}`}
                            value={sheetMapping[field.key]}
                            onChange={(e) =>
                              setSheetMapping((prev) => ({ ...prev, [field.key]: e.target.value }))
                            }
                            className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-xs text-slate-900 dark:text-slate-100"
                          >
                            <option value="">— Tidak Ada / Gunakan Baseline —</option>
                            {sheetMeta.sheets.map((s) => (
                              <option key={s.sheetId} value={s.title}>
                                {s.title}
                              </option>
                            ))}
                          </select>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {sheetsAuditResult && (() => {
                  const matchedAuditChanges = (sheetsAuditResult.payload.auditChanges || []).filter(
                    (row) => {
                      const q = auditSearch.trim().toLowerCase();
                      if (!q) return true;
                      return (
                        row.unitId.toLowerCase().includes(q) ||
                        row.category.toLowerCase().includes(q) ||
                        row.detail.toLowerCase().includes(q)
                      );
                    }
                  );
                  const filteredAuditChanges = sortByKey(
                    matchedAuditChanges,
                    auditChangesSort.sort,
                    (row, key) => row[key]
                  ).slice(0, 60);

                  return (
                    <div className="space-y-4 border-t border-slate-200 dark:border-[#1E2D45] pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                          Hasil Audit &amp; Rekonsiliasi Langsung
                        </div>
                        <span
                          className={`font-mono text-xs font-semibold ${
                            sheetsAuditResult.payload.verifierErrors === 0
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-rose-700 dark:text-rose-400'
                          }`}
                        >
                          Verifier: {sheetsAuditResult.payload.verifierErrors} error
                        </span>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 border-t border-slate-100 dark:border-[#1E2D45] pt-3">
                        {[
                          {
                            label: 'Transaksi Mentah',
                            value: sheetsAuditResult.payload.summary.rawLegacyMovements,
                          },
                          {
                            label: 'Log Bersih',
                            value: sheetsAuditResult.payload.counts.movementLogs,
                          },
                          {
                            label: 'Unit Fisik',
                            value: sheetsAuditResult.payload.counts.toolUnits,
                          },
                          {
                            label: 'Master Jenis Alat',
                            value: sheetsAuditResult.payload.counts.toolTypes,
                          },
                          {
                            label: 'Order Asah (Batch)',
                            value: sheetsAuditResult.payload.counts.regrindOrders,
                          },
                          {
                            label: 'Catatan Audit',
                            value: sheetsAuditResult.payload.counts.auditChanges,
                          },
                        ].map((stat) => (
                          <div key={stat.label}>
                            <div className="text-[11px] text-slate-500 dark:text-slate-400">{stat.label}</div>
                            <div className="mt-0.5 font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                              {stat.value}
                            </div>
                          </div>
                        ))}
                      </div>

                      {(() => {
                        const kirimCount = sheetsAuditResult.payload.movementLogs.filter(
                          (l) => l.activity === 'KIRIM KE VENDOR ASAH'
                        ).length;
                        const selesaiCount = sheetsAuditResult.payload.movementLogs.filter(
                          (l) => l.activity === 'SELESAI DIASAH'
                        ).length;
                        const unitSt = sheetsAuditResult.payload.summary.unitFinalStatus;
                        const ordSt = sheetsAuditResult.payload.summary.regrindOrderStatus;
                        const inVendorOrd = (ordSt.DI_VENDOR ?? 0) + (ordSt.PARSIAL ?? 0);
                        return (
                          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 border-t border-slate-100 dark:border-[#1E2D45] pt-3">
                            <div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">Kirim Asah (Unit)</div>
                              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {kirimCount}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">Selesai Asah (Unit)</div>
                              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                                {selesaiCount}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">Menunggu Asah</div>
                              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-amber-700 dark:text-amber-300">
                                {unitSt['MENUNGGU ASAH'] ?? 0}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">Sedang Di Vendor</div>
                              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-indigo-700 dark:text-indigo-400">
                                {unitSt.DIASAH ?? 0}
                              </div>
                            </div>
                            <div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                                Order (Selesai / Proses / Draft)
                              </div>
                              <div className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                                {ordSt.SELESAI ?? 0} / {inVendorOrd} / {ordSt.DRAFT ?? 0}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {sheetsAuditResult.findings.length > 0 && (
                        <div className="space-y-2">
                          <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Ringkasan Temuan Audit
                          </div>
                          <div className="divide-y divide-slate-200 dark:divide-[#1E2D45] border-t border-b border-slate-200 dark:border-[#1E2D45]">
                            {sheetsAuditResult.findings.map((f) => (
                              <div key={f.id} className="py-2.5 flex items-start gap-2.5">
                                {f.severity === 'warning' ? (
                                  <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                                ) : (
                                  <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
                                )}
                                <div>
                                  <div className="font-semibold text-slate-900 dark:text-slate-100">
                                    {f.title}
                                  </div>
                                  <div className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                                    {f.detail}
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {(sheetsAuditResult.payload.auditChanges?.length || 0) > 0 && (
                        <div className="space-y-2">
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                              Pratinjau Audit Perubahan (
                              {sheetsAuditResult.payload.auditChanges?.length || 0} baris)
                            </div>
                            <SearchInput
                              value={auditSearch}
                              onChange={setAuditSearch}
                              ariaLabel="Cari perubahan audit Google Sheets"
                              placeholder="Cari ID Unit atau kategori..."
                              className="w-full sm:w-64"
                            />
                          </div>

                          {/* Mobile cards */}
                          <div className="md:hidden max-h-72 overflow-y-auto divide-y divide-slate-200 dark:divide-[#1E2D45] rounded-xl border border-slate-200 dark:border-[#1E2D45]">
                            {filteredAuditChanges.map((row, idx) => (
                              <div key={`${row.category}-${row.unitId}-${idx}`} className="p-3 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-mono text-xs font-semibold text-slate-900 dark:text-slate-100">
                                    {row.unitId}
                                  </span>
                                  <span className="font-mono text-xs text-slate-600 dark:text-slate-400">
                                    {row.action}
                                  </span>
                                </div>
                                <div className="font-mono text-xs text-slate-600 dark:text-slate-400">
                                  {row.category}
                                </div>
                                <p className="text-xs text-slate-700 dark:text-slate-300">{row.detail}</p>
                              </div>
                            ))}
                          </div>

                          {/* Desktop table */}
                          <div className="hidden md:block max-h-60 overflow-auto rounded-xl border border-slate-200 dark:border-[#1E2D45]">
                            <table className="w-full text-left text-xs">
                              <thead className="sticky top-0 whitespace-nowrap">
                                <tr>
                                  <SortableTh label="Kategori" sortKey="category" sort={auditChangesSort.sort} onSort={auditChangesSort.toggleSort} className="px-3 py-2" />
                                  <SortableTh label="Unit / Kode" sortKey="unitId" sort={auditChangesSort.sort} onSort={auditChangesSort.toggleSort} className="px-3 py-2" />
                                  <SortableTh label="Aksi" sortKey="action" sort={auditChangesSort.sort} onSort={auditChangesSort.toggleSort} className="px-3 py-2" />
                                  <SortableTh label="Detail Perbaikan" sortKey="detail" sort={auditChangesSort.sort} onSort={auditChangesSort.toggleSort} className="px-3 py-2" />
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                                {filteredAuditChanges.map((row, idx) => (
                                  <tr
                                    key={`${row.category}-${row.unitId}-${idx}`}
                                    className="hover:bg-slate-50 dark:hover:bg-[#16233A]"
                                  >
                                    <td className="px-3 py-1.5 font-mono text-xs whitespace-nowrap">
                                      {row.category}
                                    </td>
                                    <td className="px-3 py-1.5 font-mono text-xs font-semibold whitespace-nowrap">
                                      {row.unitId}
                                    </td>
                                    <td className="px-3 py-1.5 font-mono text-xs whitespace-nowrap">
                                      {row.action}
                                    </td>
                                    <td className="px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300">
                                      {row.detail}
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-3 pt-1">
                        <button
                          type="button"
                          disabled={downloadingExcel}
                          onClick={handleDownloadAuditedExcel}
                          className="exec-touch exec-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                        >
                          <Download className="h-4 w-4" aria-hidden="true" />
                          {downloadingExcel
                            ? 'Menyiapkan Excel...'
                            : 'Download Excel (.xlsx) Hasil Audit (9 Sheet)'}
                        </button>

                        {isAdmin && (
                          <button
                            type="button"
                            disabled={
                              Boolean(importing) || sheetsAuditResult.payload.verifierErrors > 0
                            }
                            onClick={() => setConfirmImport('sheets')}
                            className="exec-touch inline-flex items-center gap-2 rounded-xl exec-btn-primary px-5 py-2.5 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                          >
                            <History className="h-4 w-4" aria-hidden="true" />
                            {importing === 'sheets'
                              ? 'Mengimpor Hasil Audit ke Firestore...'
                              : `Impor Hasil Audit ke Firestore (${
                                  sheetsAuditResult.payload.counts.toolTypes +
                                  sheetsAuditResult.payload.counts.toolUnits +
                                  sheetsAuditResult.payload.counts.machines +
                                  sheetsAuditResult.payload.counts.toolMachines +
                                  sheetsAuditResult.payload.counts.vendors +
                                  sheetsAuditResult.payload.counts.regrindOrders +
                                  sheetsAuditResult.payload.counts.movementLogs
                                } record)`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })()}
              </div>
            )}
          </div>

          {/* Card 2 (Collapsible): Paket Migrasi Full Clean (Bawaan) */}
          <div className="exec-card overflow-hidden">
            <button
              type="button"
              aria-expanded={showFullCleanPkg}
              onClick={() => setShowFullCleanPkg((prev) => !prev)}
              className="w-full px-6 py-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-50/70 dark:hover:bg-[#16233A]/60 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <FileSpreadsheet className="h-5 w-5 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                      2. Paket Migrasi Full Clean (Bawaan)
                    </span>
                    <span className="font-mono text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                      · {fullInfo?.verifierErrors ?? 0} error
                    </span>
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Snapshot bersih bawaan ({fullInfo?.counts.movementLogs ?? 1761} movement log, {fullInfo?.counts.regrindOrders ?? 251} order asah) siap unduh Excel atau impor ulang.
                  </p>
                </div>
              </div>
              {showFullCleanPkg ? (
                <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
              )}
            </button>

            {showFullCleanPkg && (
              <div className="px-6 pb-6 pt-3 border-t border-slate-100 dark:border-[#1E2D45] space-y-4">
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Seluruh <strong>1.730 baris</strong> transaksi lama sudah direkonstruksi menjadi{' '}
                  <strong>{fullInfo?.counts.movementLogs ?? 1761} baris valid</strong> (3 baris
                  sampah/duplikat dihapus, 34 bridge event disisipkan) dan{' '}
                  <strong>{fullInfo?.counts.regrindOrders ?? 251} order asah</strong>. Mesin ambigu diisi{' '}
                  <span className="font-mono">LEGACY-UNKNOWN</span> dan setiap perubahan dicatat di sheet{' '}
                  <span className="font-mono">Audit_Perubahan</span>.
                </p>

                {fullInfo && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs border-t border-slate-100 dark:border-[#1E2D45] pt-3">
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">MIGRASI_ASLI</div>
                      <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {fullInfo.summary.bySource.MIGRASI_ASLI ?? 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">MIGRASI_DILENGKAPI</div>
                      <div className="font-mono text-sm font-bold tabular-nums text-amber-800 dark:text-amber-300">
                        {fullInfo.summary.bySource.MIGRASI_DILENGKAPI ?? 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">MIGRASI_REKONSTRUKSI</div>
                      <div className="font-mono text-sm font-bold tabular-nums text-sky-700 dark:text-sky-400">
                        {fullInfo.summary.bySource.MIGRASI_REKONSTRUKSI ?? 0}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">Catatan Audit</div>
                      <div className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-slate-100">
                        {fullInfo.counts.auditChanges} baris
                      </div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    disabled={downloadingExcel}
                    onClick={handleDownloadExcel}
                    className="exec-touch exec-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    {downloadingExcel
                      ? 'Menyiapkan Excel (.xlsx)...'
                      : 'Download Excel (.xlsx) Bersih + Audit Perubahan (9 Sheet)'}
                  </button>

                  {isAdmin && (
                    <button
                      type="button"
                      disabled={Boolean(importing) || !fullInfo}
                      onClick={() => setConfirmImport('full')}
                      className="exec-touch inline-flex items-center gap-2 rounded-xl exec-btn-primary px-5 py-2.5 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <History className="h-4 w-4" aria-hidden="true" />
                      {importing === 'full'
                        ? 'Mengimpor Full Clean ke Firestore...'
                        : `Impor Full Clean (${
                            fullInfo
                              ? fullInfo.counts.toolTypes +
                                fullInfo.counts.toolUnits +
                                fullInfo.counts.machines +
                                fullInfo.counts.toolMachines +
                                fullInfo.counts.vendors +
                                fullInfo.counts.regrindOrders +
                                fullInfo.counts.movementLogs
                              : 2804
                          } record)`}
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Karena koleksi <span className="font-mono">movementLogs</span> bersifat append-only, transaksi yang sudah tersimpan otomatis dilewati jika dijalankan ulang.
                </p>
              </div>
            )}
          </div>

          {/* Card 3 (Collapsible): Reset / Muat Master Saja */}
          <div className="exec-card overflow-hidden">
            <button
              type="button"
              aria-expanded={showMasterOnlyPkg}
              onClick={() => setShowMasterOnlyPkg((prev) => !prev)}
              className="w-full px-6 py-4 flex items-center justify-between gap-3 text-left cursor-pointer hover:bg-slate-50/70 dark:hover:bg-[#16233A]/60 transition-colors"
            >
              <div className="flex items-start gap-3 min-w-0">
                <Database className="h-5 w-5 text-slate-600 dark:text-slate-400 mt-0.5 shrink-0" aria-hidden="true" />
                <div className="min-w-0">
                  <div className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                    3. Reset / Muat Master Saja (777 record)
                  </div>
                  <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                    Impor data master tanpa histori lama — gunakan untuk mulai bersih atau stock opname dari awal.
                  </p>
                </div>
              </div>
              {showMasterOnlyPkg ? (
                <ChevronUp className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
              )}
            </button>

            {showMasterOnlyPkg && (
              <div className="px-6 pb-6 pt-3 border-t border-slate-100 dark:border-[#1E2D45]">
                {isAdmin ? (
                  <div className="space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <label
                        className={`rounded-xl border p-3.5 cursor-pointer ${
                          importMode === 'ACTUAL_STATUS'
                            ? 'border-blue-500 bg-blue-500/8 dark:bg-cyan-500/10'
                            : 'border-slate-200 dark:border-[#1E2D45]'
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold">
                          <input
                            type="radio"
                            checked={importMode === 'ACTUAL_STATUS'}
                            onChange={() => setImportMode('ACTUAL_STATUS')}
                            className="accent-blue-600"
                          />
                          Status Aktual Sheet
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 pl-5">
                          Membawa status terakhir (434 SIAP PAKAI, 102 DIPAKAI, 37 DIASAH, 37 MENUNGGU
                          ASAH), jumlah Regrind, dan mesin/vendor terakhir.
                        </p>
                      </label>

                      <label
                        className={`rounded-xl border p-3.5 cursor-pointer ${
                          importMode === 'RESET_READY'
                            ? 'border-blue-500 bg-blue-500/8 dark:bg-cyan-500/10'
                            : 'border-slate-200 dark:border-[#1E2D45]'
                        }`}
                      >
                        <div className="flex items-center gap-2 font-semibold">
                          <input
                            type="radio"
                            checked={importMode === 'RESET_READY'}
                            onChange={() => setImportMode('RESET_READY')}
                            className="accent-blue-600"
                          />
                          Reset Semua ke SIAP PAKAI
                        </div>
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 pl-5">
                          Semua 610 unit dimulai di GUDANG (SIAP PAKAI, Regrind 0) — cocok untuk stock
                          opname ulang dari awal.
                        </p>
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={Boolean(importing) || !seedInfo}
                      onClick={() => setConfirmImport('master')}
                      className="exec-touch exec-btn-secondary inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      <Database className="h-4 w-4" aria-hidden="true" />
                      {importing === 'master'
                        ? 'Mengimpor Master Data...'
                        : 'Impor Master Saja (777 record)'}
                    </button>
                  </div>
                ) : (
                  <p className="text-xs text-slate-600 dark:text-slate-400">
                    Hanya Admin Sistem yang dapat menjalankan impor massal ke Firestore.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Tab: Settings & Feature Flags */}
      {tab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="exec-card bg-white dark:bg-[#111B2E] p-6 space-y-5 max-w-2xl text-xs"
        >
          <div className="space-y-3">
            <h2 className="font-display text-sm font-semibold flex items-center gap-2">
              <Shield className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
              Kebijakan Persetujuan &amp; Mode Offline
            </h2>

            <label
              htmlFor="setting-require-spv"
              className="flex items-start justify-between gap-4 rounded-md border border-slate-200 dark:border-[#1E2D45] p-3.5 cursor-pointer"
            >
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Wajib Persetujuan Warehouse SPV
                </div>
                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                  Jika aktif, transaksi SCRAP / RUSAK, LOLOS CEK KARAT, dan DIALIHKAN KE ASAH dari
                  operator akan masuk ke Antrean Persetujuan SPV sebelum mengubah status resmi alat.
                </p>
              </div>
              <input
                id="setting-require-spv"
                type="checkbox"
                disabled={!isSpv}
                checked={formSettings.requireSpvApproval}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, requireSpvApproval: e.target.checked })
                }
                className="h-4 w-4 mt-1 shrink-0 accent-blue-600"
              />
            </label>

            <label
              htmlFor="setting-enable-offline"
              className="flex items-start justify-between gap-4 rounded-md border border-slate-200 dark:border-[#1E2D45] p-3.5 cursor-pointer"
            >
              <div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  Izinkan Simpan Transaksi Saat Offline
                </div>
                <p className="text-slate-600 dark:text-slate-400 mt-0.5">
                  Jika aktif, operator dapat menyimpan transaksi sementara di perangkat saat koneksi internet
                  terputus. Status resmi baru berubah setelah sinkronisasi &amp; validasi sistem.
                </p>
              </div>
              <input
                id="setting-enable-offline"
                type="checkbox"
                disabled={!isSpv}
                checked={formSettings.enableOfflineQueue}
                onChange={(e) =>
                  setFormSettings({ ...formSettings, enableOfflineQueue: e.target.checked })
                }
                className="h-4 w-4 mt-1 shrink-0 accent-blue-600"
              />
            </label>
          </div>

          <div className="border-t border-slate-200 dark:border-[#1E2D45] pt-4 space-y-3">
            <h2 className="font-display text-sm font-semibold">Parameter Operasional &amp; Batas SLA</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label
                  htmlFor="setting-waiting-aging"
                  className="block text-slate-600 dark:text-slate-400 mb-1"
                >
                  Batas Tunggu Kirim Asah (hari)
                </label>
                <input
                  id="setting-waiting-aging"
                  type="number"
                  disabled={!isSpv}
                  value={formSettings.waitingAgingLimitDays}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, waitingAgingLimitDays: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="setting-vendor-aging"
                  className="block text-slate-600 dark:text-slate-400 mb-1"
                >
                  Batas Maksimal Proses Vendor (hari)
                </label>
                <input
                  id="setting-vendor-aging"
                  type="number"
                  disabled={!isSpv}
                  value={formSettings.vendorAgingLimitDays}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, vendorAgingLimitDays: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="setting-usage-window"
                  className="block text-slate-600 dark:text-slate-400 mb-1"
                >
                  Rentang Hitung Pemakaian (hari)
                </label>
                <input
                  id="setting-usage-window"
                  type="number"
                  disabled={!isSpv}
                  value={formSettings.usageWindowDays}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, usageWindowDays: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="setting-z-service"
                  className="block text-slate-600 dark:text-slate-400 mb-1"
                >
                  Faktor Layanan Stok / Z-Score (95% = 1.65)
                </label>
                <input
                  id="setting-z-service"
                  type="number"
                  step="0.01"
                  disabled={!isSpv}
                  value={formSettings.zServiceLevel}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, zServiceLevel: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="setting-min-safety"
                  className="block text-slate-600 dark:text-slate-400 mb-1"
                >
                  Stok Pengaman Minimal (unit)
                </label>
                <input
                  id="setting-min-safety"
                  type="number"
                  disabled={!isSpv}
                  value={formSettings.minSafetyStock}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, minSafetyStock: Number(e.target.value) })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
              <div>
                <label
                  htmlFor="setting-cutover-date"
                  className="block text-slate-600 dark:text-slate-400 mb-1"
                >
                  Tanggal Cutover
                </label>
                <input
                  id="setting-cutover-date"
                  type="date"
                  disabled={!isSpv}
                  value={formSettings.cutoverDate}
                  onChange={(e) =>
                    setFormSettings({ ...formSettings, cutoverDate: e.target.value })
                  }
                  className="w-full rounded border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-1.5 font-mono"
                />
              </div>
            </div>
          </div>

          {isSpv ? (
            <button
              type="submit"
              disabled={savingSettings}
              className="exec-touch inline-flex items-center gap-2 rounded-xl exec-btn-primary px-4 py-2 font-semibold cursor-pointer"
            >
              <Save className="h-3.5 w-3.5" />
              {savingSettings ? 'Menyimpan...' : 'Simpan Pengaturan'}
            </button>
          ) : (
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Hanya Admin Sistem atau Warehouse SPV yang dapat mengubah pengaturan &amp; kebijakan sistem.
            </p>
          )}
        </form>
      )}

      {/* Tab: Users & Roles */}
      {tab === 'users' && isAdmin && (
        <div className="exec-card bg-white dark:bg-[#111B2E] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2D45] flex items-center justify-between text-xs">
            <span className="font-semibold flex items-center gap-2">
              <Users className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
              Pengguna Terdaftar ({users.length})
            </span>
            <button
              type="button"
              aria-label="Segarkan daftar pengguna"
              onClick={() => {
                setLoadingSub(true);
                fetchAllUsers()
                  .then(setUsers)
                  .catch((err) => notify(formatUserError(err, 'Gagal memuat daftar pengguna.'), 'error'))
                  .finally(() => setLoadingSub(false));
              }}
              className="exec-touch inline-flex items-center justify-center rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-cyan-400 cursor-pointer"
            >
              <RefreshCw className={`h-4 w-4 ${loadingSub ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-slate-200 dark:divide-[#1E2D45]">
            {users.length > 1 && (
              <div className="p-2.5">
                <MobileSortBar
                  ariaLabel="Urutkan daftar pengguna"
                  sort={usersSort.sort}
                  onSelectKey={usersSort.setSortKey}
                  onToggleDir={() => usersSort.sort.key && usersSort.toggleSort(usersSort.sort.key)}
                  options={[
                    { key: 'displayName', label: 'Nama / Email' },
                    { key: 'plant', label: 'Area / Plant' },
                    { key: 'role', label: 'Peran Akses' },
                    { key: 'active', label: 'Status Aktif' },
                  ]}
                />
              </div>
            )}
            {sortedUsers.map((u) => (
              <div key={u.uid} className="p-4 space-y-3 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {u.displayName}
                    </div>
                    <div className="font-mono text-xs text-slate-600 dark:text-slate-400 truncate">
                      {u.email}
                    </div>
                  </div>
                  <span className="font-mono text-xs text-slate-600 dark:text-slate-400 shrink-0">
                    {u.plant || 'RDJ-01'}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 items-center">
                  <select
                    aria-label={`Ubah role ${u.displayName || u.email}`}
                    value={u.role}
                    disabled={u.uid === profile?.uid}
                    onChange={(e) => void handleUserRoleChange(u, e.target.value as UserRole)}
                    className="w-full rounded-lg border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-2.5 py-2 text-xs disabled:opacity-50"
                  >
                    {(Object.keys(ROLE_LABELS) as UserRole[]).map((rk) => (
                      <option key={rk} value={rk}>
                        {ROLE_LABELS[rk]}
                      </option>
                    ))}
                  </select>
                  <div className="flex items-center justify-between gap-3">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        aria-label={`Aktifkan akun ${u.displayName || u.email}`}
                        disabled={u.uid === profile?.uid}
                        checked={u.active}
                        onChange={(e) => void handleUserActiveToggle(u, e.target.checked)}
                        className="h-4 w-4 accent-blue-600"
                      />
                      <span className="text-slate-700 dark:text-slate-300">Akun Aktif</span>
                    </label>
                    {u.uid !== profile?.uid && !u.active ? (
                      <button
                        type="button"
                        onClick={() => setDeleteUserTarget(u)}
                        className="exec-touch inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-500/20 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Hapus
                      </button>
                    ) : (
                      <span className="text-xs text-slate-600 dark:text-slate-400">
                        {u.uid === profile?.uid ? 'Anda' : 'Aktif'}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="Nama / Email" sortKey="displayName" sort={usersSort.sort} onSort={usersSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Area / Plant" sortKey="plant" sort={usersSort.sort} onSort={usersSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Peran Akses" sortKey="role" sort={usersSort.sort} onSort={usersSort.toggleSort} className="px-4 py-2.5" />
                  <SortableTh label="Aktif" sortKey="active" sort={usersSort.sort} onSort={usersSort.toggleSort} className="px-4 py-2.5" />
                  <th scope="col" className="px-4 py-2.5 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {sortedUsers.map((u) => (
                  <tr key={u.uid}>
                    <td className="px-4 py-2.5">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{u.displayName}</div>
                      <div className="font-mono text-xs text-slate-600 dark:text-slate-400">{u.email}</div>
                    </td>
                    <td className="px-4 py-2.5 font-mono">{u.plant || 'RDJ-01'}</td>
                    <td className="px-4 py-2.5">
                      <select
                        aria-label={`Ubah role ${u.displayName || u.email}`}
                        value={u.role}
                        disabled={u.uid === profile?.uid}
                        onChange={(e) => void handleUserRoleChange(u, e.target.value as UserRole)}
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
                        aria-label={`Aktifkan akun ${u.displayName || u.email}`}
                        disabled={u.uid === profile?.uid}
                        checked={u.active}
                        onChange={(e) => void handleUserActiveToggle(u, e.target.checked)}
                        className="accent-blue-600"
                      />
                    </td>
                    <td className="px-4 py-2.5 text-right">
                      {u.uid !== profile?.uid && !u.active ? (
                        <button
                          type="button"
                          onClick={() => setDeleteUserTarget(u)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-500/30 bg-red-500/10 px-2 py-1 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-500/20 cursor-pointer"
                          title="Hapus akun nonaktif / duplikat"
                        >
                          <Trash2 className="h-3 w-3" />
                          Hapus
                        </button>
                      ) : (
                        <span className="text-xs text-slate-600 dark:text-slate-400">
                          {u.uid === profile?.uid ? 'Anda' : 'Aktif'}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Tab: Audit Logs */}
      {tab === 'audit' && canViewAudit && (
        <div className="exec-card bg-white dark:bg-[#111B2E] overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 dark:border-[#1E2D45] flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold flex items-center gap-2">
              <History className="h-4 w-4 text-blue-600 dark:text-cyan-400" />
              Riwayat Audit ({audits.length} terbaru)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={audits.length === 0}
                onClick={async () => {
                  try {
                    const rows = audits.map((a) => ({
                      Audit_ID: a.auditId,
                      Actor: a.actorName,
                      Actor_UID: a.actorUid,
                      Action: a.action,
                      Collection: a.targetCollection,
                      Target_ID: a.targetId,
                      Outcome: a.outcome,
                      Ringkasan: a.summary,
                    }));
                    await exportRowsToXlsx(rows, 'Audit Log', `Audit_Log_${todayISO()}.xlsx`);
                  } catch (err) {
                    notify(formatUserError(err, 'Gagal mengekspor riwayat audit.'), 'error');
                  }
                }}
                className="exec-touch exec-btn-secondary inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium disabled:opacity-40 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                Ekspor XLSX
              </button>
              <button
                type="button"
                aria-label="Segarkan riwayat audit"
                onClick={() => {
                  setLoadingSub(true);
                  fetchAuditLogs(150)
                    .then(setAudits)
                    .catch((err) => notify(formatUserError(err, 'Gagal memuat riwayat audit.'), 'error'))
                    .finally(() => setLoadingSub(false));
                }}
                className="exec-touch inline-flex items-center justify-center rounded-lg p-1.5 text-slate-600 dark:text-slate-400 hover:text-blue-700 dark:hover:text-cyan-400 cursor-pointer"
                title="Segarkan riwayat audit"
              >
                <RefreshCw className={`h-4 w-4 ${loadingSub ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {/* Mobile cards */}
          <div className="md:hidden divide-y divide-slate-200 dark:divide-[#1E2D45]">
            {audits.length > 1 && (
              <div className="p-2.5">
                <MobileSortBar
                  ariaLabel="Urutkan riwayat audit"
                  sort={auditLogSort.sort}
                  onSelectKey={auditLogSort.setSortKey}
                  onToggleDir={() => auditLogSort.sort.key && auditLogSort.toggleSort(auditLogSort.sort.key)}
                  options={[
                    { key: 'auditId', label: 'ID Audit' },
                    { key: 'actorName', label: 'Pelaku' },
                    { key: 'action', label: 'Aksi' },
                    { key: 'target', label: 'Target' },
                    { key: 'outcome', label: 'Hasil' },
                  ]}
                />
              </div>
            )}
            {sortedAudits.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                {loadingSub ? 'Memuat riwayat audit...' : 'Belum ada catatan audit.'}
              </div>
            ) : (
              sortedAudits.map((a) => (
                <div key={a.auditId} className="p-4 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-semibold text-slate-900 dark:text-slate-100 truncate">
                      {a.action}
                    </span>
                    <span
                      className={`font-mono font-semibold shrink-0 ${
                        a.outcome === 'SUCCESS'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-red-700 dark:text-red-400'
                      }`}
                    >
                      {a.outcome}
                    </span>
                  </div>
                  <div className="text-slate-700 dark:text-slate-300">
                    {a.actorName} ·{' '}
                    <span className="font-mono text-slate-600 dark:text-slate-400">
                      {a.targetCollection}/{a.targetId}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{a.summary}</p>
                </div>
              ))
            )}
          </div>

          {/* Desktop table */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="whitespace-nowrap">
                <tr>
                  <SortableTh label="ID Audit" sortKey="auditId" sort={auditLogSort.sort} onSort={auditLogSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Pelaku" sortKey="actorName" sort={auditLogSort.sort} onSort={auditLogSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Aksi" sortKey="action" sort={auditLogSort.sort} onSort={auditLogSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Target" sortKey="target" sort={auditLogSort.sort} onSort={auditLogSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Hasil" sortKey="outcome" sort={auditLogSort.sort} onSort={auditLogSort.toggleSort} className="px-3 py-2.5" />
                  <SortableTh label="Ringkasan" sortKey="summary" sort={auditLogSort.sort} onSort={auditLogSort.toggleSort} className="px-3 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                {sortedAudits.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                      {loadingSub ? 'Memuat riwayat audit...' : 'Belum ada catatan audit.'}
                    </td>
                  </tr>
                ) : (
                  sortedAudits.map((a) => (
                    <tr key={a.auditId} className="h-9 hover:bg-slate-50 dark:hover:bg-[#16233A]">
                      <td className="px-3 py-2 font-mono text-xs text-slate-600 dark:text-slate-400 whitespace-nowrap">
                        {a.auditId}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">{a.actorName}</td>
                      <td className="px-3 py-2 font-mono whitespace-nowrap">{a.action}</td>
                      <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                        {a.targetCollection}/{a.targetId}
                      </td>
                      <td
                        className={`px-3 py-2 font-mono font-medium whitespace-nowrap ${
                          a.outcome === 'SUCCESS'
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-red-700 dark:text-red-400'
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
        </div>
      )}

      {/* Tab: Koreksi ID (identifierCorrections) */}
      {tab === 'id-corrections' && (
        <div className="space-y-4">
          {canEdit && (
            <form
              onSubmit={handleSaveIdCorrection}
              className="exec-card bg-white dark:bg-[#111B2E] p-4 grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs items-end"
            >
              <div>
                <label htmlFor="corr-old-id" className="block text-slate-600 dark:text-slate-400 mb-1">
                  ID Unit Lama *
                </label>
                <input
                  id="corr-old-id"
                  type="text"
                  required
                  value={corrOldId}
                  onChange={(e) => setCorrOldId(e.target.value.toUpperCase())}
                  placeholder="mis. SB01-099"
                  className="w-full rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label htmlFor="corr-new-id" className="block text-slate-600 dark:text-slate-400 mb-1">
                  ID Unit Resmi (Baru) *
                </label>
                <input
                  id="corr-new-id"
                  type="text"
                  required
                  value={corrNewId}
                  onChange={(e) => setCorrNewId(e.target.value.toUpperCase())}
                  placeholder="mis. SB01-009"
                  className="w-full rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2 font-mono"
                />
              </div>
              <div>
                <label htmlFor="corr-reason" className="block text-slate-600 dark:text-slate-400 mb-1">
                  Alasan Koreksi *
                </label>
                <input
                  id="corr-reason"
                  type="text"
                  required
                  maxLength={200}
                  value={corrReason}
                  onChange={(e) => setCorrReason(e.target.value)}
                  placeholder="Salah cetak stiker / hasil opname"
                  className="w-full rounded-xl border border-slate-300 dark:border-[#1E2D45] bg-slate-50 dark:bg-[#0B1220] px-3 py-2"
                />
              </div>
              <button
                type="submit"
                disabled={savingCorr}
                className="exec-touch rounded-xl exec-btn-primary px-4 py-2 font-semibold disabled:opacity-50 cursor-pointer"
              >
                {savingCorr ? 'Menyimpan...' : 'Simpan Koreksi ID'}
              </button>
            </form>
          )}

          <div className="exec-card bg-white dark:bg-[#111B2E] overflow-hidden">
            {/* Mobile cards */}
            <div className="md:hidden divide-y divide-slate-200 dark:divide-[#1E2D45]">
              {idCorrections.length > 1 && (
                <div className="p-2.5">
                  <MobileSortBar
                    ariaLabel="Urutkan koreksi ID Unit"
                    sort={corrSort.sort}
                    onSelectKey={corrSort.setSortKey}
                    onToggleDir={() => corrSort.sort.key && corrSort.toggleSort(corrSort.sort.key)}
                    options={[
                      { key: 'oldId', label: 'ID Lama' },
                      { key: 'canonicalId', label: 'ID Resmi Baru' },
                      { key: 'correctedDate', label: 'Tanggal' },
                      { key: 'approvedBy', label: 'Disetujui Oleh' },
                    ]}
                  />
                </div>
              )}
              {sortedIdCorrections.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-slate-600 dark:text-slate-400">
                  {loadingSub ? 'Memuat koreksi ID...' : 'Belum ada catatan koreksi ID Unit.'}
                </div>
              ) : (
                sortedIdCorrections.map((c) => (
                  <div key={c.oldId} className="p-4 space-y-1.5 text-xs">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono">
                        <span className="text-slate-500 dark:text-slate-400 line-through">{c.oldId}</span>
                        <span className="font-semibold text-blue-700 dark:text-cyan-400">
                          {c.canonicalId}
                        </span>
                      </div>
                      <span className="font-mono text-slate-600 dark:text-slate-400">
                        {c.correctedDate || '—'}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">{c.reason}</p>
                    <div className="text-slate-600 dark:text-slate-400">
                      Disetujui: {c.approvedBy || '—'}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Desktop table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="whitespace-nowrap">
                  <tr>
                    <SortableTh label="ID Lama" sortKey="oldId" sort={corrSort.sort} onSort={corrSort.toggleSort} className="px-3 py-2.5" />
                    <SortableTh label="ID Resmi Baru" sortKey="canonicalId" sort={corrSort.sort} onSort={corrSort.toggleSort} className="px-3 py-2.5" />
                    <SortableTh label="Alasan" sortKey="reason" sort={corrSort.sort} onSort={corrSort.toggleSort} className="px-3 py-2.5" />
                    <SortableTh label="Tanggal" sortKey="correctedDate" sort={corrSort.sort} onSort={corrSort.toggleSort} className="px-3 py-2.5" />
                    <SortableTh label="Disetujui Oleh" sortKey="approvedBy" sort={corrSort.sort} onSort={corrSort.toggleSort} className="px-3 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-[#1E2D45]">
                  {sortedIdCorrections.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-600 dark:text-slate-400">
                        {loadingSub ? 'Memuat koreksi ID...' : 'Belum ada catatan koreksi ID Unit.'}
                      </td>
                    </tr>
                  ) : (
                    sortedIdCorrections.map((c) => (
                      <tr key={c.oldId} className="h-9 hover:bg-slate-50 dark:hover:bg-[#16233A]">
                        <td className="px-3 py-2 font-mono text-slate-500 dark:text-slate-400 line-through whitespace-nowrap">{c.oldId}</td>
                        <td className="px-3 py-2 font-mono font-semibold text-blue-700 dark:text-cyan-400 whitespace-nowrap">{c.canonicalId}</td>
                        <td className="px-3 py-2 text-slate-700 dark:text-slate-200">{c.reason}</td>
                        <td className="px-3 py-2 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap">{c.correctedDate || '—'}</td>
                        <td className="px-3 py-2 whitespace-nowrap">{c.approvedBy || '—'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      <Modal
        open={Boolean(confirmImport)}
        onClose={() => setConfirmImport(null)}
        closeDisabled={Boolean(importing)}
        size="md"
        title={
          confirmImport === 'full'
            ? 'Konfirmasi Impor Full Clean'
            : confirmImport === 'sheets'
            ? 'Konfirmasi Impor Hasil Audit Google Sheets'
            : 'Konfirmasi Impor Master Data'
        }
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmImport(null)}
              className="exec-touch exec-btn-secondary rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={() => {
                const target = confirmImport;
                setConfirmImport(null);
                if (target === 'full') void handleImportFullClean();
                else if (target === 'sheets') void handleImportSheetsAudit();
                else void handleImportSeed();
              }}
              className="exec-touch rounded-xl exec-btn-primary px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Ya, Jalankan Impor
            </button>
          </div>
        }
      >
        <div className="flex items-start gap-3 text-xs">
          <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
              {confirmImport === 'full'
                ? 'Aksi ini akan menulis batch master data, order asah, dan log migrasi ke Firestore (log yang sudah ada akan dilewati).'
                : confirmImport === 'sheets'
                ? `Aksi ini akan mengimpor hasil audit langsung dari "${
                    sheetsAuditResult?.spreadsheetTitle || 'Google Sheets'
                  }" ke Firestore (movementLog yang sudah ada otomatis dilewati).`
                : `Aksi ini akan menimpa 777 record master data dengan mode "${
                    importMode === 'RESET_READY' ? 'Reset Semua ke SIAP PAKAI' : 'Status Aktual'
                  }".`}
            </p>
            {confirmImport === 'master' && importMode === 'RESET_READY' && (
              <p className="mt-2 rounded-xl border border-rose-500/40 bg-rose-50 dark:bg-rose-950/40 px-3 py-2 text-rose-700 dark:text-rose-300 font-medium">
                Peringatan: seluruh 610 unit akan direset menjadi SIAP PAKAI (Regrind 0) di gudang.
              </p>
            )}
            {(confirmImport === 'full' || confirmImport === 'sheets') && liveCounts.movementLogs > 0 && (
              <p className="mt-2 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 text-amber-800 dark:text-amber-200 font-medium">
                Perhatian: Firestore saat ini sudah berisi {liveCounts.movementLogs} movementLogs append-only. Nomor TRX- yang sudah ada tidak bisa ditimpa (otomatis dilewati). Jika ingin mengganti data lama secara total, hapus dulu koleksi movementLogs di Firebase Console sebelum melanjutkan.
              </p>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(deleteUserTarget)}
        onClose={() => setDeleteUserTarget(null)}
        closeDisabled={deletingUser}
        size="md"
        title="Hapus Akun Nonaktif?"
        footer={
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={deletingUser}
              onClick={() => setDeleteUserTarget(null)}
              className="exec-touch exec-btn-secondary rounded-xl px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Batal
            </button>
            <button
              type="button"
              disabled={deletingUser}
              onClick={async () => {
                if (!deleteUserTarget) return;
                setDeletingUser(true);
                try {
                  await deleteUserAccount(
                    deleteUserTarget.uid,
                    deleteUserTarget.email,
                    profile?.displayName
                  );
                  notify(`Akun ${deleteUserTarget.email} dihapus.`, 'info');
                  setDeleteUserTarget(null);
                  setUsers(await fetchAllUsers());
                } catch (err) {
                  notify(
                    err instanceof Error ? err.message : 'Gagal menghapus akun.',
                    'error'
                  );
                } finally {
                  setDeletingUser(false);
                }
              }}
              className="exec-touch rounded-xl bg-red-600 hover:bg-red-700 text-white px-4 py-2 text-xs font-semibold disabled:opacity-50 cursor-pointer"
            >
              {deletingUser ? 'Menghapus...' : 'Ya, Hapus Akun'}
            </button>
          </div>
        }
      >
        <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
          Profil <strong>{deleteUserTarget?.displayName}</strong> (
          <span className="font-mono">{deleteUserTarget?.email}</span>) akan dihapus dari daftar pengguna BladeTrack. Riwayat transaksi &amp; audit lama tetap aman tersimpan.
        </p>
      </Modal>
    </div>
  );
};
