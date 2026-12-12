# RESPONSIVE_AUDIT.md — Audit Desain Responsif (Mobile, Tablet, Desktop)

**Referensi Aturan:** `AGENTS.md` Bagian II (Pasal 9, 11, 12, 14)  
**Breakpoint Diperiksa:** Mobile (`360px–430px`), Tablet (`768px–1024px`), Desktop (`>=1280px`)  
**Catatan Verifikasi:** Seluruh temuan berasal dari inspeksi kode JSX dan CSS (`src/index.css`, `src/App.tsx`, `src/pages/*`, `src/components/*`). Perilaku *viewport* dan *keyboard obstruction* di perangkat fisik belum dijalankan di browser interaktif (**UNVERIFIED**).

---

## 1. Ringkasan Kematangan Responsif per Layar

| Layar / Komponen | Mobile (`<768px`) | Tablet / Desktop (`>=768px`) | Status |
|---|---|---|---|
| Shell & Navigasi (`App.tsx`) | Bottom nav 5 tab + drawer + tombol header Scan QR | Sidebar tetap `248px` + kanvas membulat `max-w-[1440px]` | **Perlu Perbaikan (Duplikasi CTA & penempatan trigger menu)** |
| `RegrindRequestsPage` | Kartu khusus `md:hidden` (`420-531`) | Tabel `hidden md:block` (`296-417`) | **Baik (Referensi Pola)** |
| `RegrindOrdersPage` | Tata letak kartu terstruktur (`804-1071`) | Kartu terstruktur + filter header | **Baik (Pagination touch target perlu diperbesar)** |
| `MonitoringPage` | Kartu mesin (`130-201`), namun tabel vendor mentah (`204-262`) | Kartu mesin + tabel vendor 8 kolom | **Campuran (Tabel vendor butuh fallback mobile)** |
| `StockStatusPage` | Hanya `overflow-x-auto` pada tabel 12 kolom (`151-216`) | Tabel 12 kolom | **Kurang (P1)** |
| `MovementLogPage` | Hanya `overflow-x-auto` pada tabel 13 kolom (`222-282`) | Tabel 13 kolom | **Kurang (P1)** |
| `ToolUnitsPage` | Hanya `overflow-x-auto` pada tabel 9 kolom + drawer (`476-690`) | Tabel + drawer `max-w-lg` | **Kurang (P1)** |
| `MasterDataPage` | Hanya `overflow-x-auto` di ke-4 tab (`273-513`) | Tabel master | **Kurang (P1)** |
| `AdminPage` | 4 tabel mentah + tab bar sejajar judul (`620-1690`) | Tabel + kontrol pengaturan | **Kurang (P1/P2)** |
| `PurchaseRequisitionModal` | Kontainer cetak A4 `min-w-[1020px]` (`571`) dalam modal scroll | Pratinjau A4 nyaman | **P2 (Butuh petunjuk gulir / ringkasan mobile)** |

---

## 2. Daftar Temuan Audit Responsif (`P0`–`P3`)

### `RESP-01` — 5 Halaman Tabel Padat & 1 Modal Belum Memiliki Alternatif Kartu Mobile (`md:hidden`)
- **Screen / Component:**
  - `src/pages/MovementLogPage.tsx:222-282` (tabel 13 kolom)
  - `src/pages/StockStatusPage.tsx:151-216` (tabel 12 kolom)
  - `src/pages/ToolUnitsPage.tsx:476-605` (tabel 9 kolom dengan checkbox massal & aksi baris)
  - `src/pages/MonitoringPage.tsx:204-262` (tab Vendor, tabel 8 kolom)
  - `src/pages/MasterDataPage.tsx:273-513` (4 tab master data)
  - `src/pages/AdminPage.tsx:968-1011, 1418-1508, 1562-1604, 1659-1690` (audit sheet, pengguna, audit log, koreksi ID)
  - `src/components/OrderJourneyModal.tsx:338-409` (tabel unit 6 kolom di dalam modal)
