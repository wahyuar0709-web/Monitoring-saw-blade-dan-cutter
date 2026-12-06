# UPDATED_REMEDIATION_ROADMAP.md

**Project:** BladeTrack — Saw Blade & Cutter Monitor  
**Phase:** Phase 3.5 — Dependency-Safe, Validated Remediation Roadmap  
**Status:** **AWAITING HUMAN APPROVAL (Phase 4 Blocked Until Explicit Confirmation)**

---

## Sequencing & Governance Rules

1. **Test Harness First:** Bootstrap automated unit + Firebase Rules Emulator tests (`UREM-01`) **before** touching `firestore.rules`, `firestoreService.ts` transactions, or paginated queries.
2. **Database Indexes Before Code:** Deploy `firestore.indexes.json` (`UREM-04`) **before** shipping compound `where` + `orderBy` queries.
3. **Coordinated Rules + Service Deployment:** Client payload updates (`lastTransactionId` if used, `updatedAt`, `payload` pinning, batch chunking `<=10–15` units) MUST land alongside or before strict `firestore.rules` enforcement, tested against Emulator first.
4. **Preserve Production Data & Owner Approvals:** Obtain explicit sign-off before modifying `firestore.rules`, creating Firestore indexes, altering `PRODUCTION_LEADER` permissions, or removing `BOOTSTRAP_ADMIN_EMAIL`.

---

## Execution Dependency Order

1. **`UREM-01` (`P1` Enabler)** — Bootstrap Vitest & Firebase Rules Emulator Harness
2. **`UREM-02` (`P1`)** — Fix Batch `identNr` Overwrite & Offline Spec Snapshot
3. **`UREM-03` (`P1`)** — Error PII Scrubbing (`formatUserError`), Unhandled Rejections & Stale Approval Handling
4. **`UREM-04` (`P1`)** — Deploy Composite Indexes + Safe Deterministic Queries & Cursor Pagination
5. **`UREM-05` (`P0`)** — Harden `firestore.rules` (Fixes `systemSettings`, `regrindOrders`, `problemActions`, `approvalRequests`, `auditLogs` & Verified `toolUnits` Transitions)
6. **`UREM-06` (`P1`)** — Workflow-Safe Atomic Transactions, Discrepancy Atomicity, Deterministic Idempotency & Offline IDB Lifecycle
7. **`UREM-07` (`P2`)** — Audit & Safely Retire Hardcoded Bootstrap Admin Email (Owner-Gated)
8. **`UREM-08` (`P2`)** — Fix PWA Subpath Assets, Workbox Precache Bloat, Dead Vite Plugin & Enable TS Strictness
9. **`UREM-09` (`P2`)** — Replace `xlsx@0.18.5` (Export Wrapper) & Remove 6 Unused Dependencies
10. **`UREM-10` (`P2`)** — Targeted `AppContext` Domain Refreshes (Eliminate 10-Collection Full Reloads)
11. **`UREM-11` (`P3`)** — Modularize Oversized Pages/Services & Standardize Accessible Modal Shell

---

## Detailed Task Specifications

### UREM-01 — Bootstrap Vitest & Firebase Rules Emulator Test Harness
- **Priority:** `P1` (Safety Prerequisite for `UREM-04`, `UREM-05`, `UREM-06`)
- **Problem:** 0 automated tests exist; editing `firestore.rules` or queries without tests creates high regression risk.
- **Affected Modules:** `package.json` (`devDependencies`), new `tests/` (`domain.test.ts`, `security.test.ts`, `firestore.rules.test.ts`).
- **Proposed Changes:** Install `vitest` and `@firebase/rules-unit-testing`; write baseline tests for `ACTIVITY_RULES`, `classifyStockLevel`, `sanitizeExcelRows`, and current `firestore.rules` baseline + adversarial exploit suite across all **10 roles**.
- **Dependencies:** None (Java/Firebase CLI required locally or in CI for Emulator execution).
- **Regression Risks:** None (additive test suite only).
- **Required Tests:** `npm test` green for unit suite; Emulator suite runs cleanly.
- **Acceptance Criteria:** Automated red-team tests reproduce `F-01` exploits on baseline rules before `UREM-05` fixes them.
- **Rollback Approach:** Remove `tests/` and devDependencies.

---

