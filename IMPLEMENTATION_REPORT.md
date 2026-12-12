# IMPLEMENTATION_REPORT.md — Laporan Implementasi UI/UX, Responsif & Aksesibilitas (Phase 4 -> Phase 5)

**Referensi Tata Kelola:** `AGENTS.md`, `DESIGN_DIRECTION.md`, `UI_UX_REDESIGN_ROADMAP.md`  
**Cakupan Eksekusi:** Seluruh Batch 1–5 (23 file kode sumber di `src/` + `index.html`)  
**Status Build & Test:** `npm run lint` (lulus), `npm run build` / `compile_applet` (lulus), `npm run test:unit` (9 file, 61 test lulus); `npm run test:rules` dan uji DOM browser langsung berstatus **UNVERIFIED**.

---

## 1. Ringkasan Implementasi Per Batch

### Batch 1 — Fondasi Design Token, Aksesibilitas Dialog, & Tipografi
- **`src/hooks/useDialogA11y.ts` *(Baru)***: Hook terpadu untuk seluruh dialog & drawer (`Escape` terhormat saat tidak terkunci, *focus trap* `Tab`/`Shift+Tab`, *focus restoration* ke elemen pemicu saat tutup, dan kunci gulir body).
- **`src/components/Modal.tsx`**: Diperluas dengan varian `size` (`sm`, `md`, `lg`, `xl`, `2xl`, `4xl`, `drawer-right`), `closeDisabled`, `headerExtra`, `closeLabel`, `aria-labelledby`, serta tombol tutup berkelas `.exec-touch` (`min 40px` di `< 768px`) dan `useDialogA11y`.
- **`src/index.css`**:
  - Penambahan token warna semantik (`--text-primary`, `--text-secondary`, `--accent-primary`, `--focus-ring`, `--surface-bg`, `--surface-muted`, `--surface-border`, `--table-head-bg`).
  - Penambahan aturan global `:focus-visible` kontras tinggi (`outline: 2px solid var(--focus-ring)`).
  - Penambahan kelas utilitas bersama `.exec-btn-primary`, `.exec-btn-secondary`, `.exec-kpi-card`, `.exec-kpi-interactive`, `.safe-bottom`, dan target sentuh mobile `.exec-touch` (`@media (max-width: 767px)`).
  - Ukuran `table thead th` dinaikkan dari `11px` ke `12px` sambil menjaga pengecualian `.pr-table` & `@media print` untuk cetak A4 Landscape.
- **`index.html`**: Menyelaraskan `<meta name="theme-color" content="#0B1220" />` dengan konfigurasi manifest PWA.

### Batch 2 — Shell Aplikasi, Navigasi Mobile, & Strip Offline Non-Overlay
- **`src/App.tsx`**:
  - Menghapus duplikasi CTA `Scan QR` di header mobile kanan; menambahkan tombol buka drawer `Menu` di kiri atas dengan `aria-label="Buka menu navigasi"` agar simetris dengan tombol tutup `X`.
  - Menghapus efek `backdrop-blur` dan gradien dekoratif di header, drawer, dan bottom nav; menambahkan `.safe-bottom` (`safe-area-inset-bottom`) serta menaikkan label nav bawah dari `10px` ke `text-xs` (`12px`).
  - Memasang `useDialogA11y` pada mobile drawer serta memigrasikan dialog keluar & edit nama profil ke komponen `<Modal>`.
- **`src/components/PWAControls.tsx`**: Mengubah `OfflineIndicator` menjadi strip informasi inline di atas area konten agar tidak menutupi tombol/navigasi bawah mobile, memigrasikan modal panduan instalasi iOS ke `<Modal>`, serta menghapus `backdrop-blur`.
- **`src/components/LoginScreen.tsx`**: Mengganti simbol panah Unicode (`↗`) dengan ikon `ExternalLink` (`lucide-react`) dan menyelaraskan kontras teks mode terang/gelap.

