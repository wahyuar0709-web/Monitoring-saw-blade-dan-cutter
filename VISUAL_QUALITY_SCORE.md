# VISUAL_QUALITY_SCORE.md — Evaluasi Kualitas Visual & Backlog Prioritas

**Referensi Aturan:** `AGENTS.md` Bagian II (Pasal 16, 18, 19)  
**Prinsip Penilaian:** Jujur, berbasis bukti statis terverifikasi, tanpa inflasi skor.

---

## 1. Kartu Skor 12 Dimensi (`1–10`)

| # | Dimensi | Skor | Justifikasi Berbasis Bukti Terverifikasi |
|---|---|---|---|
| 1 | **Product Identity** | **6 / 10** | Domain alat potong (*Unit_ID*, PR A4 `RDI-A-CG-01`, label QR, diagram 7 fase SOP) kuat secara fungsional, tetapi shell & dashboard masih didominasi estetika generik template SaaS (5 kartu KPI gradien pelangi, blob radial sidebar `.exec-sidebar-bg`, gradien tombol `#06B6D4→#2563EB`). |
| 2 | **Visual Hierarchy** | **5 / 10** | Skala heading ada (`Plus Jakarta Sans` + `tabular-nums`), namun terlalu banyak informasi yang sama diulang (Sidebar Status Cepat, 5 KPI gradien, 6-tahap perjalanan, daftar aksi & Operational Health) serta 227 label mikro `9px–11px` membuat mata sulit menangkap prioritas terpenting. |
| 3 | **Typography** | **5 / 10** | Pemilihan 3 keluarga font (`Plus Jakarta Sans`, `Public Sans`, `JetBrains Mono`) tepat dan `.tabular-nums` konsisten; namun 227 pemakaian `text-[9px]`–`text-[11px]` termasuk di navigasi bawah mobile (`10px`) dan header tabel (`11px`) melemahkan keterbacaan lapangan. |
| 4 | **Layout** | **6 / 10** | Struktur shell sidebar + area kanvas bersih dan batas `max-w-[1440px]` rapi di desktop, tetapi `DashboardPage` (2.069 baris) dan `AdminPage` memanjang vertikal karena duplikasi blok serta 6 area masih memaksa tabel 8–13 kolom horizontal tanpa struktur ringkas. |
| 5 | **Spacing** | **6 / 10** | Konsistensi spasi dasar baik (`p-4`/`p-6`, gap grid rapi) dan tidak memakai `border-l-4` maupun kartu bertumpuk ekstrem, namun tombol modal/pagination sering memakai padding sempit (`p-1`, `py-1.5`) sementara bagian atas Dashboard terlalu padat kartu. |
| 6 | **Color** | **5 / 10** | Palet mode gelap (`#0B1220` / `#111B2E`) solid dan konsisten secara nuansa, namun di mode terang `#FFFFFF` terdapat kontras rendah pada teks semantik `amber-500`, `emerald-500`, `red-500`, `slate-400`, serta penggunaan warna jenuh pada 5 KPI gradien dan literal hex tersebar ratusan kali. |
| 7 | **Components** | **5 / 10** | Ada `Modal.tsx` bersama yang cukup rapi (`aria-labelledby`, `useEscapeKey`), tetapi **21 dialog ditulis ulang inline** dengan variasi gaya dan tanpa focus trap; simbol Unicode (`●`, `✓`, `★`, `⚠`, `↑↓`) bercampur dengan `lucide-react`; `QrLabelModal` memakai `animate-pulse`. |
| 8 | **Navigation** | **6 / 10** | Pengelompokan 3 grup menu sidebar jelas (`Operasional`, `Pengasahan & Kontrol`, `Master & Sistem`) dan deep-link preset `#orders` berjalan baik; namun di mobile terdapat **2 tombol `Scan QR` bersamaan** (header kanan + bottom nav tengah) serta tombol buka/tutup drawer berada di posisi berlawanan. |
| 9 | **Interaction** | **6 / 10** | Guard `busy`/`saving` mencegah double-submit dan `useEscapeKey` konsisten di modal, serta offline queue jujur memakai `PENDING_SYNC`; namun `.exec-kpi-card:hover` memberi efek hover interaktif pada kartu statis (`<div>`) dan validasi ScanPage masih bergantung pada toast sementara. |
| 10 | **Responsive UX** | **5 / 10** | `RegrindRequestsPage`, `RegrindOrdersPage`, dan `MonitoringPage` (Mesin) sudah baik di mobile, tetapi **6 tabel padat lain** (`MovementLog`, `StockStatus`, `ToolUnits`, `Monitoring` Vendor, `MasterData`, `Admin`) dan `OrderJourneyModal` tidak punya tampilan kartu mobile serta banyak tombol sekunder/pagination `< 40px`. |
| 11 | **Accessibility** | **4 / 10** | Keunggulan ada pada `role="dialog" aria-modal="true"` dan `useEscapeKey`, tetapi `focus-visible` hanya ada di 1 tempat (`ExecutiveUI.tsx:57`) vs 7 `focus:outline-none`, `0` dari `121` `<label>` memakai `htmlFor`, `15+` tombol ikon tanpa `aria-label`, `<tr>` clickable tanpa keyboard handler, dan kontras mode terang bermasalah. |
| 12 | **Performance** | **6 / 10** | Ketergantungan ringan, Workbox SW + offline queue dirancang rapi, dan query log dibatasi (`450`/`150` log). Namun 3 halaman sangat besar (`>1.800–2.160` baris), belum ada code-splitting `React.lazy`, dan `backdrop-blur` muncul di 7 elemen overlay/sticky. |

