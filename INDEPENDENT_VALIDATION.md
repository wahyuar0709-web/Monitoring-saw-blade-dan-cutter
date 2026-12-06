# INDEPENDENT_VALIDATION.md

**Project:** BladeTrack — Saw Blade & Cutter Monitor  
**Phase:** Phase 3.5 — Independent Audit Validation & Remediation Safety Review  
**Scope:** Verification of Prior Findings `F-01`–`F-08` (mapped to `REMEDIATION_ROADMAP.md` `REM-01`–`REM-12`), Empirical Reproduction Results, Queries/Pagination, Dependencies/Error Handling, PWA/Frontend, and Priority Reclassification.  
**Validation Stance:** Read-only code, rule, bundle, lockfile, and JSON dataset verification. Zero application code, rules, configs, dependencies, or production data modified.

---

## 1. Cross-Reference Map (`F-01`–`F-08` ↔ Prior Audit Artifacts)

Because `PROJECT_BASELINE.md` and `REMEDIATION_ROADMAP.md` use task IDs `REM-01`–`REM-12`, the mapping below links `F-01`–`F-08` directly to their corresponding sections in `REMEDIATION_ROADMAP.md` and Phase 3.5 validation scopes:

| Finding | Validation Subject | Corresponding Task(s) |
| --- | --- | --- |
| `F-01` | Firestore Security Rules, SPV approval enforcement, RBAC & bootstrap admin | `REM-04`, `REM-07` |
| `F-02` | Bounded queries without `orderBy`, truncation ceilings, unbounded `movementLogs` read | `REM-01` |
| `F-03` | Batch `identNr` overwrite copy-paste bug & offline draft `specificationSnapshot` loss | `REM-02` |
| `F-04` | Multi-unit non-atomic batch loops, split Discrepancy writes, best-effort `writeAudit`, silent `unitIdsSent` mutation, idempotency | `REM-03`, `REM-08` |
| `F-05` | Vulnerable `xlsx@0.18.5` & transitive advisories (`@grpc/grpc-js`, `glob`/`minimatch`), unused dependencies | `REM-05` |
| `F-06` | `QueuesPage` missing `catch`, `reviewApprovalRequest` conflict/race handling, raw JSON/`authInfo` PII in error toasts, swallowed catches | `REM-06` |
| `F-07` | PWA subpath deployment assets, `navigateFallbackDenylist`, 10 MB precache bloat, dead Vite plugin, IndexedDB unclosed connections | `REM-08`, `REM-09` |
| `F-08` | Modal accessibility gaps, TS strictness compatibility, `AppContext` full-refresh fan-out & monolithic pages (incl. dead-code claim) | `REM-09`, `REM-10`, `REM-11`, `REM-12` |

---

## 2. Independent Verification Verdict (`F-01` through `F-08`)

### F-01 — Firestore Security Rules & Client-Side SPV Gate
- **Verdict:** **CONFIRMED (with critical missed gaps & overstatements corrected)**
- **Verified Evidence:**
  - `firestore.rules:417-424` (`toolUnits` `update`): Does restrict `isOperator()` via `affectedKeys().hasOnly([...])` (protecting `unitId`, `toolCode`, `opening*`, `source`), **but** does NOT verify any linked `movementLogs` write, transition validity (`ACTIVITY_RULES`), monotonic `regrindCount`/`lifeNo` (`0..100`), or `systemSettings/global.requireSpvApproval` enforcement when transitioning to `SCRAP`, `LOLOS CEK KARAT`, or `DIALIHKAN KE ASAH`.
  - `firestore.rules:456` (`movementLogs` `create`): Validates field shape, `actorUid == request.auth.uid`, and `serverCreatedAt == request.time`, **but** allows forging movement logs detached from `toolUnits`.
  - `firestore.rules:481-490` (`regrindOrders` `update`): `isOperator()` branch (line 486) has **no** `affectedKeys().hasOnly(...)` whitelist and **no** invariant checks (`qtySent == unitIdsSent.size()`, `qtyReceived <= qtySent`). (`SELESAI` orders ARE protected by `existing().status != 'SELESAI' || isSpv()` at line 484, and `createdByUid`/`vendorId` at lines 482–483.)
  - `firestore.rules:500-502` (`problemActions` `update`): Lacks `affectedKeys().hasOnly(...)`; any `isOperator()` (as long as `createdByUid` stays equal) can mutate `category`, `unitId`, `orderId`, `description`, `createdAt`.
  - `src/services/firestoreService.ts:604-608`: SPV gate relies on client-supplied `input.requireSpvApproval`, `input.isSpv`, and `input.bypassApproval`.
