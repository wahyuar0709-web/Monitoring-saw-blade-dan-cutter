# ACCESSIBILITY_AUDIT.md — Audit Aksesibilitas (Target WCAG 2.2 AA)

**Referensi Aturan:** `AGENTS.md` Bagian II (Pasal 13 & 14)  
**Cakupan:** Semantik HTML, Navigasi Keyboard, *Focus Management*, Label & ARIA, Kontras Warna, Target Sentuh, & Aksesibilitas Modal/Tabel  
**Catatan Verifikasi:** Audit dilakukan melalui inspeksi kode sumber statis. Pengujian *screen reader* (NVDA/VoiceOver) dan pengukuran kontras piksel terender di browser belum dilakukan (**UNVERIFIED**).

---

## 1. Ringkasan Temuan Kuantitatif Terverifikasi (`src/`)

| Indikator | Hasil Grep / Inspeksi Terverifikasi | Target WCAG 2.2 AA |
|---|---|---|
| Cakupan `focus-visible:` | **1 kemunculan** di seluruh `src/` (`ExecutiveUI.tsx:57`) vs **7** `focus:outline-none` | Fokus keyboard terlihat di seluruh kontrol interaktif |
| Asosiasi `<label htmlFor>` | **0 `htmlFor=`** dari total **121 `<label>`** | Setiap kontrol form memiliki nama terprogram (`htmlFor`/`id` atau wrapping) |
| Dialog `role="dialog"` | **22 total** (`1` di `Modal.tsx`, **21** ditulis inline) | `aria-labelledby`, *focus trap*, *focus restoration*, `Escape` |
| Tombol Ikon Tanpa `aria-label` | **15+ tombol** (`X`, `ChevronLeft/Right`, `Trash2`, `RefreshCw`) | 100% tombol ikon saja punya `aria-label` |
| Baris `<tr>` onClick tanpa peran keyboard | **2 tabel** di `DashboardPage.tsx:1758, 1842` | Dapat dioperasikan penuh lewat keyboard |

---

## 2. Daftar Temuan Audit Aksesibilitas (`P0`–`P3`)

### `A11Y-01` — Hampir Seluruh Kontrol Interaktif Kehilangan Indikator `focus-visible` (dan Beberapa Menghapus Outline)
- **Screen / Component:** Seluruh `src/` (`ExecutiveUI.tsx:57` adalah satu-satunya kelas `focus-visible:`; `PurchaseRequisitionModal.tsx:674,684`, `DashboardPage.tsx:891,905`, `ScanPage.tsx:702`, `ToolUnitsPage.tsx:428`, `RegrindRequestsPage.tsx:265` memakai `focus:outline-none`)
- **Evidence:**
  - `grep -rnE "focus-visible:" src/` menghasilkan tepat 1 baris (`src/components/ExecutiveUI.tsx:57`).
  - `DashboardPage.tsx:891, 905`: `<select className="... focus:outline-none cursor-pointer">` tanpa border/ring pengganti saat fokus.
  - `PurchaseRequisitionModal.tsx:674, 684`: `<input ... focus:outline-none focus:bg-blue-50>` menghapus outline dan hanya mengubah latar menjadi biru sangat muda.
  - Ratusan tombol (`<button>`) tidak mendefinisikan `focus-visible:ring-*`, mengandalkan gaya default browser yang tidak konsisten pada latar gelap sidebar `#070D24` vs latar putih.
- **Problem Description:** Pengguna yang bernavigasi memakai `Tab` / `Shift+Tab` tidak dapat melacak posisi fokus pada dropdown filter Dashboard, input tabel PR, tab navigasi, atau tombol aksi di latar gelap (*WCAG 2.4.7 Focus Visible*).
- **User Impact:** Pengoperasian tanpa mouse pada desktop gudang/kantor menjadi membingungkan atau mustahil di kontrol `focus:outline-none`.
- **Severity:** **P1**
- **Recommended Solution:** Tambahkan aturan global di `@layer base` `src/index.css` untuk `:focus-visible` (`outline: 2px solid #2563EB; outline-offset: 2px;` pada mode terang dan `#38BDF8` pada mode gelap/sidebar) serta hapus `focus:outline-none` yang tidak diganti ring kontras tinggi.
- **Potential Regression Risk:** Sangat Rendah — gaya `:focus-visible` tidak muncul saat klik mouse standar dan hanya aktif pada navigasi keyboard/programatik.