### Batch 3 — Alur Operasional Inti & Modal Khusus
- **`src/components/QrLabelModal.tsx`**: Migrasi ke `<Modal>`, menghapus `animate-pulse`, menyelaraskan kontras dan tombol aksi `.exec-touch`.
- **`src/components/OrderJourneyModal.tsx`**: Migrasi ke `<Modal>`, menambahkan tampilan kartu/daftar mobile (`md:hidden`) untuk ringkasan unit agar tidak memaksa gulir horizontal di smartphone.
- **`src/components/PurchaseRequisitionModal.tsx`**: Memasang `useDialogA11y`, mengganti `<h1>` ganda di dalam modal cetak menjadi `<h2>`, menambahkan petunjuk gulir horizontal di layar sempit, sambil menjaga utuh kelas `.pr-print-sheet` dan `.pr-table` untuk cetak A4 Landscape (`RDI-A-CG-01`).
- **`src/components/StockOpnamePanel.tsx`**, **`src/pages/ScanPage.tsx`**, **`src/pages/RegrindRequestsPage.tsx`**, **`src/pages/RegrindOrdersPage.tsx`**:
  - Memigrasikan seluruh dialog inline (`ScanPage`: 1, `RegrindRequestsPage`: 3, `RegrindOrdersPage`: 6) ke `<Modal>` dengan `closeDisabled` saat proses transaksi berjalan.
  - Menghubungkan `<label htmlFor>` + `id` pada form transaksi, tiket pengajuan asah, serta form order/pengiriman/penerimaan/selisih.
  - Menambahkan validasi inline (`aria-describedby`, `aria-invalid`) di `ScanPage` dan validasi URL foto (`isSafeHttpUrl`) di `RegrindRequestsPage`.
  - Mengganti simbol Unicode status dengan ikon `lucide-react` dan memperbaiki kontras warna mode terang.

### Batch 4 — Halaman Data Padat, Kartu Mobile (`md:hidden`), & Target Sentuh
- **`src/pages/StockStatusPage.tsx`**: Penambahan badge status non-warna (`LEVEL_BADGE` dengan ikon `AlertCircle`/`AlertTriangle`/`CheckCircle2` + label `KRITIS`/`TIPIS`/`AMAN`), tampilan kartu mobile `md:hidden` + tabel desktop `hidden md:block`, `aria-label` pada pencarian & filter `<select>`, dan `.exec-touch`.
- **`src/pages/MovementLogPage.tsx`**: Kartu mobile `md:hidden` + tabel desktop `hidden md:block`, `aria-label` pada input pencarian, filter aktivitas, dan tombol pagination, `.exec-touch`, serta kenaikan teks `11px` ke `text-xs`.
- **`src/pages/MonitoringPage.tsx`**: `role="tablist"`/`role="tab"`/`aria-selected` pada tab Mesin/Vendor, `<label htmlFor="monitoring-show-inactive">`, ikon `<ChevronUp />`/`<ChevronDown />` pengganti `↑`/`↓`, kartu mobile `md:hidden` untuk tabel Vendor, dan `text-xs` minimum.
- **`src/pages/QueuesPage.tsx`**: Ikon `<ArrowRight />` pengganti `→`, `aria-label` pada catatan SPV & tombol hapus draft offline, `.exec-touch`, dan kontras mode terang.
- **`src/pages/ProblemActionPage.tsx`**: Tab filter `role="tablist"`/`role="tab"`, `aria-label` pada pencarian & filter kategori, migrasi 2 modal ke `<Modal size="lg" closeDisabled={saving}>`, `htmlFor`/`id` di seluruh field form.
- **`src/pages/MasterDataPage.tsx`**: `role="tablist"` dengan `overflow-x-auto` untuk 4 tab (`Master Tools`, `Master Mesin`, `Relasi Tool–Mesin`, `Master Vendor`), kartu mobile `md:hidden` + tabel desktop pada keempat tab, migrasi 3 modal ke `<Modal>`, `aria-label` pada filter & tombol ikon hapus, `htmlFor`/`id` lengkap.
- **`src/pages/ToolUnitsPage.tsx`**: Menghapus `useEscapeKey` dan memigrasikan drawer detail (`size="drawer-right"`) serta modal registrasi unit (`size="lg"`) ke `<Modal>`; menambahkan kartu mobile `md:hidden` (termasuk checkbox pilihan QR, buka detail, cetak QR, transaksi) + tabel desktop; menambah `aria-label` pada seluruh checkbox/filter/pagination serta `aria-pressed` pada filter `Aging Overdue`; menghapus `focus:outline-none`.
- **`src/pages/AdminPage.tsx`**: Menghapus `useEscapeKey` dan memigrasikan `confirmImport` & `deleteUserTarget` ke `<Modal>`; mengganti progress bar gradien dengan `bg-[var(--accent-primary)]`; menambah `role="tablist"`/`role="tab"` dengan gulir horizontal; menghubungkan `htmlFor`/`id` pada mapping sheet, pengaturan SLA/flags, dan koreksi ID; menambahkan kartu mobile `md:hidden` pada pratinjau Audit Perubahan Google Sheets, User & Role, Audit Log, dan Koreksi ID; menambahkan `aria-label` pada input URL, pencarian audit, `<select>` role, checkbox aktif, serta tombol refresh.

