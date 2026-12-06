# REMEDIATION_ROADMAP.md

**Application:** BladeTrack — Monitoring Saw Blade & Cutter  
**Phase:** Phase 3 — Prioritized Remediation Plan  
**Status:** **AWAITING HUMAN APPROVAL** (Do not begin Phase 4 until explicit approval is granted)

---

## Governance Rules for Execution (Phase 4)

1. Execute **one task at a time** in the priority order below unless a dependency requires sequential pairing.
2. Before modifying any module, record current behavior, implement the minimal safe change, add/run automated tests, review the diff, and run regression checks.
3. High-risk tasks affecting `firestore.rules`, transactional integrity, or destructive admin utilities require explicit confirmation before deployment.

---

## Prioritized Task Backlog

### REM-01 — Server-Side Query Ordering & Complete Collection Pagination
- **Priority:** `P1` (Priority 1: Data Integrity & Data Loss Prevention)
- **Problem:** Core reads in `src/services/firestoreService.ts` (`fetchToolUnits(2000)`, `fetchRegrindOrders(1000)`, `fetchMovementLogs(maxDocs, unitId)`, `fetchRegrindRequests(300)`, `fetchProblemActions(300)`, `fetchApprovalRequests(200)`, and master `fetchAll*`) apply `limit()` without `orderBy(...)`, then sort client-side. Once a collection exceeds its limit, Firestore returns an arbitrary document-ID-ordered slice and silently drops newer records. Separately, `importFullMigrationBatched` issues an unbounded `getDocs(collection(db, 'movementLogs'))`.
- **Affected Modules:**
  - `src/services/firestoreService.ts`
  - `src/context/AppContext.tsx`
  - `src/pages/ToolUnitsPage.tsx`, `src/pages/MovementLogPage.tsx`
  - New `firestore.indexes.json` (if composite indexes are required for `where` + `orderBy`)
- **Proposed Changes:**
  - Add deterministic `orderBy` clauses (e.g., `updatedAt` / `createdAt` / `serverCreatedAt` descending) on all bounded queries.
  - Replace hard single-shot limits with cursor-based pagination (`startAfter`) or explicitly documented complete master reads where bounded sizes are guaranteed, and expose clear truncation state if any ceiling is hit.
  - Remove unbounded `getDocs(collection(db, 'movementLogs'))` in `importFullMigrationBatched` by using `getCountFromServer` or paginated existence checks.
  - Define required composite indexes (e.g., `movementLogs`: `unitId` ASC + `serverCreatedAt` DESC) in `firestore.indexes.json`.
- **Dependencies:** None (should land before scale exceeds 300 logs/requests or 1,000 orders / 2,000 units).
- **Regression Risks:** Queries combining `where` and `orderBy` on different fields will fail at runtime until composite indexes are deployed to Firestore.
- **Required Tests:**
  - Unit/Emulator test verifying newest `movementLogs` for a `unitId` are returned when >50 logs exist.
  - Pagination boundary test verifying records >2,000 units or >1,000 orders are not silently truncated.
- **Acceptance Criteria:** Every `limit()` query has explicit `orderBy(...)`; per-unit history always returns most recent events first; composite indexes documented and verified; no unbounded `getDocs` on `movementLogs`.
- **Rollback Approach:** Revert query changes in `firestoreService.ts` and index definitions if an unexpected index build delay blocks reads.

---

### REM-02 — Fix Batch `identNr` Overwrite Bug & Preserve Offline Draft Specification Snapshot
- **Priority:** `P1` (Priority 1: Data Integrity & Data Loss Prevention)
- **Problem:**
  1. In `ToolUnitsPage.tsx` (`handleCreateBatch`), the ternary `batchPreviewIds.length === 1 ? newIdentNr.trim() : newIdentNr.trim()` assigns the same `identNr` to every unit in a multi-unit batch instead of keeping `identNr` unique or blank/suffixed.
  2. In `QueuesPage.tsx` (`handleSyncItem`), replaying an offline draft reads `toolUnitMap[item.unitId]` at sync time to populate `specificationSnapshot` instead of reading the snapshot captured when the offline scan was queued.
- **Affected Modules:**
  - `src/pages/ToolUnitsPage.tsx`
  - `src/lib/offlineQueue.ts`
  - `src/pages/ScanPage.tsx`
  - `src/pages/QueuesPage.tsx`
