import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  ROLE_ACCOUNTS,
  buildValidApprovalRequest,
  buildValidAuditLog,
  buildValidMovementLog,
  dbForRole,
  initRulesTestEnv,
  seedBaselineFixture,
  serverTime,
} from './helpers';

/**
 * Adversarial suite reproducing Phase 3.5 security findings (F-01-A through F-01-H)
 * against the UNMODIFIED baseline `firestore.rules`.
 *
 * IMPORTANT FOR UREM-05:
 * Every test in this suite currently asserts `assertSucceeds` (proving the exploit works
 * against baseline rules). When `UREM-05` hardens `firestore.rules`, every exploit here
 * MUST flip to `assertFails`.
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

describe('Baseline Security Vulnerability Reproduction', () => {
  it('F-01-A [KNOWN VULNERABILITY — MUST BE REJECTED AFTER UREM-05]: WAREHOUSE_OPERATOR resurrects SCRAP unit to SIAP PAKAI without any movementLogs entry', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    await assertSucceeds(
      whOp.doc('toolUnits/SB-002').update({
        currentStatus: 'SIAP PAKAI',
        currentLocation: 'GUDANG',
        lastActivity: 'RESURRECTED_DIRECTLY',
        updatedAt: serverTime(),
      })
    );

    const after = await whOp.doc('toolUnits/SB-002').get();
    expect(after.data()?.currentStatus).toBe('SIAP PAKAI');
  });

  it('F-01-B [KNOWN VULNERABILITY — MUST BE REJECTED AFTER UREM-05]: WAREHOUSE_OPERATOR resets regrindCount from 4 back to 0 and lifeNo from 5 to 1 directly', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    await assertSucceeds(
      whOp.doc('toolUnits/SB-003').update({
        regrindCount: 0,
        lifeNo: 1,
        updatedAt: serverTime(),
      })
    );

    const after = await whOp.doc('toolUnits/SB-003').get();
    expect(after.data()?.regrindCount).toBe(0);
    expect(after.data()?.lifeNo).toBe(1);
  });

  it('F-01-C [KNOWN VULNERABILITY — MUST BE REJECTED AFTER UREM-05]: WAREHOUSE_ADMIN (non-SPV) disables requireSpvApproval and enableOfflineQueue on systemSettings/global', async () => {
    const whAdmin = dbForRole(testEnv, 'WAREHOUSE_ADMIN');

    await assertSucceeds(
      whAdmin.doc('systemSettings/global').update({
        requireSpvApproval: false,
        enableOfflineQueue: false,
        updatedAt: serverTime(),
      })
    );

    const after = await whAdmin.doc('systemSettings/global').get();
    expect(after.data()?.requireSpvApproval).toBe(false);
    expect(after.data()?.enableOfflineQueue).toBe(false);
  });

  it('F-01-D [KNOWN VULNERABILITY — MUST BE REJECTED AFTER UREM-05]: WAREHOUSE_OPERATOR bypasses requireSpvApproval=true via direct SDK writes on PERLU CEK -> SIAP PAKAI and SCRAP', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    // systemSettings/global.requireSpvApproval is seeded as true
    const settingsSnap = await whOp.doc('systemSettings/global').get();
    expect(settingsSnap.data()?.requireSpvApproval).toBe(true);

    // Direct bypass of LOLOS CEK KARAT without SPV or approvalRequests
    await assertSucceeds(
      whOp.doc('toolUnits/SB-003').update({
        currentStatus: 'SIAP PAKAI',
        currentLocation: 'GUDANG',
        lastActivity: 'LOLOS CEK KARAT',
        updatedAt: serverTime(),
      })
    );
    await assertSucceeds(
      whOp.doc('movementLogs/TRX-BYPASS-01').set(
        buildValidMovementLog('TRX-BYPASS-01', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid, {
          unitId: 'SB-003',
          activity: 'LOLOS CEK KARAT',
          fromStatus: 'PERLU CEK',
          toStatus: 'SIAP PAKAI',
          fromLocation: 'GUDANG',
          toLocation: 'GUDANG',
        })
      )
    );
  });

  it('F-01-E [KNOWN VULNERABILITY — MUST BE REJECTED AFTER UREM-05]: PRODUCTION_LEADER directly mutates warehouse toolUnits, regrindOrders, and problemActions', async () => {
    const prodLeader = dbForRole(testEnv, 'PRODUCTION_LEADER');

    await assertSucceeds(
      prodLeader.doc('toolUnits/SB-001').update({
        currentStatus: 'SCRAP',
        currentLocation: 'SCRAP',
        lastActivity: 'SCRAP / RUSAK',
        updatedAt: serverTime(),
      })
    );
    await assertSucceeds(
      prodLeader.doc('regrindOrders/ORD-001').update({
        status: 'DI_VENDOR',
        qtySent: 5,
        updatedAt: '2026-12-05T05:00:00.000Z',
      })
    );
    await assertSucceeds(
      prodLeader.doc('problemActions/PRB-001').update({
        status: 'CLOSED',
        resolution: 'Closed by production leader directly',
        updatedAt: '2026-12-05T05:00:00.000Z',
      })
    );
  });

  it('F-01-F [KNOWN VULNERABILITY — MUST BE REJECTED AFTER UREM-05]: WAREHOUSE_OPERATOR breaks qtySent/unitIdsSent invariants on regrindOrders and rewrites immutable category/unitId/description on problemActions', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    // Invariant violation: qtySent=99 while unitIdsSent=[] and jump directly to DISCREPANCY
    await assertSucceeds(
      whOp.doc('regrindOrders/ORD-001').update({
        qtySent: 99,
        qtyReceived: 50,
        unitIdsSent: [],
        unitIdsReceived: [],
        status: 'DISCREPANCY',
        createdAt: '1999-01-01T00:00:00.000Z',
      })
    );

    // Core ticket metadata rewrite on OPEN problemActions
    await assertSucceeds(
      whOp.doc('problemActions/PRB-001').update({
        category: 'HILANG',
        unitId: 'SB-001',
        orderId: 'ORD-999',
        description: 'Rewritten root complaint text',
        createdAt: '1999-01-01T00:00:00.000Z',
      })
    );
  });

  it('F-01-G [KNOWN VULNERABILITY — MUST BE REJECTED AFTER UREM-05]: WAREHOUSE_OPERATOR submits mismatched approvalRequests.payload targeting a different unitId & activity than top-level metadata', async () => {
    const whOp = dbForRole(testEnv, 'WAREHOUSE_OPERATOR');

    await assertSucceeds(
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

    const saved = await whOp.doc('approvalRequests/APR-TROJAN').get();
    expect(saved.data()?.unitId).toBe('SB-003');
    expect(saved.data()?.payload?.unitId).toBe('SB-001');
  });

  it('F-01-H [KNOWN VULNERABILITY — MUST BE REJECTED AFTER UREM-05]: Read-only AUDITOR / PRODUCTION_MANAGER can list all auditLogs and forge arbitrary auditLogs entries', async () => {
    const prodMgr = dbForRole(testEnv, 'PRODUCTION_MANAGER');
    const purchasing = dbForRole(testEnv, 'PURCHASING');

    // Non-audit/non-SPV member lists security audit trail
    const listSnap = await assertSucceeds(prodMgr.collection('auditLogs').get());
    expect(listSnap.size).toBeGreaterThanOrEqual(1);

    // Read-only PURCHASING / PRODUCTION_MANAGER forges audit log entry
    await assertSucceeds(
      purchasing.doc('auditLogs/AUD-FORGED-01').set(
        buildValidAuditLog('AUD-FORGED-01', ROLE_ACCOUNTS.PURCHASING.uid, {
          action: 'FAKE_SPV_APPROVAL',
          targetCollection: 'toolUnits',
          targetId: 'SB-001',
        })
      )
    );
  });
});
