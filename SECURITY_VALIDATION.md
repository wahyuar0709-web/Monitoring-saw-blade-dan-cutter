# SECURITY_VALIDATION.md

**Project:** BladeTrack — Saw Blade & Cutter Monitor  
**Phase:** Phase 3.5 — Validation 2: Firestore Security Deep Audit (`firestore.rules`)  
**Audited File:** `/firestore.rules` (553 lines, `rules_version = '2'`) vs `/firebase-blueprint.json` & `/src/services/firestoreService.ts`

---

## 1. Security Questions Evaluation (Questions 1–8)

### Q1. Can an operator modify tool status without a corresponding movement log?
- **YES — CONFIRMED.**
- **Evidence:** `firestore.rules:417-424` permits `isOperator()` (`ADMIN`, `WAREHOUSE_ADMIN`, `WAREHOUSE_SPV`, `WAREHOUSE_OPERATOR`, `PRODUCTION_LEADER`) to update `toolUnits/{unitId}` whenever `isValidToolUnit` passes and changed keys are within the 14-field allowlist (`currentStatus`, `currentLocation`, `currentMachineId`, `currentVendorId`, `currentOrderId`, `currentCycleId`, `regrindCount`, `lifeNo`, `specMismatch`, `storageArea`, `lastActivity`, `lastEventDate`, `notes`, `updatedAt`).
- **Exploit:** Using Firebase Web SDK directly from browser DevTools (`updateDoc(doc(db, 'toolUnits', 'SB-001'), { currentStatus: 'SIAP PAKAI', currentLocation: 'GUDANG', updatedAt: serverTimestamp() })`), an operator can resurrect a `SCRAP` unit back to `SIAP PAKAI` or bypass `PERLU CEK` quarantine without creating a `movementLogs` record.
- **Note on Existing Protections:** Operators **cannot** modify immutable asset identity fields (`unitId`, `toolCode`, `opening*`, `purchaseDate`, `source`) thanks to `affectedKeys().hasOnly(...)` on `toolUnits` (`lines 419-423`).

### Q2. Can an operator manipulate `regrindCount` or `lifeNo`?
- **YES — CONFIRMED.**
- **Evidence:** `firestore.rules:147-148` only enforces static range bounds: `0 <= regrindCount <= 100` and `0 <= lifeNo <= 101`. There is no comparison against `existing().regrindCount` or `existing().lifeNo`.
- **Exploit:** An operator can reset `regrindCount` from `4` back to `0` (hiding end-of-life tools) or inflate it arbitrarily without triggering `SELESAI DIASAH` or `LOLOS CEK KARAT`. Note `isMasterEditor()` (`lines 418`) has zero `affectedKeys()` restrictions on `toolUnits` update and can overwrite *every* field except `unitId`.

### Q3. Can immutable metadata be overwritten?
- **PARTIALLY PROTECTED, GAPS EXIST PER ROLE & COLLECTION:**
  - `toolUnits`: Protected from `isOperator()` (`419-423`), **NOT protected from `WAREHOUSE_ADMIN` / `WAREHOUSE_SPV`** (`isMasterEditor()` on line `418` can rewrite `openingStatus`, `openingRegrind`, `openingDate`, `purchaseDate`, `toolCode`, `source`).
  - `regrindOrders`: `createdByUid` and `vendorId` are pinned (`482-483`), and `SELESAI` orders block non-SPV (`484`), **EXCEPT** `isOperator()` (`486`) can overwrite `createdAt`, `orderId` stays pinned (`265`), but `tglPr`, `noBc`, `bcType`, `noSj`, `totalCost`, `tglKirim`, `tglTerima`, `unitIdsSent`, `unitIdsReceived`, `qtySent`, `qtyReceived`, `status` can all be arbitrarily rewritten prior to `SELESAI`.
  - `problemActions`: `createdByUid` and `issueId` are pinned (`292, 501`), and `CLOSED` blocks non-SPV (`502`), **EXCEPT** `isOperator()` can rewrite `category`, `unitId`, `orderId`, `description`, `createdAt`, `pic` while `OPEN` or `IN_PROGRESS` (no `affectedKeys()` check on `500-502`).
  - `regrindRequests`: `ticketId` and `actorUid` are pinned (`240, 467`), `TERCATAT`/`DIBATALKAN` blocks non-SPV (`468`), and `affectedKeys()` strictly limits edits to 6 verification fields (`469-471`). `date`, `operatorName`, `machineId`, `toolCode`, `qty`, `condition`, `createdAt` ARE immutable.
  - `approvalRequests`: `requestId`, `requestedByUid`, `createdAt`, `payload`, `unitId`, `activity` ARE immutable via `affectedKeys().hasOnly(['status', 'reviewedByUid', 'reviewedByName', 'reviewNote', 'updatedAt'])` and `existing().status == 'PENDING'` (`513-519`).
  - `movementLogs` & `auditLogs`: Strictly append-only (`allow update, delete: if false` at `457, 528`).

