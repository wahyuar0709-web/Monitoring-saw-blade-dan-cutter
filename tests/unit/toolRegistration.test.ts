import { describe, expect, it } from 'vitest';
import {
  buildRegisterUnitInputs,
  resolveBatchRegistrationIdentNr,
} from '@/src/lib/toolRegistration';

describe('UREM-02: Batch identNr Integrity (ToolUnitsPage Registration)', () => {
  it('preserves and trims identNr for single-unit registration', () => {
    expect(resolveBatchRegistrationIdentNr(1, '  SN-AKE-991  ')).toBe('SN-AKE-991');

    const payloads = buildRegisterUnitInputs({
      unitIds: ['AKE-SB-01-015'],
      toolCode: 'AKE-SB-01',
      identNr: '  SN-AKE-991  ',
      purchaseDate: '2026-12-05',
      specMatches: true,
      mismatchDetail: '',
      remark: '  PO-2026-101  ',
      pic: 'Warehouse Admin',
      specificationSnapshot: 'D350 x B3.2 x d30 Z84',
    });

    expect(payloads).toEqual([
      {
        unitId: 'AKE-SB-01-015',
        toolCode: 'AKE-SB-01',
        identNr: 'SN-AKE-991',
        purchaseDate: '2026-12-05',
        specMatches: true,
        mismatchDetail: '',
        remark: 'PO-2026-101',
        pic: 'Warehouse Admin',
        specificationSnapshot: 'D350 x B3.2 x d30 Z84',
      },
    ]);
  });

  it('never copies a single identNr across multi-unit batch registration', () => {
    expect(resolveBatchRegistrationIdentNr(3, 'SN-SHOULD-NOT-COPY')).toBe('');

    const payloads = buildRegisterUnitInputs({
      unitIds: ['AKE-SB-01-015', 'AKE-SB-01-016', 'AKE-SB-01-017'],
      toolCode: 'AKE-SB-01',
      identNr: 'SN-SHOULD-NOT-COPY',
      purchaseDate: '2026-12-05',
      specMatches: true,
      remark: 'Batch PO-900',
      pic: 'Warehouse SPV',
      specificationSnapshot: 'D350 x B3.2 x d30 Z84',
    });

    expect(payloads).toHaveLength(3);
    for (const item of payloads) {
      expect(item.identNr).toBe('');
      expect(item.toolCode).toBe('AKE-SB-01');
      expect(item.specificationSnapshot).toBe('D350 x B3.2 x d30 Z84');
      expect(item.remark).toBe('Batch PO-900');
    }
    expect(payloads.map((p) => p.unitId)).toEqual([
      'AKE-SB-01-015',
      'AKE-SB-01-016',
      'AKE-SB-01-017',
    ]);
  });

  it('preserves mismatch details across batch payloads while keeping identNr empty', () => {
    const payloads = buildRegisterUnitInputs({
      unitIds: ['CT-01-001', 'CT-01-002'],
      toolCode: 'CT-01',
      identNr: 'SER-01',
      purchaseDate: '2026-12-05',
      specMatches: false,
      mismatchDetail: '  Bore berbeda (35mm vs 30mm)  ',
      remark: '',
      pic: 'Warehouse Operator',
      specificationSnapshot: 'Router Dia 12mm',
    });

    expect(payloads).toHaveLength(2);
    expect(payloads[0]).toMatchObject({
      unitId: 'CT-01-001',
      identNr: '',
      specMatches: false,
      mismatchDetail: 'Bore berbeda (35mm vs 30mm)',
    });
    expect(payloads[1]).toMatchObject({
      unitId: 'CT-01-002',
      identNr: '',
      specMatches: false,
      mismatchDetail: 'Bore berbeda (35mm vs 30mm)',
    });
  });

  it('handles empty identNr and empty unitIds list safely', () => {
    expect(resolveBatchRegistrationIdentNr(1, '')).toBe('');
    expect(resolveBatchRegistrationIdentNr(1, '   ')).toBe('');
    expect(resolveBatchRegistrationIdentNr(1, undefined)).toBe('');
    expect(resolveBatchRegistrationIdentNr(0, 'SN-1')).toBe('');

    expect(
      buildRegisterUnitInputs({
        unitIds: [],
        toolCode: 'AKE-SB-01',
        identNr: 'SN-1',
        purchaseDate: '2026-12-05',
        specMatches: true,
        pic: 'Admin',
        specificationSnapshot: '',
      })
    ).toEqual([]);
  });
});