- **Proposed Changes:**
  - In `ToolUnitsPage.tsx`, clear or explicitly per-unit scope `identNr` when `batchPreviewIds.length > 1` (e.g., `batchPreviewIds.length === 1 ? newIdentNr.trim() : ''` or optional per-unit serial suffix).
  - Add optional `specificationSnapshot` and `toolCode` metadata onto `OfflineDraftItem` at enqueue time in `ScanPage.tsx` and use them in `QueuesPage.tsx`.
- **Dependencies:** None.
- **Regression Risks:** Existing queued IndexedDB drafts created before schema extension must fall back gracefully when `specificationSnapshot` is missing on the draft object.
- **Required Tests:**
  - Unit tests for batch registration payload generation and offline draft serialization/fallback.
- **Acceptance Criteria:** Multi-unit registration does not duplicate identical `identNr` serials across distinct `Unit_ID`s; synced offline drafts preserve original tool code/spec context.
- **Rollback Approach:** Revert targeted edits in `ToolUnitsPage.tsx`, `offlineQueue.ts`, `ScanPage.tsx`, and `QueuesPage.tsx`.

---

### REM-03 — Atomic Multi-Unit Batch Transactions, Atomic Discrepancy Writes & Atomic Audit Logging
- **Priority:** `P1` (Priority 1: Data Integrity / Transaction Reliability)
- **Problem:**
  1. Batch unit registration (`ToolUnitsPage.tsx`), batch vendor send (`RegrindOrdersPage.tsx`), and batch partial receive (`RegrindOrdersPage.tsx`) execute sequential loops of independent transactions — a mid-batch network/validation failure leaves partially committed units and inconsistent orders.
  2. Marking an order `DISCREPANCY` (`RegrindOrdersPage.tsx`) performs two separate non-atomic calls (`updateRegrindOrderMeta` then `createProblemAction`).
  3. `writeAudit` (`firestoreService.ts`) runs outside transactions and catches errors silently with `console.warn`, allowing critical actions to commit without an audit trail.
  4. `SELESAI DIASAH` (`firestoreService.ts`) silently appends missing `unitId` values to `order.unitIdsSent` instead of raising an explicit discrepancy/validation error.
- **Affected Modules:**
  - `src/services/firestoreService.ts`
  - `src/pages/ToolUnitsPage.tsx`
  - `src/pages/RegrindOrdersPage.tsx`
