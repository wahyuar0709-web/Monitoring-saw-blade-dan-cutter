# TRANSACTION_INTEGRITY_REVIEW.md

**Project:** BladeTrack — Saw Blade & Cutter Monitor  
**Phase:** Phase 3.5 — Validation 3: Transaction & Data Integrity Review (`F-03`, `F-04`)  
**Audited Code:** `/src/services/firestoreService.ts`, `/src/pages/ToolUnitsPage.tsx`, `/src/pages/RegrindOrdersPage.tsx`, `/src/pages/ScanPage.tsx`, `/src/pages/QueuesPage.tsx`, `/src/lib/offlineQueue.ts`

---

## 1. Firestore Engine Constraints Governing Every Redesign

1. **Read-before-write mandate (`runTransaction`):** Every `tx.get(...)` must precede the first `tx.set` / `tx.update` / `tx.delete`.
2. **Transaction/Batch operation cap:** Max **500** document writes (`create`/`update`/`delete`) and **10 MiB** payload per `runTransaction` or `writeBatch`.
3. **Security rules distinct doc-access cap (`CRITICAL`):** Max **20** `get` / `exists` / `getAfter` / `existsAfter` calls on distinct document paths across an entire `writeBatch` or `runTransaction`.
   - *Implication:* If `firestore.rules` adds per-unit `existsAfter(/movementLogs/$(u.lastTransactionId))`, any multi-unit `runTransaction` or `writeBatch` writing both `toolUnits` and `movementLogs` is **hard-capped at ~17 units per commit** (since `users/{uid}` + `systemSettings/global` already consume 2–3 cached calls)! Recommending a single atomic 50-unit or 100-unit `runTransaction` simultaneously with per-unit `existsAfter` rules is **architecturally incompatible**.
4. **Auto-retry & contention:** Firestore Web SDK retries `runTransaction` up to 5 times on concurrent conflict (`ABORTED`); side-effects inside the transaction callback must be pure (no React state mutations or `makeId()` randomness that changes per retry if idempotency depends on it — generate deterministic IDs *outside* `runTransaction`).

---

## 2. Workflow-by-Workflow Integrity Evaluation & Tailored Strategy

### Workflow 1: Multi-Unit Registration (`ToolUnitsPage.tsx:284-344`, up to 50 units)
- **Current Implementation:** `for (const uid of batchPreviewIds)` sequentially calls `registerNewToolUnit(uid)` (each runs 1 `runTransaction` writing 1 `toolUnits` + 1 `movementLogs` + 0..1 `problemActions`, then 1 post-tx `writeAudit`).
- **Verified Defects:**
  - `ToolUnitsPage.tsx:308`: Copy-paste ternary copies one `identNr` onto all 50 units (`F-03`).
  - Partial failure mid-loop leaves units `0..k-1` committed and `k..N-1` aborted.
  - Up to 50 separate `auditLogs` writes + non-atomic `makeId('PRB')` collision risk within tight 1-second loops (`domain.ts:91-97` uses `YYYYMMDDHHMMSS` + 4 random chars).
- **Recommended Strategy (NOT blind 50-unit `runTransaction` if `existsAfter` rules exist):**
  - Pre-validate all `batchPreviewIds` uniqueness before writing (`getDocs` on `where(documentId(), 'in', chunk30)`).
  - Pre-generate deterministic batch ID (`BATCH_REG_...`) and per-unit IDs (`txId = makeId('TRX')`, `issueId = makeId('PRB')` using `crypto.randomUUID().slice(0,8)` or sequence suffix `-01..-50` outside the transaction).
  - Chunk atomic `runTransaction` groups of **max 10 units** (= max 30 writes + <=12 rule lookups, safely under the 20 rule-read ceiling even with `existsAfter` rules!) OR keep per-unit transactions wrapped with full pre-check, aggregated outcome summary (`createdIds`, `failedIds`), and **1 batch summary `auditLogs` entry** rather than 50 noisy writes.
  - Fix line 308: allow `identNr` only when `batchPreviewIds.length === 1` (or explicit per-unit input array).

### Workflow 2: Multi-Unit Vendor Dispatch (`RegrindOrdersPage.tsx:315-345`, up to 100 units)
- **Current Implementation:** `for (const uid of selectedToSend)` sequentially calls `executeMovementTransaction` (`KIRIM KE VENDOR ASAH`), reading & updating the **same** `regrindOrders/{orderId}` doc up to 100 times in a loop.
- **Verified Defects:**
  - Sequential loop creates N round-trips on the same `regrindOrders/{orderId}` document, amplifying contention if a second operator opens the order simultaneously.
  - Failure at unit *k* leaves partial `DI_VENDOR` state without rolling back or cleanly reporting which IDs succeeded vs failed (`RegrindOrdersPage.tsx:340` passes raw `err.message`, loses `selectedToSend` awareness).
  - No `transactionId` idempotency key passed from UI (`322`).
