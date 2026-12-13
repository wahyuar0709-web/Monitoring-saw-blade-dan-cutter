/// <reference types="node" />
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import {
  initializeTestEnvironment,
  type RulesTestContext,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import firebase from 'firebase/compat/app';
import 'firebase/compat/firestore';
import type { UserRole } from '@/src/types/domain';

export const EMULATOR_PROJECT_ID = 'demo-bladetrack';
export const DEFAULT_EMULATOR_HOST = '127.0.0.1';
export const DEFAULT_EMULATOR_PORT = 8085;

export const ALL_ROLES: UserRole[] = [
  'ADMIN',
  'WAREHOUSE_ADMIN',
  'WAREHOUSE_SPV',
  'WAREHOUSE_OPERATOR',
  'PRODUCTION_LEADER',
  'PRODUCTION_MANAGER',
  'PURCHASING',
  'EXIM',
  'AUDITOR',
  'PENDING',
];

export interface RoleAccount {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  active: boolean;
  plant: string;
}

export const ROLE_ACCOUNTS: Record<UserRole, RoleAccount> = {
  ADMIN: {
    uid: 'uid-admin',
    email: 'admin@bladetrack.test',
    displayName: 'Admin User',
    role: 'ADMIN',
    active: true,
    plant: 'PLANT-1',
  },
  WAREHOUSE_ADMIN: {
    uid: 'uid-wh-admin',
    email: 'wh_admin@bladetrack.test',
    displayName: 'Warehouse Admin',
    role: 'WAREHOUSE_ADMIN',
    active: true,
    plant: 'PLANT-1',
  },
  WAREHOUSE_SPV: {
    uid: 'uid-wh-spv',
    email: 'wh_spv@bladetrack.test',
    displayName: 'Warehouse SPV',
    role: 'WAREHOUSE_SPV',
    active: true,
    plant: 'PLANT-1',
  },
  WAREHOUSE_OPERATOR: {
    uid: 'uid-wh-op',
    email: 'wh_op@bladetrack.test',
    displayName: 'Warehouse Operator',
    role: 'WAREHOUSE_OPERATOR',
    active: true,
    plant: 'PLANT-1',
  },
  PRODUCTION_LEADER: {
    uid: 'uid-prod-leader',
    email: 'prod_leader@bladetrack.test',
    displayName: 'Production Leader',
    role: 'PRODUCTION_LEADER',
    active: true,
    plant: 'PLANT-1',
  },
  PRODUCTION_MANAGER: {
    uid: 'uid-prod-mgr',
    email: 'prod_mgr@bladetrack.test',
    displayName: 'Production Manager',
    role: 'PRODUCTION_MANAGER',
    active: true,
    plant: 'PLANT-1',
  },
  PURCHASING: {
    uid: 'uid-purchasing',
    email: 'purchasing@bladetrack.test',
    displayName: 'Purchasing Staff',
    role: 'PURCHASING',
    active: true,
    plant: 'PLANT-1',
  },
  EXIM: {
    uid: 'uid-exim',
    email: 'exim@bladetrack.test',
    displayName: 'Exim Staff',
    role: 'EXIM',
    active: true,
    plant: 'PLANT-1',
  },
  AUDITOR: {
    uid: 'uid-auditor',
    email: 'auditor@bladetrack.test',
    displayName: 'Internal Auditor',
    role: 'AUDITOR',
    active: true,
    plant: 'PLANT-1',
  },
  PENDING: {
    uid: 'uid-pending',
    email: 'pending@bladetrack.test',
    displayName: 'Pending User',
    role: 'PENDING',
    active: false,
    plant: 'PLANT-1',
  },
};

export function serverTime(): firebase.firestore.FieldValue {
  return firebase.firestore.FieldValue.serverTimestamp();
}

function parseEmulatorHostPort(): { host: string; port: number } {
  const envHost = process.env.FIRESTORE_EMULATOR_HOST?.trim();
  if (!envHost) {
    throw new Error(
      '[UREM-01] FIRESTORE_EMULATOR_HOST is not set. Refusing to run rules tests without a local Firestore Emulator. Run: bun run test:rules'
    );
  }
  const [host, rawPort] = envHost.split(':');
  const port = Number(rawPort);
  if (!host || !['127.0.0.1', 'localhost'].includes(host) || !Number.isInteger(port) || port <= 0) {
    throw new Error(
      `[UREM-01] Unsafe FIRESTORE_EMULATOR_HOST="${envHost}". Rules tests may only connect to localhost/127.0.0.1.`
    );
  }
  return { host, port };
}

async function assertPortReachable(host: string, port: number): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(
        new Error(
          `[UREM-01] Firestore Emulator is unreachable at ${host}:${port} (timeout). Start it via: bun run test:rules`
        )
      );
    }, 2000);
    socket.once('connect', () => {
      clearTimeout(timer);
      socket.end();
      resolve();
    });
    socket.once('error', (err) => {
      clearTimeout(timer);
      reject(
        new Error(
          `[UREM-01] Firestore Emulator is unreachable at ${host}:${port} (${err.message}). Start it via: bun run test:rules`
        )
      );
    });
  });
}

