import type { IssueCategory, OfficialActivity, QueueItemStatus } from '../types/domain';

export interface OfflineMovementDraft {
  id: string; // idempotency transactionId
  unitId: string;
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

const DB_NAME = 'bladetrack_offline_db';
const STORE_NAME = 'pending_movements';
const DB_VERSION = 1;

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listOfflineDrafts(uid?: string): Promise<OfflineMovementDraft[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAll();
    req.onsuccess = () => {
      const items = (req.result as OfflineMovementDraft[]) || [];
      const filtered = uid ? items.filter((i) => i.createdByUid === uid) : items;
      filtered.sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
      resolve(filtered);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveOfflineDraft(draft: OfflineMovementDraft): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(draft);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function removeOfflineDraft(id: string): Promise<void> {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearOfflineDraftsForUser(uid: string): Promise<void> {
  const items = await listOfflineDrafts(uid);
  if (!items.length) return;
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    items.forEach((item) => store.delete(item.id));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
