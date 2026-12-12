# ANTI_SLOP_AUDIT.md — Audit Standar Anti-AI-Slop & Kualitas Visual

**Referensi Aturan:** `AGENTS.md` Bagian II (Pasal 8, 9, 10, 14, 17)  
**Metodologi:** Uji Tujuan (*Purpose Test*) & Uji Identitas Produk (*Product Identity Test*) terhadap seluruh komponen dan halaman aktif BladeTrack.

---

## 1. Evaluasi Dua Uji Inti (`AGENTS.md` Pasal 8)

1. **Test A — Purpose Test**: Sebagian besar fitur BladeTrack (timeline SOP pengasahan, konfirmasi `Catat Log`, antrean `PENDING_SYNC`, cetak PR resmi, label QR) memiliki tujuan operasional yang jelas. Namun pada **Dashboard Overview**, **Sidebar Shell**, dan beberapa **kartu/modal**, terdapat elemen yang gagal uji tujuan karena menduplikasi angka yang sama di 4–6 area, menampilkan animasi hover pada kartu yang tidak dapat diklik, serta membungkus data dalam gradien dekoratif dan `backdrop-blur`.
2. **Test B — Product Identity Test**: BladeTrack seharusnya memancarkan karakter *Industrial / Warehouse Control Tower* — tegas, kontras tinggi di pencahayaan gudang, padat informasi secara terstruktur, dan cepat dipindai. Saat ini halaman seperti `DashboardPage` dan shell `App.tsx` masih membawa estetika *template SaaS generik*: gradien pelangi 5 warna (`blue`, `green`, `purple`, `orange`, `teal`) dengan orb lingkaran putih (`GradientKpiCard`), glow radial cyan-indigo di sidebar (`.exec-sidebar-bg`), dan tombol gradien cyan-biru (`.exec-btn-primary`, `.exec-nav-active`).

---

## 2. Daftar Temuan Audit Anti-AI-Slop (`P0`–`P3`)

### `SLOP-01` — Kartu KPI Gradien Pelangi & Hover Palsu pada Kartu Non-Interaktif
- **Screen / Component:** `src/components/ExecutiveUI.tsx:6-78`, `src/index.css:97-106`, `src/pages/DashboardPage.tsx:990-1043`
- **Evidence:**
  - `KPI_GRADIENTS` menerapkan 5 gradien penuh berwarna jenuh (`blue`, `green`, `purple`, `orange`, `teal`) + orb lingkaran putih `h-12 w-12 rounded-full bg-white/95` + shadow berwarna (`shadow-[0_8px_20px_-6px...]`).
  - `.exec-kpi-card:hover` selalu menerapkan `transform: translateY(-2px); filter: brightness(1.03);` meskipun `GradientKpiCard` dirender sebagai `<div>` (misalnya saat prop `onClick` tidak diberikan atau kartu hanya informasional).
- **Problem Description:** Pola gradien pelangi 5-kartu adalah ciri klasik template dashboard AI generik yang mengaburkan mana metrik yang benar-benar abnormal (mis. stok kritis vs informasi biasa). Selain itu, efek angkat *hover* pada elemen tanpa aksi klik memberi sinyal interaktif palsu (*false affordance*, melanggar `AGENTS.md` Pasal 14).
- **User Impact:** Pengguna gudang tidak dapat langsung membedakan kondisi darurat (`KRITIS` / `Overdue`) dari angka informasional biasa karena semua kartu sama-sama berwarna mencolok; pengguna desktop juga terkecoh mengira semua kartu KPI dapat diklik.
- **Severity:** **P2**
- **Recommended Solution:** Ganti `GradientKpiCard` ke permukaan netral `exec-card` beridentitas industrial dengan indikator status terukur (angka utama `font-display tabular-nums`, aksen warna semantik hanya pada ikon/badge/angka kondisi abnormal), dan batasi efek `:hover` hanya ketika elemen adalah `<button>`/`onClick` aktif.
- **Potential Regression Risk:** Rendah — perubahan murni presentasional di `ExecutiveUI.tsx` dan `src/index.css`; tidak menyentuh kalkulasi angka di `DashboardPage.tsx`.

