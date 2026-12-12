# DESIGN_DIRECTION.md — Arah Desain Produk & Standar Visual BladeTrack (Phase 3)

**Referensi Aturan:** `AGENTS.md` Bagian II (Pasal 6, 8, 9, 10, 11, 12, 13, 14, 15.3)  
**Dasar Audit:** `UI_UX_BASELINE.md`, `ANTI_SLOP_AUDIT.md`, `RESPONSIVE_AUDIT.md`, `ACCESSIBILITY_AUDIT.md`, `VISUAL_QUALITY_SCORE.md`  
**Status:** Rencana Desain Phase 3 — **Menunggu persetujuan pengguna sebelum implementasi Phase 4.**

---

## 1. Kepribadian Desain Produk (*Product Design Personality*)

BladeTrack bukan aplikasi SaaS pemasaran ataupun dashboard eksekutif generik; BladeTrack adalah **Control Tower Industri & PWA Operasional Gudang (*Shop-Floor Tool Lifecycle System*)**.

| Karakteristik | Arah yang Ditetapkan | Alasan Kecocokan Produk (`AGENTS.md` Pasal 9) |
|---|---|---|
| **Tegas & Kontras Tinggi** | Permukaan datar terstruktur dengan border hairline, tanpa efek neon/blur/gradien pelangi | Operator di lantai gudang & pencahayaan pabrik harus menangkap status `KRITIS`, `OVERDUE`, `SIAP PAKAI`, dan `SCRAP` dalam sekejap tanpa silau. |
| **Presisi & Terlacak** | Monospasi teratur untuk `Unit_ID`, `Order_ID`, `Cycle_ID`, dan `tabular-nums` untuk seluruh durasi (`hari`) & kuantitas | Kesalahan 1 digit pada `Unit_ID` atau kuantitas stok dapat menyebabkan salah kirim ke vendor atau penghentian mesin produksi. |
| **Cepat & Nyaman di Ponsel** | Target sentuh minimal `40px` pada mobile, kartu ringkas untuk tabel padat, satu CTA Scan QR utama di ibu jari | Transaksi harian di lapangan (`ScanPage`, `ToolUnitsPage`, `RegrindRequestsPage`) paling sering dijalankan dari smartphone dengan satu tangan. |
| **Jujur Secara Operasional** | Tidak ada status palsu, tidak ada hover palsu pada elemen statis, dan status antrean offline (`PENDING_SYNC`) selalu transparan | Kepercayaan antara Warehouse, Operator, SPV, Vendor, dan Auditor bergantung pada akurasi jejak audit. |

---

## 2. Identitas Visual & Strategi Warna (*Color Strategy*)

### 2.1 Menghapus Pola AI-Slop dari Shell & KPI
- **Sidebar & Aksi Primer**:
  - Hapus dua lapisan *radial neon glow* cyan/indigo pada `.exec-sidebar-bg` (`src/index.css:55-60`), ganti dengan gradasi vertikal slate-navy bersih yang solid (`#0B1324` → `#0F172A` / `.dark #060B16`).
  - Ganti gradien `#06B6D4 → #2563EB` dan bayangan menyala pada `.exec-nav-active` dan `.exec-btn-primary` dengan warna aksi primer industri yang konsisten dan terjamin kontras teks putihnya: **Cobalt Industri `#1D4ED8`** (`hover: #1E40AF`, dark: `#2563EB`), serta indikator aktif sidebar dengan latar gelap-kontras tinggi dan aksen penanda teks/ikon jelas.
  - Hapus 7 penggunaan `backdrop-blur` (`App.tsx`, `Modal.tsx`, `PWAControls.tsx`), ganti dengan permukaan solid atau opasitas bersih (`bg-white/95` / `bg-slate-950/60`) agar lebih ringan di perangkat Android pabrik dan lebih tajam terbaca.
- **Kartu KPI Dashboard (`ExecutiveUI.tsx`)**:
  - Hapus 5 gradien pelangi penuh (`blue`, `green`, `purple`, `orange`, `teal`) dan orb lingkaran putih.
  - Gunakan **Industrial KPI Card** berlatar permukaan netral `--surface-bg` (`border` hairline `--surface-border`), ikon kotak membulat netral/beraksen tipis, angka besar `font-display tabular-nums`, dan aksen warna semantik **hanya** untuk kondisi yang butuh perhatian (`KRITIS` / `Overdue` / `Perlu Tindakan`).
  - Batasi efek `:hover` (`translateY`) **hanya** pada kartu yang benar-benar bisa diklik (`onClick` terpasang / `<button>`), bukan `<div className="exec-kpi-card">` pasif.

