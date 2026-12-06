import type {
  IssueCategory,
  Machine,
  OfficialActivity,
  QueueItemStatus,
  ToolType,
  ToolUnit,
} from '../types/domain';

export interface OfflineMovementDraft {
  id: string; // idempotency transactionId
  unitId: string;
  toolCode?: string;
  specificationSnapshot?: string;
  snapshotCaptured?: boolean;
  activity: OfficialActivity;
  eventDate: string;
  machineId?: string;
  vendorId?: string;
  orderId?: string;
  ticketId?: string;
  counter?: string;
  remark?: string;
  specMatches?: boolean;
  receiptOutcome?: 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP';
  createIssueCategory?: IssueCategory;
  createdByUid: string;
  createdByName: string;
  createdAtIso: string;
  status: QueueItemStatus;
  errorMessage?: string;
}

export interface ResolvedOfflineSnapshot {
  toolCode: string;
  specificationSnapshot: string;
  source: 'STORED' | 'FALLBACK' | 'EMPTY';
}

export interface OfflineSyncPayload {
  transactionId: string;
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
  specificationSnapshot: string;
  receiptOutcome?: 'SIAP PAKAI' | 'PERLU CEK' | 'SCRAP';
  createIssueCategory?: IssueCategory;
  requireSpvApproval: boolean;
  isSpv: boolean;
}

export function normalizeOfflineDraft(raw: OfflineMovementDraft): OfflineMovementDraft {
  return {
    ...raw,
    toolCode: typeof raw.toolCode === 'string' ? raw.toolCode : undefined,
    specificationSnapshot:
      typeof raw.specificationSnapshot === 'string' ? raw.specificationSnapshot : undefined,
    snapshotCaptured:
      typeof raw.snapshotCaptured === 'boolean' ? raw.snapshotCaptured : undefined,
  };
}

export function resolveOfflineDraftSnapshot(
  draft: Pick<
    OfflineMovementDraft,
    'unitId' | 'toolCode' | 'specificationSnapshot' | 'snapshotCaptured'
  >,
  toolUnits: Array<Pick<ToolUnit, 'unitId' | 'toolCode'>>,
  toolTypeMap: Record<string, Pick<ToolType, 'specification'> | undefined>
): ResolvedOfflineSnapshot {
  const matchedUnit = toolUnits.find((u) => u.unitId === draft.unitId);
  const resolvedToolCode = (
    (typeof draft.toolCode === 'string' ? draft.toolCode : '') ||
    matchedUnit?.toolCode ||
    ''
  ).trim();

  const storedSpec =
    typeof draft.specificationSnapshot === 'string' ? draft.specificationSnapshot.trim() : '';

  if (draft.snapshotCaptured === true) {
    return {
      toolCode: resolvedToolCode,
      specificationSnapshot: storedSpec,
      source: 'STORED',
    };
  }

  if (storedSpec) {
    return {
      toolCode: resolvedToolCode,
      specificationSnapshot: storedSpec,
      source: 'STORED',
    };
  }

  const fallbackSpec = resolvedToolCode
    ? (toolTypeMap[resolvedToolCode]?.specification || '').trim()
    : '';
  if (fallbackSpec) {
    return {
      toolCode: resolvedToolCode,
      specificationSnapshot: fallbackSpec,
      source: 'FALLBACK',
    };
  }

  return {
    toolCode: resolvedToolCode,
    specificationSnapshot: '',
    source: 'EMPTY',
  };
}

export function buildOfflineMovementSyncPayload(
  draft: OfflineMovementDraft,
  context: {
    toolUnits: Array<Pick<ToolUnit, 'unitId' | 'toolCode'>>;
    toolTypeMap: Record<string, Pick<ToolType, 'specification'> | undefined>;
    machineMap: Record<string, Pick<Machine, 'machineName'> | undefined>;
    requireSpvApproval: boolean;
    isSpv: boolean;
  }
): OfflineSyncPayload {
  const snapshot = resolveOfflineDraftSnapshot(draft, context.toolUnits, context.toolTypeMap);
  return {
    transactionId: draft.id,
    unitId: draft.unitId,
    activity: draft.activity,
    eventDate: draft.eventDate,
    machineId: draft.machineId,
    machineName: draft.machineId ? context.machineMap[draft.machineId]?.machineName : undefined,
    vendorId: draft.vendorId,
    orderId: draft.orderId,
    ticketId: draft.ticketId,
    counter: draft.counter,
    remark: draft.remark,
    pic: draft.createdByName,
    specificationSnapshot: snapshot.specificationSnapshot,
    receiptOutcome: draft.receiptOutcome,
    createIssueCategory: draft.createIssueCategory,
    requireSpvApproval: context.requireSpvApproval,
    isSpv: context.isSpv,
  };
}

const DB_NAME = 'bladetrack_offline_db';
const STORE_NAME = 'pending_movements';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB tidak tersedia pada lingkungan ini.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      if ('onversionchange' in db) {
        db.onversionchange = () => db.close?.();
      }
      resolve(db);
    };
    req.onerror = () => reject(req.error);
  });
}

function closeDbSafe(db: IDBDatabase | null | undefined): void {
  try {
    if (db && typeof db.close === 'function') {
      db.close();
    }
  } catch {
    // ignore close errors
  }
}

export async function listOfflineDrafts(uid?: string): Promise<OfflineMovementDraft[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => {
        const items = ((req.result as OfflineMovementDraft[]) || []).map(normalizeOfflineDraft);
        const filtered = uid ? items.filter((i) => i.createdByUid === uid) : items;
        filtered.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
        closeDbSafe(db);
        resolve(filtered);
      };
      req.onerror = () => {
        closeDbSafe(db);
        reject(req.error);
      };
      tx.onabort = () => {
        closeDbSafe(db);
        reject(tx.error || new Error('IndexedDB transaction aborted'));
      };
    } catch (err) {
      closeDbSafe(db);
      reject(err);
    }
  });
}

export async function saveOfflineDraft(draft: OfflineMovementDraft): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  const normalized = normalizeOfflineDraft(draft);
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(normalized);
      tx.oncomplete = () => {
        closeDbSafe(db);
        resolve();
      };
      tx.onerror = () => {
        closeDbSafe(db);
        reject(tx.error);
      };
      tx.onabort = () => {
        closeDbSafe(db);
        reject(tx.error || new Error('IndexedDB transaction aborted'));
      };
    } catch (err) {
      closeDbSafe(db);
      reject(err);
    }
  });
}

export async function removeOfflineDraft(id: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => {
        closeDbSafe(db);
        resolve();
      };
      tx.onerror = () => {
        closeDbSafe(db);
        reject(tx.error);
      };
      tx.onabort = () => {
        closeDbSafe(db);
        reject(tx.error || new Error('IndexedDB transaction aborted'));
      };
    } catch (err) {
      closeDbSafe(db);
      reject(err);
    }
  });
}

export async function clearOfflineDraftsForUser(uid: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const items = await listOfflineDrafts(uid);
  if (!items.length) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      items.forEach((item) => store.delete(item.id));
      tx.oncomplete = () => {
        closeDbSafe(db);
        resolve();
      };
      tx.onerror = () => {
        closeDbSafe(db);
        reject(tx.error);
      };
      tx.onabort = () => {
        closeDbSafe(db);
        reject(tx.error || new Error('IndexedDB transaction aborted'));
      };
    } catch (err) {
      closeDbSafe(db);
      reject(err);
    }
  });
}
