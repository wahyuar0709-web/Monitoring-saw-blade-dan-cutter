# UI_UX_REDESIGN_ROADMAP.md — Roadmap Implementasi Terkendali (Phase 3 -> Phase 4)

**Referensi Aturan:** `AGENTS.md` Bagian I (Pasal 1–5) & Bagian II (Pasal 7, 15.4, 15.5, 19)  
**Prinsip Eksekusi:** Perubahan dijalankan dalam **5 batch kecil terkendali** setelah disetujui eksplisit oleh pengguna. Setiap batch wajib menjaga 100% logika domain (`ACTIVITY_RULES`, `regrindJourney`, `regrindRequests`, `firestoreService`, `firestore.rules`, `firebase-blueprint.json`, sanitasi XLSX, dan antrean `PENDING_SYNC`) dan diakhiri verifikasi `npm run lint` + `npm run build` + `npm run test:unit`.

---

## Ringkasan Pemetaan Temuan Audit ke Batch Implementasi

| Batch | Fokus Utama | Issue ID Diselesaikan | Estimasi File Terdampak |
|---|---|---|---|
| **Batch 1** | Fondasi Design Token, Fokus Keyboard, & `Modal.tsx` Aksesibel | `A11Y-01`, `A11Y-04` (fondasi), `SLOP-05` (CSS), `SLOP-06` (token/modal), `RESP-02` (CSS) | `src/index.css`, `index.html`, `src/components/Modal.tsx`, `src/hooks/useDialogA11y.ts` *(baru bila perlu)* |
| **Batch 2** | Shell, Navigasi Mobile, & Kejujuran PWA Non-Overlay | `RESP-03`, `RESP-04`, `RESP-05` (safe-area), `A11Y-02` (shell), `SLOP-05` (shell) | `src/App.tsx`, `src/components/PWAControls.tsx`, `src/components/LoginScreen.tsx` |
| **Batch 3** | Migrasi Dialog, Label Form (`htmlFor`), Ikon, & Aksesibilitas Inti | `A11Y-02`, `A11Y-03`, `A11Y-04`, `A11Y-06`, `A11Y-07`, `SLOP-04`, `SLOP-06`, `SLOP-07` | `src/components/QrLabelModal.tsx`, `OrderJourneyModal.tsx`, `PurchaseRequisitionModal.tsx`, `StockOpnamePanel.tsx`, `ScanPage.tsx`, `RegrindRequestsPage.tsx`, `RegrindOrdersPage.tsx` |
| **Batch 4** | Alternatif Kartu Mobile (`md:hidden`) & Target Sentuh Tabel Padat | `RESP-01`, `RESP-02`, `RESP-05` (tab/PR), `A11Y-02`/`A11Y-03`/`A11Y-06` halaman tabel | `src/pages/StockStatusPage.tsx`, `ToolUnitsPage.tsx`, `MovementLogPage.tsx`, `MonitoringPage.tsx`, `MasterDataPage.tsx`, `AdminPage.tsx`, `ProblemActionPage.tsx`, `QueuesPage.tsx` |
| **Batch 5** | Identitas Produk Dashboard & Penyelarasan Tipografi >= 12px | `SLOP-01`, `SLOP-02`, `SLOP-03`, `A11Y-05` | `src/components/ExecutiveUI.tsx`, `src/pages/DashboardPage.tsx`, sapuan akhir `text-[9-11px]` |

---

## Rincian Per Batch

### Batch 1 — Fondasi Design Token, `:focus-visible`, Kontras, & `Modal.tsx`
- **File Target:** `src/index.css`, `index.html`, `src/components/Modal.tsx`
- **Cakupan Perubahan:**
  1. Tambahkan token CSS semantik (`--text-primary`, `--text-secondary`, `--status-*`) pada `:root` dan `.dark` di `src/index.css`.
  2. Bersihkan gradient radial `.exec-sidebar-bg` & glow `.exec-btn-primary` / `.exec-nav-active` menjadi warna solid Cobalt Industri (`#1D4ED8` / `#2563EB`) dengan kontras teks terjamin.
  3. Tambahkan aturan global `:focus-visible` beroutline 2px kontras tinggi (`#2563EB` terang, `#38BDF8` gelap) dan naikkan `table thead th` dari `11px` ke `12px`.
  4. Perbarui rule `@media (max-width: 767px)` di `src/index.css` untuk menjamin target sentuh nyaman (`min-height: 40px`) pada tombol kontrol/pagination selain checkbox/radio, plus utilitas `safe-bottom`.
  5. Perluas `src/components/Modal.tsx` agar mendukung `size` (`sm`, `md`, `lg`, `xl`, `drawer`), `closeDisabled`, *focus trap* (`Tab`/`Shift+Tab`), dan *focus restoration* ke elemen pemicu saat ditutup.
  6. Selaraskan `<meta name="theme-color" content="#0B1220" />` di `index.html` dengan manifest `vite.config.ts`.