### 2.2 Token Semantik Terpusat & Kontras WCAG 2.2 AA (`src/index.css`)
Tambahkan token semantik terpadu di `:root` dan `.dark` agar tidak mengulang literal hex (`#111B2E`, `#0B1220`, `#1E2D45`) ratusan kali dan memastikan seluruh teks normal memenuhi kontras `>= 4.5:1`:
- **Teks Sekunder**: `--text-primary` (`#0F172A` / `#F1F5F9`), `--text-secondary` (`#475569` / `#CBD5E1`), `--text-muted` (`#475569` di light, `#94A3B8` di dark — hilangkan `text-slate-400` di atas `#FFFFFF`).
- **Status Semantik Kontras Tinggi (Light vs Dark)**:
  - **Sukses / Aman / `SIAP PAKAI`**: teks `text-emerald-700 dark:text-emerald-400`, chip `bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800/60`.
  - **Peringatan / Tipis / `MENUNGGU`**: teks `text-amber-800 dark:text-amber-300`, chip `bg-amber-50 text-amber-900 border-amber-200 dark:bg-amber-950/60 dark:text-amber-200 dark:border-amber-800/60` (menggantikan `text-amber-500` / `text-amber-600` yang pucat di putih).
  - **Kritis / Overdue / `SCRAP` / Error**: teks `text-red-700 dark:text-red-400`, chip `bg-red-50 text-red-800 border-red-200 dark:bg-red-950/60 dark:text-red-300 dark:border-red-800/60`.
  - **Informasi / `DIPAKAI` / Vendor**: teks `text-blue-700 dark:text-sky-400` dan `text-indigo-700 dark:text-indigo-300`.
- **Aturan Anti Warna Tunggal**: Setiap angka peringatan (mis. `Lewat SLA`, `Discrepancy`, `Max Regrind`) wajib disertai label/badge atau ikon `lucide-react` di samping warna teksnya.

---

## 3. Strategi Tipografi & Hirarki Informasi

- **Keluarga Font Tetap**: Pertahankan `Plus Jakarta Sans` (`font-display`), `Public Sans` (`font-sans`), dan `JetBrains Mono` (`font-mono`) + `.tabular-nums`.
- **Lantai Ukuran Minimum (`SLOP-02`)**:
  - Teks isi utama, input form, sel tabel utama, dan teks modal: `13px–14px` (`text-[13px]` / `text-sm`).
  - Label field, header tabel (`thead th`), sub-keterangan, badge status, dan navigasi bawah mobile: **minimal `12px` (`text-xs`)**. Hapus seluruh pemakaian `text-[9px]`, `text-[10px]`, dan `text-[11px]` pada antarmuka operasional interaktif (`227` kemunculan saat ini).
  - *Pengecualian Terkontrol*: Templat cetak fisik kertas A4 di dalam `.pr-print-sheet` (`PurchaseRequisitionModal.tsx`) tetap mempertahankan ukuran cetak presisi agar tata letak 1 halaman A4 landscape tidak bergeser saat dicetak (`window.print()`).
- **Hirarki Dashboard Overview (`SLOP-03`)**:
  Susun `DashboardPage` menjadi 3 zona berurutan tanpa pengulangan kartu yang sama:
  1. **Zona 1 — Perhatian Segera & Kondisi Operasional**: Strip/ringkasan maksimal 4–5 KPI esensial berbasis keputusan (*Unit Dipakai*, *Stok Kritis/Tipis*, *Menunggu/Proses Asah*, *Overdue & Masalah Terbuka*), masing-masing dengan sub-teks alasan & tautan aksi langsung.
  2. **Zona 2 — Alur Perjalanan Pengasahan (6 Tahap SOP)**: Tetap pertahankan alur 6 tahap `buildRegrindJourney` (inti kontrol order BladeTrack) dengan label minimal `12px` dan angka `tabular-nums`.
  3. **Zona 3 — Detail Tindakan & Analitik**: Grafik tren + tabel antrean tindak lanjut (dengan tombol aksi keyboard-accessible) dan performa vendor, menghapus kartu `Operational Health` yang hanya mengulang status dari Zona 1 & sidebar.

---

## 4. Strategi Komponen & Ikonografi

### 4.1 Konsolidasi Komponen Dialog (`Modal.tsx` sebagai Sumber Tunggal)
- Perluas `src/components/Modal.tsx` agar mendukung:
  - `size`: `'sm' | 'md' | 'lg' | 'xl' | 'drawer-right' | 'print'` (mengakomodasi modal konfirmasi kecil hingga drawer `ToolUnitsPage` dan `OrderJourneyModal` / `PurchaseRequisitionModal`).
  - `closeDisabled?: boolean` (untuk menjaga guard `!busy` / `!saving` selama transaksi Firestore berjalan).
  - **Focus Management WCAG 2.2 AA**: Simpan elemen aktif sebelum dialog terbuka, pindahkan fokus awal ke dalam panel modal saat terbuka, terapkan *focus trap* (`Tab` / `Shift+Tab` berputar di dalam modal), dan kembalikan fokus ke tombol pemicu saat modal tertutup.
  - Wajib `aria-labelledby` otomatis (terhubung ke heading `<h2>`, jangan pernah merender `<h1>` ganda di dalam modal seperti `PurchaseRequisitionModal.tsx:579`).
