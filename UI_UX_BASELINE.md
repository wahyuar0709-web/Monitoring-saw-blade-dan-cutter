# UI_UX_BASELINE.md — Phase 1 & Phase 2 Baseline Report

**Aplikasi:** BladeTrack (Control Tower & PWA Monitoring Siklus Hidup Saw Blade & Cutter)  
**Cakupan:** Phase 1 (*Understand*) + Phase 2 (*Baseline Arsitektur, Design System, Form, Tabel, & PWA*)  
**Status Perubahan Kode:** **Tidak ada kode sumber (`src/`), aturan keamanan (`firestore.rules`), atau skema database yang diubah pada tahap audit ini.**

---

## 1. Phase 1 — Ikhtisar Arsitektur & Teknologi (Verified Facts)

### 1.1 Tech Stack & Dependensi (`package.json`)
| Lapisan | Implementasi Terverifikasi | Catatan |
|---|---|---|
| Framework UI | `react` `^19.0.1`, `react-dom` `^19.0.1`, `typescript` `^7.0.2` | SPA berbasis Vite (`vite` `^8.3.0`) |
| Styling | `@tailwindcss/vite` `^4.3.3` + `src/index.css` (`@import "tailwindcss";`) | *DevDependency* `autoprefixer` `^10.4.21` terpasang meski Tailwind v4 Vite plugin memproses CSS sendiri |
| Ikon & Grafik | `lucide-react` `^0.546.0`, `recharts` `^3.11.3` | Satu library ikon + Recharts |
| QR & Ekspor | `@zxing/browser`, `@zxing/library`, `qrcode`, `exceljs` | Scan kamera + cetak stiker + ekspor XLSX |
| Backend & PWA | `firebase` `^13.4.0`, `vite-plugin-pwa` `^2.0.0` | Auth Google + Cloud Firestore + Workbox SW |
| Pengujian | `vitest` `^5.1.2`, `@firebase/rules-unit-testing` `^6.0.0` | Unit test (`tests/unit`) + Emulator rules (`tests/rules`) |

### 1.2 Entry Point, Shell, & Routing (`index.html`, `src/App.tsx`)
- `index.html:1-28`: Dokumen HTML berbahasa `id` (`<html lang="id">`), viewport dengan `viewport-fit=cover`, Google Fonts (`Plus Jakarta Sans`, `Public Sans`, `JetBrains Mono`), dan `<meta name="theme-color" content="#070D24" />`.
- `src/App.tsx:57-206`: Menggunakan **hash routing manual** (`parseHashRoute`) dengan 14 halaman valid: `dashboard`, `scan`, `units`, `stock`, `movements`, `requests`, `orders`, `machines`, `vendors`, `problems`, `master`, `approvals`, `offline-queue`, `admin`, serta parameter opsional `#<page>/<unitId>` dan penerjemah deep-link preset (`STAGE:<stage>`, `ORDER:<orderId>`, `AGING`, status stok/unit).
- `src/App.tsx:455-605`: Layout desktop memakai sidebar tetap kiri `w-[248px]` (`.exec-sidebar-bg`) dan area konten utama membulat (`md:rounded-l-[28px]`), topbar `sticky top-0 z-30 h-14`, serta pada mobile (`< md`) beralih ke drawer geser + bottom nav `fixed bottom-0 inset-x-0 z-40 h-14 grid-cols-5`.

---

## 2. Phase 1 — Peta Design System & Token (`src/index.css`, `src/components/ExecutiveUI.tsx`)

### 2.1 Token Tipografi & Warna Terverifikasi (`src/index.css:4-41`)
- **Font Family**:
  - `--font-display`: `"Plus Jakarta Sans"` (heading & angka KPI)
  - `--font-sans`: `"Public Sans"` (teks antarmuka)
  - `--font-mono`: `"JetBrains Mono"` (`Unit_ID`, kode alat, tanggal, badge monospasi)
  - Utilitas `.tabular-nums` aktif (`font-variant-numeric: tabular-nums`).
- **Token Warna CSS (`:root` vs `.dark`)**:
  - `--sidebar-bg`: `#070D24` / `#050919`
  - `--sidebar-bg-deep`: `#0B1538` / `#09112A`
  - `--canvas-bg`: `#F3F6FB` / `#0B1220`
  - `--surface-bg`: `#FFFFFF` / `#111B2E`
  - `--surface-border`: `#E5EBF4` / `#1E2D45`
  - `--table-head-bg`: `#091432` / `#081024`
