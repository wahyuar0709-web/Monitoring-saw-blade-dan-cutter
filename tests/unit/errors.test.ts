import { describe, expect, it } from 'vitest';
import { extractErrorMessage, formatUserError } from '@/src/lib/errors';

describe('errors utility (UREM-03)', () => {
  it('extractErrorMessage parses JSON-wrapped error fields cleanly', () => {
    expect(extractErrorMessage(new Error('{"error":"Transisi ditolak"}'))).toBe('Transisi ditolak');
    expect(extractErrorMessage('Plain string error')).toBe('Plain string error');
    expect(extractErrorMessage(null, 'Default fallback')).toBe('Default fallback');
  });

  it('formatUserError strips authInfo / providerInfo PII payloads', () => {
    const leakedJson = JSON.stringify({
      error: 'Missing or insufficient permissions',
      authInfo: { userId: 'uid-123', email: 'secret@corp.test', emailVerified: true },
    });
    const formattedJson = formatUserError(new Error(leakedJson), 'Gagal menyimpan data.');
    expect(formattedJson).not.toContain('secret@corp.test');
    expect(formattedJson).not.toContain('uid-123');
    expect(formattedJson).toContain('Akses ditolak');

    const leakedRaw = 'Write error {"authInfo":{"userId":"uid-123","email":"secret@corp.test"}}';
    expect(formatUserError(new Error(leakedRaw), 'Gagal menyimpan data.')).toBe(
      'Gagal menyimpan data.'
    );

    const leakedProvider = 'Firestore failure {"providerInfo":[{"providerId":"google.com"}]}';
    expect(formatUserError(new Error(leakedProvider), 'Operasi gagal.')).toBe('Operasi gagal.');
  });

  it('formatUserError maps Firestore error codes and network faults to friendly Indonesian copy', () => {
    expect(formatUserError({ code: 'permission-denied', message: 'PERMISSION_DENIED' })).toContain(
      'Akses ditolak'
    );
    expect(formatUserError({ code: 'unauthenticated', message: 'unauthenticated' })).toContain(
      'Sesi login telah berakhir'
    );
    expect(formatUserError({ code: 'unavailable', message: 'unavailable' })).toContain(
      'Koneksi ke server terganggu'
    );
    expect(formatUserError({ code: 'aborted', message: 'aborted' })).toContain(
      'konflik pembaruan data'
    );
    expect(
      formatUserError(new Error('Transisi ditolak: unit SB-001 sedang DIPAKAI.'))
    ).toBe('Transisi ditolak: unit SB-001 sedang DIPAKAI.');
  });
});
