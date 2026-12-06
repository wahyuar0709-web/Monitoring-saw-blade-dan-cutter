import { describe, expect, it } from 'vitest';
import {
  ACTIVITY_RULES,
  DEFAULT_SETTINGS,
  OFFICIAL_ACTIVITIES,
  ROLE_LABELS,
  STATUS_META,
  canApprove,
  canCreateTicket,
  canEditMaster,
  canOperate,
  classifyStockLevel,
  computeSafetyStock,
  daysBetween,
  getValidActivitiesForStatus,
  getVendorSlaLimit,
  isAdminRole,
  isUnitAgingOverdue,
  makeCycleId,
  makeId,
  sanitizeId,
  todayISO,
  type OfficialActivity,
  type ToolStatus,
  type ToolUnit,
  type UserRole,
  type Vendor,
} from '@/src/types/domain';

const ALL_ROLES: UserRole[] = [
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

describe('ACTIVITY_RULES & State Transitions', () => {
  it('defines exactly 10 official activities matching OFFICIAL_ACTIVITIES', () => {
    expect(OFFICIAL_ACTIVITIES).toHaveLength(10);
    expect(Object.keys(ACTIVITY_RULES)).toHaveLength(10);
    for (const act of OFFICIAL_ACTIVITIES) {
      expect(ACTIVITY_RULES[act].activity).toBe(act);
      expect(ACTIVITY_RULES[act].description.length).toBeGreaterThan(0);
    }
  });

  it('marks only LOLOS CEK KARAT, DIALIHKAN KE ASAH, and SCRAP / RUSAK as spvApprovalEligible', () => {
    const eligible = OFFICIAL_ACTIVITIES.filter((a) => ACTIVITY_RULES[a].spvApprovalEligible);
    expect(eligible.sort()).toEqual(
      ['DIALIHKAN KE ASAH', 'LOLOS CEK KARAT', 'SCRAP / RUSAK'].sort()
    );
  });

  it('marks cycle-creating and regrind-incrementing rules accurately', () => {
    const cycleCreators = OFFICIAL_ACTIVITIES.filter((a) => ACTIVITY_RULES[a].createsCycle);
    expect(cycleCreators.sort()).toEqual(
      ['DIALIHKAN KE ASAH', 'KEMBALI KE GUDANG (TUMPUL)'].sort()
    );

    const regrindIncrementers = OFFICIAL_ACTIVITIES.filter((a) => ACTIVITY_RULES[a].incrementsRegrind);
    expect(regrindIncrementers).toEqual(['SELESAI DIASAH']);
  });

  it('enforces machine, vendor, and order preconditions per activity rule', () => {
    expect(ACTIVITY_RULES['DIPASANG KE MESIN'].needMachine).toBe(true);
    expect(ACTIVITY_RULES['DIPASANG KE MESIN'].needVendor).toBe(false);
    expect(ACTIVITY_RULES['DIPASANG KE MESIN'].needOrder).toBe(false);

    expect(ACTIVITY_RULES['KIRIM KE VENDOR ASAH'].needVendor).toBe(true);
    expect(ACTIVITY_RULES['KIRIM KE VENDOR ASAH'].needOrder).toBe(true);

    expect(ACTIVITY_RULES['SELESAI DIASAH'].needVendor).toBe(false);
    expect(ACTIVITY_RULES['SELESAI DIASAH'].needOrder).toBe(true);

    expect(ACTIVITY_RULES['PEMBELIAN BARU'].needMachine).toBe(false);
    expect(ACTIVITY_RULES['PEMBELIAN BARU'].needVendor).toBe(false);
    expect(ACTIVITY_RULES['PEMBELIAN BARU'].needOrder).toBe(false);
  });

  it('maps each activity to expected target status and target location', () => {
    const expectedTargets: Record<OfficialActivity, { toStatus: ToolStatus; toLocation: string }> = {
      'PEMBELIAN BARU': { toStatus: 'SIAP PAKAI', toLocation: 'GUDANG' },
      'DIPASANG KE MESIN': { toStatus: 'DIPAKAI', toLocation: 'MESIN' },
      'KEMBALI KE GUDANG (SIAP)': { toStatus: 'SIAP PAKAI', toLocation: 'GUDANG' },
      'KEMBALI KE GUDANG (TUMPUL)': { toStatus: 'MENUNGGU ASAH', toLocation: 'GUDANG' },
      'KIRIM KE VENDOR ASAH': { toStatus: 'DIASAH', toLocation: 'VENDOR' },
      'SELESAI DIASAH': { toStatus: 'SIAP PAKAI', toLocation: 'GUDANG' },
      KARAT: { toStatus: 'PERLU CEK', toLocation: 'GUDANG' },
      'LOLOS CEK KARAT': { toStatus: 'SIAP PAKAI', toLocation: 'GUDANG' },
      'DIALIHKAN KE ASAH': { toStatus: 'MENUNGGU ASAH', toLocation: 'GUDANG' },
      'SCRAP / RUSAK': { toStatus: 'SCRAP', toLocation: 'SCRAP' },
    };

    for (const act of OFFICIAL_ACTIVITIES) {
      expect(ACTIVITY_RULES[act].toStatus).toBe(expectedTargets[act].toStatus);
      expect(ACTIVITY_RULES[act].toLocation).toBe(expectedTargets[act].toLocation);
    }
  });
});

describe('getValidActivitiesForStatus', () => {
  it('returns only PEMBELIAN BARU for (BELUM ADA)', () => {
    expect(getValidActivitiesForStatus('(BELUM ADA)')).toEqual(['PEMBELIAN BARU']);
  });

  it('returns valid transitions for SIAP PAKAI and blocks invalid ones', () => {
    const valid = getValidActivitiesForStatus('SIAP PAKAI');
    expect(valid).toEqual(['DIPASANG KE MESIN', 'KARAT', 'SCRAP / RUSAK']);
    expect(valid).not.toContain('PEMBELIAN BARU');
    expect(valid).not.toContain('SELESAI DIASAH');
    expect(valid).not.toContain('KIRIM KE VENDOR ASAH');
  });

  it('returns valid transitions for DIPAKAI', () => {
    expect(getValidActivitiesForStatus('DIPAKAI')).toEqual([
      'KEMBALI KE GUDANG (SIAP)',
      'KEMBALI KE GUDANG (TUMPUL)',
      'KARAT',
      'SCRAP / RUSAK',
    ]);
  });

  it('returns valid transitions for MENUNGGU ASAH', () => {
    expect(getValidActivitiesForStatus('MENUNGGU ASAH')).toEqual([
      'KIRIM KE VENDOR ASAH',
      'KARAT',
      'SCRAP / RUSAK',
    ]);
  });

  it('returns valid transitions for DIASAH', () => {
    expect(getValidActivitiesForStatus('DIASAH')).toEqual([
      'SELESAI DIASAH',
      'KARAT',
      'SCRAP / RUSAK',
    ]);
  });

  it('excludes KARAT when unit is already PERLU CEK', () => {
    const valid = getValidActivitiesForStatus('PERLU CEK');
    expect(valid).toEqual(['LOLOS CEK KARAT', 'DIALIHKAN KE ASAH', 'SCRAP / RUSAK']);
    expect(valid).not.toContain('KARAT');
  });

  it('enforces SCRAP as a strict terminal state with zero transitions', () => {
    expect(getValidActivitiesForStatus('SCRAP')).toEqual([]);
    expect(STATUS_META['SCRAP'].countsAsStock).toBe(false);
    expect(STATUS_META['(BELUM ADA)'].countsAsStock).toBe(false);
  });
});

describe('computeSafetyStock & classifyStockLevel', () => {
  it('computes safety stock using max(minSafetyStock>=1, ceil(inUse * 0.5))', () => {
    expect(computeSafetyStock(0, 1)).toBe(1);
    expect(computeSafetyStock(1, 1)).toBe(1);
    expect(computeSafetyStock(2, 1)).toBe(1);
    expect(computeSafetyStock(3, 1)).toBe(2);
    expect(computeSafetyStock(5, 1)).toBe(3);
    expect(computeSafetyStock(4, 5)).toBe(5);
    expect(computeSafetyStock(-4, 0)).toBe(1);
    expect(computeSafetyStock(10, -3)).toBe(5);
  });

  it('classifies KRITIS when readyCount <= 0', () => {
    expect(classifyStockLevel(0, 0, 1)).toBe('KRITIS');
    expect(classifyStockLevel(0, 10, 2)).toBe('KRITIS');
    expect(classifyStockLevel(-1, 2, 1)).toBe('KRITIS');
  });

  it('classifies TIPIS inclusively up to computed safety stock threshold', () => {
    // inUse=4 => 50% = 2; minSS=1 => SS=2
    expect(classifyStockLevel(1, 4, 1)).toBe('TIPIS');
    expect(classifyStockLevel(2, 4, 1)).toBe('TIPIS');
    // inUse=5 => ceil(2.5)=3; minSS=1 => SS=3
    expect(classifyStockLevel(3, 5, 1)).toBe('TIPIS');
    // minSafetyStock dominates
    expect(classifyStockLevel(4, 2, 4)).toBe('TIPIS');
  });

  it('classifies AMAN when readyCount exceeds computed safety stock', () => {
    expect(classifyStockLevel(3, 4, 1)).toBe('AMAN');
    expect(classifyStockLevel(4, 5, 1)).toBe('AMAN');
    expect(classifyStockLevel(5, 2, 4)).toBe('AMAN');
  });

  it('documents baseline NaN fallback behavior for classifyStockLevel', () => {
    expect(classifyStockLevel(Number.NaN, 2, 1)).toBe('AMAN');
  });
});

describe('RBAC Helpers (canOperate, canEditMaster, canApprove, isAdminRole)', () => {
  it('defines labels for all 10 roles', () => {
    expect(Object.keys(ROLE_LABELS).sort()).toEqual([...ALL_ROLES].sort());
  });

  it('evaluates canOperate accurately across all 10 roles (excludes PRODUCTION_LEADER)', () => {
    const allowed: UserRole[] = [
      'ADMIN',
      'WAREHOUSE_ADMIN',
      'WAREHOUSE_SPV',
      'WAREHOUSE_OPERATOR',
    ];
    for (const role of ALL_ROLES) {
      expect(canOperate(role)).toBe(allowed.includes(role));
    }
    expect(canOperate(undefined)).toBe(false);
  });

  it('evaluates canCreateTicket accurately across all 10 roles (includes PRODUCTION_LEADER)', () => {
    const allowed: UserRole[] = [
      'ADMIN',
      'WAREHOUSE_ADMIN',
      'WAREHOUSE_SPV',
      'WAREHOUSE_OPERATOR',
      'PRODUCTION_LEADER',
    ];
    for (const role of ALL_ROLES) {
      expect(canCreateTicket(role)).toBe(allowed.includes(role));
    }
    expect(canCreateTicket(undefined)).toBe(false);
  });

  it('evaluates canEditMaster accurately across all 10 roles', () => {
    const allowed: UserRole[] = ['ADMIN', 'WAREHOUSE_ADMIN', 'WAREHOUSE_SPV'];
    for (const role of ALL_ROLES) {
      expect(canEditMaster(role)).toBe(allowed.includes(role));
    }
    expect(canEditMaster(undefined)).toBe(false);
  });

  it('evaluates canApprove accurately across all 10 roles', () => {
    const allowed: UserRole[] = ['ADMIN', 'WAREHOUSE_SPV'];
    for (const role of ALL_ROLES) {
      expect(canApprove(role)).toBe(allowed.includes(role));
    }
    expect(canApprove(undefined)).toBe(false);
  });

  it('evaluates isAdminRole accurately across all 10 roles', () => {
    for (const role of ALL_ROLES) {
      expect(isAdminRole(role)).toBe(role === 'ADMIN');
    }
    expect(isAdminRole(undefined)).toBe(false);
  });
});

describe('Aging, SLA & Identifier Helpers', () => {
  const vendorMap: Record<string, Vendor> = {
    'VND-01': {
      vendorId: 'VND-01',
      vendorName: 'Vendor Tajam',
      active: true,
      slaProcessDays: 14,
      contact: '',
      notes: '',
    },
    'VND-02': {
      vendorId: 'VND-02',
      vendorName: 'Vendor Default SLA',
      active: true,
      slaProcessDays: 0,
      contact: '',
      notes: '',
    },
  };

  it('resolves vendor SLA limit or falls back cleanly', () => {
    expect(getVendorSlaLimit('VND-01', vendorMap, 60)).toBe(14);
    expect(getVendorSlaLimit('VND-02', vendorMap, 60)).toBe(60);
    expect(getVendorSlaLimit('MISSING', vendorMap, 60)).toBe(60);
    expect(getVendorSlaLimit(undefined, vendorMap, 60)).toBe(60);
  });

  it('calculates daysBetween safely for valid, reversed, and invalid ISO dates', () => {
    expect(daysBetween('2026-11-01', '2026-11-11')).toBe(10);
    expect(daysBetween('2026-11-15', '2026-11-11')).toBe(0);
    expect(daysBetween(undefined, '2026-11-11')).toBeNull();
    expect(daysBetween('not-a-date', '2026-11-11')).toBeNull();
  });

  it('detects aging overdue for MENUNGGU ASAH and DIASAH only', () => {
    const oldDate = '2020-01-01';
    const recentDate = todayISO();

    const baseUnit: ToolUnit = {
      unitId: 'SB-001',
      toolCode: 'SB-350',
      identNr: 'ID-1',
      toolId: 'T-1',
      purchaseDate: '2025-01-01',
      openingStatus: 'SIAP PAKAI',
      openingRegrind: 0,
      openingMachine: '',
      openingDate: '2025-01-01',
      currentStatus: 'MENUNGGU ASAH',
      currentLocation: 'GUDANG',
      currentMachineId: '',
      currentVendorId: 'VND-01',
      currentOrderId: '',
      currentCycleId: '',
      regrindCount: 0,
      lifeNo: 1,
      lastActivity: 'KEMBALI KE GUDANG (TUMPUL)',
      lastEventDate: oldDate,
      source: 'APP',
      notes: '',
    };

    expect(isUnitAgingOverdue(baseUnit, vendorMap, DEFAULT_SETTINGS)).toBe(true);
    expect(
      isUnitAgingOverdue({ ...baseUnit, lastEventDate: recentDate }, vendorMap, DEFAULT_SETTINGS)
    ).toBe(false);
    expect(
      isUnitAgingOverdue({ ...baseUnit, currentStatus: 'DIASAH' }, vendorMap, DEFAULT_SETTINGS)
    ).toBe(true);
    expect(
      isUnitAgingOverdue(
        { ...baseUnit, currentStatus: 'SIAP PAKAI', lastEventDate: oldDate },
        vendorMap,
        DEFAULT_SETTINGS
      )
    ).toBe(false);
  });

  it('formats cycle IDs and sanitizes IDs consistently', () => {
    expect(makeCycleId('SB-001', 1)).toBe('SB-001-C01');
    expect(makeCycleId('SB-001', 12)).toBe('SB-001-C12');
    expect(sanitizeId(' sb 001/rev#2 ')).toBe('SB-001-REV-2');
    expect(sanitizeId('ct_09-a')).toBe('CT_09-A');
  });

  it('generates collision-resistant unique IDs with makeId', () => {
    const ids = new Set(Array.from({ length: 200 }, () => makeId('TRX')));
    expect(ids.size).toBe(200);
    for (const id of ids) {
      expect(id).toMatch(/^TRX-\d+-[A-Z0-9]{8,}$/);
    }
  });
});
