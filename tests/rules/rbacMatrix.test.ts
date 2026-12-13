import { afterAll, beforeAll, beforeEach, describe, it } from 'vitest';
import {
  assertFails,
  assertSucceeds,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import type { UserRole } from '@/src/types/domain';
import {
  ALL_ROLES,
  ROLE_ACCOUNTS,
  bootstrapAdminDb,
  buildValidApprovalRequest,
  buildValidAuditLog,
  buildValidIdentifierCorrection,
  buildValidMachine,
  buildValidMovementLog,
  buildValidProblemAction,
  buildValidRegrindOrder,
  buildValidRegrindRequest,
  buildValidSettings,
  buildValidToolMachine,
  buildValidToolType,
  buildValidToolUnit,
  buildValidUser,
  buildValidVendor,
  createPairedToolUnit,
  dbForRole,
  initRulesTestEnv,
  seedBaselineFixture,
  serverTime,
  unauthDb,
  unverifiedDb,
  updatePairedToolUnit,
} from './helpers';

const ACTIVE_ROLES: UserRole[] = ALL_ROLES.filter((r) => r !== 'PENDING');
const OPERATOR_ROLES: UserRole[] = [
  'ADMIN',
  'WAREHOUSE_ADMIN',
  'WAREHOUSE_SPV',
  'WAREHOUSE_OPERATOR',
];
const TICKET_CREATOR_ROLES: UserRole[] = [
  'ADMIN',
  'WAREHOUSE_ADMIN',
  'WAREHOUSE_SPV',
  'WAREHOUSE_OPERATOR',
  'PRODUCTION_LEADER',
];
const MASTER_EDITOR_ROLES: UserRole[] = ['ADMIN', 'WAREHOUSE_ADMIN', 'WAREHOUSE_SPV'];
const SPV_ROLES: UserRole[] = ['ADMIN', 'WAREHOUSE_SPV'];
const DOC_EDITOR_ONLY_ROLES: UserRole[] = ['PURCHASING', 'EXIM'];
const AUDIT_READER_ROLES: UserRole[] = ['ADMIN', 'WAREHOUSE_SPV', 'AUDITOR'];
const AUDIT_WRITER_ROLES: UserRole[] = [
  'ADMIN',
  'WAREHOUSE_ADMIN',
  'WAREHOUSE_SPV',
  'WAREHOUSE_OPERATOR',
  'PURCHASING',
  'EXIM',
];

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

describe('Global Auth, Default-Deny, No Bootstrap & Email Verification', () => {
  it('denies unauthenticated access across probe and collections', async () => {
    const db = unauthDb(testEnv);
    await assertFails(db.doc('test/connection').get());
    await assertFails(db.doc('toolUnits/SB-001').get());
    await assertFails(db.collection('toolUnits').get());
    await assertFails(db.doc('users/uid-wh-op').get());
    await assertFails(db.doc('systemSettings/global').get());
    await assertFails(db.doc('toolTypes/SB-NEW').set(buildValidToolType('SB-NEW')));
  });

  it('denies authenticated accounts with email_verified == false', async () => {
    const db = unverifiedDb(testEnv);
    await assertFails(db.doc('test/connection').get());
    await assertFails(db.doc('toolUnits/SB-001').get());
    await assertFails(
      db.doc('users/uid-unverified').set(buildValidUser('uid-unverified'))
    );
  });

  it('denies unmatched paths globally even for ADMIN', async () => {
    const admin = dbForRole(testEnv, 'ADMIN');
    await assertFails(admin.doc('unknownCollection/doc-1').get());
    await assertFails(admin.doc('unknownCollection/doc-1').set({ hello: 'world' }));
  });

  it('denies inactive ADMIN accounts (active: false)', async () => {
    const inactiveAdmin = testEnv
      .authenticatedContext('uid-inactive-admin', {
        email: 'inactive_admin@bladetrack.test',
        email_verified: true,
      })
      .firestore();

    await assertFails(inactiveAdmin.doc('toolTypes/SB-350').get());
    await assertFails(inactiveAdmin.collection('users').get());
    await assertFails(inactiveAdmin.doc('toolTypes/SB-NEW').set(buildValidToolType('SB-NEW')));
  });

  it('denies hardcoded bootstrap email when no active ADMIN user document exists (UREM-07)', async () => {
    const bootDb = bootstrapAdminDb(testEnv);
    await assertFails(bootDb.collection('users').get());
    await assertFails(bootDb.doc('toolTypes/SB-BOOT').set(buildValidToolType('SB-BOOT')));
  });
});

describe('Collection: users (10 Roles)', () => {
  it('enforces self-get vs admin-only list/cross-user get across all 10 roles', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];

      await assertSucceeds(db.doc(`users/${acct.uid}`).get());

      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`users/${ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid}`).get());
        await assertSucceeds(db.collection('users').get());
      } else {
        const otherUid =
          role === 'WAREHOUSE_OPERATOR'
            ? ROLE_ACCOUNTS.PURCHASING.uid
            : ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid;
        await assertFails(db.doc(`users/${otherUid}`).get());
        await assertFails(db.collection('users').get());
      }
    }
  });

  it('allows self-registration only as PENDING/active:false and prevents self role escalation', async () => {
    const newDb = testEnv
      .authenticatedContext('uid-new-user', {
        email: 'new@bladetrack.test',
        email_verified: true,
      })
      .firestore();

    await assertFails(
      newDb
        .doc('users/uid-new-user')
        .set(buildValidUser('uid-new-user', { role: 'ADMIN', active: true }))
    );
    await assertSucceeds(
      newDb
        .doc('users/uid-new-user')
        .set(buildValidUser('uid-new-user', { role: 'PENDING', active: false }))
    );
  });

  it('allows non-ADMIN to update only own displayName/updatedAt, while ADMIN can manage roles and delete others', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];

      await assertSucceeds(
        db.doc(`users/${acct.uid}`).update({
          displayName: `${acct.displayName} Updated`,
          updatedAt: '2026-12-05T01:00:00.000Z',
        })
      );

      if (role !== 'ADMIN') {
        await assertFails(
          db.doc(`users/${acct.uid}`).update({
            role: 'ADMIN',
            active: true,
            updatedAt: '2026-12-05T01:00:00.000Z',
          })
        );
        await assertFails(db.doc(`users/${ROLE_ACCOUNTS.PENDING.uid}`).delete());
      }
    }

    const admin = dbForRole(testEnv, 'ADMIN');
    await assertSucceeds(
      admin.doc(`users/${ROLE_ACCOUNTS.PENDING.uid}`).update({
        role: 'AUDITOR',
        active: true,
        updatedAt: '2026-12-05T02:00:00.000Z',
      })
    );
    await assertFails(admin.doc(`users/${ROLE_ACCOUNTS.ADMIN.uid}`).delete());
    await assertSucceeds(admin.doc(`users/${ROLE_ACCOUNTS.PENDING.uid}`).delete());
  });
});