export async function initRulesTestEnv(): Promise<RulesTestEnvironment> {
  const { host, port } = parseEmulatorHostPort();
  await assertPortReachable(host, port);

  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf8');

  return initializeTestEnvironment({
    projectId: EMULATOR_PROJECT_ID,
    firestore: {
      rules,
      host,
      port,
    },
  });
}

export function ctxForRole(env: RulesTestEnvironment, role: UserRole): RulesTestContext {
  const acct = ROLE_ACCOUNTS[role];
  return env.authenticatedContext(acct.uid, {
    email: acct.email,
    email_verified: true,
  });
}

export function dbForRole(env: RulesTestEnvironment, role: UserRole): firebase.firestore.Firestore {
  return ctxForRole(env, role).firestore();
}

export function unauthDb(env: RulesTestEnvironment): firebase.firestore.Firestore {
  return env.unauthenticatedContext().firestore();
}

export function unverifiedDb(env: RulesTestEnvironment): firebase.firestore.Firestore {
  return env
    .authenticatedContext('uid-unverified', {
      email: 'unverified@bladetrack.test',
      email_verified: false,
    })
    .firestore();
}

export function bootstrapAdminDb(env: RulesTestEnvironment): firebase.firestore.Firestore {
  return env
    .authenticatedContext('uid-bootstrap', {
      email: 'elsafitriani757@gmail.com',
      email_verified: true,
    })
    .firestore();
}