- **Evidence:** Seluruh komponen tersebut hanya membungkus `<table>` dengan `overflow-x-auto`, berbeda dengan `RegrindRequestsPage.tsx:419-531` yang sudah menyediakan tampilan kartu `md:hidden` + `hidden md:block`.
- **Problem Description:** Tabel 8–13 kolom pada layar `360px–430px` memaksa pengguna menggulung horizontal berkali-kali untuk mencocokkan nama alat/unit di kolom kiri dengan status atau tombol aksi di kolom kanan (`AGENTS.md` Pasal 11.4 & 12.1).
- **User Impact:** Operator gudang di ponsel kesulitan memeriksa riwayat transaksi, memilih unit di `ToolUnitsPage`, atau membaca status stok `KRITIS` sambil menggerakkan layar ke kiri-kanan.
- **Severity:** **P1**
- **Recommended Solution:** Terapkan pola responsif yang sudah terbukti di `RegrindRequestsPage.tsx` (`hidden md:block` untuk tabel desktop, `md:hidden` untuk daftar kartu ringkas dengan label kunci, status, dan tombol aksi yang jelas) minimal pada halaman operasional harian (`StockStatusPage`, `ToolUnitsPage`, `MovementLogPage`, `MonitoringPage` tab Vendor, serta `OrderJourneyModal`).
- **Potential Regression Risk:** Sedang — pastikan fungsi checkbox pilih-semua di `ToolUnitsPage` dan aksi baris di `MasterDataPage`/`AdminPage` tetap tersinkron di kedua tampilan.

---

### `RESP-02` — Target Sentuh di Bawah `40px–44px` pada Tombol Sekunder, Pagination, & Ikon Aksi Tabel
- **Screen / Component:** `src/index.css:120-126` serta kontrol aksi di `ToolUnitsPage.tsx:613-628`, `RegrindOrdersPage.tsx:1079-1094`, `MovementLogPage.tsx:290-310`, `RegrindRequestsPage.tsx:540-560`, `ProblemActionPage.tsx:345-365`, `MasterDataPage.tsx:447-461`, `StockOpnamePanel.tsx:338-395`, `QueuesPage.tsx:399-409`
- **Evidence:**
  - `src/index.css:120-126`: aturan `@media (max-width: 767px)` hanya menetapkan `min-height: 40px` untuk `.exec-canvas input:not([type="checkbox"]):not([type="radio"])`, `.exec-canvas select`, dan `.exec-canvas button.exec-btn-primary`.
  - Tombol pagination memakai `p-1` (ikon `h-4 w-4` = area klik ~`26×26px`) di `ToolUnitsPage.tsx:617-625`, `RegrindOrdersPage.tsx:1083-1091`, dan `p-1.5` (~`30×30px`) di halaman lain.
  - Tombol hapus relasi `MasterDataPage.tsx:447-461` sama sekali tanpa padding (`text-slate-400 hover:text-red-500`, area ~`14×14px`); tombol hapus di `StockOpnamePanel.tsx:341,391` hanya `p-1` (~`22×22px`); modal cancel/secondary button memakai `py-1.5` (~`28px`).
- **Problem Description:** Sebagian besar tombol aksi non-primer di layar sentuh berukuran jauh di bawah standar *shop-floor* `40px–44px` (`AGENTS.md` Pasal 9 & 12.1) dan standar target WCAG 2.2 AA (`24×24px` minimum saja hampir terlewati oleh ikon `14px` tanpa padding).
- **User Impact:** Pekerja gudang yang memakai sarung tangan atau menggunakan ponsel dengan satu tangan rawan salah tekan (mis. menekan hapus item atau salah halaman pagination).
- **Severity:** **P1**
- **Recommended Solution:** Terapkan utilitas target sentuh minimal `min-h-[40px] min-w-[40px]` pada tombol aksi/pagination/icon di breakpoint mobile (`< md`), dan gunakan kelas tombol sekunder konsisten (`py-2` / `min-h-[40px]` mobile) di modal dan toolbar.
- **Potential Regression Risk:** Rendah — penambahan padding pada pagination/icon bar mungkin membutuhkan `flex-wrap` agar tidak meluap ke samping.

---

### `RESP-03` — Duplikasi CTA `Scan QR` di Header & Bottom Nav Mobile serta Penempatan Menu Drawer
- **Screen / Component:** `src/App.tsx:478-504, 570-605`
- **Evidence:**
  - Header sticky mobile (`App.tsx:495-502`) menampilkan tombol primer `Scan QR`.
  - Di saat yang sama, bottom navigation bar (`App.tsx:570-605`) sudah menempatkan tombol tengah beraksen `Scan` (`id: 'scan'`).
  - Tombol pembuka drawer navigasi (`Menu`) hanya berada di pojok kanan bawah (`App.tsx:597-604`), sementara tombol tutup drawer `X` berada di pojok kanan atas (`App.tsx:315-322`), dan pengguna harus menutup/membuka dari dua titik berlawanan.