- **Newly Discovered Gaps Missed by Prior Audit:**
  1. **Privilege escalation on `systemSettings` (`firestore.rules:535`):** `allow create, update: if isMasterEditor()` allows `WAREHOUSE_ADMIN` (`firestore.rules:57`) to disable `requireSpvApproval` and `enableOfflineQueue`, even though `WAREHOUSE_ADMIN` is NOT in `isSpv()` (`firestore.rules:65` = `ADMIN`, `WAREHOUSE_SPV`).
  2. **Over-broad `isOperator()` (`firestore.rules:61`):** Includes `PRODUCTION_LEADER`, allowing production line leaders to write `regrindOrders`, update/close `problemActions`, mutate `toolUnits`, and write arbitrary `movementLogs` directly via SDK.
  3. **`auditLogs` write forgery (`firestore.rules:527`):** Any `isActiveMember()` (including read-only roles like `AUDITOR` and `PRODUCTION_MANAGER`) can insert forged `auditLogs` entries.
  4. **Inaccurate prior documentation:** `PROJECT_BASELINE.md:124` and `REMEDIATION_ROADMAP.md:111` misnamed roles as `OPERATOR` and `SPV` instead of actual domain/rules roles `WAREHOUSE_OPERATOR` and `WAREHOUSE_SPV` (`firestore.rules:46`).
- **Correction to Prior Proposed Fix (`REM-04`):** Unconditional `existsAfter(.../movementLogs/$(lastTransactionId))` on `toolUnits` updates will **break** `updateToolUnitMeta` (`firestoreService.ts:1275`), break `importMasterDataBatched` (`1513-1542`) & `importFullMigrationBatched` (`1744-1831`), and hit Firestore's **20 document-access call limit** per multi-doc batch above ~17–18 units. See `SECURITY_VALIDATION.md` and `REMEDIATION_SAFETY_REVIEW.md`.

### F-02 — Unordered Bounded Queries & Unbounded Migration Scan
- **Verdict:** **CONFIRMED (but `REM-01` ordering design is unsafe as written)**
- **Verified Evidence:**
  - `src/services/firestoreService.ts`:
    - `limit()` **without** `orderBy()` in: `fetchAllToolTypes` (`121`, limit 500), `fetchAllMachines` (`132`, limit 200), `fetchAllToolMachines` (`143`, limit 500), `fetchAllVendors` (`152`, limit 100), `fetchToolUnits` (`163`, default 1000; `AppContext.tsx:177` passes `2000`), `fetchMovementLogs` **only when `unitId` is provided** (`218`, `where('unitId', '==', unitId), limit(maxDocs)` — whereas unfiltered `219` already has `orderBy('serverCreatedAt', 'desc')`), `fetchRegrindRequests` (`231`, `AppContext` passes `300`), `fetchRegrindOrders` (`242`, `AppContext` passes `1000`), `fetchProblemActions` (`253`, `AppContext` passes `300`), `fetchApprovalRequests` (`264`, `AppContext` passes `200`), `fetchAllUsers` (`286`, limit 200), `fetchIdentifierCorrections` (`1219`, limit 200).
    - `importFullMigrationBatched` (`1654`): executes unbounded `getDocs(collection(db, 'movementLogs'))` when live count > 0, and `fetchFullMigrationJson` loads 1.6 MB JSON into browser RAM.
- **Empirical Schema Discovery Refuting Naive `REM-01` Ordering (`node` check on seed & migration JSON):**
  - `public/data/master-seed.json` & `public/data/full-migration-clean.json`: **100% of source records lack `updatedAt`, `createdAt`, and `serverCreatedAt`** (`610/610 toolUnits`, `251/251 regrindOrders`, `1,761/1,761 movementLogs`). While `importMasterDataBatched` and `importFullMigrationBatched` inject `serverTimestamp()` during import, **`identifierCorrections`** (`firestoreService.ts:1234-1240`) and **`toolMachines`** (`357-362`, `1505-1510`, `1736-1741`) **never write `updatedAt` or `createdAt`** (and `correctedDate` on `identifierCorrections` is optional).
  - In Firestore, `orderBy('updatedAt', 'desc')` **silently omits any document missing `updatedAt`**. Thus adding `orderBy('updatedAt')` to collections with legacy/optional fields causes silent data disappearance unless guaranteed required ID/timestamp fields are used or all docs are backfilled first.
  - Also, `firestore.indexes.json` does **not** exist in the repo; adding `orderBy('serverCreatedAt', 'desc')` to `where('unitId', '==', unitId)` (`218`) will throw `failed-precondition` at runtime until the composite index exists in production.

### F-03 — Batch `identNr` Overwrite & Offline Draft `specificationSnapshot`
- **Verdict:** **CONFIRMED**
- **Verified Evidence:**
  - `src/pages/ToolUnitsPage.tsx:308`: Literally `identNr: batchPreviewIds.length === 1 ? newIdentNr.trim() : newIdentNr.trim()`. Every unit in a multi-unit batch (up to 50) receives the exact same `identNr`.
  - `src/lib/offlineQueue.ts:3-22`: Interface is named `OfflineMovementDraft` (prior `REM-02` misnamed it `OfflineDraftItem`). It omits `specificationSnapshot` and `toolCode`.
  - `src/pages/ScanPage.tsx:461-477`: Does not persist `spec?.specification` into IndexedDB when offline.
  - `src/pages/QueuesPage.tsx:43, 57`: Looks up `toolUnits.find((u) => u.unitId === draft.unitId)` and `toolTypeMap[unit.toolCode]` at sync time; if `toolUnits` cache is stale/truncated or master spec was edited while offline, historical snapshot fidelity is lost.