### UREM-02 — Fix Batch `identNr` Overwrite & Offline Draft `specificationSnapshot`
- **Priority:** `P1` (Data Integrity)
- **Problem:** `ToolUnitsPage.tsx:308` duplicates one `identNr` across up to 50 batch units; `OfflineMovementDraft` (`offlineQueue.ts`) omits `specificationSnapshot`/`toolCode` at scan time.
- **Affected Modules:** `src/pages/ToolUnitsPage.tsx`, `src/lib/offlineQueue.ts`, `src/pages/ScanPage.tsx`, `src/pages/QueuesPage.tsx`.
- **Proposed Changes:** Set `identNr` to `''` (or optional explicit per-unit input) when `batchPreviewIds.length > 1`; add optional `specificationSnapshot?: string` and `toolCode?: string` to `OfflineMovementDraft` at enqueue time with graceful fallback in `QueuesPage`.
- **Dependencies:** None.
- **Regression Risks:** Very low; fallback handles legacy IndexedDB drafts lacking new optional fields.
- **Required Tests:** Unit tests for multi-unit payload building and offline draft serialization/fallback.
- **Acceptance Criteria:** Batch units get unique/blank `identNr`; offline sync records original spec snapshot.
- **Rollback Approach:** Revert the 4 localized hunks.

---

### UREM-03 — Scrub PII Error Toasts, Fix Unhandled Rejections & Approval Conflicts
- **Priority:** `P1` (Security Hygiene & Functional Stability)
- **Problem:** Raw `FirestoreErrorInfo` JSON (`email`, `userId`, `providerInfo`) leaks in page error toasts; `QueuesPage.tsx:207-220` (`Tolak`), `MasterDataPage.tsx:454`, and `AdminPage.tsx:866,894,920` omit `catch` blocks; stale `PENDING` approvals get stuck when underlying unit changed.
- **Affected Modules:** `src/lib/firebase.ts` (or `src/lib/errors.ts`), `src/context/AppContext.tsx`, `src/services/firestoreService.ts`, `src/pages/QueuesPage.tsx`, `AdminPage.tsx`, `MasterDataPage.tsx`, `ToolUnitsPage.tsx`, `DashboardPage.tsx`, `ScanPage.tsx`, `RegrindOrdersPage.tsx`, `RegrindRequestsPage.tsx`, `ProblemActionPage.tsx`, `MovementLogPage.tsx`.
- **Proposed Changes:** Export `formatUserError(err)` stripping `authInfo` and wiring into all `notify(..., 'error')` call sites; add missing `try/catch` blocks; wrap `reviewApprovalRequest` Reject inside `runTransaction` (`status === 'PENDING'` check); surface actionable conflict prompt on Approve failure (`status !== valid` -> offer one-click `"Tandai Ditolak (Konflik Status)"` without altering existing enum until `UREM-05`).
- **Dependencies:** None.
- **Regression Risks:** Low.
- **Required Tests:** Unit tests for `formatUserError` + stale/concurrent approval UI handling.
- **Acceptance Criteria:** Zero unhandled rejections; zero JSON/`authInfo` exposed in UI toasts; stale approvals cleanly resolvable.
- **Rollback Approach:** Revert `formatUserError` and targeted `catch` additions.

---

### UREM-04 — Deploy Composite Indexes & Deterministic Queries / Cursor Pagination
- **Priority:** `P1` (Data Completeness & Quota Safety)
- **Problem:** `limit()` without `orderBy()` across operational collections; `fetchMovementLogs(max, unitId)` lacks `orderBy`; unbounded `getDocs(movementLogs)` during migration.
- **Affected Modules:** New `firestore.indexes.json`, `src/services/firestoreService.ts`, `src/context/AppContext.tsx`, `src/pages/MovementLogPage.tsx`, `src/pages/ToolUnitsPage.tsx`, `src/pages/RegrindOrdersPage.tsx`.
- **Proposed Changes (Redesigned Safely):**
  1. **Deploy `firestore.indexes.json` first:** Add `(unitId ASC, serverCreatedAt DESC)` on `movementLogs` (and `(processStatus ASC, ticketId DESC)` / `(status ASC, orderId DESC)` if filtered server-side). Wait for `ACTIVE` index status in Firebase before deploying query edits.
  2. **Use guaranteed fields ONLY for `orderBy`:**
     - `toolTypes`: `orderBy('toolCode', 'asc')` + cursor `startAfter`.
     - `toolMachines`: `orderBy('id', 'asc')` + cursor (no timestamp exists in schema!).
     - `identifierCorrections`: `orderBy('oldId', 'asc')` + cursor (no timestamp in schema!).
     - `toolUnits`: `orderBy('unitId', 'asc')` + cursor loop (`<=500`/page) when fetching inventory, surfacing truncation/loading state safely.
     - `movementLogs`: Keep `orderBy('serverCreatedAt', 'desc')` + add `orderBy('serverCreatedAt', 'desc')` to `unitId` query; replace `limit(5000)` toggle with cursor `"Muat Lebih Banyak"` pagination (`startAfter`).
     - `regrindRequests`, `regrindOrders`, `problemActions`, `approvalRequests`: Order by ID (`ticketId`/`orderId`/`issueId`/`requestId` DESC) or backfill required `createdAt` before sorting by `createdAt`; fetch open items without truncation + paginated closed archive.
  3. Replace unbounded `getDocs(collection(db, 'movementLogs'))` in `importFullMigrationBatched` with chunked `where(documentId(), 'in', slice30)` ID existence checks (or paged `orderBy(documentId())` keys-only check).