---

### `A11Y-02` — 15+ Tombol Ikon Saja Tidak Memiliki `aria-label`
- **Screen / Component:**
  - `src/App.tsx:715-722` (tombol tutup `<X>` pada modal `Ubah Nama Tampilan`)
  - `src/pages/ToolUnitsPage.tsx:613-628` (`<ChevronLeft>`, `<ChevronRight>` pagination), `670-680` (tutup drawer `<X>`), `879-885` (tutup modal registrasi `<X>`)
  - `src/pages/RegrindRequestsPage.tsx:577, 715, 781-785` (tombol tutup `<X>` di 3 modal)
  - `src/pages/RegrindOrdersPage.tsx:1079-1094` (pagination chevrons), `1123-1130`, `1432-1439`, `1706-1713`, `1776-1783`, `1961-1968`, `2103-2110` (tombol tutup `<X>` di 6 modal)
  - `src/pages/MasterDataPage.tsx:447-461` (`<Trash2>` hapus relasi alat-mesin, tanpa `title` maupun `aria-label`)
  - `src/pages/AdminPage.tsx:1404-1416` (`<RefreshCw>` tanpa `title` maupun `aria-label`) & `1546-1559` (`<RefreshCw>` hanya punya `title`, tanpa `aria-label`)
  - `src/components/StockOpnamePanel.tsx:338-345, 388-395` (`<Trash2>` hanya punya `title`, tanpa `aria-label`)
  - `src/pages/QueuesPage.tsx:399-409` (`<Trash2>` tanpa `aria-label`)
- **Evidence:** Hasil `grep -rnE "aria-label" src/` memverifikasi bahwa tidak satu pun tombol ikon di atas memiliki atribut `aria-label`.
- **Problem Description:** Tombol tanpa teks tampak dan tanpa `aria-label` dibacakan oleh pembaca layar hanya sebagai *"button"* kosong (*WCAG 4.1.2 Name, Role, Value*).
- **User Impact:** Pengguna teknologi bantu tidak dapat membedakan tombol tutup modal, halaman sebelumnya/berikutnya, refresh daftar, atau tombol hapus permanen relasi master data.
- **Severity:** **P1**
- **Recommended Solution:** Tambahkan `aria-label` eksplisit dalam Bahasa Indonesia pada seluruh tombol ikon (mis. `aria-label="Tutup dialog"`, `aria-label="Halaman sebelumnya"`, `aria-label="Hapus relasi alat-mesin"`, `aria-label="Muat ulang daftar pengguna"`), dan tambahkan `aria-hidden="true"` pada SVG `lucide-react` di dalamnya.
- **Potential Regression Risk:** Nol — murni penambahan atribut ARIA non-visual.

---

### `A11Y-03` — 0 dari 121 `<label>` Menggunakan `htmlFor`, & Filter `<select>`/Checkbox Tanpa Nama Terakses
- **Screen / Component:** Seluruh form & filter (`App.tsx:725`, `ScanPage.tsx`, `ToolUnitsPage.tsx:431,447,482,536,746-1050`, `StockStatusPage.tsx:130,139`, `MovementLogPage.tsx:179`, `RegrindRequestsPage.tsx:582-727`, `RegrindOrdersPage.tsx`, `MasterDataPage.tsx`, `AdminPage.tsx:1437,1466`)
- **Evidence:** `grep -rnE "htmlFor=" src/` = **0**; `grep -rnE "<label" src/` = **121**. Selain label form yang berdiri sendiri di atas `<input>`/`<select>`, kontrol filter di header tabel dan checkbox tabel (`ToolUnitsPage.tsx:482,536` checkbox pilih semua & per baris; `AdminPage.tsx:1437,1466` `<select>` role & `<input type="checkbox">` status aktif di tabel users) tidak memiliki `<label>` terhubung maupun `aria-label`.
- **Problem Description:** Label visual yang tidak terhubung via `htmlFor` + `id` tidak memfokuskan input ketika diklik dan tidak dibacakan secara otomatis oleh screen reader saat pengguna berpindah antar field (*WCAG 1.3.1 Info and Relationships* & *3.3.2 Labels or Instructions*).
- **User Impact:** Pengguna keyboard/screen reader serta pengguna layar sentuh tidak mendapatkan area klik pada label form dan tidak mengetahui konteks kolom saat berada di dropdown role/checkbox tabel pengguna atau daftar unit.
- **Severity:** **P1**
- **Recommended Solution:** Gunakan helper hook `React.useId()` atau ID stabil untuk menghubungkan setiap `<label htmlFor={id}>` dengan `<input id={id}>`/`<select id={id}>`/`<textarea id={id}>`, dan tambahkan `aria-label` deskriptif pada checkbox pilih unit (`Pilih unit ${u.unitId}`) serta dropdown role/checkbox aktif per pengguna (`Role untuk ${u.email}`, `Status aktif ${u.email}`).
- **Potential Regression Risk:** Sangat Rendah — tidak mengubah `value`, `onChange`, atau state form.