### F-04 — Non-Atomic Batch Loops, Split Discrepancy Writes, Audit Loss & `unitIdsSent` Mutation
- **Verdict:** **PARTIALLY CONFIRMED (`REM-03` monolithic batch recommendation requires redesign)**
- **Verified Evidence (Confirmed Parts):**
  - `src/pages/ToolUnitsPage.tsx:304-319` (`handleRegister`), `src/pages/RegrindOrdersPage.tsx:320-333` (`handleBatchSend`), and `RegrindOrdersPage.tsx:353-371` (`handlePartialReceive`): Execute `for` loops calling separate transactions per unit; failure on item *k* leaves items `0..k-1` committed.
  - `src/pages/RegrindOrdersPage.tsx:396-405` (`handleConfirmDiscrepancy`): Executes `await updateRegrindOrderMeta(...)` then separately `await createProblemAction(...)`. Failure on step 2 leaves `status: 'DISCREPANCY'` with no `problemActions` ticket.
  - `src/services/firestoreService.ts:71-73` (`writeAudit`): Best-effort post-transaction write swallowing errors with `console.warn`.
  - `src/services/firestoreService.ts:872-878` (`SELESAI DIASAH`): Silently executes `sent.push(unitId)` if `!sent.includes(unitId)`, inflating `qtySent` retroactively without opening a discrepancy or flagging audit irregularity.
  - **Idempotency gaps:** `ScanPage.tsx:491`, `RegrindOrdersPage.tsx:322, 356`, and `RegrindRequestsPage.tsx:155` do not generate or pass `transactionId` once per user intent (only `QueuesPage.tsx:45` and `reviewApprovalRequest` at `firestoreService.ts:1376` do). Also `makeId('PRB')` uses 1-second timestamp granularity + 4 random chars (`domain.ts:91-97`) and can collide if called twice in quick succession inside separate transactions.
- **Why `REM-03` Generic Batch Transaction Is Unsafe:**
  1. Putting up to 50 registrations or 100 order dispatches/receipts into one `runTransaction` combined with `REM-04`'s proposed `existsAfter` per-unit rules hits Firestore's **20 document-access rule limit** (anything >~17 units fails!).
  2. `handlePartialReceive` can legitimately mix outcomes in one submit (`SIAP PAKAI`/`PERLU CEK` mutate `toolUnits` + `regrindOrders` immediately, while `SCRAP` creates `approvalRequests` when `requireSpvApproval` is active and **does not** touch `toolUnits` or `regrindOrders`).
  3. On `SELESAI DIASAH`, `ScanPage.tsx:396-405` intentionally permits selecting an order when legacy/recovered `DIASAH` units lack `currentOrderId` (`!sent.includes(unitId)` in legacy migrated units). Rejecting unknown `unitIdsSent` outright without checking legacy migration data could block closing legacy vendor orders.
  4. See `TRANSACTION_INTEGRITY_REVIEW.md` for workflow-specific strategies.

### F-05 — Vulnerable Dependency (`xlsx@0.18.5`), Transitive Advisories & Unused Packages
- **Verdict:** **CONFIRMED (for removal/replacement), but ACTUAL RUNTIME EXPLOITABILITY IS LOW**
- **Empirical Verification (`bun audit` run during validation):**
  - `bun audit` reported **8 advisories (3 High, 4 Moderate, 1 Low)**:
    1. `xlsx@0.18.5` (direct production dependency) — 2 High (`GHSA-4r6h-8v6p-xvw6` Prototype Pollution `<0.19.3`, `GHSA-5pgg-2g8v-p4x9` ReDoS `<0.20.2`).
    2. `@grpc/grpc-js@1.9.16` (transitive: `firebase > @firebase/firestore-compat > @firebase/firestore > @grpc/grpc-js`) — 1 High (`GHSA-m9gg-hp2v-232j`), 1 Low (`GHSA-f596-whhp-79r4`).
    3. `glob@11.1.0` & `minimatch@10.2.6, 5.1.9` (build-time transitive via `vite-plugin-pwa > workbox-build`) — 4 Moderate (`GHSA-3g3m-2fjr-6pw4`, `GHSA-c6wh-w8c3-cv3g`, `GHSA-g3hv-75wg-m249`, `GHSA-c859-jr93-m5j4`).
  - **Unused packages verified via `grep` across `src/` (0 imports):** `@google/genai`, `express`, `dotenv`, `motion`, `tsx`, `@types/express`.