describe('Master Collections: toolTypes, machines, toolMachines, vendors, identifierCorrections (10 Roles)', () => {
  it('allows get/list for 9 active roles and denies PENDING across all 5 master collections', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const allowRead = ACTIVE_ROLES.includes(role);
      const check = allowRead ? assertSucceeds : assertFails;

      await check(db.doc('toolTypes/SB-350').get());
      await check(db.collection('toolTypes').get());
      await check(db.doc('machines/MC-01').get());
      await check(db.collection('machines').get());
      await check(db.doc('toolMachines/SB-350__MC-01').get());
      await check(db.collection('toolMachines').get());
      await check(db.doc('vendors/VND-01').get());
      await check(db.collection('vendors').get());
      await check(db.doc('identifierCorrections/OLD-001').get());
      await check(db.collection('identifierCorrections').get());
    }
  });

  it('enforces isMasterEditor on create/update and role-specific delete across all 10 roles', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const canEdit = MASTER_EDITOR_ROLES.includes(role);
      const checkWrite = canEdit ? assertSucceeds : assertFails;

      const suffix = role.replace(/_/g, '-');
      await checkWrite(
        db.doc(`toolTypes/TT-${suffix}`).set(buildValidToolType(`TT-${suffix}`))
      );
      await checkWrite(
        db.doc(`machines/MC-${suffix}`).set(buildValidMachine(`MC-${suffix}`))
      );
      await checkWrite(
        db.doc(`toolMachines/TM-${suffix}`).set(buildValidToolMachine(`TM-${suffix}`))
      );
      await checkWrite(
        db.doc(`vendors/VND-${suffix}`).set(buildValidVendor(`VND-${suffix}`))
      );
      await checkWrite(
        db
          .doc(`identifierCorrections/ID-${suffix}`)
          .set(buildValidIdentifierCorrection(`ID-${suffix}`))
      );

      await checkWrite(
        db.doc('toolTypes/SB-350').update({ toolName: `Updated by ${role}`, updatedAt: serverTime() })
      );
      await checkWrite(
        db.doc('identifierCorrections/OLD-001').update({ reason: `Updated by ${role}` })
      );

      if (canEdit) {
        await assertSucceeds(db.doc(`toolMachines/TM-${suffix}`).delete());
      } else {
        await assertFails(db.doc('toolMachines/SB-350__MC-01').delete());
      }
      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`toolTypes/TT-${suffix}`).delete());
        await assertSucceeds(db.doc(`machines/MC-${suffix}`).delete());
        await assertSucceeds(db.doc(`vendors/VND-${suffix}`).delete());
        await assertSucceeds(db.doc(`identifierCorrections/ID-${suffix}`).delete());
      } else {
        await assertFails(db.doc('toolTypes/SB-350').delete());
        await assertFails(db.doc('machines/MC-01').delete());
        await assertFails(db.doc('vendors/VND-01').delete());
        await assertFails(db.doc('identifierCorrections/OLD-001').delete());
      }
    }
  });
});