- **Recommended Strategy:**
  - For batches **<= 15 units**: execute a single `runTransaction` updating 1 `regrindOrders/{orderId}` + N `toolUnits` + N `movementLogs` (1 `tx.get(orderRef)` + N `tx.get(unitRef)` before any writes; stays under 20 rule-doc calls).
  - For batches **> 15 units (16–100)**: chunk into atomic chunks of **15 units**, each updating `regrindOrders` incrementally with deterministic `chunkTxIds` so each chunk either cleanly succeeds or fails atomically without hitting Firestore's 20 rule-doc limit, while UI displays per-unit success/failure state and keeps failed units selected for immediate retry.

### Workflow 3: Partial Vendor Receipt (`RegrindOrdersPage.tsx:347-386`, up to 100 units)
- **Current Implementation:** `for (const uid of selectedToRecv)` calls `executeMovementTransaction` (`SELESAI DIASAH`) per unit, mixing outcomes (`SIAP PAKAI`, `PERLU CEK`, `SCRAP`) per unit row (`recvOutcomes[uid]`).
- **Verified Defects & Edge Cases:**
  1. **Mixed-path hazard:** When `requireSpvApproval == true` and user is non-SPV, `SIAP PAKAI`/`PERLU CEK` rows commit immediately into `toolUnits` + `movementLogs` + `regrindOrders`, while `SCRAP` rows call `setDoc(approvalRequests)` *without* touching `regrindOrders`. A naive single `runTransaction` wrapping the whole form would either fail to separate `PENDING_APPROVAL` items or accidentally advance `order.qtyReceived` before SPV approves `SCRAP`!
  2. **Silent `unitIdsSent` mutation (`firestoreService.ts:872-878`):** If a `unitId` not in `order.unitIdsSent` is received via `ScanPage`, server logic executes `sent.push(unitId)` and bumps `qtySent`. While partly intended as a safety valve for legacy `DIASAH` units without `currentOrderId` (or unlinked orders), silent `qtySent` inflation violates procurement/Bea Cukai audit integrity.
  3. **`makeId('PRB')` collision (`945`):** Multiple `PERLU CEK` units in one tight loop can share the exact same second; 4 random alphanumerics from `Math.random()` (`32^4 = ~1M`) carries birthday-paradox collision risk (~1% after ~120 fast tickets in same second). Calling `set` on an existing `PRB` ID inside `runTransaction` silently overwrites without checking `tx.get`!
- **Recommended Strategy:**
  - Partition `selectedToRecv` into two distinct queues before execution:
    - **Immediate commits** (`SIAP PAKAI` / `PERLU CEK`, or `SCRAP` when `isSpv || !requireSpvApproval`): execute in atomic chunks of `<= 10` units (each unit may write `toolUnit` + `movementLog` + `problemAction` = 3 writes), using collision-free IDs (`crypto.randomUUID()` or deterministic `${txId}_PRB`).
    - **SPV Approval requests** (`SCRAP` when gated): write idempotent `approvalRequests` (`APR_${orderId}_${unitId}`) cleanly without modifying `regrindOrders` until SPV approves.
  - Replace silent `sent.push(unitId)` with explicit rule: only allow receiving a unit **not** in `order.unitIdsSent` if `order.status !== 'SELESAI'` AND `unit.currentOrderId == ''` (legacy unit recovery) **with** automatic `problemActions` `DISCREPANCY` / `auditLogs` flag, OR reject mismatches explicitly. Confirm desired legacy tolerance with product owner.

### Workflow 4: Vendor Order Discrepancy (`RegrindOrdersPage.tsx:388-415`)
- **Current Implementation:** Sequential `updateRegrindOrderMeta(discOrder.orderId, { status: 'DISCREPANCY' })` followed by separate `createProblemAction(...)`.
- **Verified Defect:** Partial failure leaves `regrindOrders` in `DISCREPANCY` without a corresponding `problemActions` tracker ticket.
- **Recommended Strategy:** **Single atomic `runTransaction` (`markOrderDiscrepancy`):**
  - `tx.get(orderRef)` -> verify exists and `status !== 'SELESAI'` (and not already `DISCREPANCY` without ticket, or idempotent check).
  - Write `tx.update(orderRef, { status: 'DISCREPANCY', updatedAt: serverTimestamp() })` + `tx.set(problemRef, ...)` (1 + 1 writes + optional 1 `auditLogs` write = 3 writes total, 1 read!). Zero downside, 100% atomic.

