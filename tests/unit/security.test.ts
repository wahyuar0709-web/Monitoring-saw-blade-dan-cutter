import { describe, expect, it } from 'vitest';
import {
  isSafeHttpUrl,
  sanitizeExcelCell,
  sanitizeExcelRows,
  sanitizeHttpUrl,
} from '@/src/lib/security';

describe('sanitizeExcelCell', () => {
  it('neutralizes all dangerous leading spreadsheet formula prefixes', () => {
    expect(sanitizeExcelCell('=CMD|"/C calc"!A0')).toBe('\'=CMD|"/C calc"!A0');
    expect(sanitizeExcelCell('+1+1')).toBe("'+1+1");
    expect(sanitizeExcelCell('-2+3')).toBe("'-2+3");
    expect(sanitizeExcelCell('@SUM(1+1)')).toBe("'@SUM(1+1)");
    expect(sanitizeExcelCell('\t=1+1')).toBe("'\t=1+1");
    expect(sanitizeExcelCell('\r=1+1')).toBe("'\r=1+1");
  });

  it('leaves safe plain strings, mid-string operators, and Unicode untouched', () => {
    expect(sanitizeExcelCell('SB-001')).toBe('SB-001');
    expect(sanitizeExcelCell('Dia 350 (Z=84)')).toBe('Dia 350 (Z=84)');
    expect(sanitizeExcelCell('Saw Blade Ø 300mm / TCT + PCD')).toBe('Saw Blade Ø 300mm / TCT + PCD');
    expect(sanitizeExcelCell('Normal remark @ Gudang A')).toBe('Normal remark @ Gudang A');
    expect(sanitizeExcelCell('')).toBe('');
  });

  it('preserves non-string primitives and objects without coercion', () => {
    expect(sanitizeExcelCell(0)).toBe(0);
    expect(sanitizeExcelCell(42)).toBe(42);
    expect(sanitizeExcelCell(-15)).toBe(-15);
    expect(sanitizeExcelCell(true)).toBe(true);
    expect(sanitizeExcelCell(false)).toBe(false);
    expect(sanitizeExcelCell(null)).toBeNull();
    expect(sanitizeExcelCell(undefined)).toBeUndefined();
    const obj = { nested: '=evil' };
    expect(sanitizeExcelCell(obj)).toBe(obj);
  });
});

describe('sanitizeExcelRows', () => {
  it('sanitizes every cell across all rows without mutating source objects', () => {
    const source = [
      {
        Unit_ID: 'SB-001',
        Remark: '=HYPERLINK("http://evil.example","Click")',
        Qty: 1,
        Regrind: 3,
      },
      {
        Unit_ID: '+SB-002',
        Remark: '@SUM(A1:A2)',
        Qty: 0,
        Notes: null,
      },
    ];
    const snapshot = JSON.stringify(source);

    const sanitized = sanitizeExcelRows(source);

    expect(sanitized).toEqual([
      {
        Unit_ID: 'SB-001',
        Remark: '\'=HYPERLINK("http://evil.example","Click")',
        Qty: 1,
        Regrind: 3,
      },
      {
        Unit_ID: "'+SB-002",
        Remark: "'@SUM(A1:A2)",
        Qty: 0,
        Notes: null,
      },
    ]);
    expect(JSON.stringify(source)).toBe(snapshot);
  });
});

describe('sanitizeHttpUrl & isSafeHttpUrl', () => {
  it('returns empty string / null for empty or whitespace inputs', () => {
    expect(sanitizeHttpUrl('')).toBe('');
    expect(sanitizeHttpUrl('   ')).toBe('');
    expect(sanitizeHttpUrl(undefined)).toBe('');
    expect(sanitizeHttpUrl(null)).toBe('');

    expect(isSafeHttpUrl('')).toBeNull();
    expect(isSafeHttpUrl('   ')).toBeNull();
    expect(isSafeHttpUrl(undefined)).toBeNull();
    expect(isSafeHttpUrl(null)).toBeNull();
  });

  it('accepts https and http URLs and enforces maxLen truncation', () => {
    expect(sanitizeHttpUrl('  https://example.com/photo.jpg?id=1  ')).toBe(
      'https://example.com/photo.jpg?id=1'
    );
    expect(sanitizeHttpUrl('http://intranet.local/img.png')).toBe('http://intranet.local/img.png');
    expect(isSafeHttpUrl('https://example.com/a.png')).toBe('https://example.com/a.png');

    const longUrl = `https://example.com/${'a'.repeat(500)}`;
    expect(sanitizeHttpUrl(longUrl)).toHaveLength(400);
    expect(sanitizeHttpUrl(longUrl, 50)).toHaveLength(50);
  });

  it('rejects dangerous schemes and malformed URLs', () => {
    const unsafe = [
      'javascript:alert(1)',
      'JAVASCRIPT:alert(document.cookie)',
      'data:text/html,<script>alert(1)</script>',
      'file:///etc/passwd',
      'ftp://files.example.com/test.jpg',
      '/relative/path.png',
      'not a valid url',
    ];

    for (const candidate of unsafe) {
      expect(() => sanitizeHttpUrl(candidate)).toThrow();
      expect(isSafeHttpUrl(candidate)).toBeNull();
    }
  });
});
