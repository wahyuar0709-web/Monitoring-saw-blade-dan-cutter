# BladeTrack — Upgrade & Hardening Validation Report (UREM-03 s.d. UREM-11)

## Ringkasan Eksekutif

Upgrade menyeluruh BladeTrack (`UREM-03` hingga `UREM-11`) selesai diterapkan dan diverifikasi terhadap **TypeScript strict mode**, **50 unit tests**, **29 Firestore Rules Emulator tests (seluruh 10 role + reproduksi eksploitasi Fase 3.5)**, serta **build produksi subpath `/bladetrack/`**.

---

## Ringkasan Perubahan per Area

1. **Firestore Rules & Paired State Integrity (`UREM-05`, `UREM-07`)**
   - Dihapusnya hardcoded `BOOTSTRAP_ADMIN_EMAIL` di client (`src/lib/firebase.ts`, `src/context/AppContext.tsx`) maupun `firestore.rules`. Admin hanya valid berdasarkan dokumen aktif `users/{uid}` (`role: 'ADMIN'`, `active: true`).
   - Mutasi status `toolUnits` wajib berpasangan (*paired batch/transaction*) dengan `movementLogs` via `lastTransactionId` + `existsAfter`/`getAfter`, memblokir bypass `SCRAP`, penurunan `regrindCount`/`lifeNo`, maupun bypass `requireSpvApproval`.
   - `PRODUCTION_LEADER` dipisahkan ke `canCreateTicket()` (`regrindRequests` creation only) dan dikeluarkan dari `isOperator()`.
   - `systemSettings` hanya dapat ditulis oleh `ADMIN` dan `WAREHOUSE_SPV` (`isSpv()`).
   - `auditLogs` hanya dapat dibaca oleh `ADMIN`, `WAREHOUSE_SPV`, dan `AUDITOR`; hanya role operasional & dokumen (`isOperator() || isDocEditor()`) yang dapat menambah entri `auditLogs` dengan `actorUid == request.auth.uid`.
   - Invarian `regrindOrders` (`qtySent == unitIdsSent.size()`, `qtyReceived == unitIdsReceived.size()`, `qtyReceived <= qtySent`, serta penguncian field komplain `problemActions` & pins `approvalRequests.payload`).

2. **Atomicity, Idempotency & Query Deterministik (`UREM-03`, `UREM-04`, `UREM-06`)**
   - `recordToolMovement` mendukung `intentTxId` dan normalisasi status `ALREADY_COMMITTED` pada replay antrean offline serta deteksi konflik SPV (`CONFLICT`).
   - Operasi massal (`registerToolUnitsBatch`, `batchSendRegrindUnits`, `batchReceiveRegrindUnits`, `markOrderDiscrepancy`) dikemas ke dalam transaksi/batch terpotong (`MAX_TX_CHUNK = 6`) yang menulis `toolUnits`, `movementLogs`, `regrindOrders`, dan `problemActions` secara atomik; `DISCREPANCY` legacy unlinked otomatis membuka tiket `problemActions`.
   - Seluruh query berurutan deterministik (`orderBy`), dilengkapi pagination kursor (`MovementLogPage`, `fetchAllToolUnitsPaged`) dan chunked `documentId() in` pada `importFullMigrationBatched`, serta komposit indeks di `firestore.indexes.json`.
   - `src/lib/errors.ts` (`formatUserError` + `ErrorBoundary`) menghapus kebocoran JSON `authInfo`/`providerInfo` ke pengguna.

3. **Keamanan Ekspor Excel, Performa Konteks, PWA & Kualitas Kode (`UREM-08` s.d. `UREM-11`)**
   - Seluruh 8 pemanggil `xlsx` dimigrasikan ke wrapper `src/lib/excel.ts` berbasis lazy-loaded `exceljs` dengan sanitasi *formula injection*; paket `xlsx` beserta dependensi server tidak terpakai telah dihapus dari `package.json`.
   - `AppContext` menambahkan targeted domain refreshers (`refreshUnits`, `refreshOrders`, `refreshRequests`, `refreshProblems`, `refreshApprovals`, `refreshSettings`, `refreshMasters`) dan `DashboardPage` menampilkan banner error eksplisit saat pemuatan log gagal.
   - Modal aksesibel bersama (`src/components/Modal.tsx`), `index.html` & `vite.config.ts` aman untuk deploy subpath (`VITE_BASE_PATH`), serta `tsconfig.json` mengaktifkan `"strict": true`, `"noUnusedLocals": true`, `"noUnusedParameters": true`.

---

## Hasil Verifikasi

| Pemeriksaan | Perintah | Hasil |
|---|---|---|
| TypeScript Strict Check | `npm run lint` (`tsc --noEmit`) | **Lulus (0 error)** |
| Unit Tests | `bun run test:unit` | **Lulus (6 file, 50/50 tests)** |
| Security Rules Emulator | `bun run test:rules` | **Lulus (2 file, 29/29 tests)** |
| Vulnerability Audit | `bun audit` | **Bebas `xlsx` (`0` kerentanan app Excel/SheetJS)** |
| Subpath PWA Build | `VITE_BASE_PATH=/bladetrack/ npm run build` | **Lulus (`dist/sw.js` bebas `data/` & `assets/aistudio/`, `exceljs` terpisah sebagai lazy chunk)** |

---

## Catatan Deployment Produksi

- Perubahan pada `firestore.rules` dan `firestore.indexes.json` telah tervalidasi penuh di Firestore Rules Emulator lokal, dan **belum di-deploy** ke proyek Firebase produksi sampai Anda siap melakukan rilis/cutover (`firebase deploy --only firestore:rules,firestore:indexes`).