### Batch 5 — Identitas Control Tower Dashboard, Konsolidasi Metrik, & Sapuan Akhir
- **`src/components/ExecutiveUI.tsx`**: Mengganti 5 kartu KPI bergradien pelangi dengan permukaan `.exec-kpi-card` bersih, garis aksen atas semantik, kontainer ikon netral, efek `.exec-kpi-interactive` khusus kartu yang memiliki `onClick`, kenaikan `11px` -> `text-xs`, ikon `<ArrowUp />`/`<ArrowDown />` (`lucide-react`), dan `RankMedal` non-glossy.
- **`src/pages/DashboardPage.tsx`**:
  - Menghubungkan `<label htmlFor>` pada filter Kategori & Brand, menghapus `focus:outline-none`, dan menyelaraskan tombol Segarkan/Cetak (`.exec-btn-secondary` + `.exec-touch`).
  - Mengganti `● KRITIS/TIPIS/AMAN` dengan titik status CSS + label teks berkontras AA, mengganti teks panah tombol (`Detail →`, `Lihat Semua Stok →`, `Diagram →`) dengan ikon `<ArrowRight />`, serta mengubah seluruh `text-[10px]`/`text-[11px]` UI menjadi `text-xs`.
  - Menambahkan `role="tablist"`/`role="tab"` pada seluruh switcher tab Dashboard, kartu mobile `md:hidden` pada 3 mode tabel bawah (`sku`, `vendor`, `brand`), dan mengganti `<tr onClick>` non-aksesibel dengan tombol semantik `<button type="button">` di dalam sel utama.
  - Mengonsolidasikan kartu duplikat *Operational Health* di kanan bawah ke dalam panel `KEPATUHAN & ANTREAN AKSI` tanpa menghilangkan ringkasan tiket tumpul, unit mendekati maks regrind, maupun tombol aksi prioritas.

---

## 2. Daftar Lengkap File Terubah / Baru

- **Baru (1 file kode):** `src/hooks/useDialogA11y.ts`
- **Diperbarui (22 file kode):**
  1. `index.html`
  2. `src/index.css`
  3. `src/App.tsx`
  4. `src/components/Modal.tsx`
  5. `src/components/PWAControls.tsx`
  6. `src/components/LoginScreen.tsx`
  7. `src/components/ExecutiveUI.tsx`
  8. `src/components/QrLabelModal.tsx`
  9. `src/components/OrderJourneyModal.tsx`
  10. `src/components/PurchaseRequisitionModal.tsx`
  11. `src/components/StockOpnamePanel.tsx`
  12. `src/pages/DashboardPage.tsx`
  13. `src/pages/ScanPage.tsx`
  14. `src/pages/ToolUnitsPage.tsx`
  15. `src/pages/StockStatusPage.tsx`
  16. `src/pages/MovementLogPage.tsx`
  17. `src/pages/RegrindRequestsPage.tsx`
  18. `src/pages/RegrindOrdersPage.tsx`
  19. `src/pages/MonitoringPage.tsx`
  20. `src/pages/ProblemActionPage.tsx`
  21. `src/pages/MasterDataPage.tsx`
  22. `src/pages/QueuesPage.tsx`
  23. `src/pages/AdminPage.tsx`
- **Tidak Diubah (Dihormati Sesuai Batasan):** `firestore.rules`, `firebase-blueprint.json`, `firebase-applet-config.json`, `vite.config.ts`, `src/types/domain.ts`, `src/lib/*`, `src/services/firestoreService.ts`, `src/hooks/useEscapeKey.ts`.

---

## 3. Hasil Verifikasi Aktual

| Pemeriksaan | Perintah / Alat | Hasil Aktual | Catatan |
|---|---|---|---|
| TypeScript Type Check | `npm run lint` (`tsc --noEmit`) & `lint_applet` | **LULUS (Exit 0)** | 0 error tipe/sintaks setelah Batch 5. |
| Production Build (Vite + PWA) | `compile_applet` (`npm run build`) | **LULUS** | Kompilasi & bundling produksi sukses. |
| Unit Test Suite | `npm run test:unit` (`vitest run tests/unit`) | **LULUS (9 file / 61 test)** | Seluruh test `domain`, `regrindJourney`, `regrindRequests`, `toolRegistration`, `offlineQueue`, `legacyAudit`, `security`, `errors`, `excel` lulus. |
| Static Pattern Sweep | `grep -rnIE` pada `src/` | **LULUS** | 0 `focus:outline-none`, 0 `animate-pulse`, 0 `window.alert/confirm/open`, 0 `●/✓/★/⚠/↗/↑/↓`, 0 `text-[9-11]px` di luar `.pr-print-sheet`. |
| Firestore Rules Emulator | `npm run test:rules` | **UNVERIFIED** | Container tidak memiliki `java >= 21` (`NO_JAVA`). |
| Live Browser & DOM Audit | Browser nyata / Playwright / NVDA | **UNVERIFIED** | Pengukuran visual piksel `360px`/`768px`/`1440px`, kontras terender, kamera ZXing, & screen reader belum dieksekusi di browser nyata. |