- **Kelas Utilitas Bersama**: `.exec-card`, `.exec-sidebar-bg`, `.exec-nav-active`, `.exec-btn-primary`, `.exec-canvas table thead`, `.exec-kpi-card`, serta aturan print `.pr-table` & `.pr-print-sheet` (`src/index.css:44-214`).
- **Temuan Fragmentasi Token (Observed Problem)**: Token hanya mencakup 6 variabel permukaan/kanvas; warna teks, status semantik (`emerald`, `amber`, `rose`, `blue`), radius, maupun komponen permukaan sering ditulis ulang sebagai hex literal (`dark:bg-[#111B2E]`, `dark:border-[#1E2D45]`, `dark:bg-[#0B1220]`) ratusan kali di seluruh halaman.

---

## 3. Phase 1 — Peta Komponen Bersama (`src/components/`)

| Komponen | Lokasi | Peran & Status Konsistensi |
|---|---|---|
| `Modal` | `src/components/Modal.tsx:1-77` | Dialog generik dengan `role="dialog"`, `aria-modal="true"`, `aria-labelledby`, `useEscapeKey`, tombol tutup ber-`aria-label="Tutup dialog"`. **Masalah adopsi**: dari **22** elemen `role="dialog"` di seluruh `src/`, `Modal.tsx` hanya dipakai pada 3 tempat (`ProblemActionPage` 2x, `MasterDataPage` 3x via render prop/submodal); **21 deklarasi `role="dialog"` lainnya ditulis inline** tanpa `aria-labelledby` dan tanpa focus trap/restore. |
| `GradientKpiCard` | `src/components/ExecutiveUI.tsx:40-78` | Kartu metrik bergradien 5 warna (`blue`, `green`, `purple`, `orange`, `teal`) dipakai pada `DashboardPage.tsx:990-1043`. |
| `InlineSparkline` & `RankMedal` | `src/components/ExecutiveUI.tsx:80-154` | Grafik garis SVG kecil & medali peringkat top-5 di `DashboardPage.tsx`. |
| `OrderJourneyModal` | `src/components/OrderJourneyModal.tsx:1-417` | Diagram alur 7 fase order pengasahan & rincian timeline unit (maks. 450 log terbaru). |
| `PurchaseRequisitionModal` | `src/components/PurchaseRequisitionModal.tsx:1-793` | Formulir & pratinjau cetak A4 landscape Purchase Requisition (`RDI-A-CG-01`). |
| `QrLabelModal` | `src/components/QrLabelModal.tsx:1-142` | Generator & cetak stiker QR individual/batch. |
| `StockOpnamePanel` | `src/components/StockOpnamePanel.tsx:1-405` | Panel kerja Stock Opname & Audit Fisik di dalam `ScanPage`. |
| `PWAInstallButton` & `OfflineIndicator` | `src/components/PWAControls.tsx:1-101` | Tombol install PWA (termasuk modal panduan iOS) & banner status offline. |
| `LoginScreen` & `ErrorBoundary` | `src/components/LoginScreen.tsx`, `ErrorBoundary.tsx` | Gerbang autentikasi Google + status persetujuan akun + penangkap crash React. |

---

## 4. Phase 1 — Peta Alur Kerja & Halaman (`src/pages/`)

