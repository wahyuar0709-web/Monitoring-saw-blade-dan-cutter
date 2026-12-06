# UREM_02_IMPLEMENTATION_REPORT.md

**Task:** `PHASE 4 — UREM-02 ONLY` (Batch `identNr` Integrity & Offline Movement Snapshot)  
**Target Reference:** `wahyuar0709-web/Monitoring-saw-blade-dan-cutter` (`UREM-01` baseline)  
**Status:** **COMPLETED — STOPPED BEFORE `UREM-03` (Awaiting Review & Approval)**

---

## 1. Baseline Test Results (Phase 0, Sebelum Perubahan)

Seluruh pemeriksaan baseline `UREM-01` dijalankan sebelum modifikasi source code:

| Pemeriksaan | Perintah | Hasil | Durasi |
| --- | --- | --- | --- |
| Unit Tests | `bun run test:unit` | `2` file, `33/33` passed | `645ms` |
| Firestore Rules Emulator (`demo-bladetrack`) | `bun run test:rules` | `2` file, `27/27` passed (`19` RBAC + `8` F-01 reproduction) | `17.69s` |
| TypeScript Check | `npm run lint` (`tsc --noEmit`) | Exit `0` (`0` error) | — |
| Production Build | `npm run build` (`vite build`) | Exit `0` (`2574` modules) | `2.27s` |

---

## 2. Root Cause

1. **Duplikasi `identNr` pada Registrasi Multi-Unit (`src/pages/ToolUnitsPage.tsx:308`):**
   - Pada `handleRegister`, ekspresi `identNr: batchPreviewIds.length === 1 ? newIdentNr.trim() : newIdentNr.trim()` memiliki cabang `true` dan `false` yang identik.
   - Input modal `Ident Nr / Serial` juga tetap aktif saat `Qty > 1`, sehingga nilai `newIdentNr` disalin ke hingga 50 unit fisik yang seharusnya memiliki serial unik.
2. **Hilangnya `toolCode` dan `specificationSnapshot` pada Draft Offline (`src/lib/offlineQueue.ts`, `src/pages/ScanPage.tsx`, `src/pages/QueuesPage.tsx`):**
   - Interface `OfflineMovementDraft` di `src/lib/offlineQueue.ts` tidak memiliki field `toolCode` maupun `specificationSnapshot`.
   - `ScanPage.tsx` (`handleCommit` jalur offline) tidak menyimpan `unit.toolCode` dan `spec?.specification` ke IndexedDB saat koneksi terputus.
   - `QueuesPage.tsx` (`syncSingleDraft` dan rendering daftar antrean) selalu melakukan lookup ulang ke `toolUnits` dan `toolTypeMap` master saat sinkronisasi, sehingga perubahan master spesifikasi di jeda waktu offline atau keterbatasan cache lokal menghilangkan akurasi historis `specificationSnapshot` pada `movementLogs`.

---

## 3. Files Modified / Added

### Source Code Dimodifikasi / Ditambahkan
1. `/src/lib/toolRegistration.ts` *(baru)* — Helper murni `resolveBatchRegistrationIdentNr` dan `buildRegisterUnitInputs` untuk membangun payload registrasi batch tanpa duplikasi `identNr`.
2. `/src/pages/ToolUnitsPage.tsx` *(dimodifikasi)* — Menggunakan `buildRegisterUnitInputs` pada `handleRegister` serta menonaktifkan + memberi keterangan pada input `Ident Nr` saat `batchPreviewIds.length > 1`.
3. `/src/lib/offlineQueue.ts` *(dimodifikasi)* — Menambahkan `toolCode?: string` dan `specificationSnapshot?: string` pada `OfflineMovementDraft`, serta helper `normalizeOfflineDraft` dan `resolveOfflineDraftSnapshot`; diterapkan pada `listOfflineDrafts` dan `saveOfflineDraft`.
4. `/src/pages/ScanPage.tsx` *(dimodifikasi)* — Menyimpan `toolCode: unit.toolCode` dan `specificationSnapshot: spec?.specification || ''` saat membuat draft offline.
5. `/src/pages/QueuesPage.tsx` *(dimodifikasi)* — Menggunakan `resolveOfflineDraftSnapshot` saat sinkronisasi (`syncSingleDraft`) dan tampilan kartu antrean offline (dengan indikator eksplisit apabila snapshot dan fallback sama-sama kosong).