---

### `SLOP-02` — Kepadatan Mikro-Tipografi (`9px`–`11px`) Berlebihan di Lingkungan Gudang
- **Screen / Component:** Seluruh aplikasi (terverifikasi **227 kemunculan** `text-[9px]`, `text-[10px]`, `text-[11px]` via `grep -rnE "text-\[(9|10|11)px\]" src/`)
- **Evidence:** Distribusi terverifikasi per file: `DashboardPage.tsx` (38), `RegrindOrdersPage.tsx` (30), `AdminPage.tsx` (28), `OrderJourneyModal.tsx` (23), `PurchaseRequisitionModal.tsx` (19 — sebagian wajar untuk cetak A4), `RegrindRequestsPage.tsx` (19), `StockOpnamePanel.tsx` (17), `App.tsx` (11), `ToolUnitsPage.tsx` (9), `ScanPage.tsx` (7), plus `src/index.css:92` menetapkan `table thead th { font-size: 11px; }`.
- **Problem Description:** Terlalu banyak label formulir, header tabel, keterangan status, tab navigasi bawah mobile (`App.tsx:584,600` = `10px`), sub-label kartu (`OrderJourneyModal.tsx:134,140,277,283,289` = `9px`/`10px`), dan metadata penting dipaksa memakai ukuran sub-`12px` (`9px–11px`), sering dikombinasikan dengan `uppercase tracking-wider`.
- **User Impact:** Pada layar smartphone di pencahayaan pabrik/gudang yang redup atau silau, teks `9px–11px` sulit dibaca sekilas dan memaksa pengguna menyipitkan mata atau memperbesar layar.
- **Severity:** **P1**
- **Recommended Solution:** Naikkan skala minimum UI operasional ke `12px` (`text-xs`) untuk teks sekunder/label/header tabel dan `13px–14px` untuk teks isi/form utama (kecualikan hanya template cetak A4 fisik di `.pr-print-sheet` saat `@media print` / ukuran kertas tetap).
- **Potential Regression Risk:** Sedang — kenaikan ukuran teks dapat memicu pemotongan teks atau penambahan lebar kolom pada tabel padat jika tidak diimbangi penyesuaian wrapping/kartu mobile.

---

### `SLOP-03` — Duplikasi Informasi yang Sama di Banyak Area (`App.tsx` & `DashboardPage.tsx`)
- **Screen / Component:** `src/App.tsx:282-285, 370-399` & `src/pages/DashboardPage.tsx:990-1043, 1096-1298, 1610-2044`
- **Evidence:**
  - Angka *Aging*, *Tiket Asah belum dicatat*, *Problem terbuka*, dan *Order aktif* tampil berulang di: (1) badge angka navigasi sidebar (`App.tsx:282,285`), (2) kartu `Status Cepat` di bagian bawah sidebar (`App.tsx:370-399`), (3) baris 5 `GradientKpiCard` (`DashboardPage.tsx:990-1043`), (4) panel 6-tahap `buildRegrindJourney`, (5) tabel/daftar antrean tindak lanjut & `Operational Health` di bawah halaman dashboard.
- **Problem Description:** Informasi status operasional yang identik diulang di beberapa zona dengan tampilan berbeda tanpa pemisahan jelas antara *ringkasan eksekutif*, *alur SOP*, dan *antrean aksi langsung* (`AGENTS.md` Pasal 8 — *"Duplicate information presented in multiple places"*).
- **User Impact:** Kognitif pengguna terbebani saat membuka Overview (file terpanjang kedua: 2.069 baris); pengguna harus menggulung jauh untuk melihat daftar aksi nyata karena bagian atas penuh dengan kartu angka berulang.
- **Severity:** **P2**
- **Recommended Solution:** Konsolidasikan Dashboard Overview di Phase 3 agar memiliki hirarki tunggal yang tegas: (1) Strip status pengecualian/aksi cepat (*What requires attention?*), (2) Alur 6 tahap perjalanan pengasahan, (3) Analisis stok/vendor/tren yang tidak berulang. Pertahankan *Status Cepat* sidebar hanya bila ringkas tanpa menduplikasi pesan yang sudah ada di badge navigasi.
- **Potential Regression Risk:** Rendah hingga Sedang — seluruh agregasi data `buildRegrindJourney` dan filter deep-link ke `units`/`orders`/`stock` harus tetap dipertahankan.