1. **`DashboardPage` (`src/pages/DashboardPage.tsx`, 2.069 baris)**: Control tower eksekutif — filter periode & pabrik/plant, 5 KPI gradien, alur perjalanan 6 tahap pengasahan (`buildRegrindJourney`), grafik tren `Recharts`, daftar aging/stok kritis/order terbuka, serta metrik kesehatan operasional.
2. **`ScanPage` (`src/pages/ScanPage.tsx`, 1.282 baris)**: Alur inti operator gudang — mode Transaksi QR (kamera ZXing + input manual `Unit_ID`) untuk 10 aktivitas `ACTIVITY_RULES` + mode Stock Opname (`StockOpnamePanel`), lengkap dengan antrean offline `PENDING_SYNC`.
3. **`ToolUnitsPage` (`src/pages/ToolUnitsPage.tsx`, 1.098 baris)**: Inventori unit individual, filter status/aging, pemilihan massal cetak label QR, drawer detail + edit metadata ringan (`updateToolUnitMeta`), dan modal registrasi unit batch (`buildRegisterUnitInputs`).
4. **`StockStatusPage` (`src/pages/StockStatusPage.tsx`, 220 baris)**: Ringkasan stok per `toolCode` vs `Safety Stock` (`KRITIS`, `TIPIS`, `AMAN`), pencarian, filter level, dan ekspor XLSX.
5. **`MovementLogPage` (`src/pages/MovementLogPage.tsx`, 333 baris)**: Riwayat transaksi *append-only*, filter aktivitas/rentang tanggal, pagination, dan ekspor XLSX.
6. **`RegrindRequestsPage` (`src/pages/RegrindRequestsPage.tsx`, 855 baris)**: Pengajuan tiket alat tumpul (filter ketat kompatibel + `DIPAKAI` per mesin via `regrindRequests.ts`), konfirmasi `Catat Log`, dan tolak tiket.
7. **`RegrindOrdersPage` (`src/pages/RegrindOrdersPage.tsx`, 2.163 baris)**: Manajemen order pengasahan vendor (`DRAFT` → `DIKIRIM` → `SELESAI`) beserta fase SOP (`PR_TO_PO` → `EXIM_BC` [skip jika Non-BC] → `READY_PICKUP`), dialog PR, kirim batch, terima parsial, catat selisih, dan hapus draft kosong.
8. **`MonitoringPage` (`src/pages/MonitoringPage.tsx`, 267 baris)**: Tab Monitoring Mesin (kartu mesin + unit terpasang `DIPAKAI`) & Performa Vendor (tabel vendor, overdue, selisih).
9. **`ProblemActionPage` (`src/pages/ProblemActionPage.tsx`, 541 baris)**: Pencatatan masalah/karat/kualitas & resolusi (`OPEN` → `IN_PROGRESS` → `CLOSED`).
10. **`MasterDataPage` (`src/pages/MasterDataPage.tsx`, 776 baris)**: CRUD Master Data (Tipe Alat, Mesin, Relasi Alat-Mesin, Vendor).
11. **`QueuesPage` (`src/pages/QueuesPage.tsx`, 419 baris)**: Antrean Approval SPV & Antrean Transaksi Offline (`PENDING_SYNC` / `NEEDS_REVIEW`).
12. **`AdminPage` (`src/pages/AdminPage.tsx`, 1.818 baris)**: Konfigurasi sistem, kelola pengguna & RBAC, Audit Log, koreksi ID, audit Google Sheets (`googleSheets.ts`), impor master/full clean, dan backup.

---

## 5. Phase 2 — Baseline PWA & Kendala Teknis

### 5.1 Konfigurasi PWA (`vite.config.ts:15-115`, `index.html:12-18`, `public/`)
- **Manifest & Aset**: Aset ikon terverifikasi di `public/` (`icon.svg`, `apple-touch-icon.png`, `pwa-192x192.png`, `pwa-512x512.png`, `pwa-maskable-512x512.png`). Workbox mem-precaching aset statis dan Google Fonts.
- **Ketidaksesuaian Minor Terverifikasi**: `index.html:12` menetapkan `<meta name="theme-color" content="#070D24" />` sedangkan `vite.config.ts:53-54` menetapkan `theme_color: '#0B1220'` dan `background_color: '#0B1220'`.
- **Dev SW Stub**: `vite.config.ts:15-44` menyertakan `safe-dev-sw-stub` agar HMR iframe preview tidak memicu error `registerDevSW`, sementara perilaku Workbox runtime penuh hanya berjalan di build produksi (`vite build` + `vite preview`).
- **Kejujuran Offline (`ScanPage.tsx:484-497`, `PWAControls.tsx:84-100`)**: Sudah jujur menandai transaksi offline sebagai `PENDING_SYNC (status resmi belum berubah)` tanpa memalsukan sinkronisasi.

### 5.2 Kendala Verifikasi & Risiko Potensial (Potential Risks)
1. **Unverified Runtime Behavior**: Lingkungan container audit ini tidak menjalankan browser interaktif (screenshot/DOM computed style/viewport fisik) dan tidak memiliki `java >= 21` untuk menjalankan `npm run test:rules`. Semua temuan audit di dokumentasi ini bersumber dari **inspeksi kode statis terverifikasi**.
2. **Risiko Regresi Sentralisasi Modal**: Karena 21 dialog dibuat inline dengan logika state berbeda (termasuk `busy`/`saving` guard saat menutup modal), konsolidasi ke `Modal.tsx` di Phase 4 wajib menjaga prop `closeDisabled` agar transaksi asinkron tidak tertutup paksa.
3. **Risiko Performa Bundle & Re-render**: `DashboardPage` (2.069 baris), `RegrindOrdersPage` (2.163 baris), dan `AdminPage` (1.818 baris) memuat seluruh logika halaman tanpa pemecahan sub-modul, dan `App.tsx` belum memakai `React.lazy` untuk halaman jarang pakai (`AdminPage`, `MasterDataPage`, `exceljs`).