describe('Collection: toolUnits (10 Roles, Paired Movements & Metadata Guard)', () => {
  it('tests read, paired create (master editors), paired update (operators), metadata-only update, and delete across all 10 roles', async () => {
    for (const role of ALL_ROLES) {
      await testEnv.clearFirestore();
      await seedBaselineFixture(testEnv);

      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);
      const isMaster = MASTER_EDITOR_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('toolUnits/SB-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('toolUnits').get());

      const unitId = `U-${role.replace(/_/g, '-')}`;
      const createTxId = `TRX-NEW-${role.replace(/_/g, '-')}`;

      // Unpaired APP create denied for everyone (even ADMIN)
      await assertFails(db.doc(`toolUnits/${unitId}-UNPAIRED`).set(buildValidToolUnit(`${unitId}-UNPAIRED`)));

      // Paired create allowed only for MASTER_EDITOR_ROLES
      await (isMaster ? assertSucceeds : assertFails)(
        createPairedToolUnit(db, {
          unitId,
          actorUid: acct.uid,
          txId: createTxId,
        })
      );

      // Metadata-only update (no movement log) allowed only for MASTER_EDITOR_ROLES
      await (isMaster ? assertSucceeds : assertFails)(
        db.doc('toolUnits/SB-001').update({
          notes: `Metadata note by ${role}`,
          storageArea: 'RAK-B2',
          updatedAt: serverTime(),
        })
      );

      // Paired operational movement allowed ONLY for OPERATOR_ROLES (excludes PRODUCTION_LEADER)
      await (isOp ? assertSucceeds : assertFails)(
        updatePairedToolUnit(db, {
          unitId: 'SB-001',
          actorUid: acct.uid,
          txId: `TRX-MOVE-${role.replace(/_/g, '-')}`,
          unitPatch: {
            currentStatus: 'DIPAKAI',
            currentLocation: 'MESIN',
            currentMachineId: 'MC-01',
            storageArea: 'MC-01',
            lastActivity: 'DIPASANG KE MESIN',
            lastEventDate: '2026-12-05',
          },
          logOverrides: {
            activity: 'DIPASANG KE MESIN',
            fromStatus: 'SIAP PAKAI',
            toStatus: 'DIPAKAI',
            fromLocation: 'GUDANG',
            toLocation: 'MESIN',
            regrindCountAfter: 0,
          },
        })
      );

      // Immutable openingDate field cannot be altered via normal APP update
      await assertFails(
        db.doc('toolUnits/SB-001').update({
          openingDate: '2025-02-01',
          updatedAt: serverTime(),
        })
      );

      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`toolUnits/${unitId}`).delete());
      } else {
        await assertFails(db.doc('toolUnits/SB-001').delete());
      }
    }
  });

  it('allows ADMIN OPENING_BALANCE/FULL_CLEAN_MIGRATION writes while denying non-ADMIN', async () => {
    const admin = dbForRole(testEnv, 'ADMIN');
    const whSpv = dbForRole(testEnv, 'WAREHOUSE_SPV');

    await assertSucceeds(
      admin.doc('toolUnits/SB-MIG-01').set(
        buildValidToolUnit('SB-MIG-01', { source: 'FULL_CLEAN_MIGRATION' })
      )
    );
    await assertFails(
      whSpv.doc('toolUnits/SB-MIG-02').set(
        buildValidToolUnit('SB-MIG-02', { source: 'FULL_CLEAN_MIGRATION' })
      )
    );
  });
});