- **Dependencies:** `UREM-01` + live Firebase index creation approval.
- **Regression Risks:** Medium if code deploys ahead of index creation (`failed-precondition`). Strictly gate UI release on index build completion.
- **Required Tests:** Emulator test with >50 logs on 1 `unitId`, legacy docs missing optional timestamps, and migration resume without full scan.
- **Acceptance Criteria:** Zero `limit()` queries without guaranteed `orderBy()`; zero silent missing-field omissions; no unbounded collection reads.
- **Rollback Approach:** Revert `firestoreService.ts` query definitions.

---

### UREM-05 — Harden `firestore.rules` (Role Isolation, `systemSettings` & Server-Side SPV Gate)
- **Priority:** `P0` (Critical Security)
- **Problem:** Verified privilege escalations (`WAREHOUSE_ADMIN` can toggle `requireSpvApproval`; `PRODUCTION_LEADER` in `isOperator()`), unrestricted `regrindOrders` / `problemActions` / `toolUnits` direct writes, client-enforced SPV gate, unpinned `approvalRequests.payload`, public-to-members `auditLogs` read + arbitrary `auditLogs` creation.
- **Affected Modules:** `firestore.rules`, coordinated payload updates in `src/services/firestoreService.ts`, `firebase-blueprint.json`.
- **Proposed Changes (Redesigned to Preserve All Workflows & Stay < 20 Rule Reads):**
  1. **Close `systemSettings` P0 escalation (`rules:535`):** Require `isAdmin() || isSpv()` for toggling `requireSpvApproval` / `enableOfflineQueue` (or restrict `systemSettings` writes to `isAdmin() || isSpv()`).
  2. **Role cleanup (pending owner confirmation):** Move `PRODUCTION_LEADER` out of `isOperator()` into dedicated `canCreateTicket()` helper granting `create` on `regrindRequests` + `read` on operational collections.
  3. **Harden `regrindOrders` & `problemActions` updates:** Enforce `affectedKeys().hasOnly(...)` on `problemActions` (`['status','rootCause','actionPlan','resolution','pic','dueDate','updatedAt']`) and `regrindOrders` operator branch (`qtySent == unitIdsSent.size()`, `qtyReceived == unitIdsReceived.size()`, `qtyReceived <= qtySent`, `SELESAI` locked to `isSpv()`).
  4. **Harden `approvalRequests` (`rules:306-328`):** Enforce `payload.unitId == data.unitId && payload.activity == data.activity` (plus `'CONFLICT'` in allowed status enum if used).
  5. **Harden `toolUnits` + `movementLogs` linkage cleanly:**
     - Carve out explicit `isMasterEditor()` metadata-only update (`affectedKeys().hasOnly(['identNr', 'storageArea', 'notes', 'updatedAt'])`) so `updateToolUnitMeta` works without a movement log.
     - Add optional `lastTransactionId` field onto `toolUnits` for operational state updates: non-admin `toolUnits` state updates must satisfy `existsAfter(/databases/$(database)/documents/movementLogs/$(incoming().lastTransactionId))`, `getAfter(...).data.toStatus == incoming().currentStatus`, monotonic `regrindCount >= existing().regrindCount`, and SPV check (`!get(/databases/$(database)/documents/systemSettings/global).data.requireSpvApproval || !isSpvGatedTransition(...) || isSpv()`).
     - Preserve `isAdmin()` controlled master-import allowance (or chunked paired batch rules) so `importMasterDataBatched` & `importFullMigrationBatched` still function for admins.
  6. **Lock `auditLogs`:** Restrict `allow get, list` to `isAdmin() || isSpv() || userRole() == 'AUDITOR'`. Keep `create` bound to `isOperator() || isDocEditor() || isAdmin()` matching real write roles.
