import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  ROLE_ACCOUNTS,
  bootstrapAdminDb,
  buildValidApprovalRequest,
  buildValidAuditLog,
  buildValidMovementLog,
  dbForRole,
  initRulesTestEnv,
  seedBaselineFixture,
  serverTime,
  updatePairedToolUnit,
} from './helpers';

/**
 * Post-UREM-05 & UREM-07 regression suite:
 * Verifies that every Phase 3.5 security finding (F-01-A through F-01-H) and
 * the hardcoded BOOTSTRAP_ADMIN_EMAIL bypass (F-01-I) are strictly DENIED by
 * the hardened `firestore.rules`.
 */
let testEnv: RulesTestEnvironment;

beforeAll(async () => {
  testEnv = await initRulesTestEnv();
});

afterAll(async () => {
  await testEnv?.cleanup();
});

beforeEach(async () => {
  await testEnv.clearFirestore();
  await seedBaselineFixture(testEnv);
});

describe('Hardened Firestore Security Enforcement (UREM-05 & UREM-07)', () => {
  it('F-01-A: rejects resurrecting SCRAP unit to SIAP PAKAI directly or even via paired batch', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    await assertFails(
      whOp.doc('toolUnits/SB-002').update({
        currentStatus: 'SIAP PAKAI',
        currentLocation: 'GUDANG',
        lastActivity: 'RESURRECTED_DIRECTLY',
        updatedAt: serverTime(),
      })
    );

    await assertFails(
      updatePairedToolUnit(whOp, {
        unitId: 'SB-002',
        actorUid: ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid,
        txId: 'TRX-RESURRECT-01',
        unitPatch: {
          currentStatus: 'SIAP PAKAI',
          currentLocation: 'GUDANG',
          lastActivity: 'DIPASANG KE MESIN',
          regrindCount: 8,
        },
        logOverrides: {
          activity: 'DIPASANG KE MESIN',
          fromStatus: 'SCRAP',
          toStatus: 'SIAP PAKAI',
          toLocation: 'GUDANG',
          regrindCountAfter: 8,
        },
      })
    );
  });

  it('F-01-B: rejects resetting regrindCount or lifeNo backwards', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    await assertFails(
      whOp.doc('toolUnits/SB-003').update({
        regrindCount: 0,
        lifeNo: 1,
        updatedAt: serverTime(),
      })
    );

    await assertFails(
      updatePairedToolUnit(whOp, {
        unitId: 'SB-003',
        actorUid: ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid,
        txId: 'TRX-RESET-01',
        unitPatch: {
          currentStatus: 'MENUNGGU ASAH',
          currentLocation: 'GUDANG',
          regrindCount: 0,
          lifeNo: 1,
          lastActivity: 'DIALIHKAN KE ASAH',
        },
        logOverrides: {
          activity: 'DIALIHKAN KE ASAH',
          fromStatus: 'PERLU CEK',
          toStatus: 'MENUNGGU ASAH',
          fromLocation: 'GUDANG',
          toLocation: 'GUDANG',
          regrindCountAfter: 0,
        },
      })
    );
  });

  it('F-01-C: rejects non-SPV WAREHOUSE_ADMIN modifying systemSettings/global', async () => {
    const whAdmin = dbForRole(testEnv, 'WAREHOUSE_ADMIN');

    await assertFails(
      whAdmin.doc('systemSettings/global').update({
        requireSpvApproval: false,
        enableOfflineQueue: false,
        updatedAt: serverTime(),
      })
    );
  });

  it('F-01-D: rejects WAREHOUSE_OPERATOR bypassing requireSpvApproval=true on SPV-gated transitions (direct and paired batch)', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    await assertFails(
      whOp.doc('toolUnits/SB-003').update({
        currentStatus: 'SIAP PAKAI',
        currentLocation: 'GUDANG',
        lastActivity: 'LOLOS CEK KARAT',
        updatedAt: serverTime(),
      })
    );

    await assertFails(
      whOp.doc('movementLogs/TRX-BYPASS-01').set(
        buildValidMovementLog('TRX-BYPASS-01', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid, {
          unitId: 'SB-003',
          activity: 'LOLOS CEK KARAT',
          fromStatus: 'PERLU CEK',
          toStatus: 'SIAP PAKAI',
          fromLocation: 'GUDANG',
          toLocation: 'GUDANG',
          regrindCountAfter: 4,
        })
      )
    );

    await assertFails(
      updatePairedToolUnit(whOp, {
        unitId: 'SB-003',
        actorUid: ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid,
        txId: 'TRX-BYPASS-02',
        unitPatch: {
          currentStatus: 'SIAP PAKAI',
          currentLocation: 'GUDANG',
          regrindCount: 4,
          lifeNo: 5,
          lastActivity: 'LOLOS CEK KARAT',
        },
        logOverrides: {
          activity: 'LOLOS CEK KARAT',
          fromStatus: 'PERLU CEK',
          toStatus: 'SIAP PAKAI',
          fromLocation: 'GUDANG',
          toLocation: 'GUDANG',
          regrindCountAfter: 4,
        },
      })
    );
  });

  it('F-01-E: rejects PRODUCTION_LEADER mutating warehouse toolUnits, regrindOrders, and problemActions', async () => {
    const prodLeader = dbForRole(testEnv, 'PRODUCTION_LEADER');

    await assertFails(
      prodLeader.doc('toolUnits/SB-001').update({
        currentStatus: 'SCRAP',
        currentLocation: 'SCRAP',
        lastActivity: 'SCRAP / RUSAK',
        updatedAt: serverTime(),
      })
    );
    await assertFails(
      prodLeader.doc('regrindOrders/ORD-001').update({
        status: 'DI_VENDOR',
        unitIdsSent: ['SB-001'],
        qtySent: 1,
        updatedAt: '2026-12-05T05:00:00.000Z',
      })
    );
    await assertFails(
      prodLeader.doc('problemActions/PRB-001').update({
        status: 'CLOSED',
        resolution: 'Closed by production leader directly',
        updatedAt: '2026-12-05T05:00:00.000Z',
      })
    );
  });

  it('F-01-F: rejects qtySent/unitIdsSent invariant breaks on regrindOrders and immutable field edits on problemActions', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    await assertFails(
      whOp.doc('regrindOrders/ORD-001').update({
        qtySent: 99,
        qtyReceived: 50,
        unitIdsSent: [],
        unitIdsReceived: [],
        status: 'DISCREPANCY',
        updatedAt: '2026-12-05T05:00:00.000Z',
      })
    );

    await assertFails(
      whOp.doc('problemActions/PRB-001').update({
        category: 'HILANG',
        unitId: 'SB-001',
        orderId: 'ORD-999',
        description: 'Rewritten root complaint text',
        updatedAt: '2026-12-05T05:00:00.000Z',
      })
    );
  });

  it('F-01-G: rejects mismatched approvalRequests.payload targeting a different unitId or activity', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    await assertFails(
      whOp.doc('approvalRequests/APR-TROJAN').set(
        buildValidApprovalRequest('APR-TROJAN', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid, {
          unitId: 'SB-003',
          activity: 'LOLOS CEK KARAT',
          payload: {
            unitId: 'SB-001',
            activity: 'SCRAP / RUSAK',
            receiptOutcome: 'SCRAP',
          },
        })
      )
    );
  });

  it('F-01-H: restricts auditLogs reads to SPV/AUDITOR, rejects read-only roles creating logs, and blocks actorUid forgery', async () => {
    const prodMgr = dbForRole(testEnv, 'PRODUCTION_MANAGER');
    const purchasing = dbForRole(testEnv, 'PURCHASING');
    const auditor = dbForRole(testEnv, 'AUDITOR');

    await assertFails(prodMgr.collection('auditLogs').get());
    await assertFails(purchasing.collection('auditLogs').get());

    // PURCHASING cannot forge an auditLog under another user's actorUid
    await assertFails(
      purchasing.doc('auditLogs/AUD-FORGED-01').set(
        buildValidAuditLog('AUD-FORGED-01', ROLE_ACCOUNTS.ADMIN.uid, {
          action: 'FAKE_SPV_APPROVAL',
          targetCollection: 'toolUnits',
          targetId: 'SB-001',
        })
      )
    );

    // PRODUCTION_MANAGER and AUDITOR cannot create auditLogs at all
    await assertFails(
      prodMgr.doc('auditLogs/AUD-FORGED-02').set(
        buildValidAuditLog('AUD-FORGED-02', ROLE_ACCOUNTS.PRODUCTION_MANAGER.uid, {
          action: 'FAKE_READ_ROLE_AUDIT',
        })
      )
    );
    await assertFails(
      auditor.doc('auditLogs/AUD-FORGED-03').set(
        buildValidAuditLog('AUD-FORGED-03', ROLE_ACCOUNTS.AUDITOR.uid, {
          action: 'FAKE_AUDITOR_LOG',
        })
      )
    );
  });

  it('F-01-I (UREM-07): denies hardcoded bootstrap email without an active users/{uid} document', async () => {
    const bootDb = bootstrapAdminDb(testEnv);

    await assertFails(bootDb.collection('users').get());
    await assertFails(bootDb.doc('toolUnits/SB-001').get());
    await assertFails(bootDb.doc('systemSettings/global').get());
  });
});
