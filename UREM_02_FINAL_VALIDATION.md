# UREM_02_FINAL_VALIDATION.md

**Project:** BladeTrack — Saw Blade & Cutter Monitor  
**Milestone:** `UREM-02 — FINAL ACCEPTANCE FIX` (`Offline Snapshot Empty-Value Integrity`)  
**Status:** **COMPLETED & VERIFIED**

---

## 1. Root Cause Summary

In the initial `UREM-02` implementation, `resolveOfflineDraftSnapshot()` in `src/lib/offlineQueue.ts` distinguished stored snapshots from missing snapshots solely by checking `storedSpec.trim() !== ''`. Because an empty string (`""`) could represent **either**:

1. **A newly created offline draft** whose tool type genuinely had an empty specification at scan time (`specificationSnapshot: ""`), OR
2. **A legacy offline draft** saved before `UREM-02` that never captured the `specificationSnapshot` field (`undefined`),

a new offline draft created with `specificationSnapshot: ""` erroneously fell through to `toolTypeMap[resolvedToolCode]?.specification` at sync/render time if the master catalog was later updated, breaking historical snapshot fidelity.

---

## 2. Solution Design (`snapshotCaptured` Explicit Marker)

1. **`OfflineMovementDraft.snapshotCaptured?: boolean` (`src/lib/offlineQueue.ts`):**
   - Explicitly records whether the transaction capture step recorded the specification snapshot at enqueue time, even when that snapshot value is `""`.
   - `normalizeOfflineDraft()` preserves `snapshotCaptured` when boolean and leaves it `undefined` for legacy IndexedDB records.
2. **Capture at Scan Time (`src/pages/ScanPage.tsx`):**
   - `saveOfflineDraft(...)` now always writes `snapshotCaptured: true` alongside `toolCode: unit.toolCode` and `specificationSnapshot: spec?.specification || ''`.
3. **Deterministic Resolution (`resolveOfflineDraftSnapshot` & `buildOfflineMovementSyncPayload` in `src/lib/offlineQueue.ts`, wired in `src/pages/QueuesPage.tsx`):**
   - **When `draft.snapshotCaptured === true`:** Returns the stored value (`storedSpec`, including `""`) immediately with `source: 'STORED'`. Never consults or overwrites from `toolTypeMap` master data.
   - **When `draft.snapshotCaptured !== true` (legacy / pre-marker drafts):** Preserves compatibility—if a non-empty `specificationSnapshot` exists, uses it (`STORED`); otherwise safely falls back via `draft.toolCode` or `toolUnits` lookup into `toolTypeMap` (`FALLBACK`), or returns `""` (`EMPTY`) when no master spec exists.
   - **IndexedDB Schema Compatibility:** `DB_VERSION` remains `1`; old records lacking `toolCode`, `specificationSnapshot`, and `snapshotCaptured` continue to be read, updated, and saved cleanly.

---

## 3. Source Changes (Diff Summary)

### `src/lib/offlineQueue.ts`
- Added `snapshotCaptured?: boolean` to `OfflineMovementDraft`.
- Added `OfflineSyncPayload` and `buildOfflineMovementSyncPayload()` to unify sync payload construction from resolved snapshots.
- Updated `normalizeOfflineDraft()` to preserve boolean `snapshotCaptured`.
- Updated `resolveOfflineDraftSnapshot()` to short-circuit on `draft.snapshotCaptured === true` before any master fallback.

### `src/pages/ScanPage.tsx`
- Added `snapshotCaptured: true` to `saveOfflineDraft({...})` inside `handleCommit()`.

### `src/pages/QueuesPage.tsx`
- Replaced inline sync payload construction in `syncSingleDraft()` with `buildOfflineMovementSyncPayload(...)` so UI sync guarantees identical snapshot resolution behavior.

### `tests/unit/offlineQueue.test.ts`
- Replaced/expanded suite to cover all 7 required acceptance test cases (`tests/unit/offlineQueue.test.ts`, 7/7 passing).

---

## 4. Verification & Regression Results

| Check | Command | Result | Coverage |
| --- | --- | --- | --- |
| Unit Tests | `bun run test:unit` | **PASS (4 files, 44/44 tests)** | `domain.test.ts` (26), `offlineQueue.test.ts` (7), `security.test.ts` (7), `toolRegistration.test.ts` (4) |
| Firestore Rules Emulator | `bun run test:rules` | **PASS (2 files, 27/27 tests)** | `rbacMatrix.test.ts` (19 across 10 roles), `baselineSecurityReproduction.test.ts` (8) |
| TypeScript & Lint | `npm run lint` | **PASS (0 errors)** | Full workspace type-check |
| Production Build | `npm run build` | **PASS (`dist/` generated)** | Vite + PWA Workbox bundle |

### Offline Snapshot Test Matrix (`tests/unit/offlineQueue.test.ts`)
1. **New draft with non-empty `specificationSnapshot` & `snapshotCaptured: true`** → returns stored snapshot (`STORED`), ignores newer master spec.
2. **New draft with empty `specificationSnapshot: ""` & `snapshotCaptured: true`** → stays `""` (`STORED`), ignores newly populated master spec.
3. **Legacy draft without `snapshotCaptured` marker** → falls back via `toolUnits` + `toolTypeMap` (`FALLBACK`).
4. **Legacy draft with `toolCode` but without unit in `toolUnits` cache** → falls back via `draft.toolCode` (`FALLBACK`).
5. **Legacy draft without `snapshotCaptured`, snapshot, or master spec** → returns `""` (`EMPTY`).
6. **IndexedDB backward compatibility** → reads and re-saves legacy drafts cleanly alongside new `snapshotCaptured: true` empty drafts.
7. **Synchronization payload fidelity** → `buildOfflineMovementSyncPayload()` emits `""` for captured-empty drafts, stored spec for captured-value drafts, and resolved fallback spec for legacy drafts.

---

## 5. Strict Scope Confirmation

- **Not Modified:** `firestore.rules`, `ACTIVITY_RULES`, `movementLogs` schema, approval workflow, role permissions, or `UREM-03`–`UREM-11`.
- **Git Actions:** No commits or pushes performed.
