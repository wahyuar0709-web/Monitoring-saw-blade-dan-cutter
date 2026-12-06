import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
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
  dbForRole,
  initRulesTestEnv,
  seedBaselineFixture,
  serverTime,
  unauthDb,
  unverifiedDb,
} from './helpers';

const ACTIVE_ROLES: UserRole[] = ALL_ROLES.filter((r) => r !== 'PENDING');
const OPERATOR_ROLES: UserRole[] = [
  'ADMIN',
  'WAREHOUSE_ADMIN',
  'WAREHOUSE_SPV',
  'WAREHOUSE_OPERATOR',
  'PRODUCTION_LEADER',
];
const MASTER_EDITOR_ROLES: UserRole[] = ['ADMIN', 'WAREHOUSE_ADMIN', 'WAREHOUSE_SPV'];
const SPV_ROLES: UserRole[] = ['ADMIN', 'WAREHOUSE_SPV'];
const DOC_EDITOR_ONLY_ROLES: UserRole[] = ['PURCHASING', 'EXIM'];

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

describe('Global Auth, Default-Deny, Bootstrap & Email Verification', () => {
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

  it('grants ADMIN privileges to verified bootstrap email even without a users/{uid} document', async () => {
    const bootDb = bootstrapAdminDb(testEnv);
    await assertSucceeds(bootDb.collection('users').get());
    await assertSucceeds(bootDb.doc('toolTypes/SB-BOOT').set(buildValidToolType('SB-BOOT')));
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

      // Update existing seeded docs
      await checkWrite(
        db.doc('toolTypes/SB-350').update({ toolName: `Updated by ${role}`, updatedAt: serverTime() })
      );
      await checkWrite(
        db.doc('identifierCorrections/OLD-001').update({ reason: `Updated by ${role}` })
      );

      // Delete permissions: ADMIN only on toolTypes/machines/vendors/identifierCorrections; isMasterEditor on toolMachines
      const checkAdminDel = role === 'ADMIN' ? assertSucceeds : assertFails;
      if (canEdit) {
        await assertSucceeds(db.doc(`toolMachines/TM-${suffix}`).delete());
      } else {
        await assertFails(db.doc('toolMachines/SB-350__MC-01').delete());
      }
      if (role === 'ADMIN') {
        await checkAdminDel(db.doc(`toolTypes/TT-${suffix}`).delete());
        await checkAdminDel(db.doc(`machines/MC-${suffix}`).delete());
        await checkAdminDel(db.doc(`vendors/VND-${suffix}`).delete());
        await checkAdminDel(db.doc(`identifierCorrections/ID-${suffix}`).delete());
      } else {
        await assertFails(db.doc('toolTypes/SB-350').delete());
        await assertFails(db.doc('machines/MC-01').delete());
        await assertFails(db.doc('vendors/VND-01').delete());
        await assertFails(db.doc('identifierCorrections/OLD-001').delete());
      }
    }
  });
});

describe('Collection: toolUnits (10 Roles)', () => {
  it('tests read, create, partial operator update, master-editor update, and delete across all 10 roles', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const isActive = ACTIVE_ROLES.includes(role);
      const isMaster = MASTER_EDITOR_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('toolUnits/SB-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('toolUnits').get());

      const unitId = `U-${role.replace(/_/g, '-')}`;
      await (isMaster ? assertSucceeds : assertFails)(
        db.doc(`toolUnits/${unitId}`).set(buildValidToolUnit(unitId))
      );

      // Allowed 14-field update
      await (isOp ? assertSucceeds : assertFails)(
        db.doc('toolUnits/SB-001').update({
          notes: `Updated by ${role}`,
          updatedAt: serverTime(),
        })
      );

      // Immutable openingDate field overwrite allowed for master editors, blocked for non-master roles
      const uniqueOpeningDate = `2025-02-${String(ALL_ROLES.indexOf(role) + 1).padStart(2, '0')}`;
      if (isMaster) {
        await assertSucceeds(
          db.doc('toolUnits/SB-001').update({
            openingDate: uniqueOpeningDate,
            updatedAt: serverTime(),
          })
        );
      } else {
        await assertFails(
          db.doc('toolUnits/SB-001').update({
            openingDate: uniqueOpeningDate,
            updatedAt: serverTime(),
          })
        );
      }

      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`toolUnits/${unitId}`).delete());
      } else {
        await assertFails(db.doc('toolUnits/SB-001').delete());
      }
    }
  });
});

describe('Collection: movementLogs (10 Roles)', () => {
  it('allows read for 9 active roles, create for 5 operator roles with matching actorUid & request.time, and denies all updates/deletes', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('movementLogs/TRX-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('movementLogs').get());

      const txId = `TRX-${role.replace(/_/g, '-')}`;
      await (isOp ? assertSucceeds : assertFails)(
        db.doc(`movementLogs/${txId}`).set(buildValidMovementLog(txId, acct.uid))
      );

      // Forged actorUid or client-supplied timestamp always fails
      await assertFails(
        db
          .doc(`movementLogs/${txId}-FORGE`)
          .set(buildValidMovementLog(`${txId}-FORGE`, 'uid-someone-else'))
      );
      await assertFails(
        db.doc(`movementLogs/${txId}-TIME`).set(
          buildValidMovementLog(`${txId}-TIME`, acct.uid, {
            serverCreatedAt: '2026-12-05T00:00:00.000Z',
          })
        )
      );

      // Append-only: update & delete denied for all 10 roles including ADMIN
      await assertFails(db.doc('movementLogs/TRX-001').update({ remark: 'tampered' }));
      await assertFails(db.doc('movementLogs/TRX-001').delete());
    }
  });
});

