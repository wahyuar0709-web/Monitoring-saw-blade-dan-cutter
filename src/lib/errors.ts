export function extractErrorMessage(err: unknown, fallback = 'Terjadi kesalahan sistem.'): string {
  if (!err) return fallback;
  const raw = err instanceof Error ? err.message : typeof err === 'string' ? err : String(err);
  if (!raw.trim()) return fallback;

  if (raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as { error?: unknown };
      if (typeof parsed?.error === 'string' && parsed.error.trim()) {
        return parsed.error.trim();
      }
    } catch {
      // Not valid JSON; sanitize text below
    }
  }
  return raw.trim();
}

export function formatUserError(err: unknown, fallback = 'Operasi gagal diproses.'): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: unknown }).code || '')
      : '';
  const extracted = extractErrorMessage(err, fallback);
  const lower = extracted.toLowerCase();

  // Scrub raw auth metadata/JSON fragments if leaked in nested error strings
  if (lower.includes('"authinfo"') || lower.includes('"providerinfo"')) {
    return fallback;
  }

  if (
    code === 'permission-denied' ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('permission-denied')
  ) {
    return 'Akses ditolak: akun Anda tidak memiliki izin untuk melakukan tindakan ini atau data sudah terkunci.';
  }

  if (code === 'failed-precondition' || lower.includes('requires an index')) {
    return 'Query database memerlukan indeks komposit yang sedang disiapkan. Hubungi Admin jika berlanjut.';
  }

  if (code === 'unavailable' || lower.includes('the client is offline') || lower.includes('network')) {
    return 'Koneksi ke server terganggu atau perangkat sedang offline. Silakan coba lagi.';
  }

  if (code === 'unauthenticated') {
    return 'Sesi login telah berakhir. Silakan login kembali.';
  }

  if (code === 'aborted') {
    return 'Terjadi konflik pembaruan data bersamaan. Muat ulang data lalu coba lagi.';
  }

  return extracted || fallback;
}