describe('Collection: movementLogs (10 Roles)', () => {
  it('allows read for 9 active roles, paired create for 4 operator roles, migration create for ADMIN only, and denies unpaired/update/delete', async () => {
    for (const role of ALL_ROLES) {
      await testEnv.clearFirestore();
      await seedBaselineFixture(testEnv);

      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('movementLogs/TRX-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('movementLogs').get());

      const txId = `TRX-${role.replace(/_/g, '-')}`;

      // Unpaired APP movementLog write fails for all roles including ADMIN
      await assertFails(
        db.doc(`movementLogs/${txId}-UNPAIRED`).set(buildValidMovementLog(`${txId}-UNPAIRED`, acct.uid))
      );

      // Admin migration log write succeeds only for ADMIN
      await (role === 'ADMIN' ? assertSucceeds : assertFails)(
        db.doc(`movementLogs/${txId}-MIG`).set(
          buildValidMovementLog(`${txId}-MIG`, acct.uid, { source: 'MIGRASI_ASLI' })
        )
      );

      // Forged actorUid or client-supplied timestamp always fails even when paired
      await assertFails(
        updatePairedToolUnit(db, {
          unitId: 'SB-001',
          actorUid: 'uid-someone-else',
          txId: `${txId}-FORGE`,
          unitPatch: {
            currentStatus: 'DIPAKAI',
            currentLocation: 'MESIN',
            lastActivity: 'DIPASANG KE MESIN',
          },
        })
      );
      await assertFails(
        updatePairedToolUnit(db, {
          unitId: 'SB-001',
          actorUid: acct.uid,
          txId: `${txId}-TIME`,
          unitPatch: {
            currentStatus: 'DIPAKAI',
            currentLocation: 'MESIN',
            lastActivity: 'DIPASANG KE MESIN',
          },
          logOverrides: {
            serverCreatedAt: '2026-12-05T00:00:00.000Z',
          },
        })
      );

      // Valid paired movement succeeds strictly for OPERATOR_ROLES
      await (isOp ? assertSucceeds : assertFails)(
        updatePairedToolUnit(db, {
          unitId: 'SB-001',
          actorUid: acct.uid,
          txId,
          unitPatch: {
            currentStatus: 'DIPAKAI',
            currentLocation: 'MESIN',
            lastActivity: 'DIPASANG KE MESIN',
          },
        })
      );

      // Append-only: update & delete denied for all 10 roles
      await assertFails(db.doc('movementLogs/TRX-001').update({ remark: 'tampered' }));
      await assertFails(db.doc('movementLogs/TRX-001').delete());
    }
  });
});

describe('Collection: regrindRequests (10 Roles)', () => {
  it('allows ticket creation for 5 ticket-creator roles (incl. PRODUCTION_LEADER), verification update for 4 operator roles only, TERCATAT SPV gate, and delete for ADMIN', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);
      const isTicketCreator = TICKET_CREATOR_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);
      const isSpvRole = SPV_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('regrindRequests/TKT-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('regrindRequests').get());

      const tktId = `TKT-${role.replace(/_/g, '-')}`;
      await (isTicketCreator ? assertSucceeds : assertFails)(
        db.doc(`regrindRequests/${tktId}`).set(buildValidRegrindRequest(tktId, acct.uid))
      );

      await (isOp ? assertSucceeds : assertFails)(
        db.doc('regrindRequests/TKT-001').update({
          notes: `Checked by ${role}`,
          updatedAt: '2026-12-05T02:00:00.000Z',
        })
      );

      await assertFails(
        db.doc('regrindRequests/TKT-001').update({
          qty: 9,
          updatedAt: '2026-12-05T02:00:00.000Z',
        })
      );

      await (isSpvRole ? assertSucceeds : assertFails)(
        db.doc('regrindRequests/TKT-LOCKED').update({
          notes: `SPV override by ${role}`,
          updatedAt: '2026-12-05T02:00:00.000Z',
        })
      );

      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`regrindRequests/${tktId}`).delete());
      } else {
        await assertFails(db.doc('regrindRequests/TKT-001').delete());
      }
    }
  });
});