---

### `A11Y-04` — 21 Dialog Inline Tanpa `aria-labelledby`, serta Seluruh Modal Tanpa *Focus Trap* & *Focus Restoration*
- **Screen / Component:** `src/components/Modal.tsx:16-76` dan 21 dialog `role="dialog"` inline (`App.tsx:642,684`, `ScanPage.tsx:1186`, `ToolUnitsPage.tsx:636,865`, `RegrindRequestsPage.tsx:565,701,760`, `RegrindOrdersPage.tsx:1106,1413,1692,1758,1943,2090`, `AdminPage.tsx:1695,1759`, `OrderJourneyModal.tsx:67`, `PurchaseRequisitionModal.tsx:365`, `QrLabelModal.tsx:57`, `PWAControls.tsx:40`)
- **Evidence:**
  - Hanya `Modal.tsx:36` yang menyertakan `aria-labelledby`. Ke-21 dialog lainnya tidak mencantumkan `aria-labelledby` maupun `aria-label`.
  - Tidak ada satu pun komponen dialog (termasuk `Modal.tsx`) yang memindahkan fokus ke dalam modal saat dibuka, mengurung tombol `Tab` di dalam modal (*focus trap*), atau mengembalikan fokus ke tombol pemicu saat modal ditutup.
- **Problem Description:** Saat modal dibuka lewat keyboard, fokus tetap tertinggal di belakang backdrop sehingga tombol `Tab` menelusuri elemen latar belakang yang tertutup (`AGENTS.md` Pasal 13 & 14).
- **User Impact:** Pengguna keyboard dapat menekan tombol atau mengubah filter di belakang modal yang gelap tanpa sengaja.
- **Severity:** **P1**
- **Recommended Solution:** Tambahkan manajemen fokus standar di `Modal.tsx` (simpan `document.activeElement` sebelum buka, fokuskan dialog/elemen pertama saat terbuka, batasi `Tab`/`Shift+Tab` di dalam kontainer modal, kembalikan fokus saat tutup) lalu migrasikan ke-21 dialog inline ke `Modal.tsx` (atau gunakan hook `useDialogA11y` bersama untuk drawer/pratinjau khusus seperti `OrderJourneyModal` & `PurchaseRequisitionModal`).
- **Potential Regression Risk:** Sedang — perlu memastikan autofocus pada input utama (mis. `ScanPage` barcode input atau konfirmasi hapus) tidak konflik dengan komponen kamera.

---

### `A11Y-05` — Baris Tabel `<tr>` Dapat Diklik Tanpa Semantik atau Handler Keyboard
- **Screen / Component:** `src/pages/DashboardPage.tsx:1758-1764` dan `1842-1846`
- **Evidence:** `<tr>` menerima `onClick={() => onNavigate(...)}` dan `cursor-pointer` tanpa `tabIndex={0}`, `role="button"`/`onKeyDown`, atau elemen `<button>`/`<a>` di dalam sel.
- **Problem Description:** Elemen `<tr>` bukan kontrol interaktif semantik; browser tidak memasukkan `<tr>` ke dalam urutan `Tab` sehingga baris navigasi cepat di Dashboard sama sekali tidak bisa diaktifkan lewat keyboard (*WCAG 2.1.1 Keyboard*).
- **User Impact:** Pengguna keyboard pada layar Dashboard tidak dapat membuka detail unit aging atau stok kritis dari tabel ringkasan tersebut.
- **Severity:** **P2**
- **Recommended Solution:** Sediakan `<button type="button">` eksplisit pada kolom pertama (`Unit_ID` / `Tool_Code`) atau kolom `Aksi`, alih-alih hanya mengandalkan `onClick` di `<tr>`.
- **Potential Regression Risk:** Nol.