describe('Collection: regrindRequests (10 Roles)', () => {
  it('tests read, create, BELUM_DICATAT verification update, TERCATAT SPV gate, and delete across all 10 roles', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);
      const isOp = OPERATOR_ROLES.includes(role);
      const isSpvRole = SPV_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('regrindRequests/TKT-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('regrindRequests').get());

      const tktId = `TKT-${role.replace(/_/g, '-')}`;
      await (isOp ? assertSucceeds : assertFails)(
        db.doc(`regrindRequests/${tktId}`).set(buildValidRegrindRequest(tktId, acct.uid))
      );

      // Allowed verification update on BELUM_DICATAT
      await (isOp ? assertSucceeds : assertFails)(
        db.doc('regrindRequests/TKT-001').update({
          notes: `Checked by ${role}`,
          updatedAt: '2026-12-05T02:00:00.000Z',
        })
      );

      // Disallowed immutable qty mutation on BELUM_DICATAT
      await assertFails(
        db.doc('regrindRequests/TKT-001').update({
          qty: 9,
          updatedAt: '2026-12-05T02:00:00.000Z',
        })
      );

      // TERCATAT ticket locked to SPV roles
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

describe('Collection: regrindOrders (10 Roles)', () => {
  it('tests read, create, doc-editor vs operator update, SELESAI SPV lock, and delete across all 10 roles', async () => {
    for (const role of ALL_ROLES) {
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

      // Document fields update allowed for isOperator OR isDocEditor (EXIM / PURCHASING)
      await (isOp || isDocOnly ? assertSucceeds : assertFails)(
        db.doc('regrindOrders/ORD-001').update({
          noBc: `BC-${role}`,
          bcType: 'BC 2.6.1',
          noSj: `SJ-${role}`,
          totalCost: 250000,
          updatedAt: '2026-12-05T03:00:00.000Z',
        })
      );

      // Operational qtySent/status update allowed for isOperator only; EXIM/PURCHASING denied
      await (isOp ? assertSucceeds : assertFails)(
        db.doc('regrindOrders/ORD-001').update({
          notes: `Op note ${role}`,
          qtySent: 1 + ALL_ROLES.indexOf(role),
          status: isOp ? 'DI_VENDOR' : 'PARSIAL',
          updatedAt: '2026-12-05T03:05:00.000Z',
        })
      );

      // SELESAI order update locked to SPV roles
      await (isSpvRole ? assertSucceeds : assertFails)(
        db.doc('regrindOrders/ORD-DONE').update({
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
  it('tests read, create, OPEN update, CLOSED SPV lock, and delete across all 10 roles', async () => {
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
  it('tests read, PENDING create, SPV-only review update, and ADMIN-only delete across all 10 roles', async () => {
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

      // Directly creating with status APPROVED is blocked for all roles including ADMIN
      await assertFails(
        db
          .doc(`approvalRequests/${reqId}-DIRECT`)
          .set(buildValidApprovalRequest(`${reqId}-DIRECT`, acct.uid, { status: 'APPROVED' }))
      );

      if (role === 'ADMIN') {
        await assertSucceeds(db.doc(`approvalRequests/${reqId}`).delete());
      } else {
        await assertFails(db.doc('approvalRequests/APR-001').delete());
      }
    }
  });

  it('allows only ADMIN and WAREHOUSE_SPV to approve/reject PENDING requests with matching reviewedByUid', async () => {
    for (const role of ALL_ROLES) {
      await testEnv.clearFirestore();
      await seedBaselineFixture(testEnv);

      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isSpvRole = SPV_ROLES.includes(role);

      await (isSpvRole ? assertSucceeds : assertFails)(
        db.doc('approvalRequests/APR-001').update({
          status: 'APPROVED',
          reviewedByUid: acct.uid,
          reviewedByName: acct.displayName,
          reviewNote: 'OK',
          updatedAt: '2026-12-05T04:00:00.000Z',
        })
      );
    }
  });
});

describe('Collection: auditLogs (10 Roles)', () => {
  it('documents current baseline read/create for 9 active roles, PENDING deny, and strict append-only', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const acct = ROLE_ACCOUNTS[role];
      const isActive = ACTIVE_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('auditLogs/AUD-001').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('auditLogs').get());

      const audId = `AUD-${role.replace(/_/g, '-')}`;
      await (isActive ? assertSucceeds : assertFails)(
        db.doc(`auditLogs/${audId}`).set(buildValidAuditLog(audId, acct.uid))
      );

      await assertFails(db.doc('auditLogs/AUD-001').update({ summary: 'tampered' }));
      await assertFails(db.doc('auditLogs/AUD-001').delete());
    }
  });
});

describe('Collection: systemSettings (10 Roles)', () => {
  it('allows read for 9 active roles, write for isMasterEditor (baseline), and denies delete for all 10 roles', async () => {
    for (const role of ALL_ROLES) {
      const db = dbForRole(testEnv, role);
      const isActive = ACTIVE_ROLES.includes(role);
      const isMaster = MASTER_EDITOR_ROLES.includes(role);

      await (isActive ? assertSucceeds : assertFails)(db.doc('systemSettings/global').get());
      await (isActive ? assertSucceeds : assertFails)(db.collection('systemSettings').get());

      await (isMaster ? assertSucceeds : assertFails)(
        db.doc('systemSettings/global').set(buildValidSettings({ waitingAgingLimitDays: 21 }))
      );

      await assertFails(db.doc('systemSettings/global').delete());
    }
  });
});