### Unit Test & Laporan Ditambahkan
6. `/tests/unit/toolRegistration.test.ts` *(baru)* — `4` unit tests untuk registrasi single-unit & multi-unit `identNr`.
7. `/tests/unit/offlineQueue.test.ts` *(baru)* — `6` unit tests untuk serialisasi `OfflineMovementDraft`, kompatibilitas draft lama, prioritas snapshot tersimpan, fallback aman, dan empty state.
8. `/UREM_02_IMPLEMENTATION_REPORT.md` *(baru)* — Laporan implementasi `UREM-02`.

*(Zero dependency baru ditambahkan ke `package.json` / `bun.lock`.)*

---

## 4. Detail Perubahan `identNr`

- **`src/lib/toolRegistration.ts`:**
  - `resolveBatchRegistrationIdentNr(unitCount, rawIdentNr)`: mengembalikan `(rawIdentNr || '').trim()` hanya ketika `unitCount === 1`; selain itu (termasuk `unitCount > 1` atau `<= 0`) selalu mengembalikan `''`.
  - `buildRegisterUnitInputs(config)`: menghasilkan array payload `RegisterUnitPayload[]` untuk setiap `unitId` dengan `identNr` dari `resolveBatchRegistrationIdentNr`, mempertahankan `toolCode`, `purchaseDate`, `specMatches`, `mismatchDetail`, `remark`, `pic`, dan `specificationSnapshot`.
- **`src/pages/ToolUnitsPage.tsx`:**
  - `handleRegister` memanggil `buildRegisterUnitInputs(...)` dan mengeksekusi `registerNewToolUnit(payload)` untuk setiap item (alur transaksi, `movementLogs`, `problemActions` mismatch, dan `writeAudit` tidak berubah).
  - Input modal `Ident Nr / Serial` pada `ToolUnitsPage.tsx` otomatis disabled ketika `batchPreviewIds.length > 1` dengan teks bantu bahwa `Ident Nr` dikosongkan otomatis untuk batch > 1 unit dan dapat diisi per unit melalui `Edit Info`. Nilai state `newIdentNr` tetap tidak hilang jika pengguna menurunkan `Qty` kembali ke `1`.

---

## 5. Detail Perubahan Offline Snapshot

- **`src/lib/offlineQueue.ts`:**
  - Menambahkan field opsional `toolCode?: string` dan `specificationSnapshot?: string` pada `OfflineMovementDraft`.
  - `resolveOfflineDraftSnapshot(draft, toolUnits, toolTypeMap)` mengembalikan `{ toolCode, specificationSnapshot, source: 'STORED' | 'FALLBACK' | 'EMPTY' }` dengan urutan prioritas:
    1. **`STORED`**: jika `draft.specificationSnapshot` tersimpan dan tidak kosong, gunakan nilai snapshot tersimpan (tidak ditimpa oleh master terbaru).
    2. **`FALLBACK`**: jika snapshot tidak tersedia (`undefined` atau kosong), cari `resolvedToolCode` dari `draft.toolCode` atau `toolUnits.find(u => u.unitId === draft.unitId)?.toolCode`, lalu baca `toolTypeMap[resolvedToolCode]?.specification`.
    3. **`EMPTY`**: jika fallback lokal tidak tersedia, kembalikan `specificationSnapshot: ''` tanpa membuat nilai palsu.
- **`src/pages/ScanPage.tsx`:**
  - Saat offline (`saveOfflineDraft`), menyimpan `toolCode: unit.toolCode` dan `specificationSnapshot: spec?.specification || ''`.
- **`src/pages/QueuesPage.tsx`:**
  - `syncSingleDraft` mengirim `specificationSnapshot: snapshot.specificationSnapshot` dari `resolveOfflineDraftSnapshot(...)` ke `executeMovementTransaction`.
  - Tampilan daftar draft offline menampilkan `({toolCode · }specificationSnapshot)` bila tersedia, atau `({toolCode · }spesifikasi belum tersedia)` bila `snapshot.specificationSnapshot` kosong.

---

## 6. Compatibility dengan Draft IndexedDB Lama

