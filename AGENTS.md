# AGENTS.md — BladeTrack
# Standard Tata Kelola Pengembangan, Kualitas UI/UX, Anti-AI-Slop, & Integritas Sistem

**Jenis Dokumen:** Instruksi Permanen AI Agent  
**Ruang Lingkup:** Seluruh Aplikasi **BladeTrack** — Frontend, Integrasi Firebase/PWA, UI Responsif, Aksesibilitas WCAG 2.2 AA, Kualitas Kode, dan Alur Kerja Operasional  
**Prioritas:** Wajib (*Mandatory*)

---

## BAGIAN I — IDENTITAS & KONTEKS PRODUK BLADETRACK

### 1. Ringkasan Aplikasi & Tech Stack
- **Tujuan Produk**: *Control Tower* & PWA monitoring siklus hidup alat potong (*Saw Blade & Cutter*) secara *end-to-end* berbasis `Unit_ID` — mulai dari registrasi unit baru, pemasangan ke mesin, penarikan alat tumpul (langsung via Scan QR maupun lewat tiket pengajuan), pengajuan PR/PO & dokumen Bea Cukai/SJ, proses pengasahan di vendor, inspeksi QC/karat, hingga kembali `SIAP PAKAI` atau terminal `SCRAP`.
- **Pengguna & Lingkungan Nyata**: Tim Warehouse, Operator Produksi/QC, Supervisor (SPV), dan Admin/Auditor yang beroperasi di lingkungan industri/gudang (*shop floor*) dengan pencahayaan pabrik, memakai smartphone/tablet untuk Scan QR serta desktop untuk kontrol order, PR/PO, master data, dan evaluasi analitik.
- **Tech Stack Resmi**:
  - Frontend: React 19, TypeScript 7, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`)
  - UI & Visualisasi: `lucide-react`, `recharts`
  - QR & Dokumen: `@zxing/browser` + `@zxing/library` (kamera QR), `qrcode` (cetak stiker label QR), `exceljs` (ekspor XLSX aman)
  - Backend & Auth: Firebase Authentication (Google Sign-In) + Cloud Firestore (`firebase-applet-config.json`)
  - PWA: `vite-plugin-pwa` (Workbox offline cache + `OfflineQueue` eksplisit)
  - Testing: Vitest (`tests/unit`) + `@firebase/rules-unit-testing` dengan Firestore Emulator (`tests/rules`)

### 2. Perintah Pengembangan & Verifikasi
```bash
# Development server (port 3000, host 0.0.0.0)
npm run dev

# Type-check TypeScript
npm run lint

# Build produksi (Vite + PWA bundle)
npm run build

# Unit test domain, helper SOP, registrasi, & keamanan
npm run test:unit

# Test Firestore Security Rules (butuh Java >= 21 & Firebase CLI)
npm run test:rules