- **Exploitability Assessment (Crucial Nuance):**
  - `grep -rn "XLSX\." src/` proves `xlsx` is invoked across **8 files** exclusively for **export/write** (`json_to_sheet`, `aoa_to_sheet`, `book_new`, `book_append_sheet`, `writeFile`, `write`). **`XLSX.read` / `XLSX.readFile` (untrusted spreadsheet parsing) is NEVER called anywhere in the app.** All exports pass through `sanitizeExcelRows` / `sanitizeExcelCell` (`src/lib/security.ts`). Thus prototype pollution / ReDoS via attacker-supplied `.xlsx` upload is **not reachable**, though `xlsx@0.18.5` remains an unmaintained npm package triggering CI/supply-chain `High` flags.
  - `@grpc/grpc-js` is Node-only transport code inside Firebase's bundle and does **not** run in browser WebChannel builds.
  - `glob` / `minimatch` only run at Vite/Workbox build time on trusted static glob patterns.

### F-06 — Unhandled Rejections, Approval Race/Conflict & Error PII Leakage
- **Verdict:** **PARTIALLY CONFIRMED (exact handler details corrected)**
- **Verified Evidence:**
  - `src/pages/QueuesPage.tsx:207-220` (**Rejection** button): Has `try { ... } finally { setBusyId(null); }` — it is specifically missing a `catch` block (unhandled rejection on error, silently dropping failure feedback), NOT completely lacking `try`.
  - `src/services/firestoreService.ts:1364-1428` (`reviewApprovalRequest`):
    - Approve path (`1373-1406`) **DOES** atomically check `aprData.status !== 'PENDING'` inside `executeMovementTransaction` (`723-732`) and rolls back if invalid (`existing().status == 'PENDING'` is also enforced by `firestore.rules:514`).
    - However, if a unit transitioned via another path *while* the `PENDING` approval waited (e.g., unit became `SCRAP` or moved to `DIASAH`), `executeMovementTransaction` throws an `Error`, leaving the `approvalRequests` doc stuck as `PENDING` with no automatic `STALE`/`CONFLICT` status (nor `'CONFLICT'` in `firestore.rules:324` enum) and only `Reject` can clear it — EXCEPT when `Reject` fails it has no `catch`!
  - **PII / Internal Metadata Leakage in Toasts (CONFIRMED):** `src/lib/firebase.ts:40-64` throws `JSON.stringify(errInfo)` containing `authInfo.userId`, `authInfo.email`, `authInfo.emailVerified`, `providerInfo`, `path`. While `AppContext.tsx:197, 298` and `ErrorBoundary.tsx:15-18` parse `.error`, **direct callers pass raw `err.message` into `notify()`**: verified in `MovementLogPage.tsx:34`, `RegrindRequestsPage.tsx:95, 140, 168`, `ProblemActionPage.tsx:112, 135`, `MasterDataPage.tsx:106, 122, 138, 154`, `ScanPage.tsx:532`, `RegrindOrdersPage.tsx:233, 272, 309, 340, 381, 411`, `ToolUnitsPage.tsx:198, 340`, `AdminPage.tsx:147, 167, 202, 401, 415`, `QueuesPage.tsx:73, 194`.
  - **Missing `try/catch` / Swallowed Errors (CONFIRMED):** `MasterDataPage.tsx:454-458` (`removeToolMachine` inline async handler), `AdminPage.tsx:866` (`fetchAllUsers().then`), `AdminPage.tsx:894-905` & `920-930` (`updateUserRole` inline async handlers), `ToolUnitsPage.tsx:160` (`openDetail` `catch` clears logs silently), `DashboardPage.tsx:104` (`fetchMovementLogs(450).catch(() => {})` silently swallows errors).

### F-07 — PWA Subpath Deployment, Precaching Bloat, Dead Plugin & IndexedDB Lifecycle
- **Verdict:** **CONFIRMED (verified directly in `dist/` build output)**
- **Verified Evidence (`dist/index.html`, `dist/sw.js`, `vite.config.ts`, `src/lib/offlineQueue.ts`):**
  - `.github/workflows/deploy-pages.yml:40` sets `VITE_BASE_PATH: /${{ github.event.repository.name }}/`, whereas `index.html:17-18` (and `dist/index.html:17-18`) uses root-absolute `/apple-touch-icon.png` and `/icon.svg`, breaking icon URLs under GitHub Pages subpaths.
  - `vite.config.ts:52` and `dist/sw.js:1` set `navigateFallbackDenylist: [/^\/data\//, /\.xlsx$/i, /\.json$/i]` — `^\/data\/` fails to match `/<repo>/data/...` (though `.xlsx` and `.json` extensions still exclude those specific extensions).
  - `vite.config.ts:50-51` precaches `**/*.png` with `maximumFileSizeToCacheInBytes: 10 * 1024 * 1024`. Inspection of **`dist/sw.js:1`** empirically confirms all 6 unused reference screenshots (`public/assets/aistudio/image_*.png`, totaling ~1.2 MB) ARE precached in Workbox and served on every client install! (Also `icon.svg`, `apple-touch-icon.png`, `pwa-*.png` appear duplicated in `dist/sw.js` due to both `includeAssets` and `manifest.icons` / `globPatterns`.)
  - `vite.config.ts:86-97`: Dead plugin `copy-unbundled-src-assets` checks non-existent `src/assets`.
  - `src/lib/offlineQueue.ts:42-89`: Opens `indexedDB.open('bladetrack_offline_db', 1)` on every call (`listOfflineDrafts`, `saveOfflineDraft`, `removeOfflineDraft`, `clearOfflineDraftsForUser`) and never calls `db.close()` or registers `onversionchange`. Note: `Error` or rejection handlers also leave connections open until GC/page close.