- `DB_VERSION` (`1`) dan object store `pending_movements` tetap dipertahankan tanpa migrasi destruktif atau penghapusan draft lama.
- `toolCode` dan `specificationSnapshot` bersifat opsional (`?`) pada tipe `OfflineMovementDraft`.
- `listOfflineDrafts` dan `saveOfflineDraft` menormalkan record melalui `normalizeOfflineDraft`, sehingga draft lama dari IndexedDB yang belum memiliki `toolCode` / `specificationSnapshot` dibaca tanpa error (`undefined`) dan disinkronkan menggunakan jalur fallback `resolveOfflineDraftSnapshot`.
- Jika draft lama berasal dari unit yang tidak ada di cache `toolUnits` maupun `toolTypeMap`, nilai `specificationSnapshot` dikirim sebagai `''` (sama seperti perilaku aman tanpa nilai palsu).

---

## 7. Test Baru dan Hasilnya

- `tests/unit/toolRegistration.test.ts` (**`4/4` passed**):
  1. Single-unit registration mempertahankan dan men-trim `identNr`.
  2. Multi-unit registration tidak menggandakan `identNr` (tetap `''` pada seluruh unit).
  3. Batch registration mempertahankan payload lain (`mismatchDetail`, `remark`, `specificationSnapshot`, `unitId`) dengan benar.
  4. Input `identNr` kosong/whitespace dan daftar `unitIds` kosong ditangani aman.
- `tests/unit/offlineQueue.test.ts` (**`6/6` passed**):
  1. Serialisasi & round-trip `OfflineMovementDraft` mempertahankan `toolCode` dan `specificationSnapshot` di IndexedDB.
  2. Pembacaan draft IndexedDB lama tanpa `toolCode` dan `specificationSnapshot` berjalan kompatibel.
  3. Snapshot tersimpan (`STORED`) diprioritaskan di atas spesifikasi master `toolTypeMap` yang telah berubah.
  4. Snapshot tersimpan tetap dipakai meskipun unit tidak ditemukan di array `toolUnits` lokal.
  5. Draft lama tanpa snapshot melakukan fallback aman via `draft.toolCode` maupun lookup `toolUnits`.
  6. Ketika snapshot maupun fallback tidak tersedia, fungsi mengembalikan `specificationSnapshot: ''` dan `source: 'EMPTY'` tanpa nilai palsu.

---

## 8. Regression Test Results (Phase 4, Setelah Perubahan)

| Pemeriksaan | Perintah | Hasil | Durasi | Catatan |
| --- | --- | --- | --- | --- |
| Unit Tests | `bun run test:unit` | **`4` file, `43/43` passed** | `969ms` | `33` baseline + `10` baru (`UREM-02`) |
| Rules Emulator | `bun run test:rules` | **`2` file, `27/27` passed** | `17.84s` | Seluruh `19` RBAC + `8` reproduksi `F-01-A..H` tidak berubah |
| TypeScript Check | `npm run lint` | **Exit `0`** | — | `tsc --noEmit` bersih |
| Production Build | `npm run build` | **Exit `0`** | `1.84s` | `2575` modules + PWA SW |

---

## 9. Risiko yang Masih Tersisa (Di Luar Scope `UREM-02`)

- **Registrasi batch non-atomik (`UREM-06`):** `handleRegister` pada `ToolUnitsPage.tsx` masih menjalankan loop sekuensial `registerNewToolUnit`; kegagalan pada unit ke-*k* meninggalkan unit `0..k-1` tersimpan (sengaja belum diubah sampai `UREM-06`).
- **Siklus koneksi IndexedDB (`UREM-06`):** `offlineQueue.ts` belum menutup handle `IDBDatabase` (`db.close()`) setelah transaksi selesai (dijadwalkan pada `UREM-06`).
- **Input `identNr` per-unit saat batch:** Batch multi-unit sengaja mengosongkan `identNr` saat registrasi; pengguna mengisi nomor seri unik per unit melalui drawer `Edit Info` bila diperlukan.
- **Celah keamanan baseline `firestore.rules` (`F-01-A..H`):** Masih tetap terbuka sesuai aturan isolasi `UREM-02` hingga `UREM-05` disetujui.

---

## 10. Konfirmasi Batasan Perubahan

Dikonfirmasi tidak ada perubahan pada:
- `/firestore.rules`
- Workflow transaksi `firestoreService.ts` / `ACTIVITY_RULES` / `movementLogs` schema / `approvalRequests`
- Role permissions & `systemSettings`
- Query / pagination
- Konfigurasi PWA (`vite.config.ts`, `index.html`)
- `UREM-03` s.d. `UREM-11`
- Git commit atau push tidak dijalankan.