describe('Collection: regrindOrders (10 Roles & Qty/Status Invariants)', () => {
  it('enforces create, doc-editor vs operator update, invariants, SELESAI SPV lock, and ADMIN-only delete across all 10 roles', async () => {
    for (const role of ALL_ROLES) {
      await testEnv.clearFirestore();
      await seedBaselineFixture(testEnv);

      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);
      const isDocOnly = DOC_EDITOR_ONLY_ROLES.includes(role);
      const isSpvRole = SPV_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('regrindOrders/ORD-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('regrindOrders').get());

      const orderId = `ORD-${role.replace(/_/g, '-')}`;
      await (isOp ? assertSucceeds : assertFails)(
        db.doc(`regrindOrders/${orderId}`).set(buildValidRegrindOrder(orderId, acct.uid))
      );

      // Changing vendor on DRAFT order (qtySent == 0) allowed for operator & doc-editor roles
      await (isOp || isDocOnly ? assertSucceeds : assertFails)(
        db.doc('regrindOrders/ORD-001').update({
          vendorId: 'VND-02',
          vendorName: 'PT Tajam Presisi',
          updatedAt: '2026-12-05T02:55:00.000Z',
        })
      );
      if (isOp || isDocOnly) {
        await assertSucceeds(
          db.doc('regrindOrders/ORD-001').update({
            vendorId: 'VND-01',
            vendorName: 'PT Asah Presisi',
            updatedAt: '2026-12-05T02:56:00.000Z',
          })
        );
      }

      // Changing vendor on shipped order (qtySent > 0) denied even for ADMIN
      await assertFails(
        db.doc('regrindOrders/ORD-VENDOR').update({
          vendorId: 'VND-02',
          vendorName: 'PT Tajam Presisi',
          updatedAt: '2026-12-05T02:57:00.000Z',
        })
      );

      await (isOp || isDocOnly ? assertSucceeds : assertFails)(
        db.doc('regrindOrders/ORD-001').update({
          noBc: `BC-${role}`,
          bcType: 'BC 2.6.1',
          noSj: `SJ-${role}`,
          totalCost: 250000,
          updatedAt: '2026-12-05T03:00:00.000Z',
        })
      );

      // Valid invariant update (unitIdsSent.length === qtySent) allowed only for OPERATOR_ROLES
      await (isOp ? assertSucceeds : assertFails)(
        db.doc('regrindOrders/ORD-001').update({
          noPo: `PO-${role}`,
          tglPo: '2026-12-05',
          tglAjukanBc: '2026-12-05',
          tglJadwalPickup: '2026-12-06',
          unitIdsPlanned: ['SB-001'],
          notes: `Op note ${role}`,
          unitIdsSent: ['SB-001'],
          qtySent: 1,
          status: 'DI_VENDOR',
          updatedAt: '2026-12-05T03:05:00.000Z',
        })
      );

      // Broken invariant rejected even for ADMIN
      await assertFails(
        db.doc('regrindOrders/ORD-001').update({
          unitIdsSent: ['SB-001'],
          qtySent: 5,
          updatedAt: '2026-12-05T03:06:00.000Z',
        })
      );

      await (isSpvRole ? assertSucceeds : assertFails)(
        db.doc('regrindOrders/ORD-DONE').update({
          tglVendorSelesai: '2026-12-04',
          notes: `SPV post-close ${role}`,
          updatedAt: '2026-12-05T03:10:00.000Z',
        })
      );

      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`regrindOrders/${orderId}`).delete());
      } else {
        await assertFails(db.doc('regrindOrders/ORD-001').delete());
      }
    }
  });
});