- **Invarian Terjaga:** Aturan cetak `.pr-table` & `@media print` tetap utuh; `vite.config.ts` tidak disentuh.
- **Verifikasi Batch 1:** `npm run lint && npm run build && npm run test:unit`.

---

### Batch 2 — Shell Responsif, Navigasi Mobile, & Strip Offline Non-Overlay
- **File Target:** `src/App.tsx`, `src/components/PWAControls.tsx`, `src/components/LoginScreen.tsx`
- **Cakupan Perubahan:**
  1. Hapus tombol `Scan QR` ganda di topbar kanan mobile (`App.tsx:495-502`); tambahkan tombol pembuka drawer `Menu` di kiri atas mobile dengan `aria-label="Buka menu navigasi"` agar selaras dengan tombol tutup `X` di drawer.
  2. Hapus `backdrop-blur` pada drawer, header, bottom nav, kartu Status Cepat, toast, dan modal iOS `PWAControls.tsx`.
  3. Tambahkan padding `pb-[env(safe-area-inset-bottom)]` pada bottom nav mobile dan ubah teks nav dari `text-[10px]` ke `text-xs` (`12px`).
  4. Ubah `OfflineIndicator` (`PWAControls.tsx`) menjadi strip non-overlay di dalam `<main>` atau tepat di bawah header shell (`App.tsx`) agar tidak pernah menutupi tombol bawah di mobile.
  5. Migrasikan dialog `logoutConfirm` & `editNameOpen` di `App.tsx` ke `Modal.tsx` (menambah `aria-labelledby`, `htmlFor` pada input nama, `aria-label` tombol tutup, dan fokus trap).
  6. Ganti indikator panah Unicode `↗` di `LoginScreen.tsx` dengan ikon `ExternalLink` (`lucide-react`).
- **Invarian Terjaga:** Hash routing (`#/<page>/<unitId>`, `STAGE:`, `ORDER:`, `AGING`), RBAC menu sidebar, dan deteksi status offline (`useOnlineStatus`) tidak berubah.
- **Verifikasi Batch 2:** `npm run lint && npm run build && npm run test:unit`.

---

### Batch 3 — Alur Operasional Inti (`ScanPage`, `RegrindRequests`, `RegrindOrders`) & Modal Khusus
- **File Target:** `src/pages/ScanPage.tsx`, `src/pages/RegrindRequestsPage.tsx`, `src/pages/RegrindOrdersPage.tsx`, `src/components/OrderJourneyModal.tsx`, `src/components/PurchaseRequisitionModal.tsx`, `src/components/QrLabelModal.tsx`, `src/components/StockOpnamePanel.tsx`
- **Cakupan Perubahan:**
  1. Migrasikan seluruh modal di `ScanPage` (1), `RegrindRequestsPage` (3), `RegrindOrdersPage` (6), serta lengkapi `OrderJourneyModal`, `PurchaseRequisitionModal`, dan `QrLabelModal` dengan `aria-labelledby`, *focus trap*, *focus restore*, dan `aria-label` pada seluruh tombol ikon `X`/pagination.
  2. Hubungkan seluruh `<label>` pada form transaksi, tiket asah, buat/edit order, kirim/terima parsial, dan selisih dengan `htmlFor` + `id`.
  3. Tambahkan pesan validasi inline (`aria-describedby` + `aria-invalid`) untuk kesalahan input di `ScanPage` dan validasi URL foto (`isSafeHttpUrl`) di `RegrindRequestsPage`.
  4. Tambahkan tampilan kartu/daftar mobile di `OrderJourneyModal` (menggantikan tabel 6 kolom mentah di layar `<640px`), petunjuk gulir horizontal di `PurchaseRequisitionModal` untuk mobile, serta ubah `<h1>` di dalam `PurchaseRequisitionModal.tsx:579` menjadi `<h2>`.
  5. Ganti simbol Unicode (`✓`, `★`, `⚠`) dan placeholder `animate-pulse` (`QrLabelModal.tsx:119`) dengan komponen `lucide-react` & placeholder statis.
  6. Perbaiki kontras warna mode terang (`text-emerald-700`, `text-amber-800`, `text-red-700`, `text-slate-600`) dan hilangkan `focus:outline-none` tanpa ring pengganti.
- **Invarian Terjaga:** State machine `ACTIVITY_RULES`, `getEligibleTicketTools`, alur Non-BC `SKIPPED`, dialog konfirmasi `Catat Log`, antrean offline `PENDING_SYNC`, dan pratinjau cetak A4 RDI-A-CG-01 tetap identik.
- **Verifikasi Batch 3:** `npm run lint && npm run build && npm run test:unit`.

