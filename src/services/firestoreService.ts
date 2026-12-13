import {
  collection,
  deleteDoc,
  doc,
  documentId,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  startAfter,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
  type QueryConstraint,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { extractErrorMessage } from '../lib/errors';
import { sanitizeHttpUrl } from '../lib/security';
import {
  ACTIVITY_RULES,
  DEFAULT_SETTINGS,
  makeCycleId,
  makeId,
  sanitizeId,
  todayISO,
  type ApprovalRequest,
  type AuditLog,
  type IssueCategory,
  type Machine,
  type MovementLog,
  type OfficialActivity,
  type OrderStatus,
  type ProblemAction,
  type RegrindOrder,
  type RegrindRequest,
  type SystemSettings,
  type ToolLocation,
  type ToolMachine,
  type ToolStatus,
  type ToolType,
  type ToolUnit,
  type UserProfile,
  type UserRole,
  type Vendor,
} from '../types/domain';

export async function writeAudit(params: {
  action: string;
  targetCollection: string;
  targetId: string;
  outcome: 'SUCCESS' | 'DENIED' | 'FAILURE';
  summary: string;
  actorName?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const auditId = makeId('AUD');
  try {
    await setDoc(doc(db, 'auditLogs', auditId), {
      auditId,
      actorUid: user.uid,
      actorName: (params.actorName || user.displayName || user.email || 'User').slice(0, 100),
      action: params.action.slice(0, 80),
      targetCollection: params.targetCollection.slice(0, 40),
      targetId: params.targetId.slice(0, 80),
      outcome: params.outcome,
      summary: params.summary.slice(0, 300),
      serverCreatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('Audit log write skipped:', err);
  }
}

// ---------- Settings ----------
export async function fetchSystemSettings(): Promise<SystemSettings> {
  try {
    const snap = await getDoc(doc(db, 'systemSettings', 'global'));
    if (!snap.exists()) return { ...DEFAULT_SETTINGS };
    return { ...DEFAULT_SETTINGS, ...(snap.data() as Partial<SystemSettings>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, 'systemSettings/global');
  }
}

export async function saveSystemSettings(next: SystemSettings, actorName?: string): Promise<void> {
  try {
    await setDoc(doc(db, 'systemSettings', 'global'), {
      usageWindowDays: Number(next.usageWindowDays) || 90,
      zServiceLevel: Number(next.zServiceLevel) || 1.65,
      defaultLeadTimeDays: Number(next.defaultLeadTimeDays) || 30,
      internalLeadTimeDays: Number(next.internalLeadTimeDays) || 3,
      minSafetyStock: Number(next.minSafetyStock) || 1,
      vendorAgingLimitDays: Number(next.vendorAgingLimitDays) || 60,
      waitingAgingLimitDays: Number(next.waitingAgingLimitDays) || 14,
      cutoverDate: (next.cutoverDate || todayISO()).slice(0, 20),
      requireSpvApproval: Boolean(next.requireSpvApproval),
      enableOfflineQueue: Boolean(next.enableOfflineQueue),
      masterImported: Boolean(next.masterImported),
      masterImportMode: (next.masterImportMode || '').slice(0, 30),
      masterImportedAt: (next.masterImportedAt || '').slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'UPDATE_SETTINGS',
      targetCollection: 'systemSettings',
      targetId: 'global',
      outcome: 'SUCCESS',
      summary: `Approval SPV=${next.requireSpvApproval}, OfflineQueue=${next.enableOfflineQueue}, VendorAging=${next.vendorAgingLimitDays}d, WaitAging=${next.waitingAgingLimitDays}d`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'systemSettings/global');
  }
}

// ---------- Master Fetches (bounded, one-time reads for quota efficiency) ----------
export async function fetchAllToolTypes(): Promise<ToolType[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'toolTypes'), orderBy('toolCode', 'asc'), limit(500))
    );
    return snap.docs.map((d) => d.data() as ToolType);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'toolTypes');
  }
}

export async function fetchAllMachines(): Promise<Machine[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'machines'), orderBy('machineId', 'asc'), limit(200))
    );
    return snap.docs.map((d) => d.data() as Machine);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'machines');
  }
}

export async function fetchAllToolMachines(): Promise<ToolMachine[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'toolMachines'), orderBy('id', 'asc'), limit(500))
    );
    return snap.docs.map((d) => d.data() as ToolMachine);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'toolMachines');
  }
}

export async function fetchAllVendors(): Promise<Vendor[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'vendors'), orderBy('vendorId', 'asc'), limit(100))
    );
    return snap.docs.map((d) => d.data() as Vendor);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'vendors');
  }
}

export async function fetchAllToolUnitsPaged(
  pageSize = 500,
  maxPages = 10
): Promise<ToolUnit[]> {
  try {
    const all: ToolUnit[] = [];
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
    for (let page = 0; page < maxPages; page += 1) {
      const constraints: QueryConstraint[] = [orderBy('unitId', 'asc')];
      if (cursor) constraints.push(startAfter(cursor));
      constraints.push(limit(pageSize));
      const snap = await getDocs(query(collection(db, 'toolUnits'), ...constraints));
      snap.docs.forEach((d) => all.push(d.data() as ToolUnit));
      if (snap.docs.length < pageSize) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return all;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'toolUnits');
  }
}

export async function fetchToolUnits(maxDocs = 2000): Promise<ToolUnit[]> {
  const pageSize = Math.min(500, Math.max(1, maxDocs));
  const maxPages = Math.max(1, Math.ceil(maxDocs / pageSize));
  const list = await fetchAllToolUnitsPaged(pageSize, maxPages);
  return list.slice(0, maxDocs);
}

export async function fetchUnitById(unitId: string): Promise<ToolUnit | null> {
  const clean = sanitizeId(unitId);
  if (!clean) return null;
  try {
    const snap = await getDoc(doc(db, 'toolUnits', clean));
    return snap.exists() ? (snap.data() as ToolUnit) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `toolUnits/${clean}`);
  }
}

export async function fetchUnitCount(): Promise<number> {
  try {
    const res = await getCountFromServer(collection(db, 'toolUnits'));
    return res.data().count;
  } catch {
    return 0;
  }
}

const ACTIVITY_ORDER: Record<string, number> = {
  'PEMBELIAN BARU': 1,
  'DIPASANG KE MESIN': 2,
  'KEMBALI KE GUDANG (SIAP)': 3,
  'KEMBALI KE GUDANG (TUMPUL)': 4,
  KARAT: 5,
  'LOLOS CEK KARAT': 6,
  'DIALIHKAN KE ASAH': 7,
  'KIRIM KE VENDOR ASAH': 8,
  'SELESAI DIASAH': 9,
  'SCRAP / RUSAK': 10,
};

function compareLogsDesc(a: MovementLog, b: MovementLog): number {
  const dateCmp = (b.eventDate || '').localeCompare(a.eventDate || '');
  if (dateCmp !== 0) return dateCmp;
  const rgCmp = (Number(b.regrindCountAfter) || 0) - (Number(a.regrindCountAfter) || 0);
  if (rgCmp !== 0) return rgCmp;
  const actCmp = (ACTIVITY_ORDER[b.activity] || 0) - (ACTIVITY_ORDER[a.activity] || 0);
  if (actCmp !== 0) return actCmp;
  return (b.transactionId || '').localeCompare(a.transactionId || '');
}

export interface MovementLogPageResult {
  items: MovementLog[];
  lastDoc: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}

export async function fetchMovementLogsPage(params?: {
  pageSize?: number;
  unitId?: string;
  cursor?: QueryDocumentSnapshot<DocumentData> | null;
}): Promise<MovementLogPageResult> {
  const pageSize = Math.max(1, Math.min(1000, params?.pageSize ?? 200));
  const cleanUnit = params?.unitId ? sanitizeId(params.unitId) : '';
  try {
    const constraints: QueryConstraint[] = [];
    if (cleanUnit) {
      constraints.push(where('unitId', '==', cleanUnit));
    }
    constraints.push(orderBy('serverCreatedAt', 'desc'));
    if (params?.cursor) {
      constraints.push(startAfter(params.cursor));
    }
    constraints.push(limit(pageSize + 1));

    const snap = await getDocs(query(collection(db, 'movementLogs'), ...constraints));
    const hasMore = snap.docs.length > pageSize;
    const docs = hasMore ? snap.docs.slice(0, pageSize) : snap.docs;
    const items = docs.map((d) => d.data() as MovementLog).sort(compareLogsDesc);
    const lastDoc = docs.length > 0 ? docs[docs.length - 1] : null;
    return { items, lastDoc, hasMore };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'movementLogs');
  }
}

export async function fetchMovementLogs(maxDocs = 200, unitId?: string): Promise<MovementLog[]> {
  const res = await fetchMovementLogsPage({ pageSize: maxDocs, unitId });
  return res.items;
}

export async function fetchAllMovementLogsPaged(
  pageSize = 500,
  maxPages = 12
): Promise<MovementLog[]> {
  try {
    const all: MovementLog[] = [];
    let cursor: QueryDocumentSnapshot<DocumentData> | null = null;
    const boundedSize = Math.max(1, Math.min(500, pageSize));
    for (let page = 0; page < maxPages; page += 1) {
      const constraints: QueryConstraint[] = [orderBy('serverCreatedAt', 'desc')];
      if (cursor) constraints.push(startAfter(cursor));
      constraints.push(limit(boundedSize));
      const snap = await getDocs(query(collection(db, 'movementLogs'), ...constraints));
      snap.docs.forEach((d) => all.push(d.data() as MovementLog));
      if (snap.docs.length < boundedSize) break;
      cursor = snap.docs[snap.docs.length - 1];
    }
    return all.sort(compareLogsDesc);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'movementLogs');
  }
}

export async function fetchRegrindRequests(maxDocs = 300): Promise<RegrindRequest[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'regrindRequests'), orderBy('ticketId', 'desc'), limit(maxDocs))
    );
    return snap.docs.map((d) => d.data() as RegrindRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'regrindRequests');
  }
}

export async function fetchRegrindOrders(maxDocs = 1000): Promise<RegrindOrder[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'regrindOrders'), orderBy('orderId', 'desc'), limit(maxDocs))
    );
    return snap.docs.map((d) => d.data() as RegrindOrder);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'regrindOrders');
  }
}

export async function fetchProblemActions(maxDocs = 300): Promise<ProblemAction[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'problemActions'), orderBy('issueId', 'desc'), limit(maxDocs))
    );
    return snap.docs.map((d) => d.data() as ProblemAction);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'problemActions');
  }
}

export async function fetchApprovalRequests(maxDocs = 200): Promise<ApprovalRequest[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'approvalRequests'), orderBy('requestId', 'desc'), limit(maxDocs))
    );
    return snap.docs.map((d) => d.data() as ApprovalRequest);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'approvalRequests');
  }
}

export async function fetchAuditLogs(maxDocs = 150): Promise<AuditLog[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'auditLogs'), orderBy('serverCreatedAt', 'desc'), limit(maxDocs))
    );
    return snap.docs.map((d) => d.data() as AuditLog);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'auditLogs');
  }
}

export async function fetchAllUsers(): Promise<UserProfile[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'users'), orderBy('email', 'asc'), limit(200))
    );
    return snap.docs.map((d) => d.data() as UserProfile);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'users');
  }
}

// ---------- Master CRUD ----------
export async function upsertToolType(item: ToolType, actorName?: string): Promise<void> {
  const id = sanitizeId(item.toolCode);
  try {
    await setDoc(doc(db, 'toolTypes', id), {
      toolCode: id,
      toolName: item.toolName.trim().slice(0, 120),
      brand: (item.brand || '').trim().slice(0, 60),
      toolType: item.toolType === 'Cutter' ? 'Cutter' : 'Saw Blade',
      material: (item.material || 'TCT').trim().slice(0, 40),
      specification: (item.specification || '').trim().slice(0, 160),
      uom: (item.uom || 'Pcs').trim().slice(0, 20),
      weightKg: Number(item.weightKg) || 0,
      defaultVendorId: (item.defaultVendorId || 'V01').trim().slice(0, 20),
      defaultRack: (item.defaultRack || '').trim().slice(0, 30),
      maxRegrind: Math.max(0, Math.min(50, Number(item.maxRegrind) || 4)),
      unitPrice: Number(item.unitPrice) || 0,
      regrindCost: Number(item.regrindCost) || 0,
      active: Boolean(item.active),
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'UPSERT_TOOL_TYPE',
      targetCollection: 'toolTypes',
      targetId: id,
      outcome: 'SUCCESS',
      summary: `${item.toolName} (${item.toolType}, MaxRegrind=${item.maxRegrind})`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `toolTypes/${id}`);
  }
}

export async function upsertMachine(item: Machine, actorName?: string): Promise<void> {
  const id = sanitizeId(item.machineId);
  try {
    await setDoc(doc(db, 'machines', id), {
      machineId: id,
      machineName: item.machineName.trim().slice(0, 100),
      areaLine: (item.areaLine || 'NOT VERIFIED').trim().slice(0, 60),
      active: Boolean(item.active),
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'UPSERT_MACHINE',
      targetCollection: 'machines',
      targetId: id,
      outcome: 'SUCCESS',
      summary: `${item.machineName} (${item.areaLine})`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `machines/${id}`);
  }
}

export async function addToolMachine(toolCode: string, machineId: string, notes = ''): Promise<void> {
  const tc = sanitizeId(toolCode);
  const mid = sanitizeId(machineId);
  const id = `${tc}__${mid}`;
  try {
    await setDoc(doc(db, 'toolMachines', id), {
      id,
      toolCode: tc,
      machineId: mid,
      notes: notes.trim().slice(0, 160),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `toolMachines/${id}`);
  }
}

export async function removeToolMachine(id: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'toolMachines', id));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `toolMachines/${id}`);
  }
}