- **Problem Description:** Pada layar ponsel, fungsi `Scan QR` muncul dua kali secara bersamaan pada layar yang sama (topbar kanan + bottom nav tengah), memboroskan ruang header sticky untuk tombol `PWAInstallButton` dan breadcrumb halaman (`App.tsx:480-491`).
- **User Impact:** Pada layar `360px` saat `PWAInstallButton compact` aktif bersamaan dengan judul halaman panjang (mis. `Monitoring Mesin` atau `Problem & Action`), header sticky berisiko sesak dan memotong teks halaman (*truncate*).
- **Severity:** **P2**
- **Recommended Solution:** Hapus tombol `Scan QR` duplikat dari topbar mobile (`App.tsx:495-502`) karena `Scan` sudah selalu terjangkau ibu jari di tengah bottom navigation (`App.tsx:574`), dan tambahkan tombol `Menu` (atau pindahkan trigger menu) secara konsisten serta pastikan breadcrumb + `PWAInstallButton` punya ruang lega di `360px`.
- **Potential Regression Risk:** Rendah — rute `#scan` tetap sama melalui bottom nav & sidebar desktop.

---

### `RESP-04` — Banner `OfflineIndicator` Fixed Berpotensi Menutupi Kontrol Bawah di Mobile
- **Screen / Component:** `src/components/PWAControls.tsx:84-100`, `src/App.tsx:506`
- **Evidence:**
  - `OfflineIndicator` (`PWAControls.tsx:91`) diposisikan `fixed bottom-16 md:bottom-4 left-3 right-3 sm:right-auto sm:left-4 z-50`.
  - `main` (`App.tsx:506`) menggunakan `pb-24 md:pb-8`.
- **Problem Description:** Ketika perangkat berada dalam mode offline (`bottom-16` = `64px`, tepat di atas bottom nav `h-14` = `56px`), banner `z-50` melayang di bagian bawah layar tepat di atas area konten bawah halaman (`pb-24` = `96px`, sedangkan bottom nav `56px` + tinggi banner offline ~`40px–56px` = `96px–112px`).
- **User Impact:** Tombol submit/simpan di bagian paling bawah form (seperti di `ScanPage` atau daftar pagination) dapat tertutup banner offline saat pengguna menggulir ke bawah di ponsel.
- **Severity:** **P2**
- **Recommended Solution:** Render `OfflineIndicator` sebagai strip non-overlay di dalam header/aliran atas layout utama (`sticky` atau di atas `<main>`) atau tambah tombol tutup sementara / tingkatkan padding aman + `env(safe-area-inset-bottom)`.
- **Potential Regression Risk:** Sangat Rendah — hanya posisi tampil banner status offline.

---

### `RESP-05` — Safe-Area (`viewport-fit=cover`), Tab Header Panjang, & Modal Lebar `min-w-[1020px]` di Mobile
- **Screen / Component:** `index.html:5`, `src/App.tsx:570`, `src/pages/MasterDataPage.tsx:167`, `src/pages/AdminPage.tsx:620`, `src/components/PurchaseRequisitionModal.tsx:571`
- **Evidence:**
  - `index.html:5` menyertakan `viewport-fit=cover` dan `apple-mobile-web-app-status-bar-style="black-translucent"`, namun `App.tsx:570` bottom nav menggunakan `h-14` tetap tanpa `pb-[env(safe-area-inset-bottom)]`.
  - `MasterDataPage.tsx:167` dan `AdminPage.tsx:620` merender daftar tab `inline-flex flex-wrap`/`flex` di sebelah judul tanpa wadah scroll horizontal terkontrol di mobile `360px`.
  - `PurchaseRequisitionModal.tsx:571` memaksa `min-w-[1020px]` di dalam modal ber-scroll.
- **Problem Description:** Pada iOS PWA standalone (`black-translucent` + `viewport-fit=cover`), bar navigasi bawah `h-14` tanpa `safe-area-inset-bottom` dapat berdempetan dengan *home indicator* iPhone; sementara pratinjau PR A4 `1020px` hanya menampilkan potongan kiri formulir di mobile tanpa pemberitahuan gulir horizontal.
- **User Impact:** Pengguna iPhone PWA sulit mengetuk bagian bawah bottom nav dengan nyaman; pengguna mobile yang membuka PR perlu menggulir ke samping tanpa petunjuk yang jelas.
- **Severity:** **P2**
- **Recommended Solution:** Tambahkan kompensasi `pb-[env(safe-area-inset-bottom)]` pada bottom nav & container modal full-height mobile, gunakan `overflow-x-auto max-w-full` pada baris tab panjang, dan tampilkan keterangan ringkas di atas pratinjau PR mobile (`"Geser ke samping untuk melihat seluruh formulir A4, atau gunakan Cetak / PDF"`).
- **Potential Regression Risk:** Sangat Rendah.