---

### `SLOP-04` — Simbol Unicode/Emoji Menggantikan Ikon Sistem (`lucide-react`)
- **Screen / Component:** `DashboardPage.tsx:1810`, `ScanPage.tsx:988, 1067`, `RegrindOrdersPage.tsx:1896`, `LoginScreen.tsx:110`, `ExecutiveUI.tsx:71-72`
- **Evidence:**
  - `DashboardPage.tsx:1810`: `'● KRITIS'`, `'● TIPIS'`, `'● AMAN'`
  - `ScanPage.tsx:988`: `' ✓ Kompatibel'`
  - `ScanPage.tsx:1067`: `{isUnitOrder ? '★ ' : ''}`
  - `RegrindOrdersPage.tsx:1896`: `⚠ Max Regrind (${u.regrindCount}/${maxR})`
  - `LoginScreen.tsx:110`: tautan/indikator `↗`
  - `ExecutiveUI.tsx:71-72`: `↑` dan `↓`
- **Problem Description:** Mencampur glif Unicode teks dengan sistem ikon vektor `lucide-react` yang sudah terpasang menghasilkan ukuran, ketebalan garis, dan perataan vertikal yang tidak seragam lintas perangkat/OS (`AGENTS.md` Pasal 14).
- **User Impact:** Tanda peringatan seperti `⚠` tampil sebagai emoji berwarna di beberapa perangkat Android/iOS sehingga merusak konsistensi visual profesional.
- **Severity:** **P3**
- **Recommended Solution:** Ganti simbol-simbol status/aksi tersebut dengan komponen `lucide-react` (`AlertTriangle`, `Check`, `Star`, `ArrowUp`, `ArrowDown`, `ExternalLink`) atau indikator titik CSS (`h-2 w-2 rounded-full`) dengan teks jelas.
- **Potential Regression Risk:** Sangat Rendah — perubahan lokal pada JSX render label tanpa memengaruhi nilai data/ekspor.

---

### `SLOP-05` — Dekorasi Sidebar Neon, Gradien Tombol Generik, & `backdrop-blur` Berlebihan
- **Screen / Component:** `src/index.css:55-77`, `src/App.tsx:370, 469, 478, 570, 612`, `src/components/Modal.tsx:38`, `src/components/PWAControls.tsx:43`
- **Evidence:**
  - `.exec-sidebar-bg` (`src/index.css:55-60`) menggunakan dua lapisan `radial-gradient` cyan/indigo di bagian bawah sidebar.
  - `.exec-nav-active` dan `.exec-btn-primary` (`src/index.css:62-77`) memakai gradien cyan-biru `#06B6D4 → #2563EB` dengan glow bayangan `rgba(37, 99, 235, 0.35)`.
  - `backdrop-blur` muncul di **7 lokasi** (kartu status sidebar, backdrop drawer mobile, topbar sticky, bottom nav mobile, kontainer toast, `Modal.tsx:38`, `PWAControls.tsx:43`).
- **Problem Description:** Efek blur dan glow cyan-ungu di sidebar serta tombol utama menambah kompleksitas komposisi GPU tanpa meningkatkan keterbacaan di perangkat mobile pabrik (*low/mid-range Android*) dan memberi kesan tema SaaS dekoratif generik.
- **User Impact:** Kontras teks tombol gradien cyan (`#06B6D4` di sisi kiri dengan teks putih `#FFFFFF`) berpotensi menurunkan keterbacaan di sisi kiri tombol, sementara blur pada overlay dan sticky bar menambah beban render mobile.
- **Severity:** **P2**
- **Recommended Solution:** Gunakan warna primer solid berkarakter industrial dengan kontras terjamin (mis. biru navy/cobalt solid `#1D4ED8` / `#1E40AF` untuk `.exec-btn-primary` dan indikator aktif sidebar yang tegas), ganti sidebar dengan permukaan slate-navy bersih tanpa blob radial, serta gunakan permukaan solid/semi-transparan bersih tanpa `backdrop-blur` berlapis.
- **Potential Regression Risk:** Rendah — hanya kelas gaya global di `src/index.css` dan utilitas Tailwind di `App.tsx`/`Modal.tsx`.

