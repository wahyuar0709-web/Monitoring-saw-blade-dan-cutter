import { describe, expect, it } from 'vitest';
import { extractSpreadsheetId } from '../../src/lib/googleSheets';
import {
  auditAndReconstructLegacySheets,
  detectLegacySheetMapping,
  parseLegacyDate,
} from '../../src/lib/legacyAudit';
import type { Machine, ToolType, Vendor } from '../../src/types/domain';

describe('googleSheets URL & ID parser', () => {
  it('extracts spreadsheet ID from full Google Sheets URLs and raw IDs', () => {
    expect(
      extractSpreadsheetId(
        'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz1234567890_ab/edit#gid=0'
      )
    ).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz1234567890_ab');
    expect(extractSpreadsheetId('1AbCdEfGhIjKlMnOpQrStUvWxYz1234567890_ab')).toBe(
      '1AbCdEfGhIjKlMnOpQrStUvWxYz1234567890_ab'
    );
    expect(extractSpreadsheetId('https://example.com/not-a-sheet')).toBeNull();
    expect(extractSpreadsheetId('   ')).toBeNull();
  });
});

describe('legacyAudit & state-machine reconstruction', () => {
  it('normalizes legacy Indonesian, ISO, and Excel serial dates accurately', () => {
    expect(parseLegacyDate('04/12/2026')).toEqual({ iso: '2026-12-04', isActual: true });
    expect(parseLegacyDate('2026-11-11')).toEqual({ iso: '2026-11-11', isActual: true });
    expect(parseLegacyDate('09 Des 2026')).toEqual({ iso: '2026-12-09', isActual: true });
    expect(parseLegacyDate('1 Okt 2026')).toEqual({ iso: '2026-10-01', isActual: true });
    expect(parseLegacyDate('')).toEqual({ iso: '', isActual: false });
  });

  it('auto-detects standard legacy workbook sheet tab names', () => {
    const mapped = detectLegacySheetMapping([
      'Dashboard',
      'Master Tools',
      'Master Tool Units',
      'Tool Movements',
      'Pengajuan Asah',
      'Master Mesin',
      'Master Vendor',
    ]);
    expect(mapped.movementsTab).toBe('Tool Movements');
    expect(mapped.toolsTab).toBe('Master Tools');
    expect(mapped.unitsTab).toBe('Master Tool Units');
    expect(mapped.regrindTab).toBe('Pengajuan Asah');
    expect(mapped.machinesTab).toBe('Master Mesin');
    expect(mapped.vendorsTab).toBe('Master Vendor');
    expect(mapped.dashboardTab).toBe('Dashboard');
  });

  it('audits, drops junk rows, bridges skipped states, resolves machines, and verifies 0 errors', () => {
    const baselineTools: ToolType[] = [
      {
        toolCode: 'HAU-SB-04',
        toolName: 'Saw Blade HAUPT',
        brand: 'HAUPT',
        toolType: 'Saw Blade',
        material: 'TCT',
        specification: '300X3,2X30_Z60',
        uom: 'Pcs',
        weightKg: 1.16,
        defaultVendorId: 'V01',
        defaultRack: '1K',
        maxRegrind: 4,
        unitPrice: 0,
        regrindCost: 0,
        active: true,
      },
      {
        toolCode: 'HAU-SB-02',
        toolName: 'Saw Blade HAUPT',
        brand: 'HAUPT',
        toolType: 'Saw Blade',
        material: 'TCT',
        specification: '400X4,4X60_Z84',
        uom: 'Pcs',
        weightKg: 2.96,
        defaultVendorId: 'V01',
        defaultRack: '1B',
        maxRegrind: 4,
        unitPrice: 0,
        regrindCost: 0,
        active: true,
      },
    ];
    const baselineMachines: Machine[] = [
      { machineId: 'RDS036', machineName: 'Cross Cut', areaLine: 'LINE A', active: true },
      { machineId: 'RDS018', machineName: 'Cut & Drill', areaLine: 'LINE B', active: true },
      { machineId: 'RDS019', machineName: 'CNC Cutting', areaLine: 'LINE B', active: true },
    ];
    const baselineVendors: Vendor[] = [
      {
        vendorId: 'V01',
        vendorName: 'PT. AKE PRIMA SEJAHTERA',
        active: true,
        slaProcessDays: 33,
        contact: '',
        notes: '',
      },
    ];

    const result = auditAndReconstructLegacySheets({
      spreadsheetTitle: 'Legacy Monitoring Saw Blade',
      mapping: {
        movementsTab: 'Tool Movements',
        toolsTab: '',
        unitsTab: 'Master Tool Units',
        regrindTab: 'Asah',
        machinesTab: '',
        toolMachinesTab: '',
        vendorsTab: '',
        dashboardTab: 'Dashboard',
      },
      baseline: {
        toolTypes: baselineTools,
        machines: baselineMachines,
        vendors: baselineVendors,
        toolMachines: [],
      },
      sheetRows: {
        'Master Tool Units': [
          ['Unit_ID', 'Kode Alat', 'Purchase_Date'],
          ['HAU-SB-04-001', 'HAU-SB-04', '14/12/2025'],
          ['E2E-TEST-1234', 'HAU-SB-04', '01/12/2026'],
        ],
        Asah: [
          ['Unit ID', 'Cycle ID', 'Vendor', 'Tgl Masuk WH', 'Tgl Kirim', 'Tgl Terima', 'Status Asah'],
          [
            'HAU-SB-04-001',
            'HAU-SB-04-001-01',
            'PT. AKE PRIMA SEJAHTERA',
            '04/12/2026',
            '04/12/2026',
            '',
            'DIASAH',
          ],
        ],
        'Tool Movements': [
          [
            'Tanggal / 日期',
            'Kode Alat / 工具编码',
            'Unit_ID / 单位编号',
            'ID_Transaksi / 交易编号',
            'Spesifikasi Alat / 工具规格',
            'Mesin / 机器',
            'Kode Mesin / 机器编号',
            'Activity / 操作类型',
            'Qty / 数量',
            'Cycle_ID / 周期编号',
            'PIC',
          ],
          // Blank Kode Mesin -> resolved exact via "Cross Cut" -> RDS036, missing PEMBELIAN BARU inserted, and missing bridge before KIRIM KE VENDOR ASAH
          [
            '04/12/2026',
            'HAU-SB-04',
            'HAU-SB-04-001',
            '1861',
            '300X3,2X30_Z60',
            'Cross Cut',
            '',
            'KIRIM KE VENDOR ASAH',
            '1',
            'HAU-SB-04-001-01',
            'Wahyu',
          ],
          // Junk row
          ['04/12/2026', 'HAU-SB-04', 'E2E-TEST-1234', '1862', '', '', '', 'KEMBALI KE GUDANG (TUMPUL)', '1', '', '46341.0'],
          // Discovered unit not in Master Tool Units, ambiguous machine -> LEGACY-UNKNOWN
          [
            '04/12/2026',
            'HAU-SB-02',
            'HAU-SB-02-001',
            '1863',
            '400X4,4X60_Z84',
            'CNC Cutting/Cut & Drill',
            '',
            'DIPASANG KE MESIN',
            '1',
            '',
            'Budi',
          ],
          // Duplicate tumpul & skipped send before SELESAI DIASAH
          [
            '05/12/2026',
            'HAU-SB-02',
            'HAU-SB-02-001',
            '1864',
            '400X4,4X60_Z84',
            '',
            '',
            'SELESAI DIASAH',
            '1',
            'HAU-SB-02-001-01',
            'Budi',
          ],
        ],
        Dashboard: [
          ['Kode Alat', 'Safety Stock', 'Sedang Dipakai', 'Siap Pakai', 'Status Kondisi'],
          ['HAU-SB-02', '5', '4', '1', 'AMAN'], // Bug: Ready 1 <= SS (ceil(4*0.5)=2) should be TIPIS
        ],
      },
    });

    expect(result.payload.verifierErrors).toBe(0);
    expect(result.verifierMessages).toEqual([]);
    expect(result.payload.summary.droppedLegacyRows).toBe(1);

    // Discovered both HAU-SB-04-001 and HAU-SB-02-001
    expect(result.payload.toolUnits.map((u) => u.unitId)).toEqual([
      'HAU-SB-02-001',
      'HAU-SB-04-001',
    ]);

    const hau04 = result.payload.toolUnits.find((u) => u.unitId === 'HAU-SB-04-001');
    expect(hau04?.currentStatus).toBe('DIASAH');
    expect(hau04?.currentVendorId).toBe('V01');

    const hau02 = result.payload.toolUnits.find((u) => u.unitId === 'HAU-SB-02-001');
    expect(hau02?.currentStatus).toBe('SIAP PAKAI');
    expect(hau02?.regrindCount).toBe(1);

    // Ambiguous machine created LEGACY-UNKNOWN (non-active)
    expect(result.payload.machines.some((m) => m.machineId === 'LEGACY-UNKNOWN' && !m.active)).toBe(true);

    // Orders uphold strict invariants
    expect(result.payload.regrindOrders.length).toBeGreaterThanOrEqual(2);
    result.payload.regrindOrders.forEach((o) => {
      expect(o.qtySent).toBe(o.unitIdsSent.length);
      expect(o.qtyReceived).toBe(o.unitIdsReceived.length);
      expect(o.qtyReceived).toBeLessThanOrEqual(o.qtySent);
    });

    // Legacy Dashboard AMAN bug detected
    expect(
      result.payload.auditChanges?.some((c) => c.category === 'LEGACY_STOCK_STATUS_BUG' && c.unitId === 'HAU-SB-02')
    ).toBe(true);
  });
});