export async function upsertVendor(item: Vendor, actorName?: string): Promise<void> {
  const id = sanitizeId(item.vendorId);
  try {
    await setDoc(doc(db, 'vendors', id), {
      vendorId: id,
      vendorName: item.vendorName.trim().slice(0, 120),
      active: Boolean(item.active),
      slaProcessDays: Math.max(0, Math.min(365, Number(item.slaProcessDays) || 30)),
      contact: (item.contact || '').trim().slice(0, 120),
      notes: (item.notes || '').trim().slice(0, 240),
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'UPSERT_VENDOR',
      targetCollection: 'vendors',
      targetId: id,
      outcome: 'SUCCESS',
      summary: `${item.vendorName} (SLA=${item.slaProcessDays}d, active=${item.active})`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `vendors/${id}`);
  }
}

export async function updateUserRole(
  uid: string,
  role: UserRole,
  active: boolean,
  plant: string,
  actorName?: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', uid), {
      role,
      active,
      plant: (plant || 'RDJ-01').slice(0, 40),
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'UPDATE_USER_ROLE',
      targetCollection: 'users',
      targetId: uid,
      outcome: 'SUCCESS',
      summary: `Role=${role}, Active=${active}, Plant=${plant}`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }
}

// ---------- Register New Unit (PEMBELIAN BARU + Spec Mismatch check) ----------
export interface RegisterUnitInput {
  unitId: string;
  toolCode: string;
  identNr?: string;
  toolId?: string;
  purchaseDate: string;
  specMatches: boolean;
  mismatchDetail?: string;
  remark?: string;
  pic: string;
  specificationSnapshot: string;
}

const MAX_TX_CHUNK = 6;

