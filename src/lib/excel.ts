import { sanitizeExcelCell, sanitizeExcelRows } from './security';

export interface SheetSpec {
  name: string;
  rows: Record<string, unknown>[];
}

export interface AoaMerge {
  s: { r: number; c: number };
  e: { r: number; c: number };
}

function triggerXlsxDownload(bytes: ArrayBuffer | Uint8Array, fileName: string): void {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const copy = new Uint8Array(view.byteLength);
  copy.set(view);
  const blob = new Blob([copy.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function appendObjectSheet(
  wb: import('exceljs').Workbook,
  sheetName: string,
  rows: Record<string, unknown>[]
): void {
  const safeName = sheetName.slice(0, 31) || 'Sheet';
  const ws = wb.addWorksheet(safeName);
  const sanitized = sanitizeExcelRows(rows);
  if (sanitized.length === 0) {
    return;
  }

  const headers = Object.keys(sanitized[0]);
  ws.columns = headers.map((header) => {
    const maxLen = Math.max(
      header.length,
      ...sanitized.slice(0, 200).map((row) => String(row[header] ?? '').length)
    );
    return {
      header,
      key: header,
      width: Math.min(44, Math.max(11, maxLen + 3)),
    };
  });

  sanitized.forEach((row) => {
    ws.addRow(row);
  });

  const headerRow = ws.getRow(1);
  headerRow.font = { bold: true };
}

export async function buildMultiSheetWorkbookBytes(sheets: SheetSpec[]): Promise<Uint8Array> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  sheets.forEach((sheet) => appendObjectSheet(wb, sheet.name, sheet.rows));
  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf);
}

export async function exportRowsToXlsx(
  rows: Record<string, unknown>[],
  sheetName: string,
  fileName: string
): Promise<void> {
  const bytes = await buildMultiSheetWorkbookBytes([{ name: sheetName, rows }]);
  triggerXlsxDownload(bytes, fileName);
}

export async function exportAoaSheetToXlsx(params: {
  sheetName: string;
  fileName: string;
  aoa: unknown[][];
  merges?: AoaMerge[];
  colWidths?: number[];
}): Promise<void> {
  const { default: ExcelJS } = await import('exceljs');
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(params.sheetName.slice(0, 31) || 'Sheet');

  params.aoa.forEach((row) => {
    ws.addRow(row.map((cell) => sanitizeExcelCell(cell) ?? ''));
  });

  if (params.colWidths) {
    params.colWidths.forEach((wch, idx) => {
      const col = ws.getColumn(idx + 1);
      col.width = wch;
    });
  }

  if (params.merges) {
    params.merges.forEach((m) => {
      // ExcelJS uses 1-based row/column coordinates
      ws.mergeCells(m.s.r + 1, m.s.c + 1, m.e.r + 1, m.e.c + 1);
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  triggerXlsxDownload(new Uint8Array(buf), params.fileName);
}
