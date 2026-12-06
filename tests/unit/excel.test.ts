import { describe, expect, it } from 'vitest';
import ExcelJS from 'exceljs';
import { buildMultiSheetWorkbookBytes } from '@/src/lib/excel';

describe('excel export wrapper (UREM-09)', () => {
  it('builds a valid XLSX ZIP archive with sanitized formulas and multiple worksheets', async () => {
    const bytes = await buildMultiSheetWorkbookBytes([
      {
        name: 'Units Export',
        rows: [
          {
            Unit_ID: 'SB-001',
            FormulaAttack: "=cmd|'/C calc'!A0",
            PlusAttack: '+SUM(1,2)',
            Count: 3,
          },
        ],
      },
      {
        name: 'Empty Sheet',
        rows: [],
      },
    ]);

    expect(bytes.byteLength).toBeGreaterThan(100);
    // XLSX is a ZIP archive starting with 'PK'
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(bytes) as unknown as Parameters<typeof wb.xlsx.load>[0]);

    const ws1 = wb.getWorksheet('Units Export');
    expect(ws1).toBeDefined();
    expect(ws1?.getRow(1).values).toContain('Unit_ID');
    // Formula strings must be escaped with leading apostrophe
    const row2 = ws1?.getRow(2);
    expect(row2?.getCell(1).value).toBe('SB-001');
    expect(row2?.getCell(2).value).toBe("'=cmd|'/C calc'!A0");
    expect(row2?.getCell(3).value).toBe("'+SUM(1,2)");
    expect(row2?.getCell(4).value).toBe(3);

    const ws2 = wb.getWorksheet('Empty Sheet');
    expect(ws2).toBeDefined();
    expect(ws2?.rowCount).toBe(0);
  });
});