- Migrasikan **21 deklarasi `role="dialog"` inline** secara bertahap untuk memakai `Modal.tsx` atau wrapper konsistennya.

### 4.2 Ikonografi & Umpan Balik (`lucide-react` Tunggal)
- Ganti seluruh glif Unicode/emoji (`●`, `✓`, `★`, `⚠`, `↑`, `↓`, `↗`) dengan komponen `lucide-react` berseragam ukuran (`h-3.5 w-3.5` / `h-4 w-4`) + `aria-hidden="true"` bila berdampingan dengan teks, atau dot CSS `h-2 w-2 rounded-full` + teks status.
- Hapus `animate-pulse` di `QrLabelModal.tsx:119`, ganti dengan placeholder statis berikon QR & keterangan `"Membuat stiker QR..."`.
- Lengkapi validasi form dengan pesan error inline terhubung ke input via `aria-describedby` + `aria-invalid="true"` pada `ScanPage`, `RegrindRequestsPage`, `ToolUnitsPage`, dan `RegrindOrdersPage`.

---

## 5. Strategi Navigasi, Responsif, & Aksesibilitas

### 5.1 Shell & Navigasi Mobile (`src/App.tsx`, `src/components/PWAControls.tsx`)
- **Hapus Duplikasi `Scan QR` di Header Mobile (`RESP-03`)**: Karena tombol tengah bottom nav sudah khusus untuk `Scan`, hilangkan tombol `Scan QR` di topbar kanan mobile (`App.tsx:495-502`) dan letakkan tombol `Menu` drawer di sisi kiri topbar mobile agar buka-tutup drawer konsisten di bagian atas.
- **Safe-Area & Non-Overlapping Offline Banner (`RESP-04`, `RESP-05`)**:
  - Tambahkan kompensasi `env(safe-area-inset-bottom)` pada bottom navigation bar (`App.tsx:570`) dan padding konten bawah `<main>`.
  - Pindahkan `OfflineIndicator` dari `fixed bottom-16` ke strip status non-overlay di bagian atas area konten (di bawah sticky header, sejajar banner peringatan batas muat) agar tidak pernah menutupi tombol simpan atau pagination di layar ponsel.
  - Samakan `<meta name="theme-color">` di `index.html:12` dengan `theme_color` manifest PWA di `vite.config.ts:53` (`#0B1220`).

### 5.2 Tabel Padat -> Kartu Mobile Terstruktur (`RESP-01`, `RESP-02`)
- Gunakan pola dual-view responsif (`hidden md:block` untuk `<table>` desktop + `md:hidden` untuk daftar kartu operasional terstruktur) pada:
  1. `StockStatusPage.tsx` (kartu per `toolCode` menonjolkan `SIAP`, `DIPAKAI`, `SS`, dan level `KRITIS/TIPIS/AMAN`).
  2. `ToolUnitsPage.tsx` (kartu per `Unit_ID` lengkap dengan checkbox pilih label QR, status, mesin/rak, umur asah, dan tombol detail/QR berukuran sentuh nyaman).
  3. `MovementLogPage.tsx` (kartu per transaksi: Tanggal, `Unit_ID`, Aktivitas, Mesin/Remark, `Cycle_ID`, PIC).
  4. `MonitoringPage.tsx` (tab Vendor: kartu metrik per vendor menggantikan tabel 8 kolom di mobile).
  5. `MasterDataPage.tsx` & `AdminPage.tsx` (kartu ringkas mobile untuk tabel master/pengguna/audit agar tab & baris aksi tidak terhimpit).
  6. `OrderJourneyModal.tsx` (daftar unit berformat ringkas di layar sempit alih-alih tabel 6 kolom).
- **Target Sentuh Minimum**: Perluas aturan mobile di `src/index.css` dan kelas tombol agar pagination, tombol tutup, tombol hapus, filter tab, dan tombol aksi modal memiliki area ketuk nyaman minimal `40px × 40px` di viewport `<768px`.

### 5.3 Standar Keyboard & ARIA Global (`A11Y-01` s.d. `A11Y-05`)
- Aturan CSS `:focus-visible` terpusat di `@layer base` `src/index.css` dengan ring kontras tinggi pada mode terang & gelap; hapus `focus:outline-none` yatim.
- Asosiasikan seluruh **121 `<label>`** ke kontrol form dengan `React.useId()` / `htmlFor` + `id`, dan berikan `aria-label` pada seluruh filter `<select>`, input pencarian/checkbox tabel, serta seluruh tombol ikon saja (`X`, `ChevronLeft/Right`, `Trash2`, `RefreshCw`, `Pencil`).
- Ubah baris navigasi pada tabel `DashboardPage.tsx` (`1758`, `1842`) agar dipicu dari elemen `<button type="button">` interaktif di dalam sel, bukan mengandalkan `<tr onClick>` tanpa dukungan keyboard.