### Q4. Can a user bypass SPV approval through direct Firestore SDK calls?
- **YES — THREE DISTINCT BYPASS PATHS VERIFIED:**
  1. **Direct `toolUnits` + `movementLogs` write:** `firestore.rules:417-424` and `456` never inspect `systemSettings/global.requireSpvApproval` and never check `isSpv()` when transitioning to `'SCRAP'`, executing `'LOLOS CEK KARAT'`, or `'DIALIHKAN KE ASAH'`. Any `isOperator()` (`WAREHOUSE_OPERATOR` or `PRODUCTION_LEADER`) can directly execute the transaction client-side with `requireSpvApproval: false` or via raw `setDoc`/`updateDoc`.
  2. **Privilege Escalation via `systemSettings` (`firestore.rules:535` — MISSED BY PRIOR AUDIT):** `systemSettings/{docId}` `allow create, update` grants access to `isMasterEditor()` (`ADMIN`, `WAREHOUSE_ADMIN`, `WAREHOUSE_SPV`). `WAREHOUSE_ADMIN` is **NOT** in `isSpv()` (`64-66`), yet can write `requireSpvApproval: false` to `systemSettings/global`, disabling the SPV approval gate for the entire plant!
  3. **`approvalRequests` Payload Integrity Gap (`firestore.rules:306-328, 510-512`):** `isValidApprovalRequest` enforces `payload is map` without verifying `payload.unitId == data.unitId` or `payload.activity == data.activity`. When an SPV later opens `QueuesPage` and clicks **Setujui**, `reviewApprovalRequest` (`firestoreService.ts:1374-1378`) executes `p.unitId || req.unitId` and `p.activity || req.activity`, meaning a malicious operator could display `"SCRAP"` on `req.activity` top-level metadata while stuffing another `activity`/`unitId`/`receiptOutcome` inside `payload`!

### Q5. Are approval checks enforced by trusted server-side rules rather than client-supplied booleans?
- **NO — CONFIRMED.**
- **Evidence:** `executeMovementTransaction` (`firestoreService.ts:603-608`) gates SPV approval solely using client input arguments `input.requireSpvApproval && needsApprovalGate && !input.isSpv && !input.bypassApproval`. Neither `firestore.rules` nor a backend Cloud Function validates approval state on `movementLogs` or `toolUnits`.

### Q6. Are cross-document invariants enforceable with `getAfter()` / `existsAfter()`?
- **ONLY FOR SINGLE-UNIT / SMALL BATCHES — FAILS FOR LARGE BATCHES & IMPORTS:**
  - Single-unit movement (`executeMovementTransaction` = 1 `toolUnits` + 1 `movementLogs` + 0..3 related docs): `existsAfter(/databases/$(database)/documents/movementLogs/$(txId))` **can** technically enforce linkage *if* `toolUnits` stores a transient/current `lastTransactionId` field matching `txId` AND `updateToolUnitMeta` has a safe metadata-only update branch without `lastTransactionId`.
  - **Where cross-document rules break:**
    1. Multi-unit batches (`toolUnits` > ~17 units) in one `writeBatch` / `runTransaction` exceed Firestore's **20 document-access calls per multi-doc batch limit** if each unit triggers a distinct `existsAfter(/movementLogs/$(u.txId))` or `getAfter(...)` path!
    2. `importMasterDataBatched` (`firestoreService.ts:1513-1542`, 350 units/batch) creates/overwrites `toolUnits` **without** `movementLogs` (`source: 'OPENING_BALANCE'`), and `importFullMigrationBatched` (`1744-1831`, 280 items/batch) writes `toolUnits` and `movementLogs` in separate batches.
    3. `approvalRequests` cross-checking via `getAfter` on `toolUnits` when approving is feasible (1 unit + 1 log + 1 approval doc = 3 rule reads), **provided** `payload` matches top-level `unitId`/`activity`.

### Q7. Do document-access call limits affect the proposed rules?
- **YES — CRITICAL OPERATIONAL BLOCKER FOR `REM-04` + `REM-03`:**
  - Firestore enforces **max 10 `exists`/`get`/`getAfter`/`existsAfter` calls per single-doc request** and **max 20 total distinct document access calls per `writeBatch` / `runTransaction`**.
  - Currently, `userRole()` (`34-40`) executes up to 2 calls (`exists(/users/{uid})` + `get(/users/{uid})`, cached once per unique path across a batch).
  - Adding `get(/systemSettings/global)` adds 1 cached path call (safe: total 3 static path calls per transaction).
  - **Trap:** Adding `existsAfter(/movementLogs/$(incoming().lastTransactionId))` inside `toolUnits` rules adds **1 distinct doc read per unit written in a batch**. Combined with `users/{uid}` (1–2 calls) + `systemSettings/global` (1 call), any `writeBatch`/`runTransaction` touching **>17 `toolUnits` (or >8 pairs of `toolUnits` + `regrindRequests`/`approvalRequests`) hits the 20-call hard error (`PERMISSION_DENIED: maximum 20 document lookups exceeded`)**!
  - Furthermore, `userRole()` (`37-38`) calls `exists(...)` before `get(...)` even though `get(...).data` already handles both if structured carefully; removing redundant `exists()` saves 1 rule call slot.