### Workflow 5: Problem Ticket Creation & Updates (`ProblemActionPage.tsx`, `firestoreService.ts:1143-1206`)
- **Current Implementation:** Direct `setDoc` (`createProblemAction`) + best-effort `writeAudit`; `updateProblemAction` performs un-guarded `updateDoc` without verifying state transition (`OPEN -> IN_PROGRESS -> CLOSED`).
- **Recommended Strategy:** Single `writeBatch` pairing `problemActions` + critical `auditLogs` (only 2 writes) on close/create; pass deterministic ID / `useState` mutex lock so double-click cannot spawn duplicate tickets; tighten `makeId` entropy (`crypto.randomUUID()`).

### Workflow 6: Audit Log Persistence (`firestoreService.ts:48-74`)
- **Current Implementation:** Every CRUD/movement/admin helper calls `await writeAudit(...)` *after* the main write and catches errors with `console.warn`.
- **Nuanced Validation Conclusion (Challenging `REM-03`):**
  - Including `auditLogs` inside single-doc / 2-doc writes (`updateUserRole`, `deleteUserAccount`, `saveSystemSettings`, `markOrderDiscrepancy`, `reviewApprovalRequest`, single `executeMovementTransaction`) is **safe** (adds +1 write out of 500, zero extra rule reads if `auditLogs.create` only reads `users/{uid}`).
  - **HOWEVER**, bundling `auditLogs` into every item of a 50–350 unit import or batch transaction adds unnecessary write quota and complexity; batch operations should emit **1 summary `auditLogs` entry** inside the final chunk or via transactional helper, NOT 1 audit log per unit inside a giant transaction.
  - Also, `writeAudit` currently fails silently when an operator triggers an action while disconnected/misconfigured — decide explicitly whether failed audit writes should abort business writes or fall back only for non-regulated events.

### Workflow 7: Offline Queue Synchronization (`ScanPage.tsx:454-489`, `QueuesPage.tsx:34-100`, `offlineQueue.ts`)
- **Current Implementation:** Enqueues `OfflineMovementDraft` in IndexedDB (`id: makeId('TRX')`); `QueuesPage` replays via `executeMovementTransaction({ transactionId: draft.id, ... })`.
- **Verified Positives & Gaps:**
  - **Good:** `QueuesPage.tsx:45` ALREADY supplies `transactionId: draft.id`, and `executeMovementTransaction` (`659-663`) checks `existingLog = await tx.get(logRef); if (existingLog.exists()) throw ...`. So duplicate server commit is blocked on replay.
  - **Gaps:**
    1. `specificationSnapshot` is missing from `OfflineMovementDraft` (`F-03`).
    2. If `executeMovementTransaction` commits on the server **but** the browser crashes/disconnects *right before* `saveOfflineDraft({ ...draft, status: 'ACCEPTED' })` (`QueuesPage.tsx:63`), re-syncing hits `existingLog.exists()` -> catches as error and marks draft **`NEEDS_REVIEW`** (`71`) with an alarming error message (`Transaksi duplikat ... ditolak`) instead of recognizing that `logRef.exists() && existingLog.data().actorUid == uid` means it was **already committed** and transitioning the local draft cleanly to `ACCEPTED`!
    3. Replaying an offline `SCRAP` draft by a non-SPV when `requireSpvApproval == true` calls `setDoc(doc(db, 'approvalRequests', makeId('APR')))` (`609`), ignoring `input.transactionId`! Thus retrying/double-syncing an offline SPV-gated draft creates **duplicate `PENDING` `approvalRequests`** (`Make APR ID deterministic from draft.id` -> `APR_${draft.id}`).

### Workflow 8: Duplicate Request Prevention Across Online UI
- **Verified Gap:** Only offline drafts (`QueuesPage`) and SPV approvals (`reviewApprovalRequest` -> `TRX_${req.requestId}`) pass `transactionId`. Online `ScanPage`, `RegrindOrdersPage`, `RegrindRequestsPage`, and `ToolUnitsPage` do not generate an idempotency key per modal open / form submit — relying purely on React `submitting`/`busy` state, which fails if a slow mobile network drops after Firestore commit or user refreshes/retries.
- **Fix:** Generate a `pendingTxId` ref/state when the confirmation dialog opens (reset only on new intent or successful completion) and derive deterministic `APR_${intentId}` for approval requests too.