- **Proposed Changes:**
  - Implement atomic Firestore `runTransaction` / chunked `writeBatch` helpers for multi-unit registration and batch vendor send/receive (within Firestore's 500-write transaction limit), returning per-batch rollback or strict pre-validation before any write.
  - Combine `DISCREPANCY` order update + `problemActions` ticket creation + `auditLogs` write inside a single `runTransaction`.
  - Embed critical `auditLogs` writes inside the corresponding `runTransaction` / `writeBatch` for state-changing admin, order, and movement actions, or fail deterministically if audit policy requires strict traceability.
  - Remove silent mutation of `unitIdsSent` on `SELESAI DIASAH`; reject mismatched unit-order associations or route explicitly through Discrepancy.
- **Dependencies:** `REM-04` (Security rules must permit paired atomic writes cleanly).
- **Regression Risks:** Firestore transactions require all `get()` calls before writes and cap at 500 operations/document locks; large vendor batches (>150 units = >450 writes) need explicit batch size caps or chunking with idempotency keys.
- **Required Tests:**
  - Integration tests (Firestore Emulator) simulating failure on unit #3 of a 5-unit batch (verifying 0 units committed) and discrepancy failure rollback.
- **Acceptance Criteria:** Discrepancy + Problem ticket commit atomically; batch send/register pre-validate and execute atomically up to safe transaction caps; unexpected unit-order mismatches fail safely rather than mutating `unitIdsSent`.
- **Rollback Approach:** Revert transactional batch wrappers to prior single-item handlers while keeping pre-validation checks intact.

---

### REM-04 — Harden Firestore Security Rules (`firestore.rules`) & Server-Side Invariants
- **Priority:** `P0` (Priority 2: Critical Security & Integrity Vulnerabilities)
- **Problem:** Verified gaps in `firestore.rules`:
  1. `problemActions` `update` (line 501) lacks `affectedKeys().hasOnly(...)` restriction, allowing operators to alter `category`, `unitId`, `orderId`, `description`, `createdAt`.
  2. `regrindOrders` `update` `isOperator()` branch (line 486) lacks `affectedKeys()` restrictions and does not enforce `qtySent == unitIdsSent.size()` or `qtyReceived <= qtySent` or disallow tampering with closed orders (`SELESAI`) or order lineage.
  3. `toolUnits` `update` (lines 417–424) allows `isOperator()` to mutate `currentStatus`, `regrindCount`, `lifeNo`, and `currentOrderId` directly without proving a linked `movementLogs` write via `existsAfter` / `getAfter` or validating monotonic counters.
  4. `movementLogs` `create` (line 456) validates schema/actor, but allows creating arbitrary log entries without `existsAfter` verification against the referenced `toolUnits` document.
  5. Only `movementLogs` and `auditLogs` enforce server time (`== request.time`); `createdAt`/`updatedAt` on other collections trust client strings.
  6. `executeMovementTransaction` passes client boolean `requireSpvApproval` & `isSpv`; Firestore rules do not enforce SPV-only approval when `systemSettings/global.requireSpvApproval == true`.
  7. `auditLogs` and operational queues are readable (`allow list`) by every active role regardless of function (e.g., `PURCHASING`/`EXIM`/`PRODUCTION_LEADER`).
- **Affected Modules:**
  - `firestore.rules`
  - `src/services/firestoreService.ts` (ensure client payloads always conform to tightened `request.resource.data` & `request.time` rules)
- **Proposed Changes:**
  - Add explicit `affectedKeys().hasOnly(...)` whitelists on `problemActions` update and `regrindOrders` operator update, plus invariants (`qtySent == unitIdsSent.size()`, `qtyReceived <= qtySent`, status transition guard).
  - Enforce server-side `getAfter` / `existsAfter` cross-checks between `toolUnits` status mutations and `movementLogs` creation, and monotonic `regrindCount`/`lifeNo` rules.
  - Enforce `serverUpdatedAt == request.time` (or `serverTimestamp()`) on mutable records alongside legacy string timestamps if needed for display compatibility.
  - Enforce SPV role check in `firestore.rules` using `get(/databases/$(database)/documents/systemSettings/global).data.requireSpvApproval` when transitioning into `SCRAP` (except via approved `approvalRequests`) or performing restricted overrides (`LOLOS CEK KARAT`, `DIALIHKAN KE ASAH`).
  - Restrict `auditLogs` read access strictly to `isAdmin() || isSpv() || userRole() == 'AUDITOR'`.
- **Dependencies:** Synchronize with `REM-03` before deploying updated rules so client payloads satisfy all rule assertions.
- **Regression Risks:** **High if deployed out of sync** — any client mutation missing a newly required field or violating `affectedKeys()` / `getAfter()` will receive `permission-denied`.
- **Required Tests:**
  - Comprehensive Firebase Rules unit test suite (`@firebase/rules-unit-testing`) covering every role (`PENDING`, `OPERATOR`, `PRODUCTION_LEADER`, `PURCHASING`, `EXIM`, `SPV`, `AUDITOR`, `ADMIN`), positive flows, and negative bypass attempts.
- **Acceptance Criteria:** 100% pass on Firebase Rules test suite against local Emulator; zero `permission-denied` regressions across all legitimate UI workflows; direct client-SDK tampering attempts rejected.
- **Rollback Approach:** Re-deploy previous known-good `firestore.rules` via Firebase console/CLI (`deploy_firebase`) immediately if legitimate workflows fail.

---

### REM-05 — Remediate High-Severity Vulnerable Dependency (`xlsx@0.18.5`) & Remove Unused Packages
- **Priority:** `P1` (Priority 2: Critical Security / Supply-Chain Risk)
- **Problem:** `bun audit` reports 2 High-severity vulnerabilities in direct dependency `xlsx@0.18.5` (Prototype Pollution & ReDoS). Additionally, `package.json` includes 6 unused dependencies (`@google/genai`, `express`, `dotenv`, `motion`, `@types/express`, `tsx`) that increase install surface and maintenance noise.
- **Affected Modules:**
  - `package.json`, `bun.lock`
  - All XLSX export/import callers: `src/pages/MovementLogPage.tsx`, `src/pages/ToolUnitsPage.tsx`, `src/pages/StockStatusPage.tsx`, `src/pages/RegrindOrdersPage.tsx`, `src/pages/ProblemActionPage.tsx`, `src/pages/AdminPage.tsx`, `src/components/StockOpnamePanel.tsx`, `src/components/PurchaseRequisitionModal.tsx`, `src/services/firestoreService.ts`
- **Proposed Changes:**
  - Migrate XLSX generation/parsing from unmaintained `xlsx@0.18.5` on npm to a maintained, actively patched library (e.g., `exceljs` or `@e965/xlsx` / official SheetJS tarball `0.20.3+` if policy permits; prefer `exceljs` for clean npm audit and strong styling/formula protection), wrapped behind a single shared export/import helper in `src/lib/excel.ts` preserving `sanitizeExcelRows`.
  - Remove unused packages (`@google/genai`, `express`, `dotenv`, `motion`, `@types/express`, `tsx`).
  - Re-evaluate transitive `@grpc/grpc-js` advisory by checking latest compatible `firebase` JS SDK patch release.
- **Dependencies:** None.
- **Regression Risks:** Subtle column width, date formatting, or multi-sheet export differences (notably in `PurchaseRequisitionModal.tsx` and `AdminPage.tsx`).
- **Required Tests:**
  - Unit tests verifying formula-injection sanitization and round-trip export/import on `AdminPage` migration workbook and PR Excel export.
  - Re-run `bun audit` confirming zero High vulnerabilities in direct dependencies.
- **Acceptance Criteria:** `xlsx@0.18.5` removed; all 8 existing Excel export/import workflows verified working; unused packages removed; `bun audit` clean for direct dependencies.
- **Rollback Approach:** Restore previous `package.json`/`bun.lock` and export call sites if formatting incompatibility blocks operations.

---

### REM-06 — Fix Approval Conflict Handling, Unhandled Rejections & PII Leakage in Error Toasts
- **Priority:** `P1` (Priority 3 & 6: Broken Core Functionality & Major Frontend Bugs)
- **Problem:**
  1. In `QueuesPage.tsx` (line 218), the SPV **Tolak (Reject)** button awaits `reviewApprovalRequest(...)` without `try/catch`, producing an unhandled rejection on failure.
  2. In `firestoreService.ts` (`reviewApprovalRequest`), if approving a request fails inside `executeMovementTransaction` (e.g., unit status already changed while pending), the request stays stuck in `PENDING` instead of handling conflict state gracefully; also `reviewApprovalRequest` does not verify inside a transaction that the approval isn't already reviewed (`PENDING` guard).
  3. Multiple pages (`ScanPage`, `ToolUnitsPage`, `RegrindOrdersPage`, `AdminPage`, `ProblemActionPage`, `RegrindRequestsPage`, `QueuesPage`) pass raw `err.message` into `notify(..., 'error')`; when `handleFirestoreError` throws `JSON.stringify(FirestoreErrorInfo)`, user-facing toasts leak raw JSON containing `authInfo` (`userId`, `email`, `providerInfo`).
  4. `MasterDataPage.tsx` (`removeToolMachine`), `AdminPage.tsx` (`fetchAllUsers`, `updateUserRole`), `ToolUnitsPage.tsx` (`openDetail`), and `DashboardPage.tsx` (`fetchMovementLogs`) either omit `try/catch` or silently swallow errors (`catch(() => {})`) without surfacing feedback.
- **Affected Modules:**
  - `src/services/firestoreService.ts`
  - `src/context/AppContext.tsx`
  - `src/pages/QueuesPage.tsx`, `src/pages/ScanPage.tsx`, `src/pages/ToolUnitsPage.tsx`, `src/pages/RegrindOrdersPage.tsx`, `src/pages/AdminPage.tsx`, `src/pages/MasterDataPage.tsx`, `src/pages/ProblemActionPage.tsx`, `src/pages/RegrindRequestsPage.tsx`, `src/pages/DashboardPage.tsx`
- **Proposed Changes:**
  - Create a shared `formatUserError(err: unknown): string` helper that extracts clean `.error` messages from `FirestoreErrorInfo` JSON payloads (never exposing `authInfo` in UI toasts, while keeping console diagnostics for debugging) and wire it into `AppContext.notify` or all error handlers.
  - Make `reviewApprovalRequest` transactional on the `approvalRequests` status check (`status === 'PENDING'`), and surface conflict guidance (or auto-mark `CONFLICT` / allow stale cleanup) if the underlying unit transitioned in the meantime.
  - Wrap missing `try/catch` blocks (`QueuesPage` Reject, `MasterDataPage.removeToolMachine`, `AdminPage` user fetch/role updates, `ToolUnitsPage.openDetail`, `DashboardPage.fetchMovementLogs`) with proper user feedback.
- **Dependencies:** Coordinates cleanly with `REM-04`.
- **Regression Risks:** Low; localized to error handling and approval state transitions.
- **Required Tests:**
  - Unit tests for `formatUserError` (plain `Error`, `FirestoreErrorInfo` JSON string, unknown throwable).
  - Integration/unit tests for concurrent SPV approval (double-approve prevention & stale unit status handling).
- **Acceptance Criteria:** Zero unhandled promise rejections across UI actions; zero raw JSON/`authInfo` strings displayed in toasts; double-approval or stale-unit approval reports actionable feedback.
- **Rollback Approach:** Revert helper and per-page `catch` wrappers.

---

### REM-07 — Externalize / Audit Bootstrap Admin & Enforce Role Integrity
- **Priority:** `P2` (Priority 4: Authentication & Authorization Hardening)
- **Problem:** `BOOTSTRAP_ADMIN_EMAIL` (`elsafitriani757@gmail.com`) is hardcoded in client source (`src/lib/firebase.ts`) and `firestore.rules` (line 27), exposing an administrative account email in public bundles/repo and bypassing Firestore `users/{uid}` deactivation checks (`userRole()` returns `'ADMIN'` unconditionally for that email).
- **Affected Modules:**
  - `src/lib/firebase.ts`, `src/context/AppContext.tsx`
  - `firestore.rules`
- **Proposed Changes:**
  - Confirm with project owner whether bootstrap fallback should transition to an explicit `users/{uid}` admin flag or Firebase Custom Claims, then remove hardcoded personal email from client bundle (`src/lib/firebase.ts`) or gate bootstrap promotion strictly to first-time initial setup when zero active `ADMIN` documents exist.
- **Dependencies:** Requires owner verification (`ADMIN` user doc confirmed active in Firestore before removing bootstrap fallback from `firestore.rules`).
- **Regression Risks:** **High if removed before verifying `users/{uid}` admin doc exists** — could lock out sole administrator.
- **Required Tests:** Emulator test confirming seeded `users/{adminUid}` with `role: 'ADMIN', active: true` retains full admin access without email hardcoding.
- **Acceptance Criteria:** Admin authorization governed by verified `users/{uid}` role/claims (and active flag) rather than hardcoded client email.
- **Rollback Approach:** Re-enable bootstrap email rule in `firestore.rules` if admin lockout occurs.

---

### REM-08 — Fix IndexedDB Handle Lifecycle & Duplicate-Submit Idempotency
- **Priority:** `P2` (Priority 5: Transaction & Offline Reliability)
- **Problem:**
  1. `src/lib/offlineQueue.ts` opens IndexedDB connections on every call without closing `db` when complete, risking `versionchange` blocking across tabs.
  2. Network retries / double clicks in `ScanPage`, `RegrindOrdersPage`, and `QueuesPage` rely primarily on React loading state rather than deterministic idempotency keys (`transactionId` / `draftId`).
- **Affected Modules:**
  - `src/lib/offlineQueue.ts`
  - `src/services/firestoreService.ts`
- **Proposed Changes:**
  - Ensure `db.close()` runs in transaction completion/error handlers inside `offlineQueue.ts`.
  - Support caller-supplied deterministic `transactionId` (e.g., derived from offline `draft.id`) so replaying an already-committed `movementLogs/{transactionId}` fails idempotently rather than creating duplicate movements.
- **Dependencies:** Works alongside `REM-03` & `REM-04`.
- **Regression Risks:** Minimal; offline queue already stores unique UUID/ID per draft.
- **Required Tests:** Unit test simulating duplicate replay of the same `draft.id` verifying second attempt does not double-increment `regrindCount`.
- **Acceptance Criteria:** IndexedDB connections cleanly closed; duplicate submission with same `transactionId` cannot double-mutate `toolUnits`.
- **Rollback Approach:** Revert `offlineQueue.ts` and optional `transactionId` parameter.

---

### REM-09 — Fix Subpath PWA Assets, Dead Vite Plugin & Precaching Bloat
- **Priority:** `P2` (Priority 7 & DevOps: Build & PWA Reliability)
- **Problem:**
  1. `index.html` lines 17–18 use root-absolute `/apple-touch-icon.png` and `/icon.svg`, breaking icons on subpath deployments (`VITE_BASE_PATH=/<repo>/` in `.github/workflows/deploy-pages.yml`).
  2. `vite.config.ts` line 52 uses `navigateFallbackDenylist: [/^\/data\//, ...]` which does not match subpath `/<repo>/data/`, and precaches `**/*.png` with a 10 MB cap, accidentally bundling unused reference PNGs from `public/assets/aistudio/` into `dist/` and Workbox precache.
  3. `vite.config.ts` lines 86–97 contain dead plugin `copy-unbundled-src-assets` pointing to non-existent `src/assets`.
  4. `package.json` `lint` script only runs `tsc --noEmit` without `strict` or ESLint.
- **Affected Modules:**
  - `index.html`
  - `vite.config.ts`
  - `tsconfig.json`
  - `public/assets/aistudio/` (relocate out of `public/` to `/docs/design-references/` upon owner approval, or exclude via `workbox.globIgnores`)
- **Proposed Changes:**
  - Use relative `./apple-touch-icon.png` and `./icon.svg` in `index.html`.
  - Exclude `assets/aistudio/**` and `data/**` from Workbox precache (`globIgnores`), tighten `maximumFileSizeToCacheInBytes`, fix `navigateFallbackDenylist` regex (`/(^|\/)data\//`), and remove dead `copy-unbundled-src-assets` plugin.
  - Enable `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true` in `tsconfig.json` (already verified passing 0 errors!).
- **Dependencies:** Confirm with user before moving `public/assets/aistudio/` or excluding it from build output.
- **Regression Risks:** Low; relative icon links work cleanly on both `/` and `/<repo>/` because Vite serves `index.html` at base root.
- **Required Tests:** Build test with both `VITE_BASE_PATH=/` and `VITE_BASE_PATH=/bladetrack/` inspecting generated `dist/index.html`, `dist/manifest.webmanifest`, and `dist/sw.js` precache list.
- **Acceptance Criteria:** Subpath build loads icons/manifest/SW cleanly; `dist/sw.js` does not precache reference design screenshots; `tsc --noEmit` enforces `strict: true`.
- **Rollback Approach:** Revert `vite.config.ts`, `index.html`, and `tsconfig.json`.

---

### REM-10 — Optimize `AppContext` Refresh Scope & Modularize Monolithic Services/Pages
- **Priority:** `P2` (Priority 7 & 8: Performance, Architecture & Technical Debt)
- **Problem:**
  1. `AppContext.refreshAll()` unconditionally re-fetches all 10 Firestore collections on every single unit scan, order edit, or ticket update, increasing Firestore read quota usage and UI latency.
  2. Six files exceed 1,000 lines (`firestoreService.ts`: 1,858L; `DashboardPage.tsx`: 1,576L; `RegrindOrdersPage.tsx`: 1,526L; `ScanPage.tsx`: 1,264L; `AdminPage.tsx`: 1,255L; `ToolUnitsPage.tsx`: 1,057L), mixing transport/persistence, domain validation, CSV/XLSX formatting, and UI state.
  3. `DashboardPage.tsx` contains minor dead/unused computations (`pendingTickets` computed on line 304) and triggers redundant `fetchMovementLogs(450)` outside `AppContext` cache.
- **Affected Modules:**
  - `src/context/AppContext.tsx`
  - `src/services/firestoreService.ts` (split cleanly by domain: `unitsService`, `ordersService`, `masterService`, `migrationService`, `auditService`)
  - `src/pages/*`
- **Proposed Changes:**
  - Introduce targeted domain refresh methods (`refreshUnits`, `refreshOrders`, `refreshTickets`, `refreshMaster`) so single mutations only re-fetch affected slices (keeping `refreshAll` for explicit user refresh/import).
  - Extract reusable sub-modules/components from `firestoreService.ts` and top 4 oversized pages without altering existing props, routes, or behavior.
- **Dependencies:** Execute **after** `REM-01` through `REM-06` and once `REM-11` test harness is in place to guard against regressions.
- **Regression Risks:** Medium — refactoring large pages without automated test coverage can break subtle UI state flows.
- **Required Tests:** Unit tests on split service modules + regression E2E pass covering Dashboard, Scan, Tool Units, Regrind Orders, Queues, and Admin.
- **Acceptance Criteria:** Mutations refresh only relevant collections; `firestoreService.ts` and large pages decomposed into cohesive modules under ~400–500 lines each; zero functional regressions.
- **Rollback Approach:** Git/file-level revert per extracted module.

---

### REM-11 — Establish Automated Test Infrastructure (Unit, Rules Emulator, E2E)
- **Priority:** `P2` (Priority 6 & 8: Testing & Regression Safety — can be bootstrapped early in parallel with `REM-01`/`REM-04`)
- **Problem:** The codebase has **0 automated tests** (`*.test.*`, `*.spec.*`) — zero unit tests for `ACTIVITY_RULES` / `security.ts` / aging & stock math, zero Firebase Rules tests, and zero E2E workflow tests.
- **Affected Modules:**
  - `package.json` (devDependencies: `vitest`, `@testing-library/react`, `@firebase/rules-unit-testing`, `@playwright/test` as approved)
  - New `tests/` directory (`domain.test.ts`, `security.test.ts`, `firestore.rules.test.ts`, `e2e/` workflows)
- **Proposed Changes:**
  - Add Vitest unit tests covering `src/types/domain.ts` (every valid/invalid `ACTIVITY_RULES` transition, `classifyStockLevel`, `getVendorSlaLimit`, `canMoveToStatus`), `src/lib/security.ts`, and `src/lib/offlineQueue.ts`.
  - Add Firestore Emulator rules tests covering `firestore.rules`.
  - Add critical-path E2E smoke scripts (Login, Scan workflow, Regrind Order draft -> send -> partial receive -> PR print, Approval queue).
- **Dependencies:** None for Vitest unit tests; Firebase CLI/Java needed locally or in CI for Firestore Emulator rules tests.
- **Regression Risks:** None (additive test suite only).
- **Required Tests:** `npm test` passing in CI/local dev.
- **Acceptance Criteria:** Core business state machine, sanitization, and security rules have automated pass/fail verification.
- **Rollback Approach:** Remove devDependencies and `tests/` if tooling conflicts arise.

---

### REM-12 — Accessibility (A11y) & Modal Standardization Across Operational Pages
- **Priority:** `P3` (Priority 9: UI/UX Improvements)
- **Problem:** Several modals in `MasterDataPage.tsx` (lines 518, 642, 701) and `ProblemActionPage.tsx` (line 483) lack `role="dialog"`, `aria-modal="true"`, Escape key dismissal (`useEscapeKey`), or backdrop-click dismissal (unlike `AdminPage`, `RegrindOrdersPage`, and `PWAControls`). Select/icon-only controls in some dense tables lack explicit `aria-label`s.
- **Affected Modules:**
  - `src/pages/MasterDataPage.tsx`, `src/pages/ProblemActionPage.tsx`, `src/pages/ToolUnitsPage.tsx`
  - Shared accessible `Modal` wrapper component in `src/components/`
- **Proposed Changes:**
  - Create a lightweight accessible `Modal` shell implementing `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, Escape-key handling, and backdrop click-to-close; adopt across `MasterDataPage` and `ProblemActionPage`.
- **Dependencies:** `REM-10` (or standalone low-risk UI task).
- **Regression Risks:** Very low; verify nested confirm dialogs still trap clicks properly.
- **Required Tests:** Keyboard Escape + backdrop click + accessibility attribute check across modals.
- **Acceptance Criteria:** All dialogs share consistent ARIA semantics and keyboard dismissal.
- **Rollback Approach:** Revert modal wrapper usage in affected pages.
