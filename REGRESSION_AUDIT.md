# REGRESSION_AUDIT.md — Audit Regresi Fungsional & Domain Invariants (Phase 5)

**Referensi Aturan:** `AGENTS.md` Bagian I (Pasal 1–5) & Bagian II (Pasal 7, 14, 15.5)  
**Metode Verifikasi:** Inspeksi kode langsung, `tsc --noEmit`, `vite build`, dan `vitest run tests/unit` (61 test).

---

## 1. Status Perlindungan File & Kontrak Inti

| Area Sistem | File Terkait | Status | Bukti |
|---|---|---|---|
| State Machine & Domain Rules | `src/types/domain.ts` | **Utuh (Tidak Diubah)** | `ACTIVITY_RULES`, `getValidActivitiesForStatus`, `computeSafetyStock`, `classifyStockLevel`, `isUnitAgingOverdue` tetap identik; terverifikasi oleh `tests/unit/domain.test.ts` (28 test lulus). |
| Firestore Service & Transaksi Atomik | `src/services/firestoreService.ts` | **Utuh (Tidak Diubah)** | `executeMovementTransaction`, `batchSendRegrindUnits`, `batchReceiveRegrindUnits`, `registerToolUnitsBatch`, `updateToolUnitMeta`, append-only `movementLogs`/`auditLogs` tidak tersentuh. |
| Security Rules & Skema | `firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json` | **Utuh (Tidak Diubah)** | Zero modifikasi skema atau aturan keamanan. *(Eksekusi emulator `npm run test:rules` tetap **UNVERIFIED** karena ketiadaan Java 21).* |
| Helper Domain & Keamanan | `src/lib/*` | **Utuh (Tidak Diubah)** | `regrindJourney.ts`, `regrindRequests.ts`, `toolRegistration.ts`, `security.ts` (`sanitizeExcelRows`, `isSafeHttpUrl`), `offlineQueue.ts`, `legacyAudit.ts` tidak berubah; seluruh 33 unit test helper lulus. |
| Konfigurasi SW PWA | `vite.config.ts` | **Utuh (Tidak Diubah)** | Strategi cache Workbox dan `safe-dev-sw-stub` tetap tidak berubah. |

---

## 2. Verifikasi Alur Kerja & Perilaku UI Per Domain

1. **Hash Routing & Deep-Link (`src/App.tsx`)**:
   - `#/<page>/<unitId>`, `STAGE:PR_TO_PO`, `STAGE:EXIM_BC`, `STAGE:READY_PICKUP`, `ORDER:<orderId>`, dan `AGING` dipertahankan utuh; perubahan navigasi hanya menghapus tombol Scan QR mobile ganda di topbar serta menambahkan `.safe-bottom` dan `aria-label` tombol drawer.
2. **Transaksi Scan QR & Validasi Inline (`src/pages/ScanPage.tsx`)**:
   - Alur pemilihan unit/kamera ZXing, pemfilteran `getValidActivitiesForStatus`, guard `busy`, dukungan draft offline `PENDING_SYNC`, serta konfirmasi transaksi via `<Modal>` tetap mempertahankan handler state dan service call yang sama.
3. **Tiket Pengajuan Asah (`src/pages/RegrindRequestsPage.tsx`)**:
   - Penyaringan `getEligibleTicketTools` (alat kompatibel di `toolMachines` dan status `DIPAKAI` pada mesin terkait), validasi foto `isSafeHttpUrl`, serta dialog konfirmasi kandidat `Unit_ID` saat Warehouse menekan `Catat Log` utuh menggunakan `<Modal>`.
4. **Kontrol Order Asah, Jalur Non-BC, & Cetak PR (`src/pages/RegrindOrdersPage.tsx`, `OrderJourneyModal.tsx`, `PurchaseRequisitionModal.tsx`)**:
   - Tahapan `PR_TO_PO` -> `EXIM_BC` (otomatis `SKIPPED` bila `isOrderNonBc(order.bcType)`) -> `READY_PICKUP`, pembacaan maksimal `fetchMovementLogs(450)`, kejujuran `cycleStartSource`, serta form/print sheet A4 Landscape `.pr-print-sheet` / `.pr-table` tetap utuh.
5. **Tabel Padat, Ekspor XLSX, RBAC & Google Sheets (`StockStatusPage`, `ToolUnitsPage`, `MovementLogPage`, `MonitoringPage`, `MasterDataPage`, `ProblemActionPage`, `QueuesPage`, `AdminPage`)**:
   - Seluruh mutasi data (`updateToolUnitMeta`, `registerToolUnitsBatch`, edit master, approval SPV, sync antrean offline, update role user, koreksi ID, dan audit Google Sheets) mempertahankan pemanggilan `firestoreService` serta `exportRowsToXlsx` asli. Kartu mobile `md:hidden` hanya merepresentasikan tampilan baca/aksi yang sama pada layar kecil (`< 768px`) tanpa menggandakan logika bisnis.
6. **Dashboard Overview (`src/pages/DashboardPage.tsx`, `src/components/ExecutiveUI.tsx`)**:
   - Konsolidasi kartu *Operational Health* ke dalam `KEPATUHAN & ANTREAN AKSI` tetap menjaga `pendingTickets.length`, `agingAlerts.nearMaxRegrind.length`, tombol `primaryAction`, dan navigasi ke `problems`/`orders`.

---

## 3. Risiko & Aspek Tidak Terverifikasi (*Honest Disclosure*)

- **UNVERIFIED — Uji Emulator Security Rules (`npm run test:rules`)**: Tidak dijalankan karena container tidak memiliki runtime Java `>= 21`. Meski `firestore.rules` tidak diubah, validasi runtime emulator tidak bisa diklaim di sini.
- **UNVERIFIED — Uji Interaksi Browser & Kamera Nyata**: Alur fokus modal, scroll kartu mobile pada `360px`, cetak PR A4 pada dialog browser, dan pembacaan kamera ZXing belum diuji pada peramban langsung.
- **Catatan Teknis Minor**: File `src/hooks/useEscapeKey.ts` tetap dipertahankan di repository sesuai larangan penghapusan file tanpa persetujuan eksplisit (`AGENTS.md` Pasal 7.3), walau seluruh dialog aktif kini memakai `src/hooks/useDialogA11y.ts` melalui `<Modal>` atau hook langsung.