---

### `A11Y-06` — Kontras Warna Teks Semantik di Mode Terang & Ketergantungan Status Berbasis Warna
- **Screen / Component:** `MonitoringPage.tsx:231,240,253`, `RegrindRequestsPage.tsx:350,376-379,442-445,476`, `RegrindOrdersPage.tsx:844-848,890,1000,1021,1038`, `ToolUnitsPage.tsx:467,571,577`, `AdminPage.tsx:1095,1593`, `QueuesPage.tsx:118,282-287`, `DashboardPage.tsx:1810`
- **Evidence:**
  - Banyak teks berukuran `11px–12px` pada latar putih `#FFFFFF` (mode terang) memakai kelas langsung `text-emerald-500` (`#10B981`), `text-amber-500` (`#F59E0B`), `text-red-500` (`#EF4444`), atau `text-slate-400` (`#94A3B8`) tanpa varian gelap seperti `text-emerald-700 dark:text-emerald-400` / `text-amber-700 dark:text-amber-400`.
  - Secara matematis terhadap putih `#FFFFFF`, `#F59E0B` (~2.15:1), `#10B981` (~2.54:1), `#94A3B8` (~2.56:1), dan `#EF4444` (~3.76:1) berada di bawah batas **4.5:1** WCAG 2.2 AA untuk teks normal (pengukuran piksel browser aktual berstatus **UNVERIFIED**).
  - Pada beberapa sel tabel (mis. `MonitoringPage.tsx:240,253`, `RegrindOrdersPage.tsx:890,1038`, `ToolUnitsPage.tsx:571`), angka overdue/regrind/diterima hanya dibedakan warna teks (merah/hijau) tanpa teks/ikon pelengkap di samping angkanya.
- **Problem Description:** Teks status berwarna terang di atas latar putih sangat pucat pada layar terang atau di bawah cahaya lampu pabrik, serta melanggar prinsip agar tidak hanya mengandalkan warna (*WCAG 1.4.3* & *1.4.1*).
- **User Impact:** Pengguna dengan gangguan penglihatan warna atau yang bekerja di mode terang di area gudang terang sulit membaca status `PERLU_DICATAT`, angka overdue, atau email/keterangan `text-slate-400`.
- **Severity:** **P1**
- **Recommended Solution:** Gunakan tangga kontras terverifikasi (`text-emerald-700 dark:text-emerald-400`, `text-amber-800 dark:text-amber-300`, `text-red-700 dark:text-red-400`, `text-slate-600 dark:text-slate-400`) sebagai token semantik terpusat, serta lengkapi angka status (`Overdue`, `Max Regrind`, `Diterima`) dengan label/ikon status eksplisit.
- **Potential Regression Risk:** Rendah.

---

### `A11Y-07` — Validasi Form Mengandalkan Toast Sementara Tanpa Pesan Error Inline (`aria-describedby`)
- **Screen / Component:** `ScanPage.tsx:439-445`, `RegrindRequestsPage.tsx:675`, `ToolUnitsPage.tsx`, `RegrindOrdersPage.tsx`
- **Evidence:** Validasi gagal pada `ScanPage` memanggil `notify(..., 'warning')` yang tampil sebagai toast mengambang di pojok kanan atas (`App.tsx:608`) dan hilang otomatis; sementara di `RegrindRequestsPage.tsx:675`, input `photoUrl` menerima URL tidak aman (`javascript:`) di state form dan baru disembunyikan diam-diam saat merender link tabel via `isSafeHttpUrl`.
- **Problem Description:** Di perangkat mobile ketika keyboard virtual aktif, toast di pojok kanan atas mudah terlewat dan tidak terhubung secara semantik ke field yang salah (*WCAG 3.3.1 Error Identification*).
- **User Impact:** Operator bingung mengapa submit tidak berjalan atau mengapa link foto tidak muncul di tabel setelah tiket dibuat.
- **Severity:** **P2**
- **Recommended Solution:** Tampilkan pesan error validasi inline di bawah field bermasalah (`role="alert"` atau terhubung via `aria-describedby` + `aria-invalid="true"`), terutama pada `ScanPage`, `RegrindRequestsPage`, `ToolUnitsPage` (tabrak ID/spec mismatch), dan `RegrindOrdersPage`.
- **Potential Regression Risk:** Rendah.