**Rata-Rata Keseluruhan Saat Ini:** **5.4 / 10** *(Operasional inti berjalan kokoh dan aman secara domain, tetapi UI/UX & aksesibilitas belum memenuhi standar Control Tower industri bebas AI-slop dan WCAG 2.2 AA).*

---

## 2. Ringkasan Temuan Terklasifikasi (`P0`–`P3`)

- **P0 (Kegagalan Fungsional/Usabilitas Kritis):** **0 temuan** *(seluruh state machine `ACTIVITY_RULES`, keamanan transaksi Firestore, sanitasi Excel, validasi URL, dan antrean offline `PENDING_SYNC` utuh).*
- **P1 (Masalah Pengalaman Pengguna / Aksesibilitas Utama — 7 temuan):**
  - `SLOP-02`: 227 pemakaian mikro-tipografi `9px–11px`.
  - `RESP-01`: 6 area tabel padat (8–13 kolom) + 1 modal tanpa alternatif kartu mobile.
  - `RESP-02`: Target sentuh `<40px` pada tombol sekunder, pagination (`p-1`), dan ikon tabel.
  - `A11Y-01`: Ketiadaan `focus-visible` global & adanya `focus:outline-none` tanpa pengganti.
  - `A11Y-02`: 15+ tombol ikon (`X`, `ChevronLeft/Right`, `Trash2`, `RefreshCw`) tanpa `aria-label`.
  - `A11Y-03`: 0 dari 121 `<label>` menggunakan `htmlFor` + kontrol filter/checkbox tabel tanpa label terakses.
  - `A11Y-04`: 21 dialog inline tanpa `aria-labelledby`, serta seluruh modal tanpa *focus trap* & *focus restoration*.
  - `A11Y-06`: Kontras warna rendah di mode terang (`amber-500`, `emerald-500`, `slate-400`, `red-500`) + status angka hanya mengandalkan warna.
- **P2 (Inkonsistensi Visual, Responsif, & Interaksi Menengah — 8 temuan):**
  - `SLOP-01` (KPI gradien pelangi + hover kartu non-interaktif), `SLOP-03` (duplikasi metrik Dashboard/Sidebar), `SLOP-05` (blob sidebar & 7 `backdrop-blur`), `SLOP-06` (duplikasi modal & literal hex + `animate-pulse`), `RESP-03` (duplikasi CTA Scan QR mobile), `RESP-04` (potensi tumpang tindih `OfflineIndicator` mobile), `RESP-05` (`safe-area-inset-bottom`, tab wrapping, scroll cue PR 1020px), `A11Y-05` (`<tr>` clickable tanpa keyboard), `A11Y-07` (validasi form masih mengandalkan toast).
- **P3 (Penyempurnaan Minor — 2 temuan):**
  - `SLOP-04` (Unicode `●`, `✓`, `★`, `⚠`, `↑↓` diganti `lucide-react`), `SLOP-07` (`<h1>` ganda di dalam modal PR), plus catatan teknis `theme-color` HTML vs manifest (`#070D24` vs `#0B1220`) & `autoprefixer` di `package.json`.

---

## 3. Urutan Prioritas Rekomendasi untuk Phase 3 & Phase 4

1. **Batch 1 — Fondasi Aksesibilitas & Design Token (`src/index.css`, `Modal.tsx`)**:
   - Tambahkan token warna semantik & kontras WCAG AA (light & `.dark`), fokus ring `:focus-visible` global, perluas `Modal.tsx` dengan *focus trap* + *focus restore* + `closeDisabled`.
2. **Batch 2 — Perbaikan Aksesibilitas Form, Label, Ikon, & Dialog**:
   - Migrasikan 21 modal inline ke `Modal.tsx`, tambah `aria-label` di 15+ tombol ikon, asosiasikan `<label htmlFor>` + `id`, dan beri kontrol keyboard pada baris navigasi Dashboard.
3. **Batch 3 — Responsif Mobile & Navigasi (`App.tsx` & 6 Halaman Tabel)**:
   - Hapus duplikasi tombol Scan QR header mobile, tambah `safe-area-inset-bottom`, besarkan target sentuh pagination/aksi mobile ke `>=40px`, dan tambah tampilan kartu `md:hidden` untuk `StockStatus`, `ToolUnits`, `MovementLog`, `Monitoring` Vendor, dan `OrderJourneyModal`.
4. **Batch 4 — Identitas Produk Industrial & Penghapusan AI-Slop (`DashboardPage`, `ExecutiveUI`, Tipografi)**:
   - Naikkan ukuran tipografi operasional minimum ke `12px`, ubah `GradientKpiCard` & sidebar ke estetika Control Tower industrial kontras tinggi tanpa blob/glow/hover palsu, konsolidasikan duplikasi metrik Dashboard, dan ganti simbol Unicode dengan `lucide-react`.

---

## 4. Item Tidak Terverifikasi (*UNVERIFIED Disclosure*)

Sesuai `AGENTS.md` Pasal 7.4 dan 18, item berikut **belum dapat diverifikasi** pada lingkungan eksekusi saat ini dan **tidak diklaim lulus**:
1. **Live Browser Visual & Computed DOM Audit**: Screenshot aktual pada viewport `360px`, `768px`, dan `1440px`, pengujian kamera QR ZXing nyata, pengujian pembaca layar (NVDA/VoiceOver), serta pengukuran rasio kontras piksel terender.
2. **Service Worker Offline Runtime**: Perilaku cache Workbox pada build produksi di perangkat seluler (dev server menggunakan `safe-dev-sw-stub` agar HMR iframe aman).
3. **Firestore Security Rules Suite (`npm run test:rules`)**: Memerlukan `java >= 21` untuk Firestore Emulator yang tidak terpasang di container ini.
