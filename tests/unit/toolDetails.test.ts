import { describe, expect, it } from 'vitest';
import {
  formatToolSelectOption,
  getToolDetailFields,
  matchesToolSearch,
} from '../../src/lib/toolDetails';
import type { ToolType, ToolUnit } from '../../src/types/domain';

const sampleType: ToolType = {
  toolCode: 'LEU-SB-06',
  toolName: 'Circular Saw Blade 400mm',
  brand: 'LEUCO',
  toolType: 'Saw Blade',
  material: 'TCT',
  specification: '400X4,4X60_Z84',
  uom: 'Pcs',
  weightKg: 2.4,
  defaultVendorId: 'V01',
  defaultRack: 'A1',
  maxRegrind: 4,
  unitPrice: 1200000,
  regrindCost: 150000,
  active: true,
};

const sampleUnit: Partial<ToolUnit> = {
  unitId: 'LEU-SB-06-001',
  toolCode: 'LEU-SB-06',
  identNr: 'ID-8891',
  toolId: 'T-01',
  currentStatus: 'MENUNGGU ASAH',
  currentLocation: 'GUDANG',
  regrindCount: 1,
  lifeNo: 2,
  source: 'NEW',
};

describe('toolDetails helpers', () => {
  it('returns brand, toolType, material, and specification with safe fallbacks', () => {
    expect(getToolDetailFields(sampleType)).toEqual({
      toolCode: 'LEU-SB-06',
      brand: 'LEUCO',
      toolType: 'Saw Blade',
      material: 'TCT',
      specification: '400X4,4X60_Z84',
    });

    expect(getToolDetailFields(undefined, 'CUT-01')).toEqual({
      toolCode: 'CUT-01',
      brand: '—',
      toolType: '—',
      material: '—',
      specification: 'CUT-01',
    });
  });

  it('formats select options with all 4 detail points and optional suffix', () => {
    const label = formatToolSelectOption(sampleType, '2 terpasang');
    expect(label).toContain('400X4,4X60_Z84');
    expect(label).toContain('Brand: LEUCO');
    expect(label).toContain('Tipe: Saw Blade');
    expect(label).toContain('Material: TCT');
    expect(label).toContain('[LEU-SB-06]');
    expect(label).toContain('2 terpasang');
  });

  it('matches search across brand, toolType, material, specification, unitId, and multi-token queries', () => {
    expect(matchesToolSearch('leuco', sampleType, sampleUnit)).toBe(true);
    expect(matchesToolSearch('saw blade', sampleType, sampleUnit)).toBe(true);
    expect(matchesToolSearch('tct', sampleType, sampleUnit)).toBe(true);
    expect(matchesToolSearch('400x4,4', sampleType, sampleUnit)).toBe(true);
    expect(matchesToolSearch('leuco tct z84', sampleType, sampleUnit)).toBe(true);
    expect(matchesToolSearch('id-8891', sampleType, sampleUnit)).toBe(true);
    expect(matchesToolSearch('leuco diamond', sampleType, sampleUnit)).toBe(false);
  });
});