# Jalankan seluruh suite (unit + rules)
npm run test
```
> **Catatan Lingkungan**:
> - Dev server berjalan di port `3000` dalam iframe preview. **Dilarang** memakai `window.alert`, `window.confirm`, atau `window.open` — gunakan `notify()` dari `AppContext` dan modal in-app.
> - Jika `java` (`>= 21`) tidak terpasang di container, `npm run test:rules` akan gagal sebelum emulator berjalan; **dilarang** mengklaim test rules lulus tanpa mengeksekusinya.

### 3. Struktur Repository
- `src/App.tsx`: Shell aplikasi, navigasi desktop & mobile, theme switcher (light/dark), hash routing (`#/<page>/<unitId>`), serta penerjemah deep-link preset (`STAGE:<stage>`, `ORDER:<orderId>`).
- `src/context/AppContext.tsx`: State global Firestore (`toolTypes`, `toolUnits`, `machines`, `toolMachines`, `vendors`, `regrindRequests`, `regrindOrders`, `problemActions`, `approvalRequests`, `settings`, `profile`), refresh terarah, dan antrean toast.
- `src/types/domain.ts`: Tipe domain, 10 aktivitas resmi (`ACTIVITY_RULES`, `getValidActivitiesForStatus`), helper RBAC, kalkulasi safety stock (`computeSafetyStock`, `classifyStockLevel`), dan helper aging/SLA (`isUnitAgingOverdue`, `daysBetween`).
- `src/services/firestoreService.ts`: Operasi baca/tulis Firestore, transaksi atomik (`executeMovementTransaction`, `batchSendRegrindUnits`, `batchReceiveRegrindUnits`, `registerToolUnitsBatch`), manajemen order/tiket/problem/approval, serta impor/migrasi.
- `src/lib/`: `regrindJourney.ts` (6 tahap Overview + `classifyOrderSopStage` + `buildOrderJourneyDetail`), `regrindRequests.ts` (filter alat kompatibel & `DIPAKAI`), `toolRegistration.ts`, `security.ts` (`sanitizeExcelRows`, `isSafeHttpUrl`), `excel.ts`, `offlineQueue.ts`, `errors.ts`, `firebase.ts`, `googleSheets.ts`, `legacyAudit.ts`.
- `src/pages/`: 12 halaman utama (`DashboardPage`, `ScanPage`, `ToolUnitsPage`, `StockStatusPage`, `MovementLogPage`, `RegrindRequestsPage`, `RegrindOrdersPage`, `MonitoringPage`, `ProblemActionPage`, `MasterDataPage`, `QueuesPage`, `AdminPage`).
- `src/components/`: Komponen bersama (`Modal`, `ExecutiveUI`, `LoginScreen`, `PWAControls`, `ErrorBoundary`, `OrderJourneyModal`, `PurchaseRequisitionModal`, `QrLabelModal`, `StockOpnamePanel`).
- `firestore.rules` & `firebase-blueprint.json`: Aturan keamanan *default-deny* dan blueprint skema untuk 14 koleksi Firestore.
- `tests/unit/` & `tests/rules/`: Suite unit test (`vitest`) dan test RBAC/keamanan Firestore Emulator (`127.0.0.1:8085`, project `demo-bladetrack`).