### F-08 — Modal Accessibility, TypeScript Strictness & Architecture/Dead Code
- **Verdict:** **PARTIALLY CONFIRMED (Dead-code claim FALSE; Modal A11y & Monolithic architecture CONFIRMED; TS strictness CONFIRMED already compatible)**
- **Verified Evidence:**
  - **Modal Accessibility (`grep` verified):**
    - Missing `role="dialog"`, `aria-modal="true"`, backdrop click-close, and `useEscapeKey`: `src/pages/MasterDataPage.tsx:518, 642, 701` (all 3 edit modals) and `src/pages/ProblemActionPage.tsx:483` (`editItem` modal; note line 374 `openNew` HAS `role="dialog"` + `aria-modal` + backdrop click, while line 483 lacks them).
    - Positive control check: `ScanPage.tsx:1168`, `ToolUnitsPage.tsx:621, 850`, `RegrindOrdersPage.tsx:812..1466`, `RegrindRequestsPage.tsx:359, 482`, `AdminPage.tsx:1139, 1196`, `PurchaseRequisitionModal.tsx:374`, `QrLabelModal.tsx:57`, `PWAControls.tsx:40`, `App.tsx:614, 656` DO have `role="dialog"` and `aria-modal="true"`. Notice `MasterDataPage.tsx` does not import `useEscapeKey` at all.
  - **TypeScript Strictness (Empirically Tested):**
    - `tsconfig.json` currently omits `"strict": true`. Running `./node_modules/.bin/tsc --noEmit --strict --noUnusedLocals --noUnusedParameters` exited **0 (`TSC_STRICT_OK`, 0 errors)**. Strict mode can be enabled safely without code churn.
  - **`AppContext.refreshAll()` Read Amplification:** `src/context/AppContext.tsx:174-184` unconditionally re-fetches 10 collections via `Promise.all` on every single mutation (`ScanPage`, `RegrindOrdersPage`, `MasterDataPage`, `ToolUnitsPage`, `ProblemActionPage`, `RegrindRequestsPage`, `QueuesPage`). Plus `DashboardPage.tsx:100` makes an 11th read (`fetchMovementLogs(450)`) whenever `lastSyncedAt` changes.
  - **REJECTED Sub-Claim in `REMEDIATION_ROADMAP.md:226`:** The prior audit claimed "`DashboardPage.tsx` contains minor dead/unused computations (`pendingTickets` computed on line 304)". **False**: `pendingTickets` computed at `DashboardPage.tsx:304` **is rendered** at `DashboardPage.tsx:1544` (`{pendingTickets.length} tiket tumpul`).

---

## 3. Validation 4 — Query & Pagination Deep Audit (`F-02`)