---

### `SLOP-06` — `animate-pulse` pada Placeholder QR & Duplikasi Inline Modal + Hex Literal
- **Screen / Component:** `src/components/QrLabelModal.tsx:119`, seluruh halaman (21 modal inline), dan literal hex tersebar (`#111B2E`, `#0B1220`, `#1E2D45`)
- **Evidence:**
  - `QrLabelModal.tsx:119`: `<div className="h-36 w-36 bg-slate-100 animate-pulse rounded" />` saat QR masih dibuat.
  - `role="dialog"` ditulis inline sebanyak **21 kali** di luar `Modal.tsx`.
  - Kelas seperti `dark:bg-[#111B2E]`, `dark:border-[#1E2D45]`, `dark:bg-[#0B1220]` diulang puluhan kali di `App.tsx`, `RegrindOrdersPage.tsx`, `RegrindRequestsPage.tsx`, `ToolUnitsPage.tsx`, `AdminPage.tsx`, `MasterDataPage.tsx`, `ScanPage.tsx`.
- **Problem Description:** Efek `animate-pulse` tidak membawa informasi progres yang jelas (`AGENTS.md` Pasal 8), sedangkan duplikasi 21 deklarasi modal dan ratusan literal hex menyalahi tata kelola Design System & Code Integrity (Pasal 10 & 14).
- **User Impact:** Perilaku modal (padding, header, tombol batal, tutup klik luar, fokus keyboard) tidak seragam antar halaman; pemeliharaan tema terang/gelap rawan inkonsisten.
- **Severity:** **P2**
- **Recommended Solution:** Perluas `Modal.tsx` untuk seluruh kebutuhan dialog aplikasi (mendukung ukuran `sm/md/lg/xl`, `closeDisabled`, footer aksi, dan focus trap), konsolidasikan token permukaan di `src/index.css`, dan ganti `animate-pulse` di `QrLabelModal` dengan indikator pemuatan statis/spinner dengan label `"Membuat QR..."` yang menghormati `prefers-reduced-motion`.
- **Potential Regression Risk:** Sedang pada konsolidasi 21 modal — perlu diuji per layar agar state reset dan submit form tetap utuh.

---

### `SLOP-07` — `h1` Ganda di Dalam Modal Cetak & Inkonsistensi Struktur Judul Halaman
- **Screen / Component:** `src/components/PurchaseRequisitionModal.tsx:579`, `src/pages/DashboardPage.tsx`, `src/pages/AdminPage.tsx`
- **Evidence:** `PurchaseRequisitionModal.tsx:579` merender `<h1 className="flex-1 text-center text-xl font-bold tracking-wide text-black">` di dalam dialog preview, sementara halaman latar belakang (`RegrindOrdersPage.tsx:622`) sudah memiliki `<h1>`.
- **Problem Description:** Menempatkan `<h1>` di dalam dialog pratinjau membuat struktur dokumen memiliki dua heading level-1 sekaligus pada DOM aktif.
- **User Impact:** Pengguna pembaca layar (*screen reader*) bingung menentukan konteks utama halaman vs dialog modal.
- **Severity:** **P3**
- **Recommended Solution:** Ubah judul di dalam pratinjau formulir `PurchaseRequisitionModal.tsx:579` menjadi `<h2>` (atau elemen `<div>` ber-styling cetak identik) tanpa mengubah tampilan cetak A4.
- **Potential Regression Risk:** Nol — tampilan visual cetak tidak berubah bila kelas CSS ukuran/tebal dipertahankan.