- **Dependencies:** Must deploy in sync with `UREM-06` client payloads (`lastTransactionId`, chunk sizes `<= 10–15` units!) and pass `UREM-01` Rules Emulator suite.
- **Requires Owner Approval?** **YES.**
- **Required Tests:** Exhaustive Emulator unit test suite across all 10 roles + negative exploit tests + full workflow parity tests (`updateToolUnitMeta`, `masterImport`, batch <=15, SPV approval).
- **Rollback Approach:** Immediately re-deploy previous `firestore.rules` via `deploy_firebase`.

---

### UREM-06 — Workflow-Safe Atomic Transactions, Idempotency & Offline IDB Lifecycle
- **Priority:** `P1` (Data Integrity & Concurrency)
- **Problem:** Split `DISCREPANCY` + `ProblemAction` writes, partial failures in multi-unit register/send/receive loops, `makeId('PRB')` same-second collisions, silent `unitIdsSent` inflation, missing online idempotency keys, offline replay error on pre-committed `transactionId`, unclosed `IDBDatabase` handles.
- **Affected Modules:** `src/services/firestoreService.ts`, `src/lib/offlineQueue.ts`, `src/pages/ScanPage.tsx`, `src/pages/ToolUnitsPage.tsx`, `src/pages/RegrindOrdersPage.tsx`, `src/pages/QueuesPage.tsx`, `src/types/domain.ts`.
- **Proposed Changes (Differentiated per Workflow):**
  - Combine `DISCREPANCY` update + `problemActions` + `auditLogs` into 1 atomic `runTransaction` (`markOrderDiscrepancy`).
  - Upgrade `makeId` to use `crypto.randomUUID()` entropy to prevent same-second collisions (`PRB`/`TRX`/`APR`).
  - Pass `lastTransactionId` on `toolUnits` updates inside `executeMovementTransaction` and `registerNewToolUnit`.
  - Implement atomic chunked `runTransaction` helpers (**max 10 units** for Register / Receive so rules stay well below 20 doc-access calls; **max 15 units** for Vendor Send), splitting `PENDING_APPROVAL` (`SCRAP`) items cleanly to deterministic `APR_${orderId}_${unitId}` docs instead of mixing into `regrindOrders` batch writes.
  - Gate `SELESAI DIASAH` missing-from-`unitIdsSent` recovery strictly to `!unit.currentOrderId` legacy recovery (with auto `DISCREPANCY` problem/audit tag) rather than silent mutation.
  - Supply intent-scoped `transactionId` from `ScanPage`, `RegrindRequestsPage`, `RegrindOrdersPage`, and deterministic `APR_${txId}` for approval requests.
  - In `QueuesPage.syncSingleDraft`: if `logRef.exists()` on replay and belongs to `actorUid`, treat as idempotent success (`ACCEPTED`) rather than `NEEDS_REVIEW`.
  - In `offlineQueue.ts`: add `typeof indexedDB === 'undefined'` guards to all functions and close `db` inside `tx.oncomplete` / `tx.onerror` / `tx.onabort`.
- **Dependencies:** Synchronize with `UREM-05`.
- **Required Tests:** Emulator concurrency, partial-batch failure & chunk retry, duplicate replay idempotency, and offline IDB lifecycle tests.
- **Rollback Approach:** Revert transactional batch wrappers while retaining ID entropy and IDB `close()`.

---

### UREM-07 — Audit & Safely Retire Hardcoded `BOOTSTRAP_ADMIN_EMAIL`
- **Priority:** `P2` (Auth Hardening)
- **Problem:** Personal email hardcoded in `src/lib/firebase.ts` and `firestore.rules:27` bypasses `users/{uid}.active` checks.
- **Proposed Changes:** Confirm active `ADMIN` user document exists in live Firestore; replace `isBootstrapAdmin()` in `firestore.rules` with standard `users/{uid}` `role == 'ADMIN' && active == true` check (or first-user zero-admins guard) and remove hardcoded email from client bundle.
- **Dependencies:** **Explicit owner verification & approval** (high admin-lockout risk if verified out of order).
- **Acceptance Criteria:** Verified admin retains access; deactivated admin document revokes access cleanly.
- **Rollback Approach:** Restore rule line via `deploy_firebase`.

---

