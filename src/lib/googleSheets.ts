export interface SheetTabInfo {
  sheetId: number;
  title: string;
  rowCount: number;
  columnCount: number;
}

export interface SpreadsheetMetadata {
  spreadsheetId: string;
  title: string;
  sheets: SheetTabInfo[];
}

export class GoogleSheetsAuthExpiredError extends Error {
  constructor(message = 'Sesi akses Google Sheets berakhir. Hubungkan ulang akun Google Anda.') {
    super(message);
    this.name = 'GoogleSheetsAuthExpiredError';
  }
}

export function extractSpreadsheetId(rawInput: string): string | null {
  const trimmed = rawInput.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  if (urlMatch?.[1]) {
    return urlMatch[1];
  }

  if (/^[a-zA-Z0-9-_]{20,80}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function escapeSheetName(title: string): string {
  const escaped = title.replace(/'/g, "''");
  return `'${escaped}'`;
}

async function parseSheetsError(res: Response): Promise<Error> {
  let detail = '';
  try {
    const body = (await res.json()) as { error?: { message?: string; status?: string } };
    detail = body?.error?.message || '';
  } catch {
    detail = '';
  }

  if (res.status === 401) {
    return new GoogleSheetsAuthExpiredError(
      'Token akses Google Sheets kedaluwarsa. Klik "Hubungkan Ulang" lalu coba lagi.'
    );
  }
  if (res.status === 403) {
    return new Error(
      detail.includes('insufficient')
        ? 'Izin membaca Google Sheets belum diberikan. Hubungkan ulang akun Google dan centang akses Google Sheets.'
        : 'Akun Google ini tidak memiliki izin akses ke spreadsheet tersebut. Pastikan file sudah dibagikan ke akun Anda.'
    );
  }
  if (res.status === 404) {
    return new Error('Spreadsheet tidak ditemukan. Periksa kembali link atau ID Google Sheets.');
  }
  return new Error(detail || `Gagal menghubungi Google Sheets API (HTTP ${res.status}).`);
}

export async function fetchSpreadsheetMetadata(
  spreadsheetId: string,
  accessToken: string
): Promise<SpreadsheetMetadata> {
  const fields = encodeURIComponent(
    'spreadsheetId,properties.title,sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)))'
  );
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=${fields}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw await parseSheetsError(res);
  }

  const data = (await res.json()) as {
    spreadsheetId: string;
    properties?: { title?: string };
    sheets?: Array<{
      properties?: {
        sheetId?: number;
        title?: string;
        gridProperties?: { rowCount?: number; columnCount?: number };
      };
    }>;
  };

  return {
    spreadsheetId: data.spreadsheetId || spreadsheetId,
    title: data.properties?.title || 'Google Spreadsheet',
    sheets: (data.sheets || [])
      .map((s) => ({
        sheetId: s.properties?.sheetId ?? 0,
        title: s.properties?.title || '',
        rowCount: s.properties?.gridProperties?.rowCount ?? 0,
        columnCount: s.properties?.gridProperties?.columnCount ?? 0,
      }))
      .filter((s) => Boolean(s.title)),
  };
}

export async function fetchSheetRangesBatch(
  spreadsheetId: string,
  sheetTitles: string[],
  accessToken: string
): Promise<Record<string, string[][]>> {
  const uniqueTitles = Array.from(new Set(sheetTitles.map((t) => t.trim()).filter(Boolean)));
  if (uniqueTitles.length === 0) return {};

  const params = new URLSearchParams();
  uniqueTitles.forEach((title) => {
    params.append('ranges', `${escapeSheetName(title)}!A:ZZ`);
  });
  params.set('valueRenderOption', 'FORMATTED_VALUE');
  params.set('dateTimeRenderOption', 'FORMATTED_STRING');

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(
    spreadsheetId
  )}/values:batchGet?${params.toString()}`;

  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (!res.ok) {
    throw await parseSheetsError(res);
  }

  const data = (await res.json()) as {
    valueRanges?: Array<{ range?: string; values?: unknown[][] }>;
  };

  const out: Record<string, string[][]> = {};
  uniqueTitles.forEach((title, idx) => {
    const vr = data.valueRanges?.[idx];
    const rows = Array.isArray(vr?.values)
      ? vr.values.map((row) =>
          Array.isArray(row) ? row.map((cell) => (cell == null ? '' : String(cell))) : []
        )
      : [];
    out[title] = rows;
  });

  return out;
}
