import { afterEach, describe, expect, it } from 'vitest';
import {
  buildOfflineMovementSyncPayload,
  listOfflineDrafts,
  normalizeOfflineDraft,
  resolveOfflineDraftSnapshot,
  saveOfflineDraft,
  type OfflineMovementDraft,
} from '@/src/lib/offlineQueue';

function createMockIndexedDb(initialRecords: Record<string, unknown>[] = []) {
  const store = new Map<string, Record<string, unknown>>(
    initialRecords.map((r) => [String(r.id), structuredClone(r)])
  );

  const mockIndexedDb = {
    open: () => {
      const openReq: Record<string, unknown> = {
        result: null,
        error: null,
        onupgradeneeded: null,
        onsuccess: null,
        onerror: null,
      };
      const db = {
        objectStoreNames: { contains: () => true },
        createObjectStore: () => ({}),
        transaction: () => {
          const tx: Record<string, unknown> = {
            error: null,
            oncomplete: null,
            onerror: null,
            objectStore: () => ({
              getAll: () => {
                const req: Record<string, unknown> = {
                  result: null,
                  error: null,
                  onsuccess: null,
                  onerror: null,
                };
                queueMicrotask(() => {
                  req.result = Array.from(store.values()).map((v) => structuredClone(v));
                  if (typeof req.onsuccess === 'function') req.onsuccess();
                });
                return req;
              },
              put: (val: Record<string, unknown>) => {
                store.set(String(val.id), structuredClone(val));
                queueMicrotask(() => {
                  if (typeof tx.oncomplete === 'function') tx.oncomplete();
                });
              },
              delete: (key: string) => {
                store.delete(String(key));
                queueMicrotask(() => {
                  if (typeof tx.oncomplete === 'function') tx.oncomplete();
                });
              },
            }),
          };
          return tx;
        },
      };
      queueMicrotask(() => {
        openReq.result = db;
        if (typeof openReq.onsuccess === 'function') openReq.onsuccess();
      });
      return openReq;
    },
  };

  return { mockIndexedDb, store };
}

const originalIndexedDbDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB');

afterEach(() => {
  if (originalIndexedDbDescriptor) {
    Object.defineProperty(globalThis, 'indexedDB', originalIndexedDbDescriptor);
  } else {
    delete (globalThis as Record<string, unknown>).indexedDB;
  }
});

