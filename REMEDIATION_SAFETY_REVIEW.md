# REMEDIATION_SAFETY_REVIEW.md

**Project:** BladeTrack — Saw Blade & Cutter Monitor  
**Phase:** Phase 3.5 — Validation 8: Safety & Regression Review of Proposed Plan (`REM-01`–`REM-12`)  
**Audited Plan:** `/REMEDIATION_ROADMAP.md`

---

## Summary Verdict

**Do NOT approve `REMEDIATION_ROADMAP.md` for direct execution as-is.**  
Three foundational tasks (`REM-01`, `REM-03`, `REM-04`) contain **design flaws that will break production functionality** (silent document exclusion, missing composite indexes, exceeding Firestore's 20 rule-doc call limit, and blocking legitimate metadata/import/mixed-receipt workflows). Two additional items (`REM-05`, `REM-10`) contain misclassified priorities or false assumptions (`DashboardPage.tsx` `pendingTickets` is NOT dead code).

---

## Task-by-Task Safety Evaluation (`REM-01` through `REM-12`)

### REM-01 — Server-Side Query Ordering & Complete Collection Pagination
- **Addresses Root Cause?** Partial. Identifies missing `orderBy` and unbounded `getDocs(movementLogs)`.
- **Hidden Dependencies & Breaking Flaws (REDESIGN REQUIRED BEFORE IMPLEMENTATION):**
  1. **Missing-field exclusion trap:** `REM-01` suggests `orderBy('updatedAt', 'desc')` / `orderBy('createdAt', 'desc')`. Empirical inspection proves 100% of raw JSON seed/migration records lack timestamps, `toolMachines` (`firestore.rules:168`) and `identifierCorrections` (`545`) have NO `updatedAt`/`createdAt` in schema, and `toolUnits`/`regrindOrders`/`problemActions`/`regrindRequests`/`approvalRequests` rules do NOT require `createdAt`/`updatedAt` (`lines 123, 230, 258, 286, 307`). **Ordering by an optional timestamp in Firestore silently excludes every document lacking that field!**
  2. **Runtime index crash:** Adding `orderBy('serverCreatedAt', 'desc')` onto `where('unitId', '==', unitId)` (`firestoreService.ts:218`) will immediately fail with `failed-precondition` until `firestore.indexes.json` is deployed and built in Firestore.
  3. **Migration check:** `getCountFromServer` alone cannot identify *which* `movementLogs` IDs already exist during resume — resume needs chunked `where(documentId(), 'in', chunk30)` checks or keyset pagination (`orderBy(documentId())`).
- **Required Tests:** Emulator test with mixed docs (legacy docs missing `updatedAt` + new docs with `updatedAt`) + composite index verification test.
- **Downtime Needed?** No, **if** composite indexes are deployed and backfilled *before* deploying new query code.
- **Requires User/Owner Approval?** Yes (creating composite indexes on live Firestore project).
- **Safe Redesign:** Order by **guaranteed required fields** (`unitId`, `toolCode`, `machineId`, `orderId`, `ticketId`, `issueId`, `requestId`, `oldId`, `serverCreatedAt`), deploy composite indexes first, use cursor pagination (`startAfter`) or `status != terminal` + recent history slices.

### REM-02 — Fix Batch `identNr` Overwrite & Offline Draft Spec Snapshot
- **Addresses Root Cause?** Yes (`ToolUnitsPage.tsx:308`, `offlineQueue.ts`, `ScanPage.tsx:461`, `QueuesPage.tsx:57`).
- **Hidden Dependencies / Corrections:** Interface name is `OfflineMovementDraft` (not `OfflineDraftItem` as written in `REM-02`). Must stay optional (`specificationSnapshot?: string; toolCode?: string`) for backwards-compatibility with any draft already saved in users' IndexedDB before deployment.
- **Regression Risk:** Minimal.
- **Required Tests:** Unit test verifying multi-unit batch keeps `identNr` blank (or distinct) and offline draft preserves spec even if `toolUnits` cache changes.
- **Rollback:** Direct revert of 4 small hunks.
- **Approval / Downtime:** None. **Safe to execute cleanly.**

### REM-03 — Atomic Multi-Unit Batch Transactions, Discrepancy Writes & Audit Logging
- **Addresses Root Cause?** Partially, **but proposed monolithic solution is UNSAFE (REDESIGN REQUIRED BEFORE IMPLEMENTATION).**
- **Hidden Dependencies & Breaking Flaws:**
  1. **Conflicts directly with `REM-04` rule limits:** A single `runTransaction` for 50 registrations or 100 vendor sends paired with per-unit `existsAfter` security rules exceeds Firestore's **20 document-access calls limit** (~17 units max)! Even without `existsAfter`, 100 units × 3 writes + 101 `tx.get` calls increases contention/timeouts on shared `regrindOrders/{orderId}`.
  2. **Mixed-path `handlePartialReceive` failure:** If 1 batch has 5 `SIAP PAKAI` units + 2 `SCRAP` units (when `requireSpvApproval == true`), the `SCRAP` units go to `approvalRequests` and **must not** advance `regrindOrders.qtyReceived` yet. A naive single `runTransaction` breaks this invariant.
  3. **`unitIdsSent` strict rejection breaks legacy receipts:** `ScanPage.tsx` intentionally permits selecting open orders for legacy `DIASAH` units that migrated without `currentOrderId`.
  4. **Mandatory `auditLogs` inside batch loops wastes quota** without security benefit on top-level batch actions.
  5. **`makeId('PRB')` collision risk** in tight loops (`RegrindOrdersPage` batch `PERLU CEK` receipts).
- **Safe Redesign:** Split into: (a) Atomic Discrepancy + Problem ticket `runTransaction`; (b) Chunked batches (<=10–15 units/tx) separating immediate receipts from SPV `approvalRequests`; (c) Deterministic `transactionId` / `APR_${orderId}_${unitId}` + collision-free `PRB` IDs; (d) Summary `auditLogs` for batch ops; (e) Legacy `unitIdsSent` recovery check (allow only if `!unit.currentOrderId`, log problem/audit).

### REM-04 — Harden `firestore.rules` & Server-Side Invariants
- **Addresses Root Cause?** Yes for `F-01`, **but draft rules will cause immediate production outages (REDESIGN REQUIRED BEFORE IMPLEMENTATION).**
- **Hidden Dependencies & Breaking Flaws:**
  1. **Missed `systemSettings` P0 hole:** Draft `REM-04` checks `systemSettings/global.requireSpvApproval`, yet `firestore.rules:535` lets `WAREHOUSE_ADMIN` (non-SPV!) update `systemSettings` and turn `requireSpvApproval` off!
  2. **Breaks `updateToolUnitMeta` (`firestoreService.ts:1264`):** Requires an explicit rule action branch allowing `['identNr', 'storageArea', 'notes', 'updatedAt']` edits without `movementLogs` linkage.
  3. **Breaks `importMasterDataBatched` & `importFullMigrationBatched`:** `b.set()` on existing docs triggers `update` rules with no `movementLogs` in the same batch (chunks of 280–350). Needs an `isAdmin()` controlled exception or batch-compatible design.
  4. **Hits 20-doc rule read cap** on `existsAfter` in batches >~17 units unless batch chunk caps (`<=10–15`) are coordinated in `REM-03` first.
  5. **Over-broad `PRODUCTION_LEADER` in `isOperator()` & `auditLogs` forgery** (`isActiveMember()` create) not addressed in `REM-04`.
  6. **Field naming mismatch:** Proposes `serverUpdatedAt == request.time`, whereas codebase & blueprint use `updatedAt`.
  7. **`approvalRequests.payload` unpinned** to `unitId`/`activity`, allowing UI spoofing on approval!
- **Required Tests:** `@firebase/rules-unit-testing` matrix covering all **10 real roles** (`PENDING`, `WAREHOUSE_OPERATOR`, `PRODUCTION_LEADER`, `WAREHOUSE_ADMIN`, `WAREHOUSE_SPV`, `PURCHASING`, `EXIM`, `PRODUCTION_MANAGER`, `AUDITOR`, `ADMIN`), positive UI flows (incl. `updateToolUnitMeta` & imports), and adversarial bypass payloads.
- **Requires User/Owner Approval?** **YES** (modifying & deploying `firestore.rules`, plus business decision on `PRODUCTION_LEADER` permissions).

### REM-05 — Replace `xlsx@0.18.5` & Remove Unused Dependencies
- **Addresses Root Cause?** Yes (`bun audit` confirmed 2 High on `xlsx`, 6 unused deps confirmed).
- **Hidden Dependencies / Regression Risks:**
  - `PurchaseRequisitionModal.tsx:314-370` uses complex `!merges`, `!cols` widths, and multi-language headers (`Rayard / 请购单`); `AdminPage.tsx:209-356` generates a 10-sheet audit/migration workbook (`XLSX.write(..., { type: 'array', compression: true })`). Switching to `exceljs` increases bundle size unless dynamically imported (`import(...)`) and requires careful fidelity testing of merged cells & downloads.
  - Because `XLSX.read` is **never called** (`export-only`), runtime risk is low (`P2`), so replacement should NOT block `P0/P1` data/security fixes.
- **Safe Strategy:** Dynamic-import `exceljs` (or verified patched export helper) behind `src/lib/excel.ts`; remove 6 unused packages cleanly.

### REM-06 — Approval Conflict Handling, Unhandled Rejections & PII Error Toast Scrubbing
- **Addresses Root Cause?** Yes (`QueuesPage.tsx:218` missing `catch`, stale approvals, raw `JSON.stringify(FirestoreErrorInfo)` PII leakage across 9 pages, missing `catch` on `MasterDataPage` & `AdminPage`).
- **Hidden Dependencies:** Adding `'CONFLICT'` or `'STALE'` status to `approvalRequests` requires updating `firestore.rules:324` enum (`['PENDING', 'APPROVED', 'REJECTED']`) first — OR handle conflict gracefully in UI/service using `'REJECTED'` with `"CONFLICT: status unit telah berubah"` so zero rule schema change is needed initially!
- **Regression Risk:** Low when using central `formatUserError()` inside `notify` / page catch handlers.
- **Safe to Execute Early:** Yes (`P1`).

### REM-07 — Externalize / Audit Bootstrap Admin & Enforce Role Integrity
- **Addresses Root Cause?** Yes (`elsafitriani757@gmail.com` hardcoded in `src/lib/firebase.ts:29` and `firestore.rules:27`, bypassing `active: false`).
- **Regression / Lockout Risk:** **HIGH if deployed prematurely.** If production Firestore `users/{uid}` does not yet have an active `role: 'ADMIN'` record (e.g., if bootstrap admin relies on the hardcoded email without an active doc), removing line 27 of `firestore.rules` locks out administration.
- **Requires Owner Approval & Verification:** **YES.** Must inspect live `/users` admin doc first (via authorized admin session) before removing bootstrap email from `firestore.rules`. Client-side check in `src/lib/firebase.ts` can also be removed/deprecated once Firestore `users/{uid}` is seeded.

### REM-08 — Fix IndexedDB Handle Lifecycle & Duplicate-Submit Idempotency
- **Addresses Root Cause?** Partially (closes `IDBDatabase`, prevents double-submission).
- **Hidden Edge Cases Caught During Validation:**
  1. Calling `db.close()` prematurely while another async operation holds/shares DB or inside `onsuccess` instead of `tx.oncomplete`/`tx.onerror`/`tx.onabort` can abort concurrent IndexedDB calls. Must close only in transaction completion/abort callbacks (and guard `typeof indexedDB === 'undefined'` in all 4 exports, not just `listOfflineDrafts`).
  2. **`QueuesPage.tsx:71` bug:** When an offline draft's `transactionId` WAS already committed before a drop, `executeMovementTransaction` throws `Transaksi duplikat ... ditolak`, causing `QueuesPage` to wrongly mark it `NEEDS_REVIEW`! On duplicate ID match owned by same `actorUid`, replay must transition draft to `ACCEPTED`.
  3. **SPV-gated approval path (`609`):** Must derive deterministic `APR_${idempotencyKey}` instead of `makeId('APR')` so retrying gated offline/online actions cannot create duplicate `PENDING` approval requests.

### REM-09 — Fix Subpath PWA Assets, Dead Plugin, Precaching Bloat & TS Strict
- **Addresses Root Cause?** Yes (empirically verified in `dist/index.html` and `dist/sw.js`).
- **Regression Risk:** Low (`tsc --strict` already passes with **0 errors**). Moving `public/assets/aistudio/` should wait for owner confirmation; adding Workbox `globIgnores: ['assets/aistudio/**', 'data/**']` is immediately safe and cuts precache bloat without moving files.
- **Safe to Execute:** Yes (`P2`).

### REM-10 — Optimize `AppContext` Refresh Scope & Modularize Monolithic Pages
- **Addresses Root Cause?** Partial.
- **Validation Correction:** `REMEDIATION_ROADMAP.md:226` falsely claims `DashboardPage.tsx` line 304 `pendingTickets` is dead code (used at line `1544`).
- **Regression Risk:** **Medium–High** if executed before `REM-11` automated tests exist. Targeted domain refresh (`refreshUnits`, `refreshOrders`, etc.) is safe and high-value if `toolUnitMap`/`unitCounts` consistency stays intact; splitting 1,500-line pages should wait until Vitest/Playwright tests exist.

### REM-11 — Establish Automated Test Infrastructure (Vitest, Rules Emulator, E2E)
- **Addresses Root Cause?** Yes (`0` automated tests exist today).
- **Sequencing Correction:** Prior roadmap placed `REM-11` near the end (`Priority 6 & 8`). **To protect `REM-01`, `REM-03`, `REM-04`, and `REM-08`, unit & Rules Emulator test scaffolding MUST be bootstrapped FIRST (`Phase 4 Step 1`), BEFORE editing `firestore.rules` or queries!**

### REM-12 — Accessibility & Shared Modal Standardization
- **Addresses Root Cause?** Yes (`MasterDataPage.tsx:518,642,701`, `ProblemActionPage.tsx:483`).
- **Regression Risk:** Very low; isolated UI task (`P3`).

---

## 3. Summary Table: Tasks Flagged for Mandatory Redesign

| Task ID | Verdict | Primary Blocker / Flaw Identified |
| --- | --- | --- |
| **`REM-01`** | **REDESIGN REQUIRED** | `orderBy('updatedAt')` excludes legacy/timeless docs (`toolMachines`, `identifierCorrections`, raw JSON); `where('unitId') + orderBy` crashes without `firestore.indexes.json` deployed first. |
| **`REM-03`** | **REDESIGN REQUIRED** | Single 50/100-unit `runTransaction` collides with Firestore's 20 rule-doc lookup cap under `REM-04` and breaks mixed `SIAP PAKAI` + gated `SCRAP` receipts; `makeId('PRB')` collides in loops. |
| **`REM-04`** | **REDESIGN REQUIRED** | Misses `systemSettings` `WAREHOUSE_ADMIN` escalation (`P0`), `PRODUCTION_LEADER` & `auditLogs` gaps, `payload` pinning; blocks `updateToolUnitMeta`, master/full imports, and batches >17 units; references non-existent field `serverUpdatedAt`. |
| **`REM-06`** | Minor Adjustment | Clarify `QueuesPage` `finally`-without-`catch`; avoid rule schema break by using `'REJECTED'` (or coordinate rule enum `'CONFLICT'` with `REM-04`). |
| **`REM-08`** | Minor Adjustment | Add offline-replay idempotency recovery (`logRef.exists()` -> `ACCEPTED`) and deterministic `APR_*` IDs; close IDB only inside `tx.oncomplete`/`onerror`. |
| **`REM-11`** | Re-sequence Earlier | Must run **before** `REM-04`, `REM-03`, `REM-01` rather than after them. |
| **`REM-05`** | Re-prioritize Down | Export-only `xlsx` risk is `P2` (supply-chain hygiene), not `P1` runtime exploit. |
| **`REM-10`** | Remove False Claim | Drop false `DashboardPage` dead `pendingTickets` claim; defer page splitting to `P3` after tests. |