---

### Batch 4 — Kartu Mobile (`md:hidden`) & Aksesibilitas Halaman Data Padat
- **File Target:** `src/pages/StockStatusPage.tsx`, `src/pages/ToolUnitsPage.tsx`, `src/pages/MovementLogPage.tsx`, `src/pages/MonitoringPage.tsx`, `src/pages/MasterDataPage.tsx`, `src/pages/AdminPage.tsx`, `src/pages/ProblemActionPage.tsx`, `src/pages/QueuesPage.tsx`
- **Cakupan Perubahan:**
  1. Tambahkan tampilan kartu mobile (`md:hidden`) + tabel desktop (`hidden md:block`) yang rapi pada `StockStatusPage`, `ToolUnitsPage` (termasuk pemilihan unit untuk cetak QR), `MovementLogPage`, `MonitoringPage` (tab Vendor), `MasterDataPage`, dan `AdminPage`.
  2. Perbesar target sentuh tombol pagination, tombol ikon hapus/refresh (`MasterDataPage`, `ToolUnitsPage`, `AdminPage`, `QueuesPage`, `ProblemActionPage`), dan pastikan baris tab di `MasterDataPage`/`AdminPage` dapat digulir rapi pada lebar `360px`.
  3. Tambahkan `aria-label` pada seluruh filter `<select>`, checkbox pilih unit/status aktif, serta tombol ikon (`ChevronLeft/Right`, `Trash2`, `RefreshCw`, `X`), dan migrasikan 2 modal + 1 drawer (`ToolUnitsPage`, `AdminPage`) ke pola modal ber-`aria-labelledby` + `focus-trap`.
  4. Perbaiki kontras mode terang pada seluruh badge/angka status dan tambah teks/ikon pendamping di samping warna pada metrik `Lewat SLA` / `Discrepancy` / `Max Regrind`.
- **Invarian Terjaga:** Query cursor `MovementLogPage`, `exportRowsToXlsx` (`sanitizeExcelRows`), `updateToolUnitMeta`, `registerToolUnitsBatch`, RBAC role editing, Audit Log append-only, dan integrasi Google Sheets tetap utuh.
- **Verifikasi Batch 4:** `npm run lint && npm run build && npm run test:unit`.

---

### Batch 5 — Identitas Control Tower Dashboard, Konsolidasi Metrik, & Sapuan Tipografi
- **File Target:** `src/components/ExecutiveUI.tsx`, `src/pages/DashboardPage.tsx`
- **Cakupan Perubahan:**
  1. Ubah `GradientKpiCard` (`ExecutiveUI.tsx`) menjadi kartu metrik industrial berpermukaan netral `--surface-bg` dengan penanda status terfokus dan hover interaktif **hanya** saat `onClick` aktif (menghapus hover pada kartu pasif dan gradien pelangi).
  2. Konsolidasikan informasi berulang di `DashboardPage.tsx` (hapus pengulangan angka yang sama antara kartu ringkasan dan kartu *Operational Health* di bawah halaman, rapikan susunan 3 zona: Perhatian Segera -> Alur 6 Tahap SOP -> Tabel/Grafik Analisis).
  3. Ubah navigasi klik baris di tabel Dashboard (`1758`, `1842`) menjadi kontrol `<button>` semantik di dalam sel agar dapat diakses penuh via keyboard.
  4. Ganti simbol Unicode (`● KRITIS`, `↑`, `↓`) dan sapu sisa `text-[9px]`/`text-[10px]`/`text-[11px]` di Dashboard & halaman lain menjadi minimal `text-xs` (`12px`), tetap mempertahankan satuan `hari` dan `tabular-nums`.
- **Invarian Terjaga:** Logika `buildRegrindJourney`, batas `fetchMovementLogs(450)`, `cycleStartSource` jujur, deep-link `STAGE:<stage>` / `ORDER:<orderId>` / `AGING`, serta aturan cetak tetap tidak berubah.
- **Verifikasi Akhir (Phase 5 Validation):**
  - `npm run lint` (`tsc --noEmit`)
  - `npm run build` (`vite build`)
  - `npm run test:unit` (`vitest run tests/unit`)
  - `npm run test:rules` (dijalankan bila `java >= 21` tersedia; jika tidak, dicatat eksplisit sebagai **UNVERIFIED**)
  - Pembuatan laporan Phase 5 (`IMPLEMENTATION_REPORT.md`, `REGRESSION_AUDIT.md`, `FINAL_UI_UX_AUDIT.md`) sesuai `AGENTS.md`.