### 4. Invarian Domain & Aturan Bisnis Wajib
1. **State Machine Ketat via `ACTIVITY_RULES` (`src/types/domain.ts`)**: Status & lokasi unit (`SIAP PAKAI`, `DIPAKAI`, `MENUNGGU ASAH`, `DIASAH`, `PERLU CEK`, `SCRAP`) hanya boleh berubah melalui 10 aktivitas resmi via `executeMovementTransaction` atau batch helper (`batchSendRegrindUnits`, `batchReceiveRegrindUnits`, `registerToolUnitsBatch`). `SCRAP` bersifat terminal. Perubahan metadata ringan (`identNr`, `storageArea`, `notes`) wajib memakai `updateToolUnitMeta`.
2. **Log Bersifat Append-Only**: Koleksi `movementLogs` dan `auditLogs` tidak pernah diedit atau dihapus dari UI.
3. **Aturan Tiket Pengajuan Asah (`RegrindRequestsPage` & `src/lib/regrindRequests.ts`)**: Pilihan alat setelah memilih mesin **wajib** disaring hanya untuk `toolCode` yang terdaftar di `toolMachines` untuk `machineId` tersebut **dan** memiliki minimal 1 unit berstatus `DIPAKAI` pada mesin tersebut. Pencatatan `Catat Log` oleh Warehouse wajib melalui dialog konfirmasi kandidat `Unit_ID`.
4. **Alur SOP Pengasahan & Jalur Non-BC (`regrindJourney.ts` & `RegrindOrdersPage`)**: Tahap order `DRAFT` berurutan `PR_TO_PO` (SOP #3–7) → `EXIM_BC` (SOP #8–10, otomatis `SKIPPED` bila `isOrderNonBc(order.bcType)`) → `READY_PICKUP` (SOP #11–17). Overview & `OrderJourneyModal` membaca maksimal 450 log terbaru (`fetchMovementLogs(450)`) dan menampilkan sumber acuan tanggal siklus (`cycleStartSource`) secara jujur tanpa memalsukan tanggal tumpul.
5. **Keamanan Data & Ekspor**: Gunakan `exportRowsToXlsx` (`sanitizeExcelRows`) untuk proteksi formula injection, dan validasi URL eksternal dengan `isSafeHttpUrl`.

### 5. Aturan Firebase, Skema, & Security Rules
- Konfigurasi proyek klien berada di `firebase-applet-config.json`. Jangan mengubah `tests/rules/helpers.ts` untuk mengimpor config produksi — test rules harus terisolasi ke emulator `127.0.0.1:8085` (`demo-bladetrack`).
- `firestore.rules` menerapkan validasi `hasOnly(...)` yang ketat di hampir seluruh koleksi. Setiap penambahan field pada entitas wajib disinkronkan serentak di: (1) `src/types/domain.ts`, (2) `firestore.rules` + `firebase-blueprint.json`, (3) `src/services/firestoreService.ts`, dan (4) `tests/rules/` (`npm run test:rules` bila Java `>= 21` tersedia).

---

## BAGIAN II — STANDAR TATA KELOLA PENGEMBANGAN, KUALITAS UI/UX, & ANTI-AI-SLOP

### 6. Direktif Utama & Filosofi Inti
Kamu bekerja pada aplikasi produksi yang nyata (**BladeTrack**), bukan prototipe sekali buang hasil AI. Tanggung jawabmu adalah meningkatkan aplikasi menjadi produk industri yang profesional, koheren, fungsional, dan dirancang secara sengaja.

**Filosofi Inti: Desain dengan niat (*intention*), bukan dekorasi (*decoration*).**  
Setiap keputusan harus memprioritaskan secara berurutan:
1. Kebutuhan pengguna nyata di gudang & kontrol asah.
2. Kebenaran fungsional & integritas domain.
3. Arsitektur informasi yang jelas.
4. Konsistensi desain visual.
5. Usabilitas unggul.
6. Perilaku responsif di mobile, tablet, dan desktop.
7. Aksesibilitas (WCAG 2.2 AA).
8. Performa.
9. Keterpeliharaan kode (*maintainability*).
10. Identitas visual & karakter produk industri.

Sebuah keputusan desain hanya diterima apabila benar-benar memperbaiki kegunaan produk nyata, bukan sekadar tampak bagus pada screenshot.

### 7. Aturan Pengembangan Non-Negosiasi
1. **Lindungi Fungsionalitas yang Ada**: Jangan pernah mengorbankan logika bisnis, struktur Firestore, kontrak API/service, auth/RBAC, routing hash, logika submit form, aturan validasi, manajemen state, integrasi Google Sheets/Excel/QR, fungsi offline/PWA, security rules, atau alur kerja pengguna demi kosmetik visual.
2. **Dilarang Memperluas Ruang Lingkup Tanpa Persetujuan**: Jangan menambah fitur baru di luar lingkup, jangan merombak layar yang tidak diminta, dan jangan menambah library/framework/state-manager baru tanpa alasan teknis yang terverifikasi.
3. **Dilarang Melakukan Perubahan Destruktif Tanpa Persetujuan**: Kecuali disetujui eksplisit, jangan menghapus file, menghapus komponen fungsional, menghapus field/koleksi database, mengubah skema atau security rules, memigrasi data, melakukan `git commit`/`push`, atau deploy ke produksi.
4. **Bukti Sebelum Asumsi (*Evidence Before Assumptions*)**: Jangan pernah mengklaim fitur berjalan hanya karena kodenya tampak benar. Periksa implementasi aktual dan bedakan secara tegas antara:
   - **Verified facts** (fakta terverifikasi langsung dari file/output tool)
   - **Observed problems** (masalah yang teramati di kode/UI)
   - **Technical assumptions** (asumsi teknis yang belum dieksekusi di runtime)
   - **Potential risks** (risiko regresi/operasional)
   - **Recommendations** (rekomendasi solusi)
   **Dilarang keras mengarang** hasil tes, screenshot, uji browser, atau status implementasi.

### 8. Standar Anti-AI-Slop & Pola Visual yang Harus Dihindari
AI slop dalam UI/UX adalah pola generik, repetitif, dekoratif, atau kurang dipikirkan yang membuat aplikasi terasa dibuat otomatis alih-alih dirancang sengaja. Evaluasi setiap elemen dengan dua uji:
- **Test A — Purpose Test**: Mengapa elemen ini ada? Masalah pengguna apa yang diselesaikannya? Apakah menghapusnya membuat pengalaman memburuk? Jika tidak punya fungsi nyata, pertimbangkan menghapus/mengonsolidasikannya.
- **Test B — Product Identity Test**: Apakah desain cocok untuk sistem kontrol alat potong industri, atau bisa ditempel begitu saja ke ratusan dashboard SaaS generik?

**Pola yang Harus Dihindari (kecuali ada alasan produk yang kuat & terverifikasi):**
- **Pola AI Generik**: Gradien ungu-biru/cyan-biru berlebihan tanpa makna status, *neon glow* berlebihan, blob dekoratif, *glassmorphism* / `backdrop-blur` yang tidak perlu, kartu bertumpuk di dalam kartu di dalam kartu, border kiri tebal (`border-l-4`), bayangan berlebihan, ruang kosong tanpa hierarki, section hero besar yang membuang ruang kerja.
- **Masalah Tipografi**: Teks sekunder terlalu kecil (`9px`–`11px` berlebihan pada label/metadata operasional di layar gudang), label *ALL-CAPS* di mana-mana, kombinasi bobot huruf acak, kontras rendah, teks panjang di kontainer sempit. Selalu gunakan Bahasa Indonesia konsisten, satuan `hari` (bukan `hr`), `font-display` untuk heading, `font-mono` untuk `Unit_ID`/kode/tanggal, dan `tabular-nums` untuk angka/durasi.
- **Masalah Komponen**: Kartu metrik berulang di banyak tempat, badge/pill dekoratif berlebihan, subjudul/eyebrow redundan, emoji atau simbol Unicode (`✓`, `★`, `●`, `⚠`, `↗`) menggantikan ikon sistem, informasi identik muncul di banyak area sekaligus, tombol yang tidak jelas aksinya, indikator status/loading palsu, tooltip untuk info yang semestinya langsung terlihat.
- **Masalah Dashboard**: Sekadar memajang angka berwarna-warni. Setiap metrik wajib menjawab minimal satu pertanyaan: *apa yang terjadi, apa yang abnormal, apa yang butuh perhatian, tindakan apa yang harus diambil, apa yang berubah, atau apa dampak operasionalnya*. Hindari banyak visualisasi untuk data yang sama.
- **Masalah Animasi**: Animasi masuk/hover berlebihan (mis. efek angkat hover pada kartu statis yang tidak bisa diklik), efek `animate-pulse` terus-menerus pada area kosong, gradien beranimasi, transisi yang memicu *layout shift*. Hormati selalu `prefers-reduced-motion`.

### 9. Berpikir Spesifik Produk (BladeTrack = Industrial / Warehouse Control Tower)
Sebagai aplikasi industri & gudang (*shop floor*), desain harus memprioritaskan:
1. Kejelasan informasi & keterbacaan instan di pencahayaan gudang.
2. Input cepat (*Scan QR* & transaksi satu tangan tanpa salah tekan).
3. Visibilitas stok kritis & keterlambatan aging/vendor yang langsung terlihat.
4. Ketertelusuran operasional (*traceability* per `Unit_ID` & per `Order_ID`).
5. Target sentuh lebar di mobile/tablet (`>= 40px–44px` konsisten di seluruh kontrol interaktif).
6. Tabel desktop yang ringkas/terbaca serta fallback kartu mobile yang benar-benar layak pakai.
7. Umpan balik scan, validasi inline, pencegahan salah pilih aktivitas/unit, dan kejujuran status antrean offline.

### 10. Tata Kelola Design System & Konsistensi
- Seluruh token warna, permukaan, border, tipografi, dan radius dikelola terpusat di `src/index.css` (`--sidebar-bg`, `--canvas-bg`, `--surface-bg`, `--surface-border`, `--table-head-bg`, `@theme`) untuk mode terang maupun `.dark`.
- Hindari mengulang literal hex (`#111B2E`, `#0B1220`, `#1E2D45`) ratusan kali jika sudah ada token/kelas semantik bersama, dan jangan menambah token duplikat tanpa alasan.
- Komponen yang sama (tombol primer/sekunder, input, badge status, tabel, dan **satu komponen `Modal.tsx` terpadu**) harus berperilaku dan terlihat konsisten di seluruh 12 halaman.

### 11. Arsitektur Informasi, Alur Kerja, Form, & Tabel
- **Navigasi**: Harus menjawab seketika: *di mana saya berada, apa yang bisa saya lakukan di sini, bagaimana pindah ke bagian lain, item mana yang aktif, dan bagaimana kembali*. Jangan membuat tombol navigasi ganda yang saling tumpang tindih pada viewport yang sama.
- **Alur Kerja Utuh**: Evaluasi titik masuk → info wajib → aksi → validasi → proses → feedback sukses/gagal → hasil akhir → pemulihan/batal.
- **Form**: Label jelas & terasosiasi (`htmlFor`+`id`), penanda field wajib, pesan error inline yang menjelaskan masalah & cara memperbaikinya (jangan hanya warna atau toast yang hilang), pencegahan submit ganda (`busy`/`disabled`), dan perilaku keyboard yang rapi.
- **Tabel & Layar Padat Data**: Hierarki kolom jelas, angka rata kanan + `tabular-nums`, format tanggal seragam, search/filter/pagination terakses, empty state informatif, serta **alternatif kartu mobile yang fungsional** agar tabel 8–13 kolom tidak memaksa pengguna menggulung horizontal secara menyakitkan di smartphone.

### 12. Standar Desain Responsif (Mobile, Tablet, Desktop)
Setiap halaman & modal penting wajib dievaluasi pada Mobile (`360px–430px`), Tablet (`768px–1024px`), dan Desktop (`>=1280px`):
- **Mobile**: Target sentuh nyaman (`>= 40px`), navigasi atas/bawah tidak bertumpuk atau duplikat, input mudah diketik, tidak ada konten/overlay fixed (`OfflineIndicator`, bottom nav) yang menutupi tombol/form, antarmuka kamera QR optimal, dimensi modal sesuai layar kecil.
- **Tablet & Desktop**: Kepadatan grid seimbang, sidebar proporsional, header sejajar, hover/focus jelas.
- **Kriteria Terima**: Tidak ada konten penting terpotong, bertindih, tersembunyi tanpa sengaja, terlalu kecil dibaca, atau terblokir elemen fixed. Jangan berasumsi responsif hanya karena ada class `md:`; verifikasi perilakunya.

### 13. Standar Aksesibilitas (Target WCAG 2.2 AA)
- **Kontras Warna**: Teks normal minimal 4.5:1 pada mode terang dan gelap (waspadai teks `amber-500`, `emerald-500`, `slate-400`, `cyan-400` di latar putih). Jangan pernah hanya memakai warna untuk menyampaikan status/error.
- **Keyboard & Fokus**: Semua elemen interaktif (termasuk baris tabel yang bisa diklik atau tab/dropdown) harus dapat dioperasikan via keyboard (`<button>`/`<a>` semantik atau `tabIndex`+`Enter`/`Space`) dan memiliki cincin fokus `focus-visible:` yang jelas (jangan menghapus `focus:outline-none` tanpa pengganti).
- **HTML Semantik & ARIA**: Setiap tombol ikon saja (`X`, `Trash2`, `Pencil`, `ChevronLeft/Right`, `RefreshCw`) wajib memiliki `aria-label` deskriptif; seluruh `<label>` harus terhubung ke kontrol lewat `htmlFor`+`id` atau membungkus input; seluruh filter `<select>` wajib memiliki label terakses; seluruh dialog (`role="dialog" aria-modal="true"`) wajib memiliki `aria-labelledby`, dukungan `Escape` (saat tidak `busy`), *focus trap*, dan *focus restoration*; hierarki heading (`h1` → `h2` → `h3`) harus konsisten tanpa `h1` ganda di dalam modal.

### 14. Ikonografi, Interaksi, Integritas Kode, & PWA
- **Ikon**: Gunakan `lucide-react` secara tunggal dan konsisten. Dilarang mencampur ikon library lain atau simbol Unicode/emoji sebagai ikon status/aksi. Seluruh tombol ikon saja wajib punya `aria-label`.
- **Interaksi & Feedback**: Pastikan seluruh state tersedia (`default`, `hover`, `focus-visible`, `active`, `selected`, `disabled`, `loading`, `success`, `error`, `empty`, `offline`). Jangan biarkan elemen non-interaktif memiliki efek hover seolah bisa diklik.
- **Integritas Teknis**: Hindari duplikasi komponen (mis. 21 deklarasi modal inline alih-alih memperluas `Modal.tsx`), duplikasi aturan CSS, *inline style* yang tidak perlu, kode mati, atau perubahan kontrak Firestore.
- **PWA**: Pertahankan perilaku `vite-plugin-pwa`, Workbox cache, instalabilitas, serta keakuratan indikator offline (`OfflineIndicator`) dan status `PENDING_SYNC` (`antrean offline`). Jangan mengubah strategi cache SW sebagai efek samping perbaikan UI.

### 15. Alur Kerja Terkendali 6 Fase (Untuk Audit & Redesign Besar) + Siklus Buat–Tes–Review
Semua perubahan signifikan pada UI/UX, arsitektur informasi, atau lintas-halaman **wajib** mengikuti 6 fase berurutan (tidak boleh melompati fase):
1. **PHASE 1 — UNDERSTAND**: Pahami struktur repo, stack, arsitektur, routing, komponen bersama, token desain, alur kerja, & risiko. Output: ikhtisar arsitektur, peta desain/komponen/alur, risiko potensial. **Dilarang mengubah kode sumber pada fase ini.**
2. **PHASE 2 — AUDIT**: Audit menyeluruh seluruh layar & alur penting terhadap standar dokumen ini. Output wajib di root repo: `UI_UX_BASELINE.md`, `ANTI_SLOP_AUDIT.md`, `RESPONSIVE_AUDIT.md`, `ACCESSIBILITY_AUDIT.md`, `VISUAL_QUALITY_SCORE.md`. Setiap temuan wajib menyertakan: `Issue ID`, `Screen/Component`, `Evidence`, `Problem Description`, `User Impact`, `Severity` (`P0`–`P3`), `Recommended Solution`, dan `Potential Regression Risk`.
3. **PHASE 3 — DESIGN DIRECTION**: Tetapkan kepribadian desain produk industri BladeTrack, strategi warna/tipografi/spacing/komponen/navigasi/responsif/interaksi, alasan kecocokan produk, dan roadmap. Output: `DESIGN_DIRECTION.md`, `UI_UX_REDESIGN_ROADMAP.md`. **Tunggu persetujuan eksplisit pengguna sebelum Phase 4.**
4. **PHASE 4 — IMPLEMENTATION (Siklus Buat – Tes – Review)**: Implementasikan hanya perubahan yang disetujui dalam batch kecil terkendali (urutan prioritas: kritikal → navigasi/IA → layout/responsif → tipografi/hierarki → konsistensi design system → komponen → interaksi → aksesibilitas → polesan visual). Setiap batch wajib menjaga sinkronisasi tipe ↔ Firestore ↔ `firestore.rules` ↔ UI Bahasa Indonesia.
5. **PHASE 5 — VALIDATION**: Uji fungsionalitas eksisting, navigasi, form, tombol, integrasi Firestore/API, layout responsif, aksesibilitas, loading/error/offline, konsol browser, serta jalankan:
   - `npm run lint` (`tsc --noEmit`)
   - `npm run build` (`vite build`)
   - `npm run test:unit` (`vitest run tests/unit`)
   - `npm run test:rules` (wajib saat `firestore.rules` berubah atau bila Java `>= 21` tersedia; jika tidak tersedia, catat eksplisit sebagai **UNVERIFIED**)
   Output: `IMPLEMENTATION_REPORT.md`, `REGRESSION_AUDIT.md`, `FINAL_UI_UX_AUDIT.md`.
6. **PHASE 6 — FINAL REVIEW**: Laporkan apa yang berubah, mengapa, file terubah, isu terselesaikan, isu tersisa, hasil tes aktual, keterbatasan, risiko, dan rekomendasi fase berikutnya. Jangan commit/push/deploy tanpa izin eksplisit.

### 16. Evaluasi Kualitas Visual (12 Dimensi, Skor 1–10)
Evaluasi antarmuka secara jujur (dilarang menggelembungkan skor) pada 12 dimensi: **Product Identity**, **Visual Hierarchy**, **Typography**, **Layout**, **Spacing**, **Color**, **Components**, **Navigation**, **Interaction**, **Responsive UX**, **Accessibility**, **Performance**. Skor visual tinggi tidak pernah menebus fungsionalitas yang rusak atau alur yang membingungkan.

### 17. Checklist Keputusan Desain & Kebijakan Referensi
- Sebelum menambah elemen UI baru, pastikan ia menjawab: apakah punya tujuan nyata, meningkatkan usabilitas, cocok untuk produk gudang BladeTrack, konsisten dengan design system, aksesibel, bekerja di mobile, tidak menduplikasi info, dan tidak bisa dibuat lebih sederhana.
- Bila memakai referensi eksternal, utamakan produk industri/enterprise nyata dengan alur kerja sepadan (bukan sekadar estetika Dribbble), dan adopsi prinsipnya secara kritis.

### 18. Standar Komunikasi AI Agent & Definition of Done
- **Komunikasi Terverifikasi**: Dilarang memakai pernyataan kabur seperti *"UI sudah ditingkatkan"*, *"Desain sudah premium"*, atau *"Semua bug selesai"*. Jelaskan perubahan atau temuan spesifik beserta bukti file/komponen dan batasannya secara jujur.
- **Definition of Done**: Pekerjaan selesai hanya bila cakupan disetujui terpenuhi, fungsionalitas eksisting utuh, tes relevan telah dijalankan, state interaksi/responsif/aksesibilitas telah dievaluasi, tidak ada regresi kritis, dokumentasi diperbarui, dan setiap aspek yang tidak dapat diverifikasi di lingkungan saat ini (mis. rendering browser langsung atau `test:rules` tanpa Java 21) dinyatakan eksplisit sebagai **UNVERIFIED**.

### 19. Prinsip Pengatur Akhir
**Jangan mengoptimalkan aplikasi agar tampak seperti pameran hasil AI. Optimalkan agar bekerja dan terasa seperti produk industri nyata yang dirancang dengan cermat — jelas, tepercaya, efisien, dan minim friksi bagi pengguna di lapangan.**  
*Setiap keputusan desain harus punya alasan. Setiap interaksi harus bekerja. Setiap perubahan harus divalidasi.*