### UREM-08 — Fix PWA Subpath Assets, Precache Bloat, Dead Plugin & Enable TS Strict
- **Priority:** `P2` (PWA & Build Hygiene)
- **Problem:** Root-absolute `/apple-touch-icon.png` & `/icon.svg` break under `/<repo>/`; `^\/data\/` denylist misses subpath; `dist/sw.js` precaches unused `assets/aistudio/*.png`; dead Vite plugin; `tsconfig.json` lacks `"strict": true`.
- **Affected Modules:** `index.html`, `vite.config.ts`, `tsconfig.json`.
- **Proposed Changes:** Use `./apple-touch-icon.png` & `./icon.svg`; update denylist to `/(^|\/)data\//`; add Workbox `globIgnores: ['assets/aistudio/**', 'data/**']`; remove dead `copy-unbundled-src-assets` plugin; enable `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true`. (Move `public/assets/aistudio/` to `/docs/` only if owner approves.)
- **Dependencies:** None.
- **Required Tests:** Build with both `VITE_BASE_PATH=/` and `VITE_BASE_PATH=/bladetrack/`; verify `dist/sw.js` precache manifest excludes reference PNGs; verify `tsc --noEmit` passes.
- **Acceptance Criteria:** Subpath build valid; precache bloat removed; strict TS active.
- **Rollback Approach:** Revert `index.html`, `vite.config.ts`, `tsconfig.json`.

---

### UREM-09 — Replace `xlsx@0.18.5` (Export Helper) & Remove 6 Unused Packages
- **Priority:** `P2` (Supply-Chain Hygiene — downgraded from `P1` because `XLSX.read` is never used)
- **Problem:** `xlsx@0.18.5` carries 2 High audit advisories; 6 packages in `package.json` have 0 imports (`@google/genai`, `express`, `dotenv`, `motion`, `@types/express`, `tsx`).
- **Affected Modules:** `package.json`, `bun.lock`, new `src/lib/excel.ts`, 8 export callers (`MovementLogPage`, `ToolUnitsPage`, `StockStatusPage`, `RegrindOrdersPage`, `ProblemActionPage`, `AdminPage`, `StockOpnamePanel`, `PurchaseRequisitionModal`).
- **Proposed Changes:** Uninstall the 6 unused packages; replace `xlsx` with dynamic-imported `exceljs` wrapped behind `src/lib/excel.ts` preserving `sanitizeExcelRows`, merged cells (`PurchaseRequisitionModal`), column widths, and 10-sheet workbook export (`AdminPage`).
- **Dependencies:** None.
- **Required Tests:** Formula-injection tests + round-trip visual/structural check on PR `.xlsx` & 10-sheet admin backup `.xlsx`; re-run `bun audit`.
- **Acceptance Criteria:** 0 High advisories on direct dependencies; all 8 exports functional.
- **Rollback Approach:** Restore `package.json`/`bun.lock` and export helper.

---

### UREM-10 — Optimize `AppContext` Domain Refresh Scope
- **Priority:** `P2` (Performance & Quota Efficiency)
- **Problem:** Every mutation calls `refreshAll()`, triggering 10 full collection fetches (+ Dashboard `fetchMovementLogs(450)`).
- **Affected Modules:** `src/context/AppContext.tsx`, page callers.
- **Proposed Changes:** Add targeted slice refresh helpers (`refreshUnits`, `refreshOrders`, `refreshTickets`, `refreshApprovals`, `refreshProblems`, `refreshMaster`) while retaining `refreshAll` for explicit manual reload / imports.
- **Dependencies:** Run after `UREM-01`–`UREM-06`.
- **Required Tests:** Verify unit counts, dashboard KPIs, and order views stay in sync after partial refreshes.
- **Acceptance Criteria:** Single scan/order/ticket actions reduce Firestore reads by >=60–80%.
- **Rollback Approach:** Alias targeted refresh helpers back to `refreshAll`.

---

### UREM-11 — Modularize Oversized Modules & Standardize Accessible Modal Shell
- **Priority:** `P3` (Maintainability & A11y)
- **Problem:** 6 files >1,000 lines (`firestoreService.ts` 1,858L, `DashboardPage` 1,576L, `RegrindOrdersPage` 1,526L, `ScanPage` 1,264L, `AdminPage` 1,255L, `ToolUnitsPage` 1,057L); `MasterDataPage` (3 modals) & `ProblemActionPage` (`editItem`) lack `role="dialog"`, `aria-modal`, backdrop close, and Escape handler. *(Corrected: `DashboardPage.tsx` `pendingTickets` is NOT dead code.)*
- **Affected Modules:** `src/services/*`, `src/pages/*`, new `src/components/Modal.tsx`.
- **Proposed Changes:** Extract shared accessible `<Modal>` wrapper and split `firestoreService.ts` + large pages into domain sub-modules cleanly without changing UX or props.
- **Dependencies:** `UREM-01` test suite + `UREM-10` complete.
- **Required Tests:** Unit + keyboard Escape/ARIA tests + E2E smoke check.
- **Acceptance Criteria:** All dialogs share accessible attributes and keyboard handling; service/page modules cleanly decomposed.
- **Rollback Approach:** Revert per extracted module.