describe('UREM-02 Final Acceptance: Offline Snapshot Empty-Value Integrity', () => {
  const baseDraft: OfflineMovementDraft = {
    id: 'TRX-261205-ABCD',
    unitId: 'SB-001',
    toolCode: 'SB-350',
    specificationSnapshot: 'D350 x B3.2 x d30 Z84',
    snapshotCaptured: true,
    activity: 'DIPASANG KE MESIN',
    eventDate: '2026-12-05',
    machineId: 'MC-01',
    remark: 'Shift 1',
    createdByUid: 'uid-op-1',
    createdByName: 'Operator Satu',
    createdAtIso: '2026-12-05T08:00:00.000Z',
    status: 'PENDING_SYNC',
  };

  it('1. new draft with non-empty specificationSnapshot uses stored snapshot even if master changed', () => {
    const resolved = resolveOfflineDraftSnapshot(
      {
        unitId: 'SB-001',
        toolCode: 'SB-350',
        specificationSnapshot: 'D350 x B3.2 x d30 Z84 (ORIGINAL)',
        snapshotCaptured: true,
      },
      [{ unitId: 'SB-001', toolCode: 'SB-350' }],
      {
        'SB-350': { specification: 'D350 x B4.0 x d30 Z96 (UPDATED MASTER)' },
      }
    );

    expect(resolved).toEqual({
      toolCode: 'SB-350',
      specificationSnapshot: 'D350 x B3.2 x d30 Z84 (ORIGINAL)',
      source: 'STORED',
    });
  });

  it('2. new draft with empty specificationSnapshot stays empty when snapshotCaptured is true even if master now has specification', () => {
    const resolved = resolveOfflineDraftSnapshot(
      {
        unitId: 'SB-001',
        toolCode: 'SB-350',
        specificationSnapshot: '',
        snapshotCaptured: true,
      },
      [{ unitId: 'SB-001', toolCode: 'SB-350' }],
      {
        'SB-350': { specification: 'D350 x B4.0 x d30 Z96 (UPDATED MASTER)' },
      }
    );

    expect(resolved).toEqual({
      toolCode: 'SB-350',
      specificationSnapshot: '',
      source: 'STORED',
    });
  });

  it('3. legacy draft without snapshotCaptured marker falls back to local toolUnits + master cache', () => {
    const resolved = resolveOfflineDraftSnapshot(
      {
        unitId: 'SB-001',
      },
      [{ unitId: 'SB-001', toolCode: 'SB-350' }],
      {
        'SB-350': { specification: 'D350 x B3.2 x d30 Z84' },
      }
    );

    expect(resolved).toEqual({
      toolCode: 'SB-350',
      specificationSnapshot: 'D350 x B3.2 x d30 Z84',
      source: 'FALLBACK',
    });
  });

  it('4. legacy draft with toolCode but without cached unit falls back using draft.toolCode', () => {
    const resolved = resolveOfflineDraftSnapshot(
      {
        unitId: 'SB-MISSING-FROM-CACHE',
        toolCode: 'SB-350',
      },
      [],
      {
        'SB-350': { specification: 'D350 x B3.2 x d30 Z84' },
      }
    );

    expect(resolved).toEqual({
      toolCode: 'SB-350',
      specificationSnapshot: 'D350 x B3.2 x d30 Z84',
      source: 'FALLBACK',
    });
  });

  it('5. legacy draft without snapshotCaptured, stored snapshot, or master returns EMPTY', () => {
    const resolved = resolveOfflineDraftSnapshot(
      {
        unitId: 'SB-UNKNOWN',
      },
      [],
      {}
    );

    expect(resolved).toEqual({
      toolCode: '',
      specificationSnapshot: '',
      source: 'EMPTY',
    });
  });

  it('6. legacy drafts and captured-empty drafts can both be read and saved in IndexedDB cleanly', async () => {
    const legacyDraftRaw = {
      id: 'TRX-LEGACY-01',
      unitId: 'SB-001',
      activity: 'KEMBALI KE GUDANG (TUMPUL)',
      eventDate: '2026-12-04',
      createdByUid: 'uid-op-1',
      createdByName: 'Operator Satu',
      createdAtIso: '2026-12-04T15:00:00.000Z',
      status: 'PENDING_SYNC',
    };

    const { mockIndexedDb, store } = createMockIndexedDb([legacyDraftRaw]);
    Object.defineProperty(globalThis, 'indexedDB', {
      value: mockIndexedDb,
      configurable: true,
      writable: true,
    });

    const initialLoaded = await listOfflineDrafts('uid-op-1');
    expect(initialLoaded).toHaveLength(1);
    expect(initialLoaded[0].id).toBe('TRX-LEGACY-01');
    expect(initialLoaded[0].toolCode).toBeUndefined();
    expect(initialLoaded[0].specificationSnapshot).toBeUndefined();
    expect(initialLoaded[0].snapshotCaptured).toBeUndefined();

    // Update & re-save legacy draft without forcing snapshotCaptured
    await saveOfflineDraft({ ...initialLoaded[0], status: 'NEEDS_REVIEW', errorMessage: 'Conflict' });
    const reSavedLegacy = store.get('TRX-LEGACY-01');
    expect(reSavedLegacy?.status).toBe('NEEDS_REVIEW');
    expect(reSavedLegacy?.snapshotCaptured).toBeUndefined();

    // Save new draft with snapshotCaptured: true and empty specificationSnapshot
    const capturedEmptyDraft: OfflineMovementDraft = {
      ...baseDraft,
      id: 'TRX-EMPTY-02',
      specificationSnapshot: '',
      snapshotCaptured: true,
    };
    await saveOfflineDraft(capturedEmptyDraft);

    const allLoaded = await listOfflineDrafts('uid-op-1');
    expect(allLoaded).toHaveLength(2);
    const loadedEmpty = allLoaded.find((d) => d.id === 'TRX-EMPTY-02');
    expect(loadedEmpty).toEqual(capturedEmptyDraft);

    const normalizedLegacy = normalizeOfflineDraft(legacyDraftRaw as OfflineMovementDraft);
    expect(normalizedLegacy.snapshotCaptured).toBeUndefined();
  });

  it('7. synchronization builds movement payload with the exact resolved snapshot', () => {
    const context = {
      toolUnits: [{ unitId: 'SB-001', toolCode: 'SB-350' }],
      toolTypeMap: {
        'SB-350': { specification: 'D350 x B4.0 x d30 Z96 (LATEST MASTER)' },
      },
      machineMap: {
        'MC-01': { machineName: 'Panel Saw 01' },
      },
      requireSpvApproval: false,
      isSpv: false,
    };

    const capturedEmptyPayload = buildOfflineMovementSyncPayload(
      {
        ...baseDraft,
        id: 'TRX-CAPTURED-EMPTY',
        specificationSnapshot: '',
        snapshotCaptured: true,
      },
      context
    );
    expect(capturedEmptyPayload.specificationSnapshot).toBe('');
    expect(capturedEmptyPayload.machineName).toBe('Panel Saw 01');

    const capturedValuePayload = buildOfflineMovementSyncPayload(
      {
        ...baseDraft,
        id: 'TRX-CAPTURED-SPEC',
        specificationSnapshot: 'D350 x B3.2 x d30 Z84 (AT SCAN TIME)',
        snapshotCaptured: true,
      },
      context
    );
    expect(capturedValuePayload.specificationSnapshot).toBe('D350 x B3.2 x d30 Z84 (AT SCAN TIME)');

    const legacyFallbackPayload = buildOfflineMovementSyncPayload(
      {
        id: 'TRX-LEGACY-SYNC',
        unitId: 'SB-001',
        activity: 'KEMBALI KE GUDANG (TUMPUL)',
        eventDate: '2026-12-04',
        createdByUid: 'uid-op-1',
        createdByName: 'Operator Satu',
        createdAtIso: '2026-12-04T15:00:00.000Z',
        status: 'PENDING_SYNC',
      },
      context
    );
    expect(legacyFallbackPayload.specificationSnapshot).toBe('D350 x B4.0 x d30 Z96 (LATEST MASTER)');
  });
});