describe('Collection: problemActions (10 Roles)', () => {
  it('tests read, create, OPEN action-field update, immutable complaint guard, CLOSED SPV lock, and ADMIN delete', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);
      const isSpvRole = SPV_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('problemActions/PRB-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('problemActions').get());

      const issueId = `PRB-${role.replace(/_/g, '-')}`;
      await (isOp ? assertSucceeds : assertFails)(
        db.doc(`problemActions/${issueId}`).set(buildValidProblemAction(issueId, acct.uid))
      );

      await (isOp ? assertSucceeds : assertFails)(
        db.doc('problemActions/PRB-001').update({
          actionPlan: `Updated by ${role}`,
          updatedAt: '2026-12-05T03:00:00.000Z',
        })
      );

      // Core complaint fields immutable for all operators
      await assertFails(
        db.doc('problemActions/PRB-001').update({
          category: 'HILANG',
          description: 'Changed complaint',
          updatedAt: '2026-12-05T03:00:00.000Z',
        })
      );

      await (isSpvRole ? assertSucceeds : assertFails)(
        db.doc('problemActions/PRB-CLOSED').update({
          resolution: `Reopened/noted by ${role}`,
          updatedAt: '2026-12-05T03:00:00.000Z',
        })
      );

      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`problemActions/${issueId}`).delete());
      } else {
        await assertFails(db.doc('problemActions/PRB-001').delete());
      }
    }
  });
});

describe('Collection: approvalRequests (10 Roles)', () => {
  it('tests read, PENDING create, payload pinning, SPV-only review (incl. CONFLICT), and ADMIN delete', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('approvalRequests/APR-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('approvalRequests').get());

      const reqId = `APR-${role.replace(/_/g, '-')}`;
      await (isOp ? assertSucceeds : assertFails)(
        db.doc(`approvalRequests/${reqId}`).set(buildValidApprovalRequest(reqId, acct.uid))
      );

      await assertFails(
        db
          .doc(`approvalRequests/${reqId}-DIRECT`)
          .set(buildValidApprovalRequest(`${reqId}-DIRECT`, acct.uid, { status: 'APPROVED' }))
      );

      await assertFails(
        db.doc(`approvalRequests/${reqId}-MISMATCH`).set(
          buildValidApprovalRequest(`${reqId}-MISMATCH`, acct.uid, {
            unitId: 'SB-003',
            activity: 'LOLOS CEK KARAT',
            payload: { unitId: 'SB-001', activity: 'SCRAP / RUSAK' },
          })
        )
      );

      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`approvalRequests/${reqId}`).delete());
      } else {
        await assertFails(db.doc('approvalRequests/APR-001').delete());
      }
    }
  });

  it('allows only ADMIN and WAREHOUSE_SPV to mark PENDING requests APPROVED/REJECTED/CONFLICT', async () => {
    for (const role of ALL_ROLES) {
      await testEnv.clearFirestore();
      await seedBaselineFixture(testEnv);

      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isSpvRole = SPV_ROLES.includes(role);

      await (isSpvRole ? assertSucceeds : assertFails)(
        db.doc('approvalRequests/APR-001').update({
          status: role === 'WAREHOUSE_SPV' ? 'CONFLICT' : 'APPROVED',
          reviewedByUid: acct.uid,
          reviewedByName: acct.displayName,
          reviewNote: 'Reviewed in rules test',
          updatedAt: '2026-12-05T04:00:00.000Z',
        })
      );
    }
  });
});

describe('Collection: auditLogs (10 Roles)', () => {
  it('restricts read to ADMIN/WAREHOUSE_SPV/AUDITOR, create to operational/doc roles, and denies update/delete', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const canRead = AUDIT_READER_ROLES.includes(role);
      const canWrite = AUDIT_WRITER_ROLES.includes(role);

      await (canRead ? assertSucceeds : assertFails)(db.doc('auditLogs/AUD-001').get());
      await (canRead ? assertSucceeds : assertFails)(db.collection('auditLogs').get());

      const audId = `AUD-${role.replace(/_/g, '-')}`;
      await (canWrite ? assertSucceeds : assertFails)(
        db.doc(`auditLogs/${audId}`).set(buildValidAuditLog(audId, acct.uid))
      );

      await assertFails(db.doc('auditLogs/AUD-001').update({ summary: 'tampered' }));
      await assertFails(db.doc('auditLogs/AUD-001').delete());
    }
  });
});

describe('Collection: systemSettings (10 Roles)', () => {
  it('allows read for 9 active roles, write strictly for ADMIN & WAREHOUSE_SPV, and denies delete for all 10 roles', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const isActive = ACTIVE_ROLES.includes(role);
      const isSpvRole = SPV_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('systemSettings/global').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('systemSettings').get());

      await (isSpvRole ? assertSucceeds : assertFails)(
        db.doc('systemSettings/global').set(buildValidSettings({ waitingAgingLimitDays: 21 }))
      );

      await assertFails(db.doc('systemSettings/global').delete());
    }
  });
});