| Query Function (`firestoreService.ts`) | `AppContext` / Caller Ceiling | Current Query (`limit` / `orderBy` / `where`) | Guaranteed Safe Sort Key in Schema & Migration Data | Missing-Field Trap Risk | Cursor Pagination Needed? | Composite Index Required? | Historical Disappearance Risk |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `fetchAllToolTypes` (`119`) | `500` | `limit(500)`, no `orderBy` | `toolCode` (req, doc ID) | Yes if sorting by `updatedAt` (100% missing in raw JSON) | Only if catalog > 500 | No | Truncation above 500 SKUs |
| `fetchAllMachines` (`130`) | `200` | `limit(200)`, no `orderBy` | `machineId` (req, doc ID) | Yes if sorting by `updatedAt` | No (bounded plant asset list) | No | Truncation above 200 machines |
| `fetchAllToolMachines` (`141`) | `500` | `limit(500)`, no `orderBy` | `id` (`toolCode__machineId`, doc ID) | **Critical:** Schema (`rules:168`) has **NO** timestamp field | Yes if SKUs × machines > 500 | No | Truncation above 500 mappings (already 87) |
| `fetchAllVendors` (`150`) | `100` | `limit(100)`, no `orderBy` | `vendorId` (req, doc ID) | Yes if sorting by `updatedAt` | No | No | Low (4 vendors) |
| `fetchToolUnits` (`161`) | `2000` (default `1000`) | `limit(2000)`, no `orderBy` | `lastEventDate` + `documentId()`, or `unitId` + cursor | `updatedAt` absent in `master-seed.json` (filled on import by `serverTimestamp()`, but `toolUnits` rule doesn't require `updatedAt`) | **YES** (cursor pagination / full paged fetch for global KPIs) | No (single `orderBy`) | **HIGH** once inventory exceeds 2,000 units — dashboard counts & stockopname silently undercount! |
| `fetchMovementLogs(max, undefined)` (`219`) | `300` (Log page) / `450` (Dash) / unbounded toggle (`5000`) | `orderBy('serverCreatedAt', 'desc'), limit(maxDocs)` | `serverCreatedAt` (required in `isValidMovementLog` & stamped on migration) | Safe for future writes; for historical ordering on `eventDate`, backfill or sort post-page | **YES** (`startAfter` cursor in `MovementLogPage` instead of `limit(5000)`) | No (single-field auto index) | **Medium** on `eventDate`: backfilled logs share import `serverCreatedAt`, so newest-300 `serverCreatedAt` order doesn't guarantee newest-300 `eventDate`! |
| `fetchMovementLogs(max, unitId)` (`218`) | `50` (`ToolUnitsPage` detail) | `where('unitId', '==', unitId), limit(maxDocs)` (**no `orderBy`**) | `(unitId ASC, serverCreatedAt DESC)` or `(unitId ASC, eventDate DESC)` | `eventDate` & `serverCreatedAt` are required on all `movementLogs` | Optional (`50` per unit usually fits, add "Load more" cursor) | **YES — BLOCKING** (`unitId ASC, serverCreatedAt DESC` or `eventDate DESC`) | **HIGH**: Once a tool exceeds 50 lifetime transactions, latest logs drop arbitrarily by doc ID! |
| `fetchRegrindRequests` (`229`) | `300` (default `200`) | `limit(300)`, no `orderBy` | `ticketId` (`PA-YYYYMMDDHHMMSS-XXXX` embeds timestamp!) or `createdAt` (only if required/backfilled) | `createdAt` not in `isValidRegrindRequest` required list (`rules:230`) | **YES** (cursor or separate `BELUM_DICATAT` query) | Yes if filtering `processStatus == 'BELUM_DICATAT'` + `orderBy` | **HIGH**: Open `BELUM_DICATAT` tickets pushed out once total requests > 300 |
| `fetchRegrindOrders` (`240`) | `1000` (default `200`) | `limit(1000)`, no `orderBy` | `orderId` (legacy IDs vs `ORD-...`) or `createdAt` (backfill first) | `createdAt` optional in `isValidRegrindOrder` (`rules:258`) | **YES** (or fetch open orders `status != 'SELESAI'` + paged closed archive) | Yes if filtering open status + `orderBy` | **HIGH** above 1,000 orders (already 251 migrated) |
| `fetchProblemActions` (`251`) | `300` (default `200`) | `limit(300)`, no `orderBy` | `createdAt` (needs rule requirement/backfill) or `issueId` (`PRB-timestamp-...`) | `createdAt` not in `isValidProblemAction` required list (`rules:286`) | **YES** (prioritize `status != 'CLOSED'` + paged history) | Yes if filtered | **HIGH**: Open tickets hidden once historical closed tickets > 300 |
| `fetchApprovalRequests` (`262`) | `200` (default `150`) | `limit(200)`, no `orderBy` | `requestId` (`APR-timestamp-...`) or `createdAt` | `createdAt` not in `isValidApprovalRequest` required list (`rules:307`) | **YES** (fetch `PENDING` + paged history) | Yes if filtered | **HIGH**: Pending approvals could disappear under >200 historical approvals |
| `fetchAuditLogs` (`273`) | `150` | `orderBy('serverCreatedAt', 'desc'), limit(150)` | Already ordered by required `serverCreatedAt` | Safe | Add cursor "Load older" for compliance review | No | Low (newest 150 shown accurately) |
| `fetchAllUsers` (`284`) | `200` | `limit(200)`, no `orderBy` | `email` or `uid` (both required) | Safe (`createdAt` required on `users` too) | No unless >200 employees | No | Truncation above 200 users |
| `fetchIdentifierCorrections` (`1217`) | `200` | `limit(200)`, no `orderBy` | `oldId` (required doc ID) | `correctedDate` optional; NO `createdAt`/`updatedAt` in schema (`rules:545`) | Yes if >200 aliases | No | Above 200 aliases, client misses list, though runtime lookup uses point `getDoc(oldId)` |
| `importFullMigrationBatched` (`1654`) | N/A | **Unbounded** `getDocs(collection(db, 'movementLogs'))` | N/A | N/A | Replace with `in` chunked ID checks (`30` IDs/query on `documentId()`) or keyset scan by `documentId()` | No | **OOM / massive quota read spike** on re-run migration |

---

## 4. Validation 5 — Dependencies & Error Handling Audit (`F-05`, `F-06`)

### 4.1 Dependency Advisory Breakdown (`bun audit`)
| Package | Relationship | Env Scope | Severity & Advisories | Reachability / Real Risk | Safe Action |
| --- | --- | --- | --- | --- | --- |
| `xlsx@0.18.5` | Direct | Production bundle (8 files) | **High × 2** (Proto Pollution `<0.19.3`, ReDoS `<0.20.2`) | **Low actual exploitability** (app only calls write/export APIs, never `XLSX.read`), **High compliance/audit hygiene issue** | Replace with `exceljs` or actively maintained SheetJS tarball / CSV/XLSX wrapper behind `src/lib/excel.ts`; regression test PR `colspan`/`merges`/`!cols` & multi-sheet backup |
| `@grpc/grpc-js@1.9.16` | Transitive (`firebase > @firebase/firestore`) | Node-only Firestore gRPC path (bundled dependency metadata) | **High × 1**, **Low × 1** (`<1.13.6`) | **Not reachable in SPA browser runtime** (`server.ts` absent) | Check `firebase` minor/patch update (`13.x`) or lockfile override after testing build |
| `glob@11.1.0`, `minimatch@10.2.6 / 5.1.9` | Transitive (`vite-plugin-pwa > workbox-build`) | Build-time only (`npm run build`) | **Moderate × 4** | **Not reachable at runtime**; runs on static config strings | Upgrade `vite-plugin-pwa` / `workbox-build` when upstream releases non-breaking bump |
| `@google/genai`, `express`, `dotenv`, `motion`, `@types/express`, `tsx` | Direct (`dependencies` / `devDependencies`) | Dead / unused (`0` imports in `src/`) | No advisories flagged by `bun audit` | Unnecessary install & transitive surface; **no runtime impact on removal** | Remove in clean dependency PR (`npm run build && npm run lint` verification) |

### 4.2 Error Handling & PII Exposure Verification (`F-06`)
- **Confirmed raw `FirestoreErrorInfo` JSON (`email`, `userId`, `providerInfo`) leak risk:** `firebase.ts:40-64` serializes full `authInfo` into `throw new Error(JSON.stringify(errInfo))`. Only `AppContext.tsx:197, 298` and `ErrorBoundary.tsx:15-18` unwrap `.error`. Every page `catch (err)` passing `err.message` directly to `notify()` exposes the user's UID, email, auth provider data, and Firestore path in visible red toast notifications whenever `permission-denied` occurs.
- **Confirmed unhandled promise rejections:**
  - `QueuesPage.tsx:207-220` (`Tolak` button): `try ... finally` without `catch`.
  - `MasterDataPage.tsx:454-458` (`removeToolMachine` button): no `try/catch`.
  - `AdminPage.tsx:866, 894-905, 920-930` (refresh users + role dropdown + active checkbox): no `try/catch`.
- **Confirmed silent error swallowing:** `ToolUnitsPage.tsx:160` (`openDetail` clears logs without toast), `DashboardPage.tsx:104` (`fetchMovementLogs(450).catch(() => {})`).

---

## 5. Validation 6 — PWA, Subpath, Offline Queue, Modal A11y & TS Strictness (`F-07`, `F-08`)

| Area | Empirical Finding | Severity / Impact | Fix Compatibility Note |
| --- | --- | --- | --- |
| **GitHub Pages Subpath** | `index.html:17-18` & `dist/index.html:17-18` hardcode `/apple-touch-icon.png` and `/icon.svg`, ignoring `VITE_BASE_PATH=/<repo>/` in `.github/workflows/deploy-pages.yml:40`. `manifest.webmanifest` uses Vite PWA defaults matching `base`. | Medium (broken browser/iOS icons on GitHub Pages) | Switching to `./apple-touch-icon.png` and `./icon.svg` works for both `/` and `/<repo>/` because app uses hash routing (`#/...`). |
| **SW Navigation Fallback** | `dist/sw.js:1` shows `denylist:[/^\/data\//,/\.xlsx$/i,/\.json$/i]`. Subpath `/<repo>/data/...` bypasses `^\/data\/`, though `.xlsx`/`.json` still save direct data downloads. | Low–Medium | Use `/(^|\/)data\//` in `vite.config.ts:52`. |
| **Precache Size & Bloat** | `dist/sw.js:1` precaches all 6 `assets/aistudio/image_*.png` (~1.2 MB) and duplicates root icons twice in manifest. Also copies `public/assets/aistudio/` (~1.2 MB) + `public/data/` (2.5 MB) into `dist/`. | Medium (wastes mobile warehouse cellular bandwidth during SW updates) | Add `globIgnores: ['assets/aistudio/**', 'data/**']` first before relocating files out of `public/` (requires confirming if any external docs link `/assets/aistudio/`). Remove dead `copy-unbundled-src-assets` (`vite.config.ts:86-97`). |
| **IndexedDB Lifecycle** | `offlineQueue.ts:42-89` leaves `IDBDatabase` connections open after every operation. Note: also handles `undefined` check only in `listOfflineDrafts` (`line 43`), not in `save/remove/clear`. | Medium (multi-tab `onversionchange` lock risk on schema upgrade) | Reuse or `tx.oncomplete = () => db.close()` / `tx.onerror = () => db.close()` safely without breaking concurrent callers (better: single shared lazy open helper or safe `close()` after `tx.oncomplete`). |
| **Modal Accessibility** | `MasterDataPage.tsx:518, 642, 701` and `ProblemActionPage.tsx:483` lack `role="dialog"`, `aria-modal="true"`, Escape handling, and backdrop dismiss. Focus trap (`Tab` cycling) is missing globally across modals. | Low | Safe shared `<Modal>` component or targeted `useEscapeKey` + ARIA attributes. |
| **TypeScript Strictness** | `tsconfig.json` lacks `"strict": true`. Empirical check `./node_modules/.bin/tsc --noEmit --strict --noUnusedLocals --noUnusedParameters` passed with **0 errors**. | Low | Safe to enable immediately in `tsconfig.json`. |

---

## 6. Validation 7 — Independent Priority Reclassification (`P0`–`P3`)

| Item / Finding | Prior Audit Priority | Validated Priority | Rationale for Change / Confirmation |
| --- | --- | --- | --- |
| **`F-01` (`firestore.rules` + `systemSettings` SPV gate escalation)** | `P0` (`REM-04`) | **`P0` (Critical)** — **UPGRADED scope** | Confirmed critical: operators can mutate `toolUnits` status/`regrindCount` and `regrindOrders` qty/status via SDK bypassing business state machine, **PLUS newly verified P0** that `WAREHOUSE_ADMIN` can toggle `requireSpvApproval = false` on `systemSettings/global`. |
| **`F-03` (`identNr` copy-paste overwrite + offline spec snapshot)** | `P1` (`REM-02`) | **`P1` (High)** | Confirmed silent serial corruption on batch tool registration (up to 50 units sharing 1 `identNr`) and offline historical spec drift. Zero risk to fix cleanly. |
| **`F-04` (Discrepancy non-atomic writes, `unitIdsSent` silent mutation, batch partial failures, idempotency)** | `P1` (`REM-03`) | **`P1` (High)** (split per workflow; audit atomicity downgraded to `P2`) | Discrepancy + Problem ticket split-write (`P1`), missing idempotency keys (`P1`), silent `unitIdsSent` mutation (`P1`), batch loop partial commit UX (`P1`). Forcing `auditLogs` into every multi-unit batch (`REM-03`) creates rule/limit conflicts and should NOT be treated as `P0/P1` blocker everywhere. |
| **`F-02` (Queries missing `orderBy`/indexes/pagination)** | `P1` (`REM-01`) | **`P1` (High)** | Confirmed silent truncation risk at >300 tickets/requests, >1,000 orders, >2,000 units, and >50 logs/unit. **Cannot deploy without composite indexes and safe sort-field selection.** |
| **`F-06` (`QueuesPage` unhandled reject, approval stale conflict, error PII toast leak)** | `P1` (`REM-06`) | **`P1` (High)** | Unhandled rejection breaks SPV rejection errors, stale `PENDING` approvals get stuck, and `authInfo` (`email`/`uid`) is exposed on permission errors. |
| **`F-05` (`xlsx@0.18.5` + unused deps + transitive `@grpc/grpc-js`)** | `P1` (`REM-05`) | **`P2` (Medium)** (**DOWNGRADED** from `P1`) | `xlsx` is **write/export-only** in all 8 files (`XLSX.read` never called), `@grpc/grpc-js` does not run in browser SPA, and `glob`/`minimatch` are build-time only. Important supply-chain cleanup, not an actively exploitable production runtime vulnerability. |
| **`F-07` (PWA subpath icons, Workbox precache bloat, IndexedDB close)** | `P2` (`REM-08`, `REM-09`) | **`P2` (Medium)** | Confirmed in `dist/index.html` and `dist/sw.js`; affects subpath deployment polish, bandwidth, and tab upgrade resilience. |
| **`REM-07` (Hardcoded `BOOTSTRAP_ADMIN_EMAIL`)** | `P2` (`REM-07`) | **`P2` (Medium)** | Requires live Firebase user-doc confirmation (`ADMIN` doc active) before removing from `firestore.rules`; low exploitability since `email_verified == true` is enforced (`rules:11`). |
| **`F-08` (AppContext `refreshAll`, large files, zero tests, TS strict, A11y modals)** | `P2` / `P3` (`REM-09`..`REM-12`) | **`P2` (Tests, TS strict, AppContext)** / **`P3` (Monolith split & Modal A11y)** | Automated test harness (`REM-11`) & `tsconfig` strict (`REM-09`) should happen **before** rules/query refactors (`P1/P2` enabler). Large file splitting (`REM-10`) & modal A11y (`REM-12`) stay `P3`. Claimed `DashboardPage` dead `pendingTickets` code is **REJECTED** (actively used at line `1544`). |