### Workflow 9: Concurrent Operator Operations
- **Conflict Behavior Verified:**
  - Two operators scanning the same `unitId` simultaneously (`executeMovementTransaction` reads `unitRef`): Firestore transaction aborts/retries the second operator's transaction against updated `unit.currentStatus`; `ACTIVITY_RULES` rejects the invalid transition (e.g. second `DIPASANG KE MESIN` fails cleanly because status is already `DIPAKAI`). **Safe for 1-unit transactions.**
  - Two operators sending/receiving **different units** on the **same `regrindOrders/{orderId}`** simultaneously: Both contend on `orderRef`. With sequential loops (e.g. 50 units each), retries can exceed Firestore's 5-retry budget (`ABORTED` / `failed-precondition`), leaving partial batches. Atomic/chunked dispatch + UI auto-refresh mitigates this.
  - **Broken Concurrency (`reviewApprovalRequest` Reject + Stale Pending):**
    - Two SPVs clicking **Approve** concurrently: `tx.get(approvalRef)` (`724-731`) safely rejects the second SPV (`sudah berstatus APPROVED`).
    - Two SPVs clicking **Reject** (`1410`) concurrently: `updateDoc` lacks `existing.status == 'PENDING'` client check, though **`firestore.rules:514` (`existing().status == 'PENDING'`) blocks the second Reject** cleanly — EXCEPT `QueuesPage.tsx:207-220` lacks `catch`, causing an unhandled rejection instead of a friendly `"Sudah ditinjau oleh SPV lain"` toast!
    - Operator mutates unit while an `approvalRequests` doc is `PENDING`: Approve throws an error (`unit` state changed) and request remains `PENDING` forever unless rejected.

---

## 3. Summary Transaction Strategy Matrix

| Operation | Recommended Mechanism | Max Units / Op | Idempotency Key Strategy | Conflict / Error Behavior |
| --- | --- | --- | --- | --- |
| Single Unit Scan / Movement | `runTransaction` (`toolUnits` + `movementLogs` + `0..1 order/ticket/problem/approval` + optional `auditLogs`) | 1 | `TRX_<clientIntentId>` (or `APR_<clientIntentId>` when SPV gated) | Built-in Firestore optimistic lock on `unitRef` / `orderRef` / `approvalRef` |
| Order Discrepancy Flag | Single `runTransaction` (`regrindOrders` + `problemActions` + `auditLogs`) | 1 order | Deterministic check `status !== 'SELESAI'` | Rollback both order status & ticket together |
| Multi-Unit Register (<= 50) | Pre-query `in` check -> chunked `runTransaction` (max 10 units/tx) + 1 summary `auditLogs` | 10/chunk (total 50) | Client-generated per-unit `TRX_*` + `crypto.randomUUID()` `PRB_*` | Per-chunk atomic commit; UI reports succeeded vs retryable failed IDs |
| Multi-Unit Vendor Send (<= 100) | Atomic `runTransaction` in chunks of 15 units (`1 order` + `N units` + `N logs`) | 15/chunk (total 100) | Chunked `TRX_*` keys | Retries up to 5× on `orderRef`; partial chunk rollback + retry UI |
| Multi-Unit Partial Receive (<= 100) | Split `PENDING_APPROVAL` (`APR_${orderId}_${unitId}`) vs immediate receipts in chunks of 10 units | 10/chunk (immediate) | `TRX_*` + `APR_${orderId}_${unitId}` | `approvalRequests` written only for gated `SCRAP`; `regrindOrders` only counts committed units |
| Offline Draft Replay | Single `executeMovementTransaction` with `draft.id` (`APR_${draft.id}` if gated) | 1/draft | `draft.id` | If `logRef.exists() && log.actorUid == uid`, mark local draft `ACCEPTED` instead of `NEEDS_REVIEW` |
| SPV Approval / Rejection | `runTransaction` verifying `status === 'PENDING'` (`approve` via `executeMovementTransaction`; `reject` via `runTransaction`) | 1 | `TRX_${req.requestId}` | Detect stale unit status conflict & surface `"Mark CONFLICT / Reject"` recovery option |
| Master / Full Migration Import | Chunked `writeBatch` (`<= 280/350` items/batch) with `in` checkpoint queries (`30` IDs/query) | 280–350/batch | Doc ID upsert / `in` existence filter | No unbounded `getDocs(collection)`; separate `isAdmin()` import rule path |
