export type UserRole =
  | 'ADMIN'
  | 'WAREHOUSE_ADMIN'
  | 'WAREHOUSE_SPV'
  | 'WAREHOUSE_OPERATOR'
  | 'PRODUCTION_LEADER'
  | 'PRODUCTION_MANAGER'
  | 'PURCHASING'
  | 'EXIM'
  | 'AUDITOR'
  | 'PENDING';

export type ToolCategory = 'Saw Blade' | 'Cutter';

export type ToolStatus =
  | '(BELUM ADA)'
  | 'SIAP PAKAI'
  | 'DIPAKAI'
  | 'MENUNGGU ASAH'
  | 'DIASAH'
  | 'PERLU CEK'
  | 'SCRAP';

export type ToolLocation = '-' | 'GUDANG' | 'MESIN' | 'VENDOR' | 'SCRAP';

export type OfficialActivity =
  | 'PEMBELIAN BARU'
  | 'DIPASANG KE MESIN'
  | 'KEMBALI KE GUDANG (SIAP)'
  | 'KEMBALI KE GUDANG (TUMPUL)'
  | 'KIRIM KE VENDOR ASAH'
  | 'SELESAI DIASAH'
  | 'SCRAP / RUSAK'
  | 'KARAT'
  | 'LOLOS CEK KARAT'
  | 'DIALIHKAN KE ASAH';