### Q8. Can legitimate application workflows be accidentally blocked by `REM-04` rules?
- **YES — FIVE LEGITIMATE WORKFLOWS WOULD BREAK IF `REM-04` IS APPLIED NAIVELY:**
  1. **Metadata edit (`updateToolUnitMeta`, `firestoreService.ts:1264-1292`):** Edits `identNr`, `storageArea`, `notes`, `updatedAt` on `toolUnits` without writing any `movementLogs`. Any blanket requirement forcing `existsAfter(movementLogs/...)` on every `toolUnits` update breaks rack/Ident.Nr maintenance!
  2. **Master Seed & Full Clean Re-Import (`importMasterDataBatched` `1513` / `importFullMigrationBatched` `1744`):** Uses `b.set(doc(db, 'toolUnits', id), ...)` in 280–350 doc chunks without paired `movementLogs` in the same batch. In Firestore, `set()` on an existing document evaluates as an `update` rule! Re-importing master seed would fail 100% with `permission-denied` unless `isAdmin()` has a controlled master-import bypass or chunk size/pattern respects rule limits.
  3. **Operator-Initiated Auto `ProblemAction` on Receipt (`SELESAI DIASAH` -> `PERLU CEK`):** `isOperator()` creates `problemActions` inside `executeMovementTransaction` (`949-964`). If `problemActions` locks too tightly without preserving initial fields, or if `regrindOrders` update blocks `SELESAI DIASAH` on legacy units lacking `unitIdsSent` during transition cleanup, vendor receipts break.
  4. **`PRODUCTION_LEADER` Ticket Creation & Closing (`RegrindRequestsPage.tsx`):** Production leaders create `regrindRequests` (`PELAKSANAAN` / dull-tool return). Restricting `isOperator()` blindly without carving out `regrindRequests` `create` for `PRODUCTION_LEADER` would break shop-floor ticket submission.
  5. **System Timestamp Backfill / Migration (`serverUpdatedAt == request.time`):** `REM-04` proposes enforcing `serverUpdatedAt == request.time`. Note `firestore.rules` uses `updatedAt`, not `serverUpdatedAt`, and `toolUnits` / `regrindOrders` / `problemActions` / `regrindRequests` updates across legacy docs currently check field shapes via `isValid*` without enforcing `updatedAt == request.time`. Any caller omitting `updatedAt: serverTimestamp()` (or migration payloads using string timestamps) would fail immediately if enforced before updating all callers.

---

## 2. Role × Operation Access Matrix (Current `firestore.rules` vs Required)

Roles defined in `firestore.rules:46-47` & `src/types/domain.ts:5-15`:
`PENDING`, `WAREHOUSE_OPERATOR`, `PRODUCTION_LEADER`, `WAREHOUSE_ADMIN`, `WAREHOUSE_SPV`, `PURCHASING`, `EXIM`, `PRODUCTION_MANAGER`, `AUDITOR`, `ADMIN` (+ `BOOTSTRAP_ADMIN`).

### 2.1 Current Rules Access Matrix (Empirically Verified)