export async function registerNewToolUnit(input: RegisterUnitInput): Promise<{ transactionId: string; status: ToolStatus }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Pengguna belum login.');
  const unitId = sanitizeId(input.unitId);
  const toolCode = sanitizeId(input.toolCode);
  if (!unitId || !toolCode) throw new Error('Unit_ID dan Kode Alat wajib diisi.');

  const txId = makeId('TRX');
  const finalStatus: ToolStatus = input.specMatches ? 'SIAP PAKAI' : 'PERLU CEK';
  const finalLocation: ToolLocation = 'GUDANG';
  const remarkText = input.specMatches
    ? (input.remark || 'Penerimaan barang baru, spesifikasi sesuai.').trim().slice(0, 300)
    : `MISMATCH SPEK: ${(input.mismatchDetail || input.remark || 'Spesifikasi tidak sesuai master').trim()}`.slice(0, 300);

  try {
    await runTransaction(db, async (tx) => {
      const unitRef = doc(db, 'toolUnits', unitId);
      const existing = await tx.get(unitRef);
      if (existing.exists()) {
        throw new Error(`Unit_ID ${unitId} sudah terdaftar. Registrasi duplikat ditolak.`);
      }

      const logRef = doc(db, 'movementLogs', txId);
      tx.set(unitRef, {
        unitId,
        toolCode,
        identNr: (input.identNr || '').trim().slice(0, 60),
        toolId: (input.toolId || '').trim().slice(0, 60),
        purchaseDate: input.purchaseDate.slice(0, 20),
        openingStatus: finalStatus,
        openingRegrind: 0,
        openingMachine: '',
        openingDate: input.purchaseDate.slice(0, 20),
        currentStatus: finalStatus,
        currentLocation: finalLocation,
        currentMachineId: '',
        currentVendorId: '',
        currentOrderId: '',
        currentCycleId: '',
        regrindCount: 0,
        lifeNo: 1,
        specMismatch: !input.specMatches,
        storageArea: input.specMatches ? 'RAK_UTAMA' : 'KARANTINA_QC',
        lastActivity: 'PEMBELIAN BARU',
        lastEventDate: input.purchaseDate.slice(0, 20),
        lastTransactionId: txId,
        source: 'NEW',
        notes: remarkText.slice(0, 240),
        updatedAt: serverTimestamp(),
      });

      tx.set(logRef, {
        transactionId: txId,
        eventDate: input.purchaseDate.slice(0, 20),
        dateSource: 'ACTUAL',
        unitId,
        toolCode,
        specificationSnapshot: (input.specificationSnapshot || '').slice(0, 160),
        activity: 'PEMBELIAN BARU',
        qty: 1,
        fromStatus: '(BELUM ADA)',
        toStatus: finalStatus,
        fromLocation: '-',
        toLocation: finalLocation,
        machineId: '',
        machineName: '',
        vendorId: '',
        orderId: '',
        cycleId: '',
        ticketId: '',
        regrindCountAfter: 0,
        counter: '',
        pic: input.pic.trim().slice(0, 100),
        actorUid: user.uid,
        source: 'PWA',
        remark: remarkText,
        serverCreatedAt: serverTimestamp(),
      });

      if (!input.specMatches) {
        const issueId = makeId('PRB');
        tx.set(doc(db, 'problemActions', issueId), {
          issueId,
          unitId,
          orderId: '',
          category: 'MISMATCH_SPEC',
          description: remarkText,
          rootCause: 'Ketidaksesuaian spesifikasi saat penerimaan barang baru',
          pic: input.pic.trim().slice(0, 100),
          dueDate: input.purchaseDate.slice(0, 20),
          actionPlan: 'Verifikasi ulang spesifikasi dengan Purchasing / Supplier & approval SPV',
          status: 'OPEN',
          resolution: '',
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });

    await writeAudit({
      action: 'REGISTER_UNIT',
      targetCollection: 'toolUnits',
      targetId: unitId,
      outcome: 'SUCCESS',
      summary: `Registrasi ${unitId} (${toolCode}) → ${finalStatus}${!input.specMatches ? ' [MISMATCH]' : ''}`,
      actorName: input.pic,
    });

    return { transactionId: txId, status: finalStatus };
  } catch (error) {
    if (error instanceof Error && error.message.includes('sudah terdaftar')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `toolUnits/${unitId}`);
  }
}

export async function registerToolUnitsBatch(
  inputs: RegisterUnitInput[]
): Promise<{
  created: Array<{ unitId: string; transactionId: string; status: ToolStatus }>;
  failedError?: string;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Pengguna belum login.');
  if (inputs.length === 0) return { created: [] };

  const created: Array<{ unitId: string; transactionId: string; status: ToolStatus }> = [];

  for (let i = 0; i < inputs.length; i += MAX_TX_CHUNK) {
    const slice = inputs.slice(i, i + MAX_TX_CHUNK);
    const prepared = slice.map((item) => {
      const unitId = sanitizeId(item.unitId);
      const toolCode = sanitizeId(item.toolCode);
      if (!unitId || !toolCode) throw new Error('Unit_ID dan Kode Alat wajib diisi.');
      const txId = makeId('TRX');
      const finalStatus: ToolStatus = item.specMatches ? 'SIAP PAKAI' : 'PERLU CEK';
      const remarkText = item.specMatches
        ? (item.remark || 'Penerimaan barang baru, spesifikasi sesuai.').trim().slice(0, 300)
        : `MISMATCH SPEK: ${(item.mismatchDetail || item.remark || 'Spesifikasi tidak sesuai master').trim()}`.slice(0, 300);
      return { item, unitId, toolCode, txId, finalStatus, remarkText };
    });

    try {
      await runTransaction(db, async (tx) => {
        const existingSnaps = await Promise.all(
          prepared.map((p) => tx.get(doc(db, 'toolUnits', p.unitId)))
        );
        for (let idx = 0; idx < existingSnaps.length; idx += 1) {
          if (existingSnaps[idx].exists()) {
            throw new Error(`Unit_ID ${prepared[idx].unitId} sudah terdaftar. Registrasi duplikat ditolak.`);
          }
        }

        for (const p of prepared) {
          const unitRef = doc(db, 'toolUnits', p.unitId);
          const logRef = doc(db, 'movementLogs', p.txId);
          tx.set(unitRef, {
            unitId: p.unitId,
            toolCode: p.toolCode,
            identNr: (p.item.identNr || '').trim().slice(0, 60),
            toolId: (p.item.toolId || '').trim().slice(0, 60),
            purchaseDate: p.item.purchaseDate.slice(0, 20),
            openingStatus: p.finalStatus,
            openingRegrind: 0,
            openingMachine: '',
            openingDate: p.item.purchaseDate.slice(0, 20),
            currentStatus: p.finalStatus,
            currentLocation: 'GUDANG',
            currentMachineId: '',
            currentVendorId: '',
            currentOrderId: '',
            currentCycleId: '',
            regrindCount: 0,
            lifeNo: 1,
            specMismatch: !p.item.specMatches,
            storageArea: p.item.specMatches ? 'RAK_UTAMA' : 'KARANTINA_QC',
            lastActivity: 'PEMBELIAN BARU',
            lastEventDate: p.item.purchaseDate.slice(0, 20),
            lastTransactionId: p.txId,
            source: 'NEW',
            notes: p.remarkText.slice(0, 240),
            updatedAt: serverTimestamp(),
          });

          tx.set(logRef, {
            transactionId: p.txId,
            eventDate: p.item.purchaseDate.slice(0, 20),
            dateSource: 'ACTUAL',
            unitId: p.unitId,
            toolCode: p.toolCode,
            specificationSnapshot: (p.item.specificationSnapshot || '').slice(0, 160),
            activity: 'PEMBELIAN BARU',
            qty: 1,
            fromStatus: '(BELUM ADA)',
            toStatus: p.finalStatus,
            fromLocation: '-',
            toLocation: 'GUDANG',
            machineId: '',
            machineName: '',
            vendorId: '',
            orderId: '',
            cycleId: '',
            ticketId: '',
            regrindCountAfter: 0,
            counter: '',
            pic: p.item.pic.trim().slice(0, 100),
            actorUid: user.uid,
            source: 'PWA',
            remark: p.remarkText,
            serverCreatedAt: serverTimestamp(),
          });

          if (!p.item.specMatches) {
            const issueId = makeId('PRB');
            tx.set(doc(db, 'problemActions', issueId), {
              issueId,
              unitId: p.unitId,
              orderId: '',
              category: 'MISMATCH_SPEC',
              description: p.remarkText,
              rootCause: 'Ketidaksesuaian spesifikasi saat penerimaan barang baru',
              pic: p.item.pic.trim().slice(0, 100),
              dueDate: p.item.purchaseDate.slice(0, 20),
              actionPlan: 'Verifikasi ulang spesifikasi dengan Purchasing / Supplier & approval SPV',
              status: 'OPEN',
              resolution: '',
              createdByUid: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }
      });

      prepared.forEach((p) =>
        created.push({ unitId: p.unitId, transactionId: p.txId, status: p.finalStatus })
      );
    } catch (error) {
      const msg = extractErrorMessage(error);
      return { created, failedError: msg };
    }
  }

  if (created.length > 0) {
    const first = created[0];
    const last = created[created.length - 1];
    await writeAudit({
      action: 'REGISTER_UNIT',
      targetCollection: 'toolUnits',
      targetId: created.length === 1 ? first.unitId : `${first.unitId}..${last.unitId}`,
      outcome: 'SUCCESS',
      summary: `Registrasi batch ${created.length} unit (${first.unitId}${created.length > 1 ? `..${last.unitId}` : ''}) → ${first.status}`,
      actorName: inputs[0]?.pic,
    });
  }

  return { created };
}

// ---------- Atomic Movement Transaction Engine ----------
export interface ExecuteMovementInput {
  transactionId?: string; // idempotency key
  idempotentOnActorMatch?: boolean;
  unitId: string;
  activity: OfficialActivity;
  eventDate: string;
  machineId?: string;
  machineName?: string;
  vendorId?: string;
  orderId?: string;
  ticketId?: string;
  counter?: string;
  remark?: string;
  pic: string;
  specificationSnapshot?: string;
  receiptOutcome?: 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP';
  bypassApproval?: boolean;
  requireSpvApproval?: boolean;
  isSpv?: boolean;
  createIssueCategory?: IssueCategory;
  approvalFinalize?: {
    requestId: string;
    reviewerName: string;
    reviewNote: string;
  };
}

export async function executeMovementTransaction(
  input: ExecuteMovementInput
): Promise<{ mode: 'COMMITTED' | 'ALREADY_COMMITTED' | 'PENDING_APPROVAL'; id: string; toStatus: ToolStatus; cycleId?: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Pengguna belum login.');

  const unitId = sanitizeId(input.unitId);
  const rule = ACTIVITY_RULES[input.activity];
  if (!rule) throw new Error(`Aktivitas tidak dikenal: ${input.activity}`);
  if (input.activity === 'PEMBELIAN BARU') {
    throw new Error('Gunakan form Registrasi Unit Baru untuk PEMBELIAN BARU.');
  }

  // Optional SPV approval gate (when feature flag is ON and user is not SPV/Admin)
  // Includes SELESAI DIASAH with outcome SCRAP so vendor scrap cannot bypass SPV approval
  const needsApprovalGate =
    rule.spvApprovalEligible ||
    (input.activity === 'SELESAI DIASAH' && input.receiptOutcome === 'SCRAP');

  if (
    input.requireSpvApproval &&
    needsApprovalGate &&
    !input.isSpv &&
    !input.bypassApproval
  ) {
    const reqId = makeId('APR');
    try {
      await setDoc(doc(db, 'approvalRequests', reqId), {
        requestId: reqId,
        targetType: 'MOVEMENT',
        unitId,
        activity: input.activity,
        reason: (input.remark || 'Membutuhkan persetujuan Warehouse SPV').slice(0, 300),
        payload: {
          unitId,
          activity: input.activity,
          eventDate: input.eventDate,
          machineId: input.machineId || '',
          machineName: input.machineName || '',
          vendorId: input.vendorId || '',
          orderId: input.orderId || '',
          ticketId: input.ticketId || '',
          counter: input.counter || '',
          remark: input.remark || '',
          pic: input.pic,
          specificationSnapshot: input.specificationSnapshot || '',
          receiptOutcome: input.receiptOutcome || '',
          createIssueCategory: input.createIssueCategory || '',
        },
        requestedByUid: user.uid,
        requestedByName: input.pic.slice(0, 100),
        status: 'PENDING',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await writeAudit({
        action: 'REQUEST_APPROVAL',
        targetCollection: 'approvalRequests',
        targetId: reqId,
        outcome: 'SUCCESS',
        summary: `Pengajuan approval ${input.activity} untuk ${unitId}`,
        actorName: input.pic,
      });
      return { mode: 'PENDING_APPROVAL', id: reqId, toStatus: rule.toStatus };
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, `approvalRequests/${reqId}`);
    }
  }

  const txId = sanitizeId(input.transactionId || makeId('TRX'));
  let resultStatus: ToolStatus = rule.toStatus;
  let resultCycle = '';

  try {
    const alreadyCommitted = await runTransaction(
      db,
      async (tx): Promise<{ id: string; toStatus: ToolStatus; cycleId?: string } | null> => {
        const logRef = doc(db, 'movementLogs', txId);
        const existingLog = await tx.get(logRef);
        if (existingLog.exists()) {
          const existingData = existingLog.data() as MovementLog;
          if (input.idempotentOnActorMatch && existingData.actorUid === user.uid) {
            return {
              id: txId,
              toStatus: existingData.toStatus as ToolStatus,
              cycleId: existingData.cycleId || '',
            };
          }
          throw new Error(`Transaksi duplikat (${txId}) ditolak (idempotency check).`);
        }

      const unitRef = doc(db, 'toolUnits', unitId);
      const unitSnap = await tx.get(unitRef);
      if (!unitSnap.exists()) {
        throw new Error(`Unit_ID ${unitId} tidak ditemukan di database.`);
      }
      const unit = unitSnap.data() as ToolUnit;

      if (unit.currentStatus === 'SCRAP') {
        throw new Error(`Unit ${unitId} sudah berstatus SCRAP dan tidak dapat diproses lagi.`);
      }
      if (rule.fromStatuses !== 'ANY_ACTIVE' && !rule.fromStatuses.includes(unit.currentStatus)) {
        throw new Error(
          `Transisi ditolak: ${unitId} saat ini berstatus ${unit.currentStatus}, tidak bisa menjalankan ${input.activity}.`
        );
      }
      if (input.activity === 'KARAT' && unit.currentStatus === 'PERLU CEK') {
        throw new Error(`Unit ${unitId} sudah berstatus PERLU CEK.`);
      }

      if (rule.needMachine && !input.machineId) {
        throw new Error('Machine_ID wajib dipilih untuk aktivitas ini.');
      }
      if (rule.needVendor && !input.vendorId) {
        throw new Error('Vendor wajib dipilih untuk aktivitas ini.');
      }
      if (rule.needOrder && !input.orderId) {
        throw new Error('Order_ID wajib dipilih untuk aktivitas ini.');
      }

      // Optional order read BEFORE any writes (Firestore transaction rule)
      // Also read active vendor order if unit DIASAH is transitioned via SCRAP / KARAT
      let orderSnapData: RegrindOrder | null = null;
      const shouldResolveVendorOrder =
        (input.activity === 'SCRAP / RUSAK' || input.activity === 'KARAT') &&
        unit.currentStatus === 'DIASAH' &&
        Boolean(unit.currentOrderId);
      const effectiveOrderId = input.orderId
        ? sanitizeId(input.orderId)
        : shouldResolveVendorOrder
        ? sanitizeId(unit.currentOrderId)
        : '';
      const orderIdClean = effectiveOrderId;
      const orderRef = orderIdClean ? doc(db, 'regrindOrders', orderIdClean) : null;
      if (orderRef) {
        const os = await tx.get(orderRef);
        if (!os.exists()) {
          if (input.orderId) {
            throw new Error(`Order_ID ${orderIdClean} tidak ditemukan.`);
          }
        } else {
          orderSnapData = os.data() as RegrindOrder;
        }
      }

      // If approving an SPV approval request, read it BEFORE any writes to guarantee atomicity
      const approvalRef = input.approvalFinalize
        ? doc(db, 'approvalRequests', sanitizeId(input.approvalFinalize.requestId))
        : null;
      if (approvalRef) {
        const aprSnap = await tx.get(approvalRef);
        if (!aprSnap.exists()) {
          throw new Error('Dokumen pengajuan approval tidak ditemukan.');
        }
        const aprData = aprSnap.data() as ApprovalRequest;
        if (aprData.status !== 'PENDING') {
          throw new Error(`Pengajuan approval sudah berstatus ${aprData.status}.`);
        }
      }

      // Determine final status/location
      let toStatus: ToolStatus = rule.toStatus;
      let toLocation: ToolLocation = rule.toLocation;
      let nextRegrind = Number(unit.regrindCount) || 0;
      let nextLife = Number(unit.lifeNo) || nextRegrind + 1;
      let nextCycleId = unit.currentCycleId || '';
      let nextMachineId = '';
      let nextVendorId = '';
      let nextOrderId = '';
      let nextStorageArea = unit.storageArea || 'RAK_UTAMA';

      if (input.activity === 'DIPASANG KE MESIN') {
        nextMachineId = sanitizeId(input.machineId || '');
        nextStorageArea = nextMachineId;
      } else if (input.activity === 'KEMBALI KE GUDANG (SIAP)') {
        nextStorageArea = 'RAK_UTAMA';
      } else if (input.activity === 'KEMBALI KE GUDANG (TUMPUL)' || input.activity === 'DIALIHKAN KE ASAH') {
        nextCycleId = makeCycleId(unitId, nextRegrind + 1);
        nextStorageArea = 'ANTRE_ASAH';
      } else if (input.activity === 'KIRIM KE VENDOR ASAH') {
        nextVendorId = sanitizeId(input.vendorId || '');
        nextOrderId = orderIdClean;
        nextCycleId = unit.currentCycleId || makeCycleId(unitId, nextRegrind + 1);
        nextStorageArea = 'VENDOR';
      } else if (input.activity === 'SELESAI DIASAH') {
        const outcome = input.receiptOutcome || 'SIAP PAKAI';
        toStatus = outcome;
        toLocation = outcome === 'SCRAP' ? 'SCRAP' : 'GUDANG';
        if (outcome === 'SIAP PAKAI') {
          nextRegrind += 1;
          nextLife = nextRegrind + 1;
          nextStorageArea = 'RAK_UTAMA';
        } else if (outcome === 'PERLU CEK') {
          nextStorageArea = 'KARANTINA_QC';
        } else {
          nextStorageArea = 'AREA_SCRAP';
        }
        nextCycleId = '';
      } else if (input.activity === 'KARAT') {
        nextStorageArea = 'KARANTINA_QC';
      } else if (input.activity === 'LOLOS CEK KARAT') {
        // Count the sharpening cycle if the blade entered PERLU CEK straight from vendor receipt
        if (unit.lastActivity === 'SELESAI DIASAH') {
          nextRegrind += 1;
          nextLife = nextRegrind + 1;
        }
        nextStorageArea = 'RAK_UTAMA';
      } else if (input.activity === 'SCRAP / RUSAK') {
        nextStorageArea = 'AREA_SCRAP';
      }

      resultStatus = toStatus;
      resultCycle = nextCycleId;

      // 1. Update ToolUnit projection
      tx.update(unitRef, {
        currentStatus: toStatus,
        currentLocation: toLocation,
        currentMachineId: nextMachineId,
        currentVendorId: nextVendorId,
        currentOrderId: nextOrderId,
        currentCycleId: nextCycleId,
        regrindCount: nextRegrind,
        lifeNo: nextLife,
        specMismatch: input.activity === 'LOLOS CEK KARAT' ? false : Boolean(unit.specMismatch),
        storageArea: nextStorageArea,
        lastActivity: input.activity,
        lastEventDate: input.eventDate.slice(0, 20),
        lastTransactionId: txId,
        notes: (input.remark || unit.notes || '').slice(0, 240),
        updatedAt: serverTimestamp(),
      });

      // 2. Append MovementLog (immutable)
      tx.set(logRef, {
        transactionId: txId,
        eventDate: input.eventDate.slice(0, 20),
        dateSource: 'ACTUAL',
        unitId,
        toolCode: unit.toolCode,
        specificationSnapshot: (input.specificationSnapshot || '').slice(0, 160),
        activity: input.activity,
        qty: 1,
        fromStatus: unit.currentStatus,
        toStatus,
        fromLocation: unit.currentLocation,
        toLocation,
        machineId: input.activity === 'DIPASANG KE MESIN' ? nextMachineId : unit.currentMachineId || '',
        machineName: (input.machineName || '').slice(0, 100),
        vendorId: input.vendorId ? sanitizeId(input.vendorId) : unit.currentVendorId || '',
        orderId: orderIdClean || unit.currentOrderId || '',
        cycleId: nextCycleId || unit.currentCycleId || '',
        ticketId: (input.ticketId || '').slice(0, 40),
        regrindCountAfter: nextRegrind,
        counter: (input.counter || '').slice(0, 40),
        pic: input.pic.trim().slice(0, 100),
        actorUid: user.uid,
        source: 'PWA',
        remark: (input.remark || '').trim().slice(0, 300),
        serverCreatedAt: serverTimestamp(),
      });

      // 3. Sync RegrindOrder if applicable
      if (orderRef && orderSnapData) {
        const sent = Array.isArray(orderSnapData.unitIdsSent) ? [...orderSnapData.unitIdsSent] : [];
        const received = Array.isArray(orderSnapData.unitIdsReceived) ? [...orderSnapData.unitIdsReceived] : [];

        if (input.activity === 'KIRIM KE VENDOR ASAH') {
          if (orderSnapData.status === 'SELESAI') {
            throw new Error(`Order ${orderIdClean} sudah berstatus SELESAI dan tidak bisa ditambah unit baru.`);
          }
          if (input.vendorId && orderSnapData.vendorId !== sanitizeId(input.vendorId)) {
            throw new Error(
              `Transisi ditolak: order ${orderIdClean} milik vendor ${orderSnapData.vendorId}, bukan ${input.vendorId}.`
            );
          }
          if (sent.includes(unitId)) {
            throw new Error(`Unit ${unitId} sudah tercatat dikirim pada order ${orderIdClean}.`);
          }
          if (sent.length >= 100) {
            throw new Error(`Order ${orderIdClean} sudah mencapai batas maksimum 100 unit. Buat order baru.`);
          }
          sent.push(unitId);
          tx.update(orderRef, {
            unitIdsSent: sent,
            qtySent: sent.length,
            tglKirim: orderSnapData.tglKirim || input.eventDate.slice(0, 20),
            status: received.length > 0 ? 'PARSIAL' : 'DI_VENDOR',
            updatedAt: serverTimestamp(),
          });
        } else if (input.activity === 'SELESAI DIASAH') {
          if (unit.currentOrderId && sanitizeId(unit.currentOrderId) !== orderIdClean) {
            throw new Error(
              `Transisi ditolak: unit ${unitId} tercatat dikirim pada order ${unit.currentOrderId}, bukan ${orderIdClean}.`
            );
          }
          if (received.includes(unitId)) {
            throw new Error(`Unit ${unitId} sudah tercatat diterima pada order ${orderIdClean}.`);
          }
          if (!sent.includes(unitId)) {
            if (sent.length >= 100) {
              throw new Error(`Order ${orderIdClean} sudah mencapai batas maksimum 100 unit.`);
            }
            sent.push(unitId);
            if (!unit.currentOrderId) {
              const discIssueId = makeId('PRB');
              tx.set(doc(db, 'problemActions', discIssueId), {
                issueId: discIssueId,
                unitId,
                orderId: orderIdClean,
                category: 'DISCREPANCY',
                description: `Penerimaan legacy unlinked: ${unitId} diterima pada ${orderIdClean} tanpa tautan kirim sebelumnya.`,
                rootCause: 'Data kirim awal belum terhubung ke Order_ID',
                pic: input.pic.trim().slice(0, 100),
                dueDate: input.eventDate.slice(0, 20),
                actionPlan: 'Verifikasi dokumen kirim vendor untuk memastikan kelengkapan order.',
                status: 'OPEN',
                resolution: '',
                createdByUid: user.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }
          received.push(unitId);
          const allBack = received.length >= sent.length && sent.length > 0;
          const nextOrderStatus: OrderStatus = allBack ? 'SELESAI' : 'PARSIAL';
          tx.update(orderRef, {
            unitIdsSent: sent,
            unitIdsReceived: received,
            qtySent: sent.length,
            qtyReceived: received.length,
            tglTerima: allBack ? input.eventDate.slice(0, 20) : orderSnapData.tglTerima || '',
            status: nextOrderStatus,
            updatedAt: serverTimestamp(),
          });
        } else if (shouldResolveVendorOrder && orderSnapData.status !== 'SELESAI') {
          if (sent.includes(unitId) && !received.includes(unitId)) {
            received.push(unitId);
          }
          const allBack = received.length >= sent.length && sent.length > 0;
          const tag = `[${unitId}: ${input.activity} ${input.eventDate.slice(0, 10)}]`;
          const mergedNote = orderSnapData.notes
            ? `${orderSnapData.notes} ${tag}`.slice(0, 300)
            : tag.slice(0, 300);
          tx.update(orderRef, {
            unitIdsReceived: received,
            qtyReceived: received.length,
            tglTerima: allBack ? input.eventDate.slice(0, 20) : orderSnapData.tglTerima || '',
            status: allBack
              ? 'SELESAI'
              : orderSnapData.status === 'DISCREPANCY'
              ? 'DISCREPANCY'
              : received.length > 0
              ? 'PARSIAL'
              : orderSnapData.status,
            notes: mergedNote,
            updatedAt: serverTimestamp(),
          });
        }
      }

      // 3b. Atomically finalize approval request if triggered by SPV approval
      if (approvalRef && input.approvalFinalize) {
        tx.update(approvalRef, {
          status: 'APPROVED',
          reviewedByUid: user.uid,
          reviewedByName: input.approvalFinalize.reviewerName.slice(0, 100),
          reviewNote: input.approvalFinalize.reviewNote.trim().slice(0, 240),
          updatedAt: serverTimestamp(),
        });
      }

      // 4. Link ticket if provided
      if (input.ticketId) {
        const ticketRef = doc(db, 'regrindRequests', sanitizeId(input.ticketId));
        tx.update(ticketRef, {
          verificationStatus: 'DIVERIFIKASI',
          selectedUnitId: unitId,
          processStatus: 'TERCATAT',
          transactionId: txId,
          updatedAt: serverTimestamp(),
        });
      }

      // 5. Auto-open ProblemAction for KARAT / receipt PERLU CEK / explicit issue category
      if (
        input.activity === 'KARAT' ||
        (input.activity === 'SELESAI DIASAH' && toStatus === 'PERLU CEK') ||
        input.createIssueCategory
      ) {
        const issueId = makeId('PRB');
        const category: IssueCategory =
          input.createIssueCategory ||
          (input.activity === 'KARAT' ? 'KARAT' : 'DISCREPANCY');
        tx.set(doc(db, 'problemActions', issueId), {
          issueId,
          unitId,
          orderId: orderIdClean || unit.currentOrderId || '',
          category,
          description: (input.remark || `${input.activity} — perlu pemeriksaan`).slice(0, 300),
          rootCause: '',
          pic: input.pic.trim().slice(0, 100),
          dueDate: input.eventDate.slice(0, 20),
          actionPlan: 'Periksa kondisi fisik alat dan putuskan LOLOS CEK KARAT, DIALIHKAN KE ASAH, atau SCRAP.',
          status: 'OPEN',
          resolution: '',
          createdByUid: user.uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
        return null;
      }
    );

    if (alreadyCommitted) {
      return {
        mode: 'ALREADY_COMMITTED',
        id: alreadyCommitted.id,
        toStatus: alreadyCommitted.toStatus,
        cycleId: alreadyCommitted.cycleId,
      };
    }

    await writeAudit({
      action: 'MOVEMENT_COMMIT',
      targetCollection: 'movementLogs',
      targetId: txId,
      outcome: 'SUCCESS',
      summary: `${unitId}: ${input.activity} → ${resultStatus}`,
      actorName: input.pic,
    });

    return { mode: 'COMMITTED', id: txId, toStatus: resultStatus, cycleId: resultCycle };
  } catch (error) {
    if (
      error instanceof Error &&
      (error.message.includes('Transisi ditolak') ||
        error.message.includes('duplikat') ||
        error.message.includes('tidak ditemukan') ||
        error.message.includes('SCRAP') ||
        error.message.includes('wajib') ||
        error.message.includes('sudah tercatat') ||
        error.message.includes('sudah berstatus') ||
        error.message.includes('batas maksimum'))
    ) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `movementLogs/${txId}`);
  }
}

export async function batchSendRegrindUnits(params: {
  orderId: string;
  vendorId: string;
  units: Array<{ unitId: string; specificationSnapshot: string }>;
  eventDate: string;
  pic: string;
  noBc?: string;
}): Promise<{ sentCount: number; failedError?: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Pengguna belum login.');
  const orderIdClean = sanitizeId(params.orderId);
  const vendorIdClean = sanitizeId(params.vendorId);
  if (!orderIdClean || !vendorIdClean) throw new Error('Order_ID dan Vendor wajib dipilih.');

  let sentCount = 0;

  for (let i = 0; i < params.units.length; i += MAX_TX_CHUNK) {
    const slice = params.units.slice(i, i + MAX_TX_CHUNK).map((u) => ({
      unitId: sanitizeId(u.unitId),
      spec: (u.specificationSnapshot || '').slice(0, 160),
      txId: makeId('TRX'),
    }));

    try {
      await runTransaction(db, async (tx) => {
        const orderRef = doc(db, 'regrindOrders', orderIdClean);
        const [orderSnap, ...unitSnaps] = await Promise.all([
          tx.get(orderRef),
          ...slice.map((s) => tx.get(doc(db, 'toolUnits', s.unitId))),
        ]);

        if (!orderSnap.exists()) throw new Error(`Order_ID ${orderIdClean} tidak ditemukan.`);
        const order = orderSnap.data() as RegrindOrder;
        if (order.status === 'SELESAI') {
          throw new Error(`Order ${orderIdClean} sudah berstatus SELESAI dan tidak bisa ditambah unit baru.`);
        }
        if (order.vendorId !== vendorIdClean) {
          throw new Error(`Order ${orderIdClean} milik vendor ${order.vendorId}, bukan ${vendorIdClean}.`);
        }

        const sent = Array.isArray(order.unitIdsSent) ? [...order.unitIdsSent] : [];
        const received = Array.isArray(order.unitIdsReceived) ? [...order.unitIdsReceived] : [];
        if (sent.length + slice.length > 100) {
          throw new Error(`Order ${orderIdClean} akan melebihi batas maksimum 100 unit.`);
        }

        const remarkText = `Kirim batch order ${orderIdClean}${params.noBc ? ` · BC ${params.noBc}` : ''}`.slice(0, 300);

        for (let idx = 0; idx < slice.length; idx += 1) {
          const item = slice[idx];
          const uSnap = unitSnaps[idx];
          if (!uSnap.exists()) throw new Error(`Unit_ID ${item.unitId} tidak ditemukan.`);
          const unit = uSnap.data() as ToolUnit;
          if (!['MENUNGGU ASAH', 'PERLU CEK'].includes(unit.currentStatus)) {
            throw new Error(`Transisi ditolak: ${item.unitId} berstatus ${unit.currentStatus}.`);
          }
          if (sent.includes(item.unitId)) {
            throw new Error(`Unit ${item.unitId} sudah tercatat dikirim pada order ${orderIdClean}.`);
          }

          const nextRegrind = Number(unit.regrindCount) || 0;
          const nextLife = Number(unit.lifeNo) || nextRegrind + 1;
          const nextCycleId = unit.currentCycleId || makeCycleId(item.unitId, nextRegrind + 1);
          sent.push(item.unitId);

          tx.update(doc(db, 'toolUnits', item.unitId), {
            currentStatus: 'DIASAH',
            currentLocation: 'VENDOR',
            currentMachineId: '',
            currentVendorId: vendorIdClean,
            currentOrderId: orderIdClean,
            currentCycleId: nextCycleId,
            regrindCount: nextRegrind,
            lifeNo: nextLife,
            specMismatch: Boolean(unit.specMismatch),
            storageArea: 'VENDOR',
            lastActivity: 'KIRIM KE VENDOR ASAH',
            lastEventDate: params.eventDate.slice(0, 20),
            lastTransactionId: item.txId,
            notes: remarkText.slice(0, 240),
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'movementLogs', item.txId), {
            transactionId: item.txId,
            eventDate: params.eventDate.slice(0, 20),
            dateSource: 'ACTUAL',
            unitId: item.unitId,
            toolCode: unit.toolCode,
            specificationSnapshot: item.spec,
            activity: 'KIRIM KE VENDOR ASAH',
            qty: 1,
            fromStatus: unit.currentStatus,
            toStatus: 'DIASAH',
            fromLocation: unit.currentLocation,
            toLocation: 'VENDOR',
            machineId: '',
            machineName: '',
            vendorId: vendorIdClean,
            orderId: orderIdClean,
            cycleId: nextCycleId,
            ticketId: '',
            regrindCountAfter: nextRegrind,
            counter: '',
            pic: params.pic.trim().slice(0, 100),
            actorUid: user.uid,
            source: 'PWA',
            remark: remarkText,
            serverCreatedAt: serverTimestamp(),
          });
        }

        tx.update(orderRef, {
          unitIdsSent: sent,
          qtySent: sent.length,
          tglKirim: order.tglKirim || params.eventDate.slice(0, 20),
          status: received.length > 0 ? 'PARSIAL' : 'DI_VENDOR',
          updatedAt: serverTimestamp(),
        });
      });

      sentCount += slice.length;
    } catch (error) {
      return { sentCount, failedError: extractErrorMessage(error) };
    }
  }

  if (sentCount > 0) {
    await writeAudit({
      action: 'MOVEMENT_COMMIT',
      targetCollection: 'regrindOrders',
      targetId: orderIdClean,
      outcome: 'SUCCESS',
      summary: `Kirim batch ${sentCount} unit pada order ${orderIdClean}`,
      actorName: params.pic,
    });
  }

  return { sentCount };
}

export async function batchReceiveRegrindUnits(params: {
  orderId: string;
  vendorId: string;
  items: Array<{
    unitId: string;
    outcome: 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP';
    specificationSnapshot: string;
  }>;
  eventDate: string;
  pic: string;
  remark?: string;
  requireSpvApproval?: boolean;
  isSpv?: boolean;
}): Promise<{ receivedCount: number; queuedApprovalCount: number; failedError?: string }> {
  const user = auth.currentUser;
  if (!user) throw new Error('Pengguna belum login.');
  const orderIdClean = sanitizeId(params.orderId);
  const vendorIdClean = sanitizeId(params.vendorId);

  const approvalItems = params.items.filter(
    (it) => params.requireSpvApproval && it.outcome === 'SCRAP' && !params.isSpv
  );
  const commitItems = params.items.filter(
    (it) => !(params.requireSpvApproval && it.outcome === 'SCRAP' && !params.isSpv)
  );

  let receivedCount = 0;
  let queuedApprovalCount = 0;

  for (let i = 0; i < commitItems.length; i += MAX_TX_CHUNK) {
    const slice = commitItems.slice(i, i + MAX_TX_CHUNK).map((it) => ({
      unitId: sanitizeId(it.unitId),
      outcome: it.outcome,
      spec: (it.specificationSnapshot || '').slice(0, 160),
      txId: makeId('TRX'),
    }));

    try {
      await runTransaction(db, async (tx) => {
        const orderRef = doc(db, 'regrindOrders', orderIdClean);
        const [orderSnap, ...unitSnaps] = await Promise.all([
          tx.get(orderRef),
          ...slice.map((s) => tx.get(doc(db, 'toolUnits', s.unitId))),
        ]);
        if (!orderSnap.exists()) throw new Error(`Order_ID ${orderIdClean} tidak ditemukan.`);
        const order = orderSnap.data() as RegrindOrder;
        const sent = Array.isArray(order.unitIdsSent) ? [...order.unitIdsSent] : [];
        const received = Array.isArray(order.unitIdsReceived) ? [...order.unitIdsReceived] : [];

        for (let idx = 0; idx < slice.length; idx += 1) {
          const item = slice[idx];
          const uSnap = unitSnaps[idx];
          if (!uSnap.exists()) throw new Error(`Unit_ID ${item.unitId} tidak ditemukan.`);
          const unit = uSnap.data() as ToolUnit;
          if (unit.currentStatus !== 'DIASAH') {
            throw new Error(`Transisi ditolak: ${item.unitId} berstatus ${unit.currentStatus}, bukan DIASAH.`);
          }
          if (unit.currentOrderId && sanitizeId(unit.currentOrderId) !== orderIdClean) {
            throw new Error(
              `Transisi ditolak: unit ${item.unitId} tercatat dikirim pada order ${unit.currentOrderId}, bukan ${orderIdClean}.`
            );
          }
          if (received.includes(item.unitId)) {
            throw new Error(`Unit ${item.unitId} sudah tercatat diterima pada order ${orderIdClean}.`);
          }
          if (!sent.includes(item.unitId)) {
            if (sent.length >= 100) {
              throw new Error(`Order ${orderIdClean} sudah mencapai batas maksimum 100 unit.`);
            }
            sent.push(item.unitId);
            if (!unit.currentOrderId) {
              const discId = makeId('PRB');
              tx.set(doc(db, 'problemActions', discId), {
                issueId: discId,
                unitId: item.unitId,
                orderId: orderIdClean,
                category: 'DISCREPANCY',
                description: `Penerimaan legacy unlinked: ${item.unitId} diterima pada ${orderIdClean} tanpa tautan kirim sebelumnya.`,
                rootCause: 'Data kirim awal belum terhubung ke Order_ID',
                pic: params.pic.trim().slice(0, 100),
                dueDate: params.eventDate.slice(0, 20),
                actionPlan: 'Verifikasi dokumen kirim vendor untuk memastikan kelengkapan order.',
                status: 'OPEN',
                resolution: '',
                createdByUid: user.uid,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
          }
          received.push(item.unitId);

          let nextRegrind = Number(unit.regrindCount) || 0;
          let nextLife = Number(unit.lifeNo) || nextRegrind + 1;
          const toStatus: ToolStatus = item.outcome;
          const toLocation: ToolLocation = item.outcome === 'SCRAP' ? 'SCRAP' : 'GUDANG';
          let storageArea = 'RAK_UTAMA';
          if (item.outcome === 'SIAP PAKAI') {
            nextRegrind += 1;
            nextLife = nextRegrind + 1;
          } else if (item.outcome === 'PERLU CEK') {
            storageArea = 'KARANTINA_QC';
          } else {
            storageArea = 'AREA_SCRAP';
          }

          const remarkText = (
            params.remark?.trim() || `Terima dari order ${orderIdClean} (${item.outcome})`
          ).slice(0, 300);

          tx.update(doc(db, 'toolUnits', item.unitId), {
            currentStatus: toStatus,
            currentLocation: toLocation,
            currentMachineId: '',
            currentVendorId: '',
            currentOrderId: '',
            currentCycleId: '',
            regrindCount: nextRegrind,
            lifeNo: nextLife,
            specMismatch: Boolean(unit.specMismatch),
            storageArea,
            lastActivity: 'SELESAI DIASAH',
            lastEventDate: params.eventDate.slice(0, 20),
            lastTransactionId: item.txId,
            notes: remarkText.slice(0, 240),
            updatedAt: serverTimestamp(),
          });

          tx.set(doc(db, 'movementLogs', item.txId), {
            transactionId: item.txId,
            eventDate: params.eventDate.slice(0, 20),
            dateSource: 'ACTUAL',
            unitId: item.unitId,
            toolCode: unit.toolCode,
            specificationSnapshot: item.spec,
            activity: 'SELESAI DIASAH',
            qty: 1,
            fromStatus: unit.currentStatus,
            toStatus,
            fromLocation: unit.currentLocation,
            toLocation,
            machineId: '',
            machineName: '',
            vendorId: vendorIdClean,
            orderId: orderIdClean,
            cycleId: unit.currentCycleId || '',
            ticketId: '',
            regrindCountAfter: nextRegrind,
            counter: '',
            pic: params.pic.trim().slice(0, 100),
            actorUid: user.uid,
            source: 'PWA',
            remark: remarkText,
            serverCreatedAt: serverTimestamp(),
          });

          if (toStatus === 'PERLU CEK') {
            const issueId = makeId('PRB');
            tx.set(doc(db, 'problemActions', issueId), {
              issueId,
              unitId: item.unitId,
              orderId: orderIdClean,
              category: 'DISCREPANCY',
              description: remarkText,
              rootCause: '',
              pic: params.pic.trim().slice(0, 100),
              dueDate: params.eventDate.slice(0, 20),
              actionPlan: 'Periksa kondisi fisik alat dan putuskan LOLOS CEK KARAT, DIALIHKAN KE ASAH, atau SCRAP.',
              status: 'OPEN',
              resolution: '',
              createdByUid: user.uid,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            });
          }
        }

        const allBack = received.length >= sent.length && sent.length > 0;
        const nextOrderStatus: OrderStatus = allBack ? 'SELESAI' : 'PARSIAL';
        tx.update(orderRef, {
          unitIdsSent: sent,
          unitIdsReceived: received,
          qtySent: sent.length,
          qtyReceived: received.length,
          tglTerima: allBack ? params.eventDate.slice(0, 20) : order.tglTerima || '',
          status: nextOrderStatus,
          updatedAt: serverTimestamp(),
        });
      });

      receivedCount += slice.length;
    } catch (error) {
      return { receivedCount, queuedApprovalCount, failedError: extractErrorMessage(error) };
    }
  }

  for (const appItem of approvalItems) {
    try {
      await executeMovementTransaction({
        unitId: appItem.unitId,
        activity: 'SELESAI DIASAH',
        eventDate: params.eventDate,
        vendorId: vendorIdClean,
        orderId: orderIdClean,
        receiptOutcome: 'SCRAP',
        pic: params.pic,
        specificationSnapshot: appItem.specificationSnapshot,
        remark: params.remark?.trim() || `Terima dari order ${orderIdClean} (SCRAP)`,
        requireSpvApproval: params.requireSpvApproval,
        isSpv: params.isSpv,
      });
      queuedApprovalCount += 1;
    } catch (error) {
      return { receivedCount, queuedApprovalCount, failedError: extractErrorMessage(error) };
    }
  }

  if (receivedCount > 0) {
    await writeAudit({
      action: 'MOVEMENT_COMMIT',
      targetCollection: 'regrindOrders',
      targetId: orderIdClean,
      outcome: 'SUCCESS',
      summary: `Terima batch ${receivedCount} unit pada order ${orderIdClean}`,
      actorName: params.pic,
    });
  }

  return { receivedCount, queuedApprovalCount };
}

export async function markOrderDiscrepancy(params: {
  orderId: string;
  missingUnitIds: string[];
  sentCount: number;
  receivedCount: number;
  note: string;
  pic: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Pengguna belum login.');
  const orderIdClean = sanitizeId(params.orderId);
  if (!orderIdClean) throw new Error('Order_ID tidak valid.');
  const issueId = makeId('PRB');
  const desc = `Selisih Qty Order ${orderIdClean}: kirim ${params.sentCount}, terima ${params.receivedCount}. Belum kembali: ${params.missingUnitIds.join(', ') || '-'}${params.note.trim() ? ` · Catatan: ${params.note.trim()}` : ''}`.slice(0, 300);

  try {
    await runTransaction(db, async (tx) => {
      const orderRef = doc(db, 'regrindOrders', orderIdClean);
      const orderSnap = await tx.get(orderRef);
      if (!orderSnap.exists()) throw new Error(`Order ${orderIdClean} tidak ditemukan.`);

      tx.update(orderRef, {
        status: 'DISCREPANCY',
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'problemActions', issueId), {
        issueId,
        orderId: orderIdClean,
        unitId: params.missingUnitIds[0] ? sanitizeId(params.missingUnitIds[0]) : '',
        category: 'DISCREPANCY',
        description: desc,
        rootCause: '',
        pic: params.pic.trim().slice(0, 100),
        dueDate: todayISO(),
        actionPlan: 'Konfirmasi ke vendor dan telusuri unit yang belum diterima.',
        status: 'OPEN',
        resolution: '',
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await writeAudit({
      action: 'MARK_ORDER_DISCREPANCY',
      targetCollection: 'regrindOrders',
      targetId: orderIdClean,
      outcome: 'SUCCESS',
      summary: `Order ${orderIdClean} → DISCREPANCY (${issueId})`,
      actorName: params.pic,
    });
    return issueId;
  } catch (error) {
    if (error instanceof Error && error.message.includes('tidak ditemukan')) throw error;
    handleFirestoreError(error, OperationType.WRITE, `regrindOrders/${orderIdClean}`);
  }
}

// ---------- Regrind Requests (Tickets) ----------
export async function createRegrindRequest(input: {
  date: string;
  operatorName: string;
  machineId: string;
  toolCode: string;
  qty: number;
  condition: string;
  actualUsage: string;
  notes: string;
  photoUrl: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Belum login.');
  const ticketId = makeId('PA');
  try {
    await setDoc(doc(db, 'regrindRequests', ticketId), {
      ticketId,
      date: input.date.slice(0, 20),
      operatorName: input.operatorName.trim().slice(0, 100),
      actorUid: user.uid,
      machineId: sanitizeId(input.machineId),
      toolCode: sanitizeId(input.toolCode),
      qty: Math.max(1, Number(input.qty) || 1),
      condition: (input.condition || 'Tumpul').slice(0, 40),
      actualUsage: (input.actualUsage || '').trim().slice(0, 60),
      notes: (input.notes || '').trim().slice(0, 240),
      photoUrl: sanitizeHttpUrl(input.photoUrl, 400),
      verificationStatus: 'MENUNGGU',
      selectedUnitId: '',
      processStatus: 'BELUM_DICATAT',
      transactionId: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return ticketId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `regrindRequests/${ticketId}`);
  }
}

export async function rejectRegrindRequest(ticketId: string, notes: string): Promise<void> {
  const cleanId = sanitizeId(ticketId);
  try {
    await updateDoc(doc(db, 'regrindRequests', cleanId), {
      verificationStatus: 'DITOLAK',
      processStatus: 'DIBATALKAN',
      notes: notes.trim().slice(0, 240),
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'REJECT_TICKET',
      targetCollection: 'regrindRequests',
      targetId: cleanId,
      outcome: 'SUCCESS',
      summary: `Tolak tiket ${cleanId}: ${notes.trim().slice(0, 200) || '-'}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `regrindRequests/${cleanId}`);
  }
}

// ---------- Regrind Orders ----------
export async function createRegrindOrder(input: {
  orderId?: string;
  vendorId: string;
  vendorName: string;
  tglPr: string;
  noPo?: string;
  tglPo?: string;
  tglAjukanBc?: string;
  tglBc: string;
  noBc: string;
  bcType: string;
  tglJadwalPickup?: string;
  noSj: string;
  tglVendorSelesai?: string;
  totalCost: number;
  notes: string;
  unitIdsPlanned?: string[];
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Belum login.');
  const orderId = sanitizeId(input.orderId || makeId('ORD'));
  const planned = Array.isArray(input.unitIdsPlanned)
    ? Array.from(new Set(input.unitIdsPlanned.map((u) => sanitizeId(u)).filter(Boolean))).slice(0, 100)
    : [];
  const docPayload: Record<string, unknown> = {
    orderId,
    vendorId: sanitizeId(input.vendorId),
    vendorName: input.vendorName.slice(0, 120),
    tglPr: input.tglPr.slice(0, 20),
    tglBc: input.tglBc.slice(0, 20),
    noBc: input.noBc.trim().slice(0, 60),
    bcType: (input.bcType || 'Non-BC').slice(0, 30),
    noSj: input.noSj.trim().slice(0, 60),
    totalCost: Number(input.totalCost) || 0,
    notes: input.notes.trim().slice(0, 300),
    tglKirim: '',
    tglTerima: '',
    unitIdsSent: [],
    unitIdsReceived: [],
    qtySent: 0,
    qtyReceived: 0,
    status: 'DRAFT',
    createdByUid: user.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (planned.length > 0) docPayload.unitIdsPlanned = planned;
  if (input.noPo?.trim()) docPayload.noPo = input.noPo.trim().slice(0, 60);
  if (input.tglPo?.trim()) docPayload.tglPo = input.tglPo.trim().slice(0, 20);
  if (input.tglAjukanBc?.trim()) docPayload.tglAjukanBc = input.tglAjukanBc.trim().slice(0, 20);
  if (input.tglJadwalPickup?.trim()) docPayload.tglJadwalPickup = input.tglJadwalPickup.trim().slice(0, 20);
  if (input.tglVendorSelesai?.trim()) docPayload.tglVendorSelesai = input.tglVendorSelesai.trim().slice(0, 20);

  try {
    await setDoc(doc(db, 'regrindOrders', orderId), docPayload);
    await writeAudit({
      action: 'CREATE_ORDER',
      targetCollection: 'regrindOrders',
      targetId: orderId,
      outcome: 'SUCCESS',
      summary: `Order asah ${orderId} ke ${input.vendorName}${planned.length ? ` (${planned.length} unit rencana)` : ''}`,
    });
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `regrindOrders/${orderId}`);
  }
}

export async function updateRegrindOrderMeta(
  orderId: string,
  patch: Partial<
    Pick<
      RegrindOrder,
      | 'vendorId'
      | 'vendorName'
      | 'tglPr'
      | 'noPo'
      | 'tglPo'
      | 'tglAjukanBc'
      | 'tglBc'
      | 'noBc'
      | 'bcType'
      | 'tglJadwalPickup'
      | 'noSj'
      | 'tglVendorSelesai'
      | 'totalCost'
      | 'notes'
      | 'unitIdsPlanned'
      | 'status'
    >
  >,
  existingOrder?: RegrindOrder
): Promise<void> {
  const cleanOrderId = sanitizeId(orderId);
  if (!cleanOrderId) throw new Error('Order_ID tidak valid.');
  const safePatch: Record<string, unknown> = {};
  if (patch.vendorId !== undefined) {
    const nextVendorId = sanitizeId(patch.vendorId).slice(0, 20);
    if (!nextVendorId) throw new Error('Vendor wajib dipilih.');
    if (
      existingOrder &&
      (existingOrder.qtySent > 0 || existingOrder.status !== 'DRAFT') &&
      nextVendorId !== existingOrder.vendorId
    ) {
      throw new Error('Vendor tidak bisa diubah setelah unit dikirim dari order ini.');
    }
    safePatch.vendorId = nextVendorId;
    safePatch.vendorName =
      String(patch.vendorName ?? nextVendorId).trim().slice(0, 120) || nextVendorId;
  }
  if (patch.tglPr !== undefined) safePatch.tglPr = String(patch.tglPr).trim().slice(0, 20);
  if (patch.noPo !== undefined) {
    const val = String(patch.noPo).trim().slice(0, 60);
    if (val || existingOrder?.noPo !== undefined) safePatch.noPo = val;
  }
  if (patch.tglPo !== undefined) {
    const val = String(patch.tglPo).trim().slice(0, 20);
    if (val || existingOrder?.tglPo !== undefined) safePatch.tglPo = val;
  }
  if (patch.tglAjukanBc !== undefined) {
    const val = String(patch.tglAjukanBc).trim().slice(0, 20);
    if (val || existingOrder?.tglAjukanBc !== undefined) safePatch.tglAjukanBc = val;
  }
  if (patch.tglBc !== undefined) safePatch.tglBc = String(patch.tglBc).trim().slice(0, 20);
  if (patch.noBc !== undefined) safePatch.noBc = String(patch.noBc).trim().slice(0, 60);
  if (patch.bcType !== undefined) safePatch.bcType = String(patch.bcType).trim().slice(0, 30);
  if (patch.tglJadwalPickup !== undefined) {
    const val = String(patch.tglJadwalPickup).trim().slice(0, 20);
    if (val || existingOrder?.tglJadwalPickup !== undefined) safePatch.tglJadwalPickup = val;
  }
  if (patch.noSj !== undefined) safePatch.noSj = String(patch.noSj).trim().slice(0, 60);
  if (patch.tglVendorSelesai !== undefined) {
    const val = String(patch.tglVendorSelesai).trim().slice(0, 20);
    if (val || existingOrder?.tglVendorSelesai !== undefined) safePatch.tglVendorSelesai = val;
  }
  if (patch.totalCost !== undefined) safePatch.totalCost = Math.max(0, Number(patch.totalCost) || 0);
  if (patch.notes !== undefined) safePatch.notes = String(patch.notes).trim().slice(0, 300);
  if (patch.unitIdsPlanned !== undefined) {
    const planned = Array.from(
      new Set(patch.unitIdsPlanned.map((u) => sanitizeId(u)).filter(Boolean))
    ).slice(0, 100);
    if (planned.length > 0 || existingOrder?.unitIdsPlanned !== undefined) {
      safePatch.unitIdsPlanned = planned;
    }
  }
  if (patch.status !== undefined) safePatch.status = patch.status;
  try {
    await updateDoc(doc(db, 'regrindOrders', cleanOrderId), {
      ...safePatch,
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'UPDATE_ORDER_META',
      targetCollection: 'regrindOrders',
      targetId: cleanOrderId,
      outcome: 'SUCCESS',
      summary: `Update dokumen/status order ${cleanOrderId} (${Object.keys(safePatch).join(', ')})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `regrindOrders/${cleanOrderId}`);
  }
}

// ---------- Problem & Action ----------
export async function createProblemAction(input: {
  unitId?: string;
  orderId?: string;
  category: IssueCategory;
  description: string;
  rootCause?: string;
  pic: string;
  dueDate: string;
  actionPlan: string;
}): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Belum login.');
  const issueId = makeId('PRB');
  try {
    await setDoc(doc(db, 'problemActions', issueId), {
      issueId,
      unitId: input.unitId ? sanitizeId(input.unitId) : '',
      orderId: input.orderId ? sanitizeId(input.orderId) : '',
      category: input.category,
      description: input.description.trim().slice(0, 300),
      rootCause: (input.rootCause || '').trim().slice(0, 240),
      pic: input.pic.trim().slice(0, 100),
      dueDate: input.dueDate.slice(0, 20),
      actionPlan: input.actionPlan.trim().slice(0, 300),
      status: 'OPEN',
      resolution: '',
      createdByUid: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'CREATE_PROBLEM',
      targetCollection: 'problemActions',
      targetId: issueId,
      outcome: 'SUCCESS',
      summary: `[${input.category}] ${input.unitId || input.orderId || 'Umum'} — ${input.description.trim().slice(0, 180)}`,
    });
    return issueId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `problemActions/${issueId}`);
  }
}

export async function updateProblemAction(
  issueId: string,
  patch: Partial<Pick<ProblemAction, 'status' | 'rootCause' | 'actionPlan' | 'resolution' | 'pic' | 'dueDate'>>
): Promise<void> {
  const cleanId = sanitizeId(issueId);
  try {
    await updateDoc(doc(db, 'problemActions', cleanId), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: patch.status === 'CLOSED' ? 'CLOSE_PROBLEM' : 'UPDATE_PROBLEM',
      targetCollection: 'problemActions',
      targetId: cleanId,
      outcome: 'SUCCESS',
      summary: `Status=${patch.status || '-'} · ${String(patch.resolution || patch.actionPlan || '').slice(0, 180)}`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `problemActions/${cleanId}`);
  }
}

// ---------- Identifier Corrections (Audit mapping oldId -> canonicalId) ----------
export interface IdentifierCorrection {
  oldId: string;
  canonicalId: string;
  reason: string;
  correctedDate?: string;
  approvedBy?: string;
}

export async function fetchIdentifierCorrections(maxDocs = 200): Promise<IdentifierCorrection[]> {
  try {
    const snap = await getDocs(
      query(collection(db, 'identifierCorrections'), orderBy('oldId', 'asc'), limit(maxDocs))
    );
    return snap.docs
      .map((d) => d.data() as IdentifierCorrection)
      .sort((a, b) => (b.correctedDate || '').localeCompare(a.correctedDate || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'identifierCorrections');
  }
}

export async function saveIdentifierCorrection(item: IdentifierCorrection): Promise<void> {
  const oldId = sanitizeId(item.oldId);
  const canonicalId = sanitizeId(item.canonicalId);
  if (!oldId || !canonicalId) throw new Error('ID lama dan ID kanonik wajib diisi (huruf/angka/strip).');
  if (oldId === canonicalId) throw new Error('ID lama dan ID kanonik tidak boleh sama.');
  try {
    await setDoc(doc(db, 'identifierCorrections', oldId), {
      oldId,
      canonicalId,
      reason: item.reason.trim().slice(0, 200),
      correctedDate: (item.correctedDate || todayISO()).slice(0, 20),
      approvedBy: (item.approvedBy || auth.currentUser?.displayName || '').slice(0, 100),
    });
    await writeAudit({
      action: 'UPSERT_ID_CORRECTION',
      targetCollection: 'identifierCorrections',
      targetId: oldId,
      outcome: 'SUCCESS',
      summary: `Koreksi ID ${oldId} → ${canonicalId} (${item.reason.trim().slice(0, 120)})`,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `identifierCorrections/${oldId}`);
  }
}

export async function resolveIdentifierCorrection(rawId: string): Promise<IdentifierCorrection | null> {
  const cleanId = sanitizeId(rawId);
  if (!cleanId) return null;
  try {
    const snap = await getDoc(doc(db, 'identifierCorrections', cleanId));
    return snap.exists() ? (snap.data() as IdentifierCorrection) : null;
  } catch {
    return null;
  }
}

export async function updateToolUnitMeta(
  unitId: string,
  patch: { identNr: string; storageArea: string; notes: string },
  actorName?: string
): Promise<{ identNr: string; storageArea: string; notes: string }> {
  const cleanId = sanitizeId(unitId);
  if (!cleanId) throw new Error('Unit_ID tidak valid.');
  const identNr = patch.identNr.trim().slice(0, 60);
  const storageArea = patch.storageArea.trim().slice(0, 40);
  const notes = patch.notes.trim().slice(0, 240);
  try {
    await updateDoc(doc(db, 'toolUnits', cleanId), {
      identNr,
      storageArea,
      notes,
      updatedAt: serverTimestamp(),
    });
    await writeAudit({
      action: 'UPDATE_UNIT_META',
      targetCollection: 'toolUnits',
      targetId: cleanId,
      outcome: 'SUCCESS',
      summary: `${actorName ? `${actorName}: ` : ''}identNr="${identNr || '-'}", rak="${storageArea || '-'}", catatan="${notes.slice(0, 120) || '-'}"`,
    });
    return { identNr, storageArea, notes };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `toolUnits/${cleanId}`);
  }
}

export async function deleteDraftRegrindOrder(
  orderId: string,
  actorName?: string
): Promise<void> {
  const cleanId = sanitizeId(orderId);
  if (!cleanId) throw new Error('Order_ID tidak valid.');
  const ref = doc(db, 'regrindOrders', cleanId);
  try {
    const snap = await getDoc(ref);
    if (!snap.exists()) throw new Error(`Order ${cleanId} tidak ditemukan.`);
    const data = snap.data() as RegrindOrder;
    if (data.status !== 'DRAFT' || Number(data.qtySent || 0) > 0 || (data.unitIdsSent?.length || 0) > 0) {
      throw new Error('Hanya order berstatus DRAFT tanpa unit terkirim yang boleh dihapus.');
    }
    await deleteDoc(ref);
    await writeAudit({
      action: 'DELETE_ORDER_DRAFT',
      targetCollection: 'regrindOrders',
      targetId: cleanId,
      outcome: 'SUCCESS',
      summary: `Hapus draft kosong ${cleanId} (${data.vendorId} — ${data.vendorName})`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `regrindOrders/${cleanId}`);
  }
}

export async function updateOwnDisplayName(newName: string): Promise<string> {
  const user = auth.currentUser;
  if (!user) throw new Error('Belum login.');
  const clean = newName.trim().slice(0, 120);
  if (!clean) throw new Error('Nama tampilan tidak boleh kosong.');
  try {
    await updateDoc(doc(db, 'users', user.uid), {
      displayName: clean,
      updatedAt: serverTimestamp(),
    });
    return clean;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function deleteUserAccount(
  uid: string,
  targetEmail: string,
  actorName?: string
): Promise<void> {
  const current = auth.currentUser;
  if (!current) throw new Error('Belum login.');
  const cleanUid = sanitizeId(uid);
  if (!cleanUid) throw new Error('UID pengguna tidak valid.');
  if (cleanUid === current.uid) throw new Error('Tidak dapat menghapus akun sendiri.');
  try {
    await deleteDoc(doc(db, 'users', cleanUid));
    await writeAudit({
      action: 'DELETE_USER',
      targetCollection: 'users',
      targetId: cleanUid,
      outcome: 'SUCCESS',
      summary: `Hapus akun nonaktif ${targetEmail}`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${cleanUid}`);
  }
}

// ---------- SPV Approval Decision ----------
export async function reviewApprovalRequest(
  req: ApprovalRequest,
  decision: 'APPROVED' | 'REJECTED' | 'CONFLICT',
  reviewNote: string,
  reviewerName: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Belum login.');

  if (decision === 'APPROVED' && req.targetType === 'MOVEMENT') {
    const p = req.payload as Record<string, string>;
    await executeMovementTransaction({
      transactionId: sanitizeId(`TRX_${req.requestId}`),
      unitId: p.unitId || req.unitId,
      activity: (p.activity || req.activity) as OfficialActivity,
      eventDate: p.eventDate || todayISO(),
      machineId: p.machineId || '',
      machineName: p.machineName || '',
      vendorId: p.vendorId || '',
      orderId: p.orderId || '',
      ticketId: p.ticketId || '',
      counter: p.counter || '',
      remark: `${p.remark || ''} [SPV APPROVED by ${reviewerName}: ${reviewNote || 'OK'}]`.trim(),
      pic: p.pic || req.requestedByName,
      specificationSnapshot: p.specificationSnapshot || '',
      receiptOutcome: (p.receiptOutcome as 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP') || undefined,
      createIssueCategory: (p.createIssueCategory as IssueCategory) || undefined,
      bypassApproval: true,
      approvalFinalize: {
        requestId: req.requestId,
        reviewerName,
        reviewNote,
      },
    });
    await writeAudit({
      action: 'APPROVE_REQUEST',
      targetCollection: 'approvalRequests',
      targetId: req.requestId,
      outcome: 'SUCCESS',
      summary: `APPROVED ${req.activity} (${req.unitId}) — ${reviewNote || '-'}`,
      actorName: reviewerName,
    });
    return;
  }

  try {
    await runTransaction(db, async (tx) => {
      const aprRef = doc(db, 'approvalRequests', sanitizeId(req.requestId));
      const snap = await tx.get(aprRef);
      if (!snap.exists()) {
        throw new Error('Dokumen pengajuan approval tidak ditemukan.');
      }
      const existing = snap.data() as ApprovalRequest;
      if (existing.status !== 'PENDING') {
        throw new Error(`Pengajuan approval sudah berstatus ${existing.status}.`);
      }
      tx.update(aprRef, {
        status: decision,
        reviewedByUid: user.uid,
        reviewedByName: reviewerName.slice(0, 100),
        reviewNote: reviewNote.trim().slice(0, 240),
        updatedAt: serverTimestamp(),
      });
    });
    await writeAudit({
      action: decision === 'CONFLICT' ? 'CONFLICT_REQUEST' : 'REJECT_REQUEST',
      targetCollection: 'approvalRequests',
      targetId: req.requestId,
      outcome: 'SUCCESS',
      summary: `${decision} ${req.activity} (${req.unitId}) — ${reviewNote || '-'}`,
      actorName: reviewerName,
    });
  } catch (error) {
    if (error instanceof Error && (error.message.includes('sudah berstatus') || error.message.includes('tidak ditemukan'))) {
      throw error;
    }
    handleFirestoreError(error, OperationType.UPDATE, `approvalRequests/${req.requestId}`);
  }
}

// ---------- Master Seed Importer (Explicit Admin Action Only) ----------
export interface MasterSeedPayload {
  generatedAt: string;
  sourceSheet: string;
  counts: {
    toolTypes: number;
    toolUnits: number;
    machines: number;
    toolMachines: number;
    vendors: number;
  };
  config: SystemSettings;
  toolTypes: ToolType[];
  machines: Machine[];
  toolMachines: ToolMachine[];
  vendors: Vendor[];
  toolUnits: ToolUnit[];
}

export async function fetchMasterSeedJson(): Promise<MasterSeedPayload> {
  const base = import.meta.env.BASE_URL || '/';
  const res = await fetch(`${base}data/master-seed.json`);
  if (!res.ok) throw new Error('Gagal memuat paket Master Data (master-seed.json).');
  return res.json();
}

export async function importMasterDataBatched(
  seed: MasterSeedPayload,
  mode: 'ACTUAL_STATUS' | 'RESET_READY',
  onProgress: (done: number, total: number, stage: string) => void,
  actorName?: string
): Promise<void> {
  const total =
    seed.vendors.length +
    seed.machines.length +
    seed.toolTypes.length +
    seed.toolMachines.length +
    seed.toolUnits.length +
    1;
  let done = 0;

  const commitChunks = async <T,>(
    items: T[],
    stage: string,
    writer: (batch: ReturnType<typeof writeBatch>, item: T) => void
  ) => {
    const CHUNK = 350;
    for (let i = 0; i < items.length; i += CHUNK) {
      const slice = items.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      slice.forEach((it) => writer(batch, it));
      await batch.commit();
      done += slice.length;
      onProgress(done, total, stage);
    }
  };

  try {
    await commitChunks(seed.vendors, 'Master Vendor', (b, v) => {
      const id = sanitizeId(v.vendorId);
      b.set(doc(db, 'vendors', id), { ...v, vendorId: id, updatedAt: serverTimestamp() });
    });

    await commitChunks(seed.machines, 'Master Mesin', (b, m) => {
      const id = sanitizeId(m.machineId);
      b.set(doc(db, 'machines', id), { ...m, machineId: id, updatedAt: serverTimestamp() });
    });

    await commitChunks(seed.toolTypes, 'Master Tools', (b, t) => {
      const id = sanitizeId(t.toolCode);
      b.set(doc(db, 'toolTypes', id), { ...t, toolCode: id, updatedAt: serverTimestamp() });
    });

    await commitChunks(seed.toolMachines, 'Relasi Tool–Mesin', (b, tm) => {
      const id = sanitizeId(tm.id);
      b.set(doc(db, 'toolMachines', id), {
        id,
        toolCode: sanitizeId(tm.toolCode),
        machineId: sanitizeId(tm.machineId),
        notes: (tm.notes || '').slice(0, 160),
      });
    });

    await commitChunks(seed.toolUnits, 'Master Tool Unit (610)', (b, u) => {
      const id = sanitizeId(u.unitId);
      const isReset = mode === 'RESET_READY';
      b.set(doc(db, 'toolUnits', id), {
        unitId: id,
        toolCode: sanitizeId(u.toolCode),
        identNr: (u.identNr || '').slice(0, 60),
        toolId: (u.toolId || '').slice(0, 60),
        purchaseDate: (u.purchaseDate || '').slice(0, 20),
        openingStatus: isReset ? 'SIAP PAKAI' : u.openingStatus || 'SIAP PAKAI',
        openingRegrind: isReset ? 0 : Number(u.openingRegrind) || 0,
        openingMachine: isReset ? '' : u.openingMachine || '',
        openingDate: (u.openingDate || todayISO()).slice(0, 20),
        currentStatus: isReset ? 'SIAP PAKAI' : u.currentStatus || 'SIAP PAKAI',
        currentLocation: isReset ? 'GUDANG' : u.currentLocation || 'GUDANG',
        currentMachineId: isReset ? '' : u.currentMachineId || '',
        currentVendorId: isReset ? '' : u.currentVendorId || '',
        currentOrderId: '',
        currentCycleId: '',
        regrindCount: isReset ? 0 : Number(u.regrindCount) || 0,
        lifeNo: isReset ? 1 : Number(u.lifeNo) || 1,
        specMismatch: false,
        storageArea: isReset ? 'RAK_UTAMA' : u.currentLocation === 'GUDANG' ? 'RAK_UTAMA' : u.currentLocation,
        lastActivity: 'OPENING_BALANCE',
        lastEventDate: (u.lastEventDate || todayISO()).slice(0, 20),
        source: 'OPENING_BALANCE',
        notes: (u.notes || '').slice(0, 240),
        updatedAt: serverTimestamp(),
      });
    });

    await setDoc(doc(db, 'systemSettings', 'global'), {
      ...DEFAULT_SETTINGS,
      ...seed.config,
      masterImported: true,
      masterImportMode: mode,
      masterImportedAt: new Date().toISOString().slice(0, 19),
      updatedAt: serverTimestamp(),
    });
    done += 1;
    onProgress(done, total, 'Konfigurasi selesai');

    await writeAudit({
      action: 'IMPORT_MASTER_SEED',
      targetCollection: 'toolUnits',
      targetId: 'BATCH_MASTER',
      outcome: 'SUCCESS',
      summary: `Impor Master (${mode}): ${seed.toolTypes.length} tools, ${seed.toolUnits.length} unit, ${seed.machines.length} mesin, ${seed.vendors.length} vendor`,
      actorName,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_master_import');
  }
}

// ---------- Full Clean Migration Importer (Master + Regrind Orders + Movement Logs) ----------
export interface FullMigrationSummary {
  rawLegacyMovements: number;
  droppedLegacyRows: number;
  cleanMovementsTotal: number;
  bySource: Record<string, number>;
  byDateSource: Record<string, number>;
  unitFinalStatus: Record<string, number>;
  regrindOrderStatus: Record<string, number>;
  auditChangesTotal: number;
  auditByCategory: Record<string, number>;
  autoToolMachinesAdded: number;
}

export interface FullMigrationPayload {
  generatedAt: string;
  sourceSheet: string;
  excelFileName: string;
  verifierErrors: number;
  summary: FullMigrationSummary;
  counts: {
    toolTypes: number;
    toolUnits: number;
    machines: number;
    toolMachines: number;
    vendors: number;
    regrindOrders: number;
    movementLogs: number;
    auditChanges: number;
  };
  config: SystemSettings;
  toolTypes: ToolType[];
  machines: Machine[];
  toolMachines: ToolMachine[];
  vendors: Vendor[];
  toolUnits: ToolUnit[];
  regrindOrders: Array<Omit<RegrindOrder, 'createdByUid' | 'createdAt' | 'updatedAt'>>;
  movementLogs: Array<Omit<MovementLog, 'actorUid' | 'serverCreatedAt'>>;
  auditChanges?: Array<{
    category: string;
    unitId: string;
    legacyRow: string;
    transactionId: string;
    action: string;
    detail: string;
  }>;
}

export async function fetchFullMigrationJson(): Promise<FullMigrationPayload> {
  const base = import.meta.env.BASE_URL || '/';
  const res = await fetch(`${base}data/full-migration-clean.json`);
  if (!res.ok) throw new Error('Gagal memuat paket Migrasi Full Clean (full-migration-clean.json).');
  return res.json();
}

export async function fetchMigrationLiveCounts(): Promise<{ movementLogs: number; regrindOrders: number }> {
  try {
    const [movRes, ordRes] = await Promise.all([
      getCountFromServer(collection(db, 'movementLogs')),
      getCountFromServer(collection(db, 'regrindOrders')),
    ]);
    return {
      movementLogs: movRes.data().count,
      regrindOrders: ordRes.data().count,
    };
  } catch {
    return { movementLogs: 0, regrindOrders: 0 };
  }
}

export async function importFullMigrationBatched(
  payload: FullMigrationPayload,
  onProgress: (done: number, total: number, stage: string) => void,
  actorName?: string
): Promise<{
  skippedLogs: number;
  writtenLogs: number;
  deletedStaleOrders: number;
  deletedStaleUnits: number;
}> {
  const user = auth.currentUser;
  if (!user) throw new Error('Pengguna belum login.');
  if (payload.verifierErrors > 0) {
    throw new Error(`Paket migrasi memiliki ${payload.verifierErrors} error verifikasi.`);
  }

  // Because movementLogs is strictly append-only in firestore.rules, check target IDs in bounded chunks of 30 via documentId().
  const existingLogIds = new Set<string>();
  const movCountSnap = await getCountFromServer(collection(db, 'movementLogs'));
  if (movCountSnap.data().count > 0 && payload.movementLogs.length > 0) {
    onProgress(0, 1, 'Memeriksa movementLogs yang sudah ada (append-only)...');
    const targetIds = Array.from(
      new Set(payload.movementLogs.map((l) => sanitizeId(l.transactionId)).filter(Boolean))
    );
    const IN_LIMIT = 30;
    const PARALLEL = 6;
    const slices: string[][] = [];
    for (let i = 0; i < targetIds.length; i += IN_LIMIT) {
      slices.push(targetIds.slice(i, i + IN_LIMIT));
    }
    for (let i = 0; i < slices.length; i += PARALLEL) {
      const batchSlices = slices.slice(i, i + PARALLEL);
      const snaps = await Promise.all(
        batchSlices.map((ids) =>
          getDocs(query(collection(db, 'movementLogs'), where(documentId(), 'in', ids)))
        )
      );
      snaps.forEach((snap) => snap.docs.forEach((d) => existingLogIds.add(d.id)));
    }
  }

  const logsToWrite = payload.movementLogs.filter((l) => !existingLogIds.has(sanitizeId(l.transactionId)));
  const skippedLogs = payload.movementLogs.length - logsToWrite.length;

  // Detect stale migration-only RegrindOrders & ToolUnits so replacing snapshot doesn't leave old MIG-* docs behind
  const newOrderIds = new Set(payload.regrindOrders.map((o) => sanitizeId(o.orderId)).filter(Boolean));
  const newUnitIds = new Set(payload.toolUnits.map((u) => sanitizeId(u.unitId)).filter(Boolean));

  const [existingOrders, existingUnits] = await Promise.all([
    fetchRegrindOrders(2000).catch(() => [] as RegrindOrder[]),
    payload.toolUnits.length > 0 ? fetchAllToolUnitsPaged(500, 10).catch(() => [] as ToolUnit[]) : Promise.resolve([] as ToolUnit[]),
  ]);

  const staleOrderIds = existingOrders
    .map((o) => sanitizeId(o.orderId))
    .filter((id) => /^(MIG|MIG-REC|MIG-PR)-/.test(id) && !newOrderIds.has(id));

  const staleUnitIds =
    payload.toolUnits.length > 0
      ? existingUnits
          .filter(
            (u) =>
              (u.source === 'FULL_CLEAN_MIGRATION' || u.source === 'OPENING_BALANCE') &&
              !newUnitIds.has(sanitizeId(u.unitId))
          )
          .map((u) => sanitizeId(u.unitId))
      : [];

  const total =
    payload.vendors.length +
    payload.machines.length +
    payload.toolTypes.length +
    payload.toolMachines.length +
    staleUnitIds.length +
    payload.toolUnits.length +
    staleOrderIds.length +
    payload.regrindOrders.length +
    logsToWrite.length +
    1;
  let done = 0;

  const commitChunks = async <T,>(
    items: T[],
    stage: string,
    writer: (batch: ReturnType<typeof writeBatch>, item: T) => void
  ) => {
    const CHUNK = 280;
    for (let i = 0; i < items.length; i += CHUNK) {
      const slice = items.slice(i, i + CHUNK);
      const batch = writeBatch(db);
      slice.forEach((it) => writer(batch, it));
      await batch.commit();
      done += slice.length;
      onProgress(done, total, stage);
    }
  };

  try {
    await commitChunks(payload.vendors, 'Master Vendor', (b, v) => {
      const id = sanitizeId(v.vendorId);
      b.set(doc(db, 'vendors', id), {
        vendorId: id,
        vendorName: (v.vendorName || id).slice(0, 120),
        active: Boolean(v.active),
        slaProcessDays: Number(v.slaProcessDays) || 30,
        contact: (v.contact || '').slice(0, 120),
        notes: (v.notes || '').slice(0, 240),
        updatedAt: serverTimestamp(),
      });
    });

    await commitChunks(payload.machines, 'Master Mesin (+ LEGACY-UNKNOWN)', (b, m) => {
      const id = sanitizeId(m.machineId);
      b.set(doc(db, 'machines', id), {
        machineId: id,
        machineName: (m.machineName || id).slice(0, 100),
        areaLine: (m.areaLine || 'NOT VERIFIED').slice(0, 60),
        active: Boolean(m.active),
        updatedAt: serverTimestamp(),
      });
    });

    await commitChunks(payload.toolTypes, 'Master Tools', (b, t) => {
      const id = sanitizeId(t.toolCode);
      b.set(doc(db, 'toolTypes', id), {
        toolCode: id,
        toolName: (t.toolName || id).slice(0, 120),
        brand: (t.brand || '').slice(0, 60),
        toolType: t.toolType === 'Cutter' ? 'Cutter' : 'Saw Blade',
        material: (t.material || 'TCT').slice(0, 40),
        specification: (t.specification || '').slice(0, 160),
        uom: (t.uom || 'Pcs').slice(0, 20),
        weightKg: Number(t.weightKg) || 0,
        defaultVendorId: (t.defaultVendorId || 'V01').slice(0, 20),
        defaultRack: (t.defaultRack || '').slice(0, 30),
        maxRegrind: Math.max(0, Math.min(50, Number(t.maxRegrind) || 4)),
        unitPrice: Number(t.unitPrice) || 0,
        regrindCost: Number(t.regrindCost) || 0,
        active: Boolean(t.active),
        updatedAt: serverTimestamp(),
      });
    });

    await commitChunks(payload.toolMachines, 'Relasi Tool–Mesin (+ auto legacy)', (b, tm) => {
      const id = sanitizeId(tm.id);
      b.set(doc(db, 'toolMachines', id), {
        id,
        toolCode: sanitizeId(tm.toolCode),
        machineId: sanitizeId(tm.machineId),
        notes: (tm.notes || '').slice(0, 160),
      });
    });

    if (staleUnitIds.length > 0) {
      await commitChunks(staleUnitIds, `Membersihkan ${staleUnitIds.length} Unit Lama`, (b, uid) => {
        b.delete(doc(db, 'toolUnits', uid));
      });
    }

    await commitChunks(payload.toolUnits, `Master Tool Unit (${payload.toolUnits.length})`, (b, u) => {
      const id = sanitizeId(u.unitId);
      b.set(doc(db, 'toolUnits', id), {
        unitId: id,
        toolCode: sanitizeId(u.toolCode),
        identNr: (u.identNr || '').slice(0, 60),
        toolId: (u.toolId || '').slice(0, 60),
        purchaseDate: (u.purchaseDate || '').slice(0, 20),
        openingStatus: (u.openingStatus || u.currentStatus || 'SIAP PAKAI').slice(0, 30),
        openingRegrind: Number(u.openingRegrind) || 0,
        openingMachine: (u.openingMachine || '').slice(0, 30),
        openingDate: (u.openingDate || todayISO()).slice(0, 20),
        currentStatus: u.currentStatus || 'SIAP PAKAI',
        currentLocation: u.currentLocation || 'GUDANG',
        currentMachineId: (u.currentMachineId || '').slice(0, 30),
        currentVendorId: (u.currentVendorId || '').slice(0, 20),
        currentOrderId: (u.currentOrderId || '').slice(0, 40),
        currentCycleId: (u.currentCycleId || '').slice(0, 60),
        regrindCount: Number(u.regrindCount) || 0,
        lifeNo: Number(u.lifeNo) || 1,
        specMismatch: Boolean(u.specMismatch),
        storageArea: (u.storageArea || 'RAK_UTAMA').slice(0, 40),
        lastActivity: (u.lastActivity || 'PEMBELIAN BARU').slice(0, 40),
        lastEventDate: (u.lastEventDate || todayISO()).slice(0, 20),
        source: (u.source || 'FULL_CLEAN_MIGRATION').slice(0, 30),
        notes: (u.notes || '').slice(0, 240),
        updatedAt: serverTimestamp(),
      });
    });

    if (staleOrderIds.length > 0) {
      await commitChunks(staleOrderIds, `Membersihkan ${staleOrderIds.length} Order Migrasi Lama`, (b, oid) => {
        b.delete(doc(db, 'regrindOrders', oid));
      });
    }

    await commitChunks(payload.regrindOrders, `Regrind Orders Clean (${payload.regrindOrders.length})`, (b, o) => {
      const id = sanitizeId(o.orderId);
      const planned = Array.isArray(o.unitIdsPlanned)
        ? o.unitIdsPlanned.map((x) => sanitizeId(x)).filter(Boolean).slice(0, 100)
        : [];
      const sent = Array.isArray(o.unitIdsSent)
        ? o.unitIdsSent.map((x) => sanitizeId(x)).filter(Boolean).slice(0, 100)
        : [];
      const recv = Array.isArray(o.unitIdsReceived)
        ? o.unitIdsReceived
            .map((x) => sanitizeId(x))
            .filter((uid) => Boolean(uid) && sent.includes(uid))
            .slice(0, 100)
        : [];
      b.set(doc(db, 'regrindOrders', id), {
        orderId: id,
        vendorId: sanitizeId(o.vendorId || 'V01').slice(0, 20),
        vendorName: (o.vendorName || '').slice(0, 120),
        tglPr: (o.tglPr || '').slice(0, 20),
        noPo: (o.noPo || '').slice(0, 60),
        tglPo: (o.tglPo || '').slice(0, 20),
        tglAjukanBc: (o.tglAjukanBc || '').slice(0, 20),
        tglBc: (o.tglBc || '').slice(0, 20),
        noBc: (o.noBc || '').slice(0, 60),
        bcType: (o.bcType || 'Non-BC').slice(0, 30),
        tglJadwalPickup: (o.tglJadwalPickup || '').slice(0, 20),
        noSj: (o.noSj || '').slice(0, 60),
        tglVendorSelesai: (o.tglVendorSelesai || '').slice(0, 20),
        totalCost: Number(o.totalCost) || 0,
        notes: (o.notes || '').slice(0, 300),
        tglKirim: (o.tglKirim || '').slice(0, 20),
        tglTerima: (o.tglTerima || '').slice(0, 20),
        unitIdsPlanned: planned,
        unitIdsSent: sent,
        unitIdsReceived: recv,
        qtySent: sent.length,
        qtyReceived: recv.length,
        status: o.status || 'DRAFT',
        createdByUid: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });

    await commitChunks(logsToWrite, `Movement Logs Clean (${logsToWrite.length} baru)`, (b, l) => {
      const id = sanitizeId(l.transactionId);
      b.set(doc(db, 'movementLogs', id), {
        transactionId: id,
        eventDate: (l.eventDate || todayISO()).slice(0, 20),
        dateSource: (l.dateSource || 'ESTIMATED').slice(0, 20),
        unitId: sanitizeId(l.unitId).slice(0, 50),
        toolCode: sanitizeId(l.toolCode).slice(0, 40),
        specificationSnapshot: (l.specificationSnapshot || '').slice(0, 160),
        activity: l.activity,
        qty: 1,
        fromStatus: (l.fromStatus || '(BELUM ADA)').slice(0, 30),
        toStatus: (l.toStatus || 'SIAP PAKAI').slice(0, 30),
        fromLocation: (l.fromLocation || '-').slice(0, 20),
        toLocation: (l.toLocation || 'GUDANG').slice(0, 20),
        machineId: (l.machineId || '').slice(0, 30),
        machineName: (l.machineName || '').slice(0, 100),
        vendorId: (l.vendorId || '').slice(0, 20),
        orderId: (l.orderId || '').slice(0, 40),
        cycleId: (l.cycleId || '').slice(0, 60),
        ticketId: (l.ticketId || '').slice(0, 40),
        regrindCountAfter: Number(l.regrindCountAfter) || 0,
        counter: (l.counter || '').slice(0, 40),
        pic: (l.pic || 'Legacy User').slice(0, 100),
        actorUid: user.uid,
        source: (l.source || 'MIGRASI_ASLI').slice(0, 30),
        remark: (l.remark || '').slice(0, 300),
        serverCreatedAt: serverTimestamp(),
      });
    });

    await setDoc(doc(db, 'systemSettings', 'global'), {
      ...DEFAULT_SETTINGS,
      ...payload.config,
      masterImported: true,
      masterImportMode: 'FULL_CLEAN_HISTORY',
      masterImportedAt: new Date().toISOString().slice(0, 19),
      updatedAt: serverTimestamp(),
    });
    done += 1;
    onProgress(done, total, 'Konfigurasi selesai');

    await writeAudit({
      action: 'IMPORT_FULL_CLEAN_MIGRATION',
      targetCollection: 'movementLogs',
      targetId: 'BATCH_FULL_CLEAN',
      outcome: 'SUCCESS',
      summary: `Impor Full Clean: ${payload.toolUnits.length} unit (${staleUnitIds.length} lama dihapus), ${payload.regrindOrders.length} order (${staleOrderIds.length} lama dihapus), ${logsToWrite.length} movement baru (${skippedLogs} dilewati)`,
      actorName,
    });

    return {
      skippedLogs,
      writtenLogs: logsToWrite.length,
      deletedStaleOrders: staleOrderIds.length,
      deletedStaleUnits: staleUnitIds.length,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'batch_full_clean_import');
  }
}