export function buildValidUser(uid: string, overrides: Record<string, unknown> = {}) {
  return {
    uid,
    email: `${uid}@bladetrack.test`,
    displayName: `User ${uid}`,
    role: 'PENDING',
    plant: 'PLANT-1',
    active: false,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

export function buildValidToolType(toolCode: string, overrides: Record<string, unknown> = {}) {
  return {
    toolCode,
    toolName: 'Saw Blade Circular 350mm',
    brand: 'Leitz',
    toolType: 'Saw Blade',
    material: 'TCT',
    specification: 'D350 x B3.2 x d30 Z84',
    uom: 'PCS',
    weightKg: 1.5,
    defaultVendorId: 'VND-01',
    defaultRack: 'RAK-A1',
    maxRegrind: 8,
    unitPrice: 2500000,
    regrindCost: 150000,
    active: true,
    updatedAt: serverTime(),
    ...overrides,
  };
}

export function buildValidToolUnit(unitId: string, overrides: Record<string, unknown> = {}) {
  return {
    unitId,
    toolCode: 'SB-350',
    identNr: `ID-${unitId}`,
    toolId: `TL-${unitId}`,
    purchaseDate: '2026-01-10',
    openingStatus: 'SIAP PAKAI',
    openingRegrind: 0,
    openingMachine: '',
    openingDate: '2026-01-10',
    currentStatus: 'SIAP PAKAI',
    currentLocation: 'GUDANG',
    currentMachineId: '',
    currentVendorId: 'VND-01',
    currentOrderId: '',
    currentCycleId: '',
    regrindCount: 0,
    lifeNo: 1,
    specMismatch: false,
    storageArea: 'RAK-A1',
    lastActivity: 'PEMBELIAN BARU',
    lastEventDate: '2026-12-01',
    lastTransactionId: 'TRX-SEED',
    source: 'APP',
    notes: 'Seed unit',
    updatedAt: serverTime(),
    ...overrides,
  };
}

export async function createPairedToolUnit(
  db: firebase.firestore.Firestore,
  params: {
    unitId: string;
    actorUid: string;
    txId: string;
    unitOverrides?: Record<string, unknown>;
    logOverrides?: Record<string, unknown>;
  }
): Promise<void> {
  const batch = db.batch();
  batch.set(
    db.doc(`toolUnits/${params.unitId}`),
    buildValidToolUnit(params.unitId, {
      regrindCount: 0,
      lifeNo: 1,
      lastActivity: 'PEMBELIAN BARU',
      lastTransactionId: params.txId,
      ...params.unitOverrides,
    })
  );
  batch.set(
    db.doc(`movementLogs/${params.txId}`),
    buildValidMovementLog(params.txId, params.actorUid, {
      unitId: params.unitId,
      activity: 'PEMBELIAN BARU',
      fromStatus: '(BELUM ADA)',
      toStatus: 'SIAP PAKAI',
      fromLocation: '-',
      toLocation: 'GUDANG',
      machineId: '',
      machineName: '',
      regrindCountAfter: 0,
      ...params.logOverrides,
    })
  );
  await batch.commit();
}

export async function updatePairedToolUnit(
  db: firebase.firestore.Firestore,
  params: {
    unitId: string;
    actorUid: string;
    txId: string;
    unitPatch: Record<string, unknown>;
    logOverrides?: Record<string, unknown>;
  }
): Promise<void> {
  const batch = db.batch();
  batch.update(db.doc(`toolUnits/${params.unitId}`), {
    ...params.unitPatch,
    lastTransactionId: params.txId,
    updatedAt: serverTime(),
  });
  batch.set(
    db.doc(`movementLogs/${params.txId}`),
    buildValidMovementLog(params.txId, params.actorUid, {
      unitId: params.unitId,
      ...params.logOverrides,
    })
  );
  await batch.commit();
}

export function buildValidMachine(machineId: string, overrides: Record<string, unknown> = {}) {
  return {
    machineId,
    machineName: 'Panel Saw Altendorf',
    areaLine: 'Line A',
    active: true,
    updatedAt: serverTime(),
    ...overrides,
  };
}

export function buildValidToolMachine(id: string, overrides: Record<string, unknown> = {}) {
  return {
    id,
    toolCode: 'SB-350',
    machineId: 'MC-01',
    notes: 'Compatible',
    ...overrides,
  };
}

export function buildValidVendor(vendorId: string, overrides: Record<string, unknown> = {}) {
  return {
    vendorId,
    vendorName: 'PT Asah Presisi',
    active: true,
    slaProcessDays: 14,
    contact: '021-5550100',
    notes: 'Primary vendor',
    updatedAt: serverTime(),
    ...overrides,
  };
}

export function buildValidMovementLog(
  transactionId: string,
  actorUid: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    transactionId,
    eventDate: '2026-12-05',
    dateSource: 'ACTUAL',
    unitId: 'SB-001',
    toolCode: 'SB-350',
    specificationSnapshot: 'D350 x B3.2 x d30 Z84',
    activity: 'DIPASANG KE MESIN',
    qty: 1,
    fromStatus: 'SIAP PAKAI',
    toStatus: 'DIPAKAI',
    fromLocation: 'GUDANG',
    toLocation: 'MESIN',
    machineId: 'MC-01',
    machineName: 'Panel Saw Altendorf',
    vendorId: '',
    orderId: '',
    cycleId: '',
    ticketId: '',
    regrindCountAfter: 0,
    counter: '1',
    pic: 'Operator Test',
    actorUid,
    source: 'APP',
    remark: 'Test movement log',
    serverCreatedAt: serverTime(),
    ...overrides,
  };
}

export function buildValidRegrindRequest(
  ticketId: string,
  actorUid: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    ticketId,
    date: '2026-12-05',
    operatorName: 'Line Operator',
    actorUid,
    machineId: 'MC-01',
    toolCode: 'SB-350',
    qty: 1,
    condition: 'TUMPUL',
    actualUsage: '8 jam',
    notes: 'Perlu asah',
    photoUrl: 'https://example.com/photo.jpg',
    verificationStatus: 'MENUNGGU',
    selectedUnitId: '',
    processStatus: 'BELUM_DICATAT',
    transactionId: '',
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

export function buildValidRegrindOrder(
  orderId: string,
  createdByUid: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    orderId,
    vendorId: 'VND-01',
    vendorName: 'PT Asah Presisi',
    tglPr: '2026-12-05',
    tglBc: '',
    noBc: '',
    bcType: '',
    noSj: 'SJ-001',
    totalCost: 150000,
    notes: 'Order asah reguler',
    tglKirim: '',
    tglTerima: '',
    unitIdsSent: [],
    unitIdsReceived: [],
    qtySent: 0,
    qtyReceived: 0,
    status: 'DRAFT',
    createdByUid,
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

export function buildValidProblemAction(
  issueId: string,
  createdByUid: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    issueId,
    unitId: 'SB-003',
    orderId: 'ORD-001',
    category: 'KARAT',
    description: 'Indikasi karat pada gigi gergaji',
    rootCause: '',
    pic: 'Warehouse Operator',
    dueDate: '2026-12-10',
    actionPlan: 'Inspeksi ulang oleh QC',
    status: 'OPEN',
    resolution: '',
    createdByUid,
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

export function buildValidApprovalRequest(
  requestId: string,
  requestedByUid: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    requestId,
    targetType: 'TOOL_UNIT',
    unitId: 'SB-003',
    activity: 'LOLOS CEK KARAT',
    reason: 'Hasil cek visual bersih',
    payload: {
      unitId: 'SB-003',
      activity: 'LOLOS CEK KARAT',
    },
    requestedByUid,
    requestedByName: 'Warehouse Operator',
    status: 'PENDING',
    createdAt: '2026-12-05T00:00:00.000Z',
    updatedAt: '2026-12-05T00:00:00.000Z',
    ...overrides,
  };
}

export function buildValidAuditLog(
  auditId: string,
  actorUid: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    auditId,
    actorUid,
    actorName: 'Test Actor',
    action: 'TEST_ACTION',
    targetCollection: 'toolUnits',
    targetId: 'SB-001',
    outcome: 'SUCCESS',
    summary: 'Audit test entry',
    serverCreatedAt: serverTime(),
    ...overrides,
  };
}

export function buildValidSettings(overrides: Record<string, unknown> = {}) {
  return {
    usageWindowDays: 90,
    zServiceLevel: 1.65,
    defaultLeadTimeDays: 30,
    internalLeadTimeDays: 3,
    minSafetyStock: 1,
    vendorAgingLimitDays: 60,
    waitingAgingLimitDays: 14,
    cutoverDate: '2026-12-05',
    requireSpvApproval: true,
    enableOfflineQueue: false,
    masterImported: true,
    masterImportMode: 'CLEAN',
    masterImportedAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
    ...overrides,
  };
}

export function buildValidIdentifierCorrection(
  oldId: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    oldId,
    canonicalId: 'SB-001',
    reason: 'Normalisasi penomoran lama',
    correctedDate: '2026-12-01',
    approvedBy: 'Admin User',
    ...overrides,
  };
}

export async function seedBaselineFixture(env: RulesTestEnvironment): Promise<void> {
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const batch = db.batch();

    for (const role of ALL_ROLES) {
      const acct = ROLE_ACCOUNTS[role];
      batch.set(db.doc(`users/${acct.uid}`), {
        uid: acct.uid,
        email: acct.email,
        displayName: acct.displayName,
        role: acct.role,
        plant: acct.plant,
        active: acct.active,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      });
    }

    batch.set(db.doc('users/uid-inactive-admin'), {
      uid: 'uid-inactive-admin',
      email: 'inactive_admin@bladetrack.test',
      displayName: 'Inactive Admin',
      role: 'ADMIN',
      plant: 'PLANT-1',
      active: false,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
    });

    batch.set(db.doc('test/connection'), { ok: true });
    batch.set(db.doc('toolTypes/SB-350'), buildValidToolType('SB-350', { updatedAt: '2026-12-01' }));

    batch.set(
      db.doc('toolUnits/SB-001'),
      buildValidToolUnit('SB-001', { updatedAt: '2026-12-01' })
    );
    batch.set(
      db.doc('toolUnits/SB-002'),
      buildValidToolUnit('SB-002', {
        currentStatus: 'SCRAP',
        currentLocation: 'SCRAP',
        regrindCount: 8,
        lifeNo: 9,
        lastActivity: 'SCRAP / RUSAK',
        updatedAt: '2026-12-01',
      })
    );
    batch.set(
      db.doc('toolUnits/SB-003'),
      buildValidToolUnit('SB-003', {
        currentStatus: 'PERLU CEK',
        currentLocation: 'GUDANG',
        regrindCount: 4,
        lifeNo: 5,
        lastActivity: 'KARAT',
        updatedAt: '2026-12-01',
      })
    );
    batch.set(
      db.doc('toolUnits/SB-004'),
      buildValidToolUnit('SB-004', {
        currentStatus: 'DIASAH',
        currentLocation: 'VENDOR',
        currentVendorId: 'VND-01',
        currentOrderId: 'ORD-VENDOR',
        currentCycleId: 'SB-004-C01',
        regrindCount: 2,
        lifeNo: 3,
        lastActivity: 'KIRIM KE VENDOR ASAH',
        updatedAt: '2026-12-01',
      })
    );

    batch.set(db.doc('machines/MC-01'), buildValidMachine('MC-01', { updatedAt: '2026-12-01' }));
    batch.set(db.doc('toolMachines/SB-350__MC-01'), buildValidToolMachine('SB-350__MC-01'));
    batch.set(db.doc('vendors/VND-01'), buildValidVendor('VND-01', { updatedAt: '2026-12-01' }));
    batch.set(
      db.doc('vendors/VND-02'),
      buildValidVendor('VND-02', { vendorName: 'PT Tajam Presisi', updatedAt: '2026-12-01' })
    );

    batch.set(
      db.doc('movementLogs/TRX-001'),
      buildValidMovementLog('TRX-001', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid, {
        serverCreatedAt: new Date('2026-12-01T08:00:00Z'),
      })
    );

    batch.set(
      db.doc('regrindRequests/TKT-001'),
      buildValidRegrindRequest('TKT-001', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid)
    );
    batch.set(
      db.doc('regrindRequests/TKT-LOCKED'),
      buildValidRegrindRequest('TKT-LOCKED', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid, {
        verificationStatus: 'DIVERIFIKASI',
        processStatus: 'TERCATAT',
        selectedUnitId: 'SB-001',
        transactionId: 'TRX-001',
      })
    );

    batch.set(
      db.doc('regrindOrders/ORD-001'),
      buildValidRegrindOrder('ORD-001', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid)
    );
    batch.set(
      db.doc('regrindOrders/ORD-VENDOR'),
      buildValidRegrindOrder('ORD-VENDOR', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid, {
        status: 'DI_VENDOR',
        tglKirim: '2026-12-02',
        unitIdsSent: ['SB-004'],
        qtySent: 1,
      })
    );
    batch.set(
      db.doc('regrindOrders/ORD-DONE'),
      buildValidRegrindOrder('ORD-DONE', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid, {
        status: 'SELESAI',
        tglKirim: '2026-12-01',
        tglTerima: '2026-12-04',
        unitIdsSent: ['SB-001'],
        unitIdsReceived: ['SB-001'],
        qtySent: 1,
        qtyReceived: 1,
      })
    );

    batch.set(
      db.doc('problemActions/PRB-001'),
      buildValidProblemAction('PRB-001', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid)
    );
    batch.set(
      db.doc('problemActions/PRB-CLOSED'),
      buildValidProblemAction('PRB-CLOSED', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid, {
        status: 'CLOSED',
        resolution: 'Selesai dicek',
      })
    );

    batch.set(
      db.doc('approvalRequests/APR-001'),
      buildValidApprovalRequest('APR-001', ROLE_ACCOUNTS.WAREHOUSE_OPERATOR.uid)
    );

    batch.set(
      db.doc('auditLogs/AUD-001'),
      buildValidAuditLog('AUD-001', ROLE_ACCOUNTS.ADMIN.uid, {
        serverCreatedAt: new Date('2026-12-01T08:00:00Z'),
      })
    );

    batch.set(db.doc('systemSettings/global'), buildValidSettings());
    batch.set(
      db.doc('identifierCorrections/OLD-001'),
      buildValidIdentifierCorrection('OLD-001')
    );

    await batch.commit();
  });
}