export type OrderStatus = 'DRAFT' | 'DI_VENDOR' | 'PARSIAL' | 'DISCREPANCY' | 'SELESAI';
export type IssueCategory = 'KARAT' | 'MISMATCH_SPEC' | 'HILANG' | 'DISCREPANCY' | 'AGING' | 'LAINNYA';
export type IssueStatus = 'OPEN' | 'IN_PROGRESS' | 'CLOSED';
export type ApprovalStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CONFLICT';
export type QueueItemStatus = 'PENDING_SYNC' | 'SYNCING' | 'ACCEPTED' | 'REJECTED' | 'NEEDS_REVIEW';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  plant?: string;
  active: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ToolType {
  toolCode: string;
  toolName: string;
  brand: string;
  toolType: ToolCategory;
  material: string;
  specification: string;
  uom: string;
  weightKg: number;
  defaultVendorId: string;
  defaultRack: string;
  maxRegrind: number;
  unitPrice: number;
  regrindCost: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface ToolUnit {
  unitId: string;
  toolCode: string;
  identNr: string;
  toolId: string;
  purchaseDate: string;
  openingStatus: string;
  openingRegrind: number;
  openingMachine: string;
  openingDate: string;
  currentStatus: ToolStatus;
  currentLocation: ToolLocation;
  currentMachineId: string;
  currentVendorId: string;
  currentOrderId: string;
  currentCycleId: string;
  regrindCount: number;
  lifeNo: number;
  specMismatch?: boolean;
  storageArea?: string;
  lastActivity: string;
  lastEventDate: string;
  lastTransactionId?: string;
  source: string;
  notes: string;
  updatedAt?: unknown;
}

export interface Machine {
  machineId: string;
  machineName: string;
  areaLine: string;
  active: boolean;
  updatedAt?: unknown;
}

export interface ToolMachine {
  id: string;
  toolCode: string;
  machineId: string;
  notes: string;
}

export interface Vendor {
  vendorId: string;
  vendorName: string;
  active: boolean;
  slaProcessDays: number;
  contact: string;
  notes: string;
  updatedAt?: unknown;
}

export interface MovementLog {
  transactionId: string;
  eventDate: string;
  dateSource: 'ACTUAL' | 'ESTIMATED' | 'UNKNOWN';
  unitId: string;
  toolCode: string;
  specificationSnapshot: string;
  activity: OfficialActivity;
  qty: number;
  fromStatus: string;
  toStatus: string;
  fromLocation: string;
  toLocation: string;
  machineId: string;
  machineName: string;
  vendorId: string;
  orderId: string;
  cycleId: string;
  ticketId: string;
  regrindCountAfter: number;
  counter: string;
  pic: string;
  actorUid: string;
  source: string;
  remark: string;
  serverCreatedAt?: unknown;
}

export interface RegrindRequest {
  ticketId: string;
  date: string;
  operatorName: string;
  actorUid: string;
  machineId: string;
  toolCode: string;
  qty: number;
  condition: string;
  actualUsage: string;
  notes: string;
  photoUrl: string;
  verificationStatus: 'MENUNGGU' | 'DIVERIFIKASI' | 'DITOLAK';
  selectedUnitId: string;
  processStatus: 'BELUM_DICATAT' | 'TERCATAT' | 'DIBATALKAN';
  transactionId: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RegrindOrder {
  orderId: string;
  vendorId: string;
  vendorName: string;
  tglPr: string;
  noPo?: string;
  tglPo?: string;
  tglAjukanBc?: string;
  tglBc: string;
  noBc: string;
  bcType: string;
  tglJadwalPickup?: string;
  noSj: string;
  tglVendorSelesai?: string;
  totalCost: number;
  notes: string;
  tglKirim: string;
  tglTerima: string;
  unitIdsPlanned?: string[];
  unitIdsSent: string[];
  unitIdsReceived: string[];
  qtySent: number;
  qtyReceived: number;
  status: OrderStatus;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ProblemAction {
  issueId: string;
  unitId: string;
  orderId: string;
  category: IssueCategory;
  description: string;
  rootCause: string;
  pic: string;
  dueDate: string;
  actionPlan: string;
  status: IssueStatus;
  resolution: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ApprovalRequest {
  requestId: string;
  targetType: string;
  unitId: string;
  activity: OfficialActivity;
  reason: string;
  payload: Record<string, unknown>;
  requestedByUid: string;
  requestedByName: string;
  status: ApprovalStatus;
  reviewedByUid?: string;
  reviewedByName?: string;
  reviewNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AuditLog {
  auditId: string;
  actorUid: string;
  actorName: string;
  action: string;
  targetCollection: string;
  targetId: string;
  outcome: 'SUCCESS' | 'DENIED' | 'FAILURE';
  summary: string;
  serverCreatedAt?: unknown;
}

export interface SystemSettings {
  usageWindowDays: number;
  zServiceLevel: number;
  defaultLeadTimeDays: number;
  internalLeadTimeDays: number;
  minSafetyStock: number;
  vendorAgingLimitDays: number;
  waitingAgingLimitDays: number;
  cutoverDate: string;
  requireSpvApproval: boolean;
  enableOfflineQueue: boolean;
  masterImported?: boolean;
  masterImportMode?: string;
  masterImportedAt?: string;
  updatedAt?: unknown;
}

export const DEFAULT_SETTINGS: SystemSettings = {
  usageWindowDays: 90,
  zServiceLevel: 1.65,
  defaultLeadTimeDays: 30,
  internalLeadTimeDays: 3,
  minSafetyStock: 1,
  vendorAgingLimitDays: 60,
  waitingAgingLimitDays: 14,
  cutoverDate: '2026-12-05',
  requireSpvApproval: false,
  enableOfflineQueue: false,
  masterImported: false,
};

export interface ActivityRule {
  activity: OfficialActivity;
  fromStatuses: ToolStatus[] | 'ANY_ACTIVE';
  toStatus: ToolStatus;
  toLocation: ToolLocation;
  needMachine: boolean;
  needVendor: boolean;
  needOrder: boolean;
  spvApprovalEligible: boolean;
  createsCycle: boolean;
  incrementsRegrind: boolean;
  description: string;
}

export const ACTIVITY_RULES: Record<OfficialActivity, ActivityRule> = {
  'PEMBELIAN BARU': {
    activity: 'PEMBELIAN BARU',
    fromStatuses: ['(BELUM ADA)'],
    toStatus: 'SIAP PAKAI',
    toLocation: 'GUDANG',
    needMachine: false,
    needVendor: false,
    needOrder: false,
    spvApprovalEligible: false,
    createsCycle: false,
    incrementsRegrind: false,
    description: 'Registrasi alat baru masuk gudang (otomatis PERLU CEK jika spek mismatch).',
  },
  'DIPASANG KE MESIN': {
    activity: 'DIPASANG KE MESIN',
    fromStatuses: ['SIAP PAKAI'],
    toStatus: 'DIPAKAI',
    toLocation: 'MESIN',
    needMachine: true,
    needVendor: false,
    needOrder: false,
    spvApprovalEligible: false,
    createsCycle: false,
    incrementsRegrind: false,
    description: 'Alat keluar gudang dan dipasang pada mesin produksi.',
  },
  'KEMBALI KE GUDANG (SIAP)': {
    activity: 'KEMBALI KE GUDANG (SIAP)',
    fromStatuses: ['DIPAKAI'],
    toStatus: 'SIAP PAKAI',
    toLocation: 'GUDANG',
    needMachine: false,
    needVendor: false,
    needOrder: false,
    spvApprovalEligible: false,
    createsCycle: false,
    incrementsRegrind: false,
    description: 'Alat kembali dari mesin dalam kondisi masih tajam & siap pakai.',
  },
  'KEMBALI KE GUDANG (TUMPUL)': {
    activity: 'KEMBALI KE GUDANG (TUMPUL)',
    fromStatuses: ['DIPAKAI'],
    toStatus: 'MENUNGGU ASAH',
    toLocation: 'GUDANG',
    needMachine: false,
    needVendor: false,
    needOrder: false,
    spvApprovalEligible: false,
    createsCycle: true,
    incrementsRegrind: false,
    description: 'Alat kembali tumpul dari mesin, membuat Cycle_ID baru untuk antre asah.',
  },
  'KIRIM KE VENDOR ASAH': {
    activity: 'KIRIM KE VENDOR ASAH',
    fromStatuses: ['MENUNGGU ASAH'],
    toStatus: 'DIASAH',
    toLocation: 'VENDOR',
    needMachine: false,
    needVendor: true,
    needOrder: true,
    spvApprovalEligible: false,
    createsCycle: false,
    incrementsRegrind: false,
    description: 'Alat dikirim ke vendor pengasahan terkait Order_ID.',
  },
  'SELESAI DIASAH': {
    activity: 'SELESAI DIASAH',
    fromStatuses: ['DIASAH'],
    toStatus: 'SIAP PAKAI',
    toLocation: 'GUDANG',
    needMachine: false,
    needVendor: false,
    needOrder: true,
    spvApprovalEligible: false,
    createsCycle: false,
    incrementsRegrind: true,
    description: 'Alat diterima kembali dari vendor (mendukung penerimaan parsial), Regrind +1.',
  },
  'KARAT': {
    activity: 'KARAT',
    fromStatuses: 'ANY_ACTIVE',
    toStatus: 'PERLU CEK',
    toLocation: 'GUDANG',
    needMachine: false,
    needVendor: false,
    needOrder: false,
    spvApprovalEligible: false,
    createsCycle: false,
    incrementsRegrind: false,
    description: 'Ditemukan indikasi karat atau masalah kondisi, diarahkan ke pemeriksaan.',
  },
  'LOLOS CEK KARAT': {
    activity: 'LOLOS CEK KARAT',
    fromStatuses: ['PERLU CEK'],
    toStatus: 'SIAP PAKAI',
    toLocation: 'GUDANG',
    needMachine: false,
    needVendor: false,
    needOrder: false,
    spvApprovalEligible: true,
    createsCycle: false,
    incrementsRegrind: false,
    description: 'Lolos pemeriksaan karat / spesifikasi, kembali siap pakai.',
  },
  'DIALIHKAN KE ASAH': {
    activity: 'DIALIHKAN KE ASAH',
    fromStatuses: ['PERLU CEK'],
    toStatus: 'MENUNGGU ASAH',
    toLocation: 'GUDANG',
    needMachine: false,
    needVendor: false,
    needOrder: false,
    spvApprovalEligible: true,
    createsCycle: true,
    incrementsRegrind: false,
    description: 'Hasil pemeriksaan memutuskan alat perlu diasah ulang.',
  },
  'SCRAP / RUSAK': {
    activity: 'SCRAP / RUSAK',
    fromStatuses: 'ANY_ACTIVE',
    toStatus: 'SCRAP',
    toLocation: 'SCRAP',
    needMachine: false,
    needVendor: false,
    needOrder: false,
    spvApprovalEligible: true,
    createsCycle: false,
    incrementsRegrind: false,
    description: 'Alat rusak permanen atau hilang (dengan BA), dikeluarkan dari stok aktif.',
  },
};

export const OFFICIAL_ACTIVITIES: OfficialActivity[] = Object.keys(ACTIVITY_RULES) as OfficialActivity[];

export function getValidActivitiesForStatus(status: ToolStatus): OfficialActivity[] {
  if (status === 'SCRAP') return [];
  return OFFICIAL_ACTIVITIES.filter((act) => {
    const rule = ACTIVITY_RULES[act];
    if (act === 'PEMBELIAN BARU') return status === '(BELUM ADA)';
    if (status === '(BELUM ADA)') return false;
    if (rule.fromStatuses === 'ANY_ACTIVE') {
      if (act === 'KARAT' && status === 'PERLU CEK') return false;
      return true;
    }
    return rule.fromStatuses.includes(status);
  });
}

export const STATUS_META: Record<
  ToolStatus,
  { label: string; location: ToolLocation; countsAsStock: boolean; textClass: string; dotClass: string }
> = {
  '(BELUM ADA)': { label: '(BELUM ADA)', location: '-', countsAsStock: false, textClass: 'text-slate-400', dotClass: 'bg-slate-400' },
  'SIAP PAKAI': { label: 'SIAP PAKAI', location: 'GUDANG', countsAsStock: true, textClass: 'text-emerald-600 dark:text-emerald-400', dotClass: 'bg-emerald-500' },
  'DIPAKAI': { label: 'DIPAKAI', location: 'MESIN', countsAsStock: true, textClass: 'text-sky-600 dark:text-sky-400', dotClass: 'bg-sky-500' },
  'MENUNGGU ASAH': { label: 'MENUNGGU ASAH', location: 'GUDANG', countsAsStock: true, textClass: 'text-amber-600 dark:text-amber-400', dotClass: 'bg-amber-500' },
  'DIASAH': { label: 'DIASAH', location: 'VENDOR', countsAsStock: true, textClass: 'text-indigo-600 dark:text-indigo-400', dotClass: 'bg-indigo-500' },
  'PERLU CEK': { label: 'PERLU CEK', location: 'GUDANG', countsAsStock: true, textClass: 'text-orange-600 dark:text-orange-400', dotClass: 'bg-orange-500' },
  'SCRAP': { label: 'SCRAP', location: 'SCRAP', countsAsStock: false, textClass: 'text-red-600 dark:text-red-400', dotClass: 'bg-red-500' },
};

export const ROLE_LABELS: Record<UserRole, string> = {
  ADMIN: 'Admin Sistem',
  WAREHOUSE_ADMIN: 'Warehouse Admin',
  WAREHOUSE_SPV: 'Warehouse SPV',
  WAREHOUSE_OPERATOR: 'Warehouse Operator',
  PRODUCTION_LEADER: 'Production Leader',
  PRODUCTION_MANAGER: 'Production Manager',
  PURCHASING: 'Purchasing',
  EXIM: 'Exim / Bea Cukai',
  AUDITOR: 'Auditor',
  PENDING: 'Menunggu Aktivasi',
};

export function canOperate(role?: UserRole): boolean {
  return !!role && ['ADMIN', 'WAREHOUSE_ADMIN', 'WAREHOUSE_SPV', 'WAREHOUSE_OPERATOR'].includes(role);
}

export function canCreateTicket(role?: UserRole): boolean {
  return (
    !!role &&
    ['ADMIN', 'WAREHOUSE_ADMIN', 'WAREHOUSE_SPV', 'WAREHOUSE_OPERATOR', 'PRODUCTION_LEADER'].includes(role)
  );
}

export function canEditMaster(role?: UserRole): boolean {
  return !!role && ['ADMIN', 'WAREHOUSE_ADMIN', 'WAREHOUSE_SPV'].includes(role);
}

export function canApprove(role?: UserRole): boolean {
  return !!role && ['ADMIN', 'WAREHOUSE_SPV'].includes(role);
}

export function isAdminRole(role?: UserRole): boolean {
  return role === 'ADMIN';
}

export function todayISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function daysBetween(startIso?: string, endIso?: string): number | null {
  if (!startIso) return null;
  const s = new Date(startIso + 'T00:00:00');
  const e = new Date((endIso || todayISO()) + 'T00:00:00');
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  return Math.max(0, Math.round((e.getTime() - s.getTime()) / (1000 * 60 * 60 * 24)));
}

export type StockLevel = 'KRITIS' | 'TIPIS' | 'AMAN';

export function computeSafetyStock(inUseCount: number, minSafetyStock: number): number {
  const minSS = Math.max(1, minSafetyStock || 1);
  return Math.max(minSS, Math.ceil(Math.max(0, inUseCount) * 0.5));
}

export function classifyStockLevel(
  readyCount: number,
  inUseCount: number,
  minSafetyStock: number
): StockLevel {
  if (readyCount <= 0) return 'KRITIS';
  if (readyCount <= computeSafetyStock(inUseCount, minSafetyStock)) return 'TIPIS';
  return 'AMAN';
}

export function getVendorSlaLimit(
  vendorId: string | undefined,
  vendorMap: Record<string, Vendor>,
  fallbackDays: number
): number {
  const sla = vendorId ? vendorMap[vendorId]?.slaProcessDays : undefined;
  return sla && sla > 0 ? sla : fallbackDays;
}

export function isUnitAgingOverdue(
  unit: ToolUnit,
  vendorMap: Record<string, Vendor>,
  settings: SystemSettings
): boolean {
  const d = daysBetween(unit.lastEventDate) ?? 0;
  if (unit.currentStatus === 'MENUNGGU ASAH') return d > settings.waitingAgingLimitDays;
  if (unit.currentStatus === 'DIASAH') {
    return d > getVendorSlaLimit(unit.currentVendorId, vendorMap, settings.vendorAgingLimitDays);
  }
  return false;
}

export function makeId(prefix: string): string {
  const now = new Date();
  const stamp = [
    String(now.getFullYear()).slice(-2),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
    String(now.getHours()).padStart(2, '0'),
    String(now.getMinutes()).padStart(2, '0'),
    String(now.getSeconds()).padStart(2, '0'),
  ].join('');
  const rand =
    typeof globalThis.crypto?.randomUUID === 'function'
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 8).toUpperCase()
      : Math.random().toString(36).slice(2, 10).toUpperCase();
  return `${prefix}-${stamp}-${rand}`;
}

export function makeCycleId(unitId: string, nextSeq: number): string {
  return `${unitId}-C${String(nextSeq).padStart(2, '0')}`;
}

export function sanitizeId(raw: string): string {
  return raw.trim().toUpperCase().replace(/[^A-Z0-9_\-]/g, '-');
}
