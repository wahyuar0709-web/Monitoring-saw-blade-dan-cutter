/**
 * Security helper utilities for URL validation and safe spreadsheet exports.
 */

const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/**
 * Validates and normalizes an optional external HTTP(S) URL.
 * Returns empty string when blank; throws an error on unsupported schemes
 * (such as `javascript:` or `data:`) or malformed URLs.
 */
export function sanitizeHttpUrl(raw: string | undefined | null, maxLen = 400): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Link foto harus berupa URL lengkap yang diawali https:// atau http://.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Link foto hanya boleh menggunakan protokol https:// atau http://.');
  }
  return parsed.toString().slice(0, maxLen);
}

/**
 * Returns a safe http(s) URL string for rendering in anchor `href`, or null if unsafe/empty.
 */
export function isSafeHttpUrl(raw: string | undefined | null): string | null {
  try {
    const clean = sanitizeHttpUrl(raw, 400);
    return clean || null;
  } catch {
    return null;
  }
}

/**
 * Neutralizes leading formula trigger characters in exported spreadsheet cells
 * so text entered by users cannot execute as formulas in Excel or LibreOffice.
 */
export function sanitizeExcelCell(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  if (value.length === 0) return value;
  if (FORMULA_PREFIX_RE.test(value)) {
    return `'${value}`;
  }
  return value;
}

/**
 * Applies formula-injection protection to every cell of every row before sheet creation.
 */
export function sanitizeExcelRows<T extends Record<string, unknown>>(rows: T[]): T[] {
  return rows.map((row) => {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) {
      clean[k] = sanitizeExcelCell(v);
    }
    return clean as T;
  });
}