| Collection / Action | `PENDING` | `AUDITOR` / `PROD_MGR` | `PURCHASING` / `EXIM` | `PROD_LEADER` | `WH_OPERATOR` | `WH_ADMIN` | `WH_SPV` | `ADMIN` | Verified Risk / Gap |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `users` (`get` self / `get` all / `list`) | Own only | Own only | Own only | Own only | Own only | Own only | Own only | All | Clean PII isolation (`386-387`) |
| `users` (`write` roles/active) | Denied (`displayName` only) | Denied | Denied | Denied | Denied | Denied | Denied | Full (`!= self` delete) | Bootstrap email bypasses `active` (`26-39`) |
| `toolTypes`, `machines`, `toolMachines`, `vendors` (`R` / `W`) | Denied | `R` / Denied | `R` / Denied | `R` / Denied | `R` / Denied | `R` / **CRUD** | `R` / **CRUD** | Full | `isMasterEditor` OK for warehouse mgmt |
| `toolUnits` (`list` / `create` / `update` status, counters) | Denied | `R` / Denied | `R` / Denied | `R` / **Update 14 fields** | `R` / **Update 14 fields** | `R` / **Unrestricted Update** | `R` / **Unrestricted Update** | Full | **P0:** Direct status/`regrindCount`/SCRAP tampering without log or SPV check; `PROD_LEADER` can mutate stock |
| `movementLogs` (`read` / `create`) | Denied | `R` / Denied | `R` / Denied | `R` / **Create** | `R` / **Create** | `R` / **Create** | `R` / **Create** | `R` / **Create** | Immutable (`update/delete: false`), **but** detached log spoofing possible |
| `regrindRequests` (`create` / `verify` / `reject`) | Denied | `R` / Denied | `R` / Denied | `R` / **Create+Verify** | `R` / **Create+Verify** | `R` / **Create+Verify** | `R` / **Verify+Reopen** | Full | Missing proof of `movementLogs` existence when marking `TERCATAT` |
| `regrindOrders` (`create` / `update` docs / `update` qty & status) | Denied | `R` / Denied | `R` / **Docs only** (`tglPr/Bc/Sj/Cost`) | `R` / **Unrestricted Update** (`!= SELESAI`) | `R` / **Unrestricted Update** (`!= SELESAI`) | `R` / **Unrestricted Update** (`!= SELESAI`) | `R` / **Full Update** (incl. `SELESAI`) | Full | **P0:** `isOperator()` can rewrite `qtySent`/`qtyReceived`/`unitIds*`/`status` & jump to `SELESAI` |
| `problemActions` (`create` / `update` non-closed) | Denied | `R` / Denied | `R` / Denied | `R` / **Full Update** | `R` / **Full Update** | `R` / **Full Update** | `R` / **Full + Reopen** | Full | Missing `affectedKeys()` allows tampering with `category`, `unitId`, `description` |
| `approvalRequests` (`create` / `approve-reject`) | Denied | `R` / Denied | `R` / Denied | `R` / Create | `R` / Create | `R` / Create | `R` / **Approve/Reject** | Full | `payload` fields unpinned against `unitId`/`activity`; **no SPV guard on direct movement** |
| `auditLogs` (`read` / `create`) | Denied | `R` / **Create** | `R` / **Create** | `R` / **Create** | `R` / **Create** | `R` / **Create** | `R` / **Create** | Full | All active roles can list security logs & forge `auditLogs` docs |
| `systemSettings` (`read` / `update`) | Denied | `R` / Denied | `R` / Denied | `R` / Denied | `R` / Denied | `R` / **Full Update** | `R` / **Full Update** | Full | **P0 ESCALATION:** `WH_ADMIN` can set `requireSpvApproval = false` |
| `identifierCorrections` (`read` / `write`) | Denied | `R` / Denied | `R` / Denied | `R` / Denied | `R` / Denied | `R` / **CRUD** | `R` / **CRUD** | Full | Add `updatedAt`/serverTimestamp if ordered later |

### 2.2 Minimum Security Hardening Principles Required
1. **Separate `systemSettings` privilege (`P0`):** Only `isSpv()` (`ADMIN`, `WAREHOUSE_SPV`) — or `isAdmin()` for governance flags — may change `requireSpvApproval`; lock `masterImported*` or restrict `systemSettings` edits cleanly.
2. **Restrict `PRODUCTION_LEADER`:** Keep `regrindRequests` `create` and operational `get/list` access, remove from `isOperator()` write authority over warehouse `toolUnits`, `regrindOrders`, and `problemActions` (verify with plant owner first).
3. **Lock `regrindOrders` Operator Updates:** Restrict non-doc updates to exact invariants (`qtySent == unitIdsSent.size()`, `qtyReceived == unitIdsReceived.size()`, `qtyReceived <= qtySent`, monotonic/valid status transitions, `SELESAI` locked unless `isSpv()`).
4. **Lock `problemActions` Updates:** Enforce `affectedKeys().hasOnly(['status', 'rootCause', 'actionPlan', 'resolution', 'pic', 'dueDate', 'updatedAt'])`.
5. **Enforce SPV Approval Server-Side:** In `toolUnits` and `movementLogs`, read `/systemSettings/global.data.requireSpvApproval`: when `true` and activity is `SCRAP / RUSAK`, `LOLOS CEK KARAT`, `DIALIHKAN KE ASAH`, or `SELESAI DIASAH` -> `SCRAP`, require `isSpv()` **plus** (when approving for someone else) matching `PENDING -> APPROVED` `approvalRequests` doc via `getAfter()`/`get()` with matching `unitId` and `activity`. Also constrain `approvalRequests.payload.unitId == incoming().unitId` and `payload.activity == incoming().activity`.
6. **Lock `auditLogs` Read:** Restrict `allow get, list` to `isAdmin() || isSpv() || userRole() == 'AUDITOR'`.
