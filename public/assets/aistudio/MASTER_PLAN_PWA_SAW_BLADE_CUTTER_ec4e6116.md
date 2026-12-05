---
title: "MASTER PLAN PENGEMBANGAN PWA MONITORING SAW BLADE & CUTTER"
subtitle: "Blueprint Proses Bisnis, Data, Arsitektur, Pengembangan, Pengujian, dan Go Live"
author: "Project Planning Document"
date: "5 Desember 2026"
lang: id-ID
---

## Kontrol dokumen

| Item | Keterangan |
|---|---|
| Nama proyek | PWA Monitoring Saw Blade & Cutter |
| Tujuan | Mencatat dan memantau siklus hidup alat dari pembelian sampai scrap/rusak |
| Sumber proses awal | Proses Warehouse dan workbook monitoring yang sudah berjalan |
| Sumber data utama yang direkomendasikan | Cloud Firestore, setelah persetujuan infrastruktur |
| Sistem lama | Excel / Google Sheets sebagai sumber migrasi dan media laporan |
| Prinsip utama | Satu Unit_ID mewakili satu alat fisik; histori transaksi dapat ditelusuri |
| Pendekatan | Audit → Rancang → Validasi → Bangun → Uji → Pilot → Go Live |

---

# 1. Ringkasan eksekutif

Aplikasi dirancang sebagai sistem monitoring dan pengendalian siklus hidup Saw Blade dan Cutter, bukan sekadar aplikasi pencatatan stok. Sistem harus mampu menjawab pertanyaan operasional berikut:

- Alat berada di mana sekarang: GUDANG, MESIN, atau VENDOR?
- Apa status terakhir alat dan aktivitas apa yang mengubah status tersebut?
- Jika sedang dipakai, alat terpasang di mesin mana dan siapa PIC terkait?
- Berapa kali alat telah diasah dan berapa lama setiap siklus asah berlangsung?
- Alat mana yang menunggu pengiriman, sedang di vendor, terlambat, atau belum direkonsiliasi?
- Berapa stok siap pakai, alat digunakan, alat bermasalah, dan alat rusak?
- Siapa yang melakukan transaksi, kapan transaksi dilakukan, dan apakah transaksi tersebut sah?

## 1.1 Hasil akhir yang ditargetkan

1. Identitas tiap alat jelas dan unik melalui Unit_ID serta QR Code.
2. Setiap pergerakan alat tercatat dalam Movement Log.
3. Status dan lokasi terkini konsisten dengan histori transaksi.
4. Setiap siklus asah dapat ditelusuri melalui Cycle_ID.
5. Pengiriman dan penerimaan vendor dapat direkonsiliasi.
6. Dashboard memberi informasi masalah dan tindakan, bukan hanya angka stok.
7. Hak akses sesuai tanggung jawab pekerjaan.
8. Aplikasi dapat dipasang sebagai PWA dan memiliki perilaku offline yang aman.
9. Data lama dapat dimigrasikan setelah proses audit dan rekonsiliasi.
10. Tersedia SOP, pelatihan, backup, pemulihan, dan dokumentasi operasional.

## 1.2 Prinsip keputusan teknis

Rancangan merekomendasikan React + Vite + TypeScript untuk frontend dan Firebase sebagai backend awal, dengan Cloud Firestore sebagai database utama, Firebase Authentication untuk login, Cloud Functions untuk validasi transaksi yang kritis, Security Rules untuk kontrol akses, App Check untuk perlindungan tambahan, dan Firebase Hosting untuk deployment.

Google Sheets/Excel tetap berguna untuk impor data, ekspor, rekonsiliasi, dan analisis. Namun, spreadsheet tidak direkomendasikan sebagai satu-satunya sumber kebenaran transaksi multi-user apabila aplikasi membutuhkan validasi status, transaksi bersamaan, audit trail, serta pengendalian duplikasi.

**Keputusan teknologi ini tetap harus melewati pemeriksaan kebijakan TI perusahaan, biaya, kuota, konektivitas, kepemilikan proyek Firebase, dan persyaratan penyimpanan data.**

---

# 2. Visi, tujuan, dan ruang lingkup

## 2.1 Visi

Membangun satu sistem terpusat untuk mengelola alat potong Saw Blade dan Cutter secara terukur, akurat, dapat diaudit, dan mudah digunakan oleh Warehouse maupun departemen terkait.

## 2.2 Tujuan operasional

- Mengurangi kehilangan jejak alat dan transaksi yang tidak tercatat.
- Mempercepat proses pencarian alat dengan QR Code.
- Menghindari pemasangan ulang atau pengiriman asah yang tidak sah.
- Memperjelas tanggung jawab PIC dan lokasi alat.
- Memantau waktu tunggu serta durasi proses vendor asah.
- Memudahkan rekonsiliasi stok fisik dan stok sistem.
- Menyediakan data yang dapat digunakan untuk evaluasi vendor dan kebutuhan pembelian.

## 2.3 Ruang lingkup versi awal

**Termasuk:**

- Master Tools dan Master Tool Unit.
- Master Mesin dan Master Vendor.
- Pembuatan serta pembacaan QR Code per Unit_ID.
- Movement Log untuk delapan aktivitas resmi.
- Stock Status.
- Kontrol Asah dan Cycle_ID.
- Dashboard operasional.
- Performa Vendor.
- Problem & Action.
- Laporan dan ekspor.
- Login, role, permission, dan audit log.
- PWA mobile/desktop serta strategi offline yang terkendali.
- Migrasi dari data lama setelah audit.

**Tidak termasuk kecuali disetujui kemudian:**

- Integrasi otomatis langsung ke mesin/CNC/PLC.
- Pengambilan counter produksi otomatis dari mesin.
- Integrasi ERP atau purchasing end-to-end.
- Sistem costing tingkat lanjut dan perhitungan cost-per-cut.
- Aplikasi native Android/iOS terpisah.
- Penambahan aktivitas atau lokasi baru di luar daftar resmi.

## 2.4 Pengguna utama

Warehouse Admin, Warehouse Operator, Warehouse Supervisor, Production Leader, Production Manager, Purchasing, Exim/Bea Cukai, Admin Sistem, dan Auditor. Detail hak akses berada di Bagian 12.

---

# 3. Prinsip desain sistem

1. **One physical tool, one Unit_ID.** Satu Unit_ID hanya mewakili satu alat fisik. Jika satu transaksi mencakup beberapa alat, setiap Unit_ID dicatat sebagai item transaksi terpisah.
2. **Movement Log adalah histori.** Histori pergerakan bersifat append-only. Koreksi dibuat sebagai transaksi koreksi/pembatalan yang tetap menyimpan rekam awal, alasan, pelaku, waktu, dan approval.
3. **Status bukan lokasi.** Status menggambarkan kondisi/proses alat; lokasi menggambarkan tempat alat berada.
4. **Current status adalah proyeksi.** Data status terkini di Tool Unit merupakan hasil transaksi yang telah disahkan, bukan nilai yang boleh diedit bebas.
5. **Validasi dilakukan di backend.** Frontend boleh memeriksa lebih awal untuk UX, tetapi backend tetap menentukan sah atau tidaknya transaksi.
6. **Tidak ada silent overwrite.** Konflik transaksi harus dideteksi, diberi pesan, dan diselesaikan dengan prosedur yang jelas.
7. **Satu sumber kebenaran.** Stok resmi bersumber dari database produksi; file Excel ekspor bukan sumber untuk mengubah stok secara langsung.
8. **Offline tidak berarti transaksi otomatis sah.** Transaksi offline masuk antrean tertunda dan baru menjadi transaksi resmi setelah validasi server.
9. **Auditability by design.** Setiap transaksi penting menyimpan actor, timestamp, ID unik, sumber, dan hasil validasi.
10. **Build in phases.** Fase tidak boleh dilewati tanpa deliverable dan persetujuan gerbang fase.

---

# 4. Proses bisnis dan aktivitas resmi

## 4.1 Aktivitas resmi

Nama aktivitas berikut dipertahankan persis sesuai daftar yang sudah ditetapkan. Jangan mengganti nama, menggabungkan, atau menambahkan aktivitas tanpa persetujuan pemilik proses.

| No. | Activity resmi | Hasil status yang direncanakan |
|---:|---|---|
| 1 | PEMBELIAN BARU | SIAP PAKAI |
| 2 | DIPASANG KE MESIN | DIGUNAKAN |
| 3 | KEMBALI KE GUDANG (SIAP) | SIAP PAKAI |
| 4 | KEMBALI KE GUDANG (TUMPUL) | MENUNGGU ASAH |
| 5 | KIRIM KE VENDOR ASAH | DIASAH |
| 6 | SELESAI DIASAH | SIAP PAKAI |
| 7 | SCRAP / RUSAK | RUSAK |
| 8 | KARAT | PERLU CEK |

## 4.2 Lokasi resmi

- `GUDANG`
- `MESIN`
- `VENDOR`

Jangan menambah enum lokasi sebelum disetujui. Bila dibutuhkan zona/rak/quarantine detail, pertimbangkan field lokasi fisik turunan (misalnya `storageArea` atau `binCode`) yang tidak mengubah tiga nilai lokasi utama.

## 4.3 Alur normal

1. Barang baru diterima, spesifikasi diperiksa, Unit_ID dibuat, QR dicetak, kemudian alat tercatat di GUDANG dengan status SIAP PAKAI.
2. Operator memindai Unit_ID, memilih mesin, dan mencatat pemasangan. Status menjadi DIGUNAKAN dan lokasi MESIN.
3. Setelah pemakaian, alat dikembalikan dengan salah satu hasil: KEMBALI KE GUDANG (SIAP) atau KEMBALI KE GUDANG (TUMPUL).
4. Jika siap, alat kembali ke status SIAP PAKAI dan lokasi GUDANG.
5. Jika tumpul, sistem membuat Cycle_ID baru dan mengubah status menjadi MENUNGGU ASAH.
6. Saat dikirim, sistem mengaitkan alat ke vendor dan dokumen pengiriman/BC yang sesuai. Lokasi menjadi VENDOR dan status DIASAH.
7. Setelah diterima kembali dan diperiksa, sistem merekam penerimaan, rekonsiliasi kuantitas/kondisi, menutup siklus, dan mengembalikan alat yang diterima layak ke GUDANG dengan status SIAP PAKAI.
8. Jika ditemukan kerusakan/karat, sistem harus mengarahkan ke pemeriksaan atau proses scrap sesuai aturan yang disetujui.

## 4.4 Diagram alur status tekstual

```text
PEMBELIAN BARU
      |
      v
 SIAP PAKAI (GUDANG)
      |
      v
 DIPASANG KE MESIN
      |
      v
 DIGUNAKAN (MESIN)
      |
      +-------------------------------+
      |                               |
      v                               v
KEMBALI (SIAP)                 KEMBALI (TUMPUL)
      |                               |
      v                               v
SIAP PAKAI (GUDANG)          MENUNGGU ASAH (GUDANG)
                                      |
                                      v
                             KIRIM KE VENDOR ASAH
                                      |
                                      v
                              DIASAH (VENDOR)
                                      |
                                      v
                               SELESAI DIASAH
                                      |
                                      v
                              SIAP PAKAI (GUDANG)

Jalur pengecualian:
KARAT       -> PERLU CEK
SCRAP/RUSAK -> RUSAK
```

Diagram ini adalah rancangan state awal. Peralihan dari dan ke KARAT/SCRAP harus dirinci pada State Transition Matrix saat PHASE 2.

## 4.5 Aturan transaksi wajib

| Kondisi | Validasi sistem |
|---|---|
| Unit_ID belum terdaftar | Tolak transaksi selain proses registrasi pembelian baru |
| Unit_ID sudah digunakan untuk alat lain | Tolak registrasi duplikat |
| Alat sedang DIGUNAKAN | Tidak boleh dipasang ulang |
| Alat tidak berada di MESIN | Tidak boleh dikembalikan dari mesin |
| Alat belum MENUNGGU ASAH | Tidak boleh dikirim untuk asah |
| Alat sudah DIASAH / berada di VENDOR | Tidak boleh dikirim ulang |
| Alat berstatus RUSAK | Tidak boleh dipasang atau dipakai |
| Alat berstatus PERLU CEK | Tidak boleh dipakai sampai pemeriksaan diselesaikan |
| Pengiriman ganda | Ditolak melalui idempotency key / ID transaksi unik |
| Qty kirim dan terima tidak sama | Buat discrepancy; jangan menutup siklus secara otomatis tanpa penyelesaian |
| User tidak punya hak | Tolak di backend dan catat upaya yang relevan |
| Status berubah setelah halaman dibuka | Backend memeriksa ulang status terbaru sebelum commit |

## 4.6 Rancangan transisi per aktivitas

| Activity | Prasyarat utama | Perubahan status | Perubahan lokasi | Informasi penting |
|---|---|---|---|---|
| PEMBELIAN BARU | Unit_ID belum pernah dipakai | SIAP PAKAI | GUDANG | Tanggal, supplier, spesifikasi, penerimaan, PIC |
| DIPASANG KE MESIN | Status SIAP PAKAI dan berada di GUDANG | DIGUNAKAN | MESIN | Mesin, Kode Mesin, PIC, tanggal, Counter bila definisinya sudah disahkan |
| KEMBALI KE GUDANG (SIAP) | Alat sedang DIGUNAKAN | SIAP PAKAI | GUDANG | PIC penerima, kondisi, tanggal |
| KEMBALI KE GUDANG (TUMPUL) | Alat sedang DIGUNAKAN | MENUNGGU ASAH | GUDANG | Buat Cycle_ID baru, PIC, tanggal, remark |
| KIRIM KE VENDOR ASAH | Status MENUNGGU ASAH dan berada di GUDANG | DIASAH | VENDOR | Vendor, dokumen BC sesuai kebijakan, tanggal kirim, qty |
| SELESAI DIASAH | Siklus masih terbuka dan alat diterima dari vendor | SIAP PAKAI jika lolos pemeriksaan | GUDANG | Qty terima, tanggal terima, kondisi, hasil pemeriksaan, cycle close |
| SCRAP / RUSAK | Ada alasan dan approval sesuai matriks | RUSAK | Ditentukan berdasarkan lokasi fisik dan kebijakan scrap | Alasan, bukti, approver, tanggal; tidak boleh digunakan |
| KARAT | Ditemukan indikasi karat | PERLU CEK | Lokasi fisik aktual; perlu aturan rinci | Temuan, pemeriksa, tindakan, keputusan lanjut |

**Catatan:** untuk SCRAP/RUSAK dan KARAT, lokasi fisik akhir dan alur approval masih perlu diputuskan. Jangan menambahkan lokasi ke enum secara otomatis.

---

# 5. Status, lokasi, dan state transition

## 5.1 Definisi status

| Status | Makna | Boleh dipasang? |
|---|---|---:|
| SIAP PAKAI | Alat tersedia dan lolos pemeriksaan | Ya, jika lokasi GUDANG |
| DIGUNAKAN | Alat terpasang/digunakan pada mesin | Tidak |
| MENUNGGU ASAH | Alat tumpul dan menunggu pengiriman | Tidak |
| DIASAH | Alat berada dalam proses vendor | Tidak |
| RUSAK | Alat dinyatakan tidak layak digunakan | Tidak |
| PERLU CEK | Kondisi perlu pemeriksaan/keputusan | Tidak |

## 5.2 Definisi lokasi

| Lokasi | Makna |
|---|---|
| GUDANG | Alat berada dalam penguasaan fisik Warehouse |
| MESIN | Alat berada/terpasang pada mesin yang dicatat |
| VENDOR | Alat sudah dikirim dan berada dalam penguasaan vendor |

## 5.3 State Transition Matrix

PHASE 2 harus menghasilkan matriks lengkap yang memuat state awal, activity, role yang diizinkan, precondition, state akhir, lokasi akhir, field wajib, dan alasan penolakan. Matriks harus mencakup jalur normal dan pengecualian, termasuk pembatalan transaksi, koreksi, penerimaan parsial, alat hilang, alat tidak kembali, dan hasil asah tidak sesuai.

## 5.4 Aturan current status

`toolUnits.currentStatus`, `currentLocation`, `machineId`, dan `currentCycleId` adalah current-state projection yang hanya diperbarui setelah Movement Log resmi berhasil dicatat. Pengguna tidak boleh mengubah field tersebut langsung melalui form master biasa.

---

# 6. Modul aplikasi

Aplikasi dibagi menjadi 12 modul. Modul 1–6 adalah inti proses operasional dan harus diselesaikan lebih dahulu.

| No. | Modul | Fungsi utama | Prioritas |
|---:|---|---|---|
| 1 | Dashboard Monitoring | Ringkasan stok, status, lokasi, masalah, vendor, tindakan | P1 |
| 2 | Scan QR / Barcode | Scan Unit_ID, buka detail, jalankan transaksi | P1 |
| 3 | Master Tools | Kode, kategori, spesifikasi, merek, supplier | P1 |
| 4 | Tool Unit | Identitas individual Unit_ID, QR, status, histori | P1 |
| 5 | Movement Log | Delapan aktivitas resmi, validasi, histori | P1 |
| 6 | Kontrol Asah | Cycle_ID, BC, vendor, qty, lead time, rekonsiliasi | P1 |
| 7 | Performa Vendor | Lead time, keterlambatan, discrepancy, tren | P2 |
| 8 | Monitoring Mesin | Alat terpasang per mesin, histori pemasangan | P2 |
| 9 | Stock Status | Stok berdasarkan jenis, status, lokasi, kondisi | P1 |
| 10 | Problem & Action | Masalah, penyebab, PIC, due date, tindakan, status | P2 |
| 11 | Report & Export | Excel/CSV/PDF, filter, laporan periode | P2 |
| 12 | Administration & Audit | User, role, permission, setting, audit trail | P1 |

## 6.1 Dashboard Monitoring

Komponen minimum:

- Total Unit aktif.
- Jumlah SIAP PAKAI.
- Jumlah DIGUNAKAN.
- Jumlah MENUNGGU ASAH.
- Jumlah DIASAH / berada di vendor.
- Jumlah PERLU CEK.
- Jumlah RUSAK.
- Alat terlambat di vendor.
- Siklus asah yang belum lengkap.
- Discrepancy Qty kirim/terima.
- Problem & Action yang overdue.
- Filter kategori Saw Blade/Cutter, tanggal, mesin, vendor, status, lokasi.

Angka dashboard harus memiliki definisi, filter, dan sumber perhitungan. Jangan menampilkan KPI tanpa definisi yang disetujui.

## 6.2 Scan QR / Barcode

- Meminta izin kamera secara jelas.
- Menampilkan preview kamera dan kontrol mulai/berhenti.
- Memiliki pilihan kamera bila perangkat menyediakan lebih dari satu.
- Membaca QR Unit_ID.
- Menampilkan ringkasan alat sebelum transaksi.
- Memverifikasi bahwa hasil scan tepat satu Unit_ID.
- Menyediakan input manual sebagai fallback.
- Menangani kamera ditolak, kamera tidak tersedia, QR rusak, dan pencahayaan rendah.
- Tidak menyimpan informasi sensitif di dalam QR; QR hanya memuat identifier atau URL aplikasi yang aman.

## 6.3 Master Tools

Field awal yang perlu diaudit dan difinalisasi:

- Kode Alat.
- Kategori: Saw Blade atau Cutter.
- Nama/spesifikasi alat.
- Ukuran teknis sesuai jenis alat.
- Brand/merek.
- Supplier.
- Status aktif/nonaktif.
- Foto/dokumen teknis bila diperlukan.

Spesifikasi teknis harus mengikuti format standar masing-masing kategori. Jangan menaruh seluruh ukuran ke satu string bebas jika data tersebut perlu dipakai untuk filter atau analisis.

## 6.4 Tool Unit

- Unit_ID unik.
- Kode Alat / Master Tool.
- Tanggal pembelian/penerimaan.
- Nomor dokumen sumber bila diperlukan.
- Current Status.
- Current Location.
- Machine ID aktif jika lokasi MESIN.
- Current Cycle_ID jika ada siklus terbuka.
- QR label.
- Created By / Created At / Updated At.
- Histori transaksi melalui relasi ke Movement Log.

## 6.5 Movement Log

Movement Log menyimpan aktivitas resmi dan tidak menjadi tabel yang diedit bebas. Data sumber harus mempertahankan urutan kolom yang sudah dipakai:

`Tanggal | Kode Alat | Unit_ID | ID_Transaksi | Spesifikasi Alat | Mesin | Kode Mesin | Activity | Qty | Cycle_ID | Counter | PIC | Remark`

Pemetaan field acuan:

| Kolom | Posisi huruf acuan | Keterangan |
|---|---|---|
| Tanggal | A | Tanggal transaksi; backend juga menyimpan timestamp server |
| Kode Alat | B | Referensi master |
| Unit_ID | C | Identitas fisik alat |
| ID_Transaksi | D | ID unik / idempotency key |
| Spesifikasi Alat | E | Snapshot spesifikasi pada saat transaksi bila diperlukan |
| Mesin | F | Nama/label mesin |
| Kode Mesin | G | ID mesin |
| Activity | H | Salah satu dari delapan aktivitas resmi |
| Qty | I | 1 untuk satu Unit_ID per baris, kecuali model transaksi disetujui berbeda |
| Cycle_ID | J | Dibuat pada KEMBALI KE GUDANG (TUMPUL) sesuai aturan awal |
| Counter | K | Definisi operasional masih harus dikonfirmasi |
| PIC | L | Pengguna/PIC yang bertanggung jawab |
| Remark | M | Keterangan |

Kolom tambahan untuk kebutuhan teknis dapat ditambahkan di database tanpa mengubah urutan/label kolom bisnis yang telah disepakati, misalnya `actorUid`, `serverCreatedAt`, `clientCreatedAt`, `sourceDevice`, `syncStatus`, `schemaVersion`, dan `correlationId`.

---

# 7. Arsitektur teknis PWA

## 7.1 Arsitektur yang direkomendasikan

```text
Mobile / Desktop Browser
          |
          v
PWA Frontend: React + Vite + TypeScript
          |
          +---- Service Worker / Web App Manifest
          +---- IndexedDB (draft dan pending queue)
          +---- QR Scanner (ZXing Browser)
          |
          v
Firebase SDK / HTTPS callable API
          |
          +---- Firebase Authentication
          +---- App Check
          +---- Cloud Functions (business validation)
          +---- Cloud Firestore (official data)
          +---- Firebase Hosting
          |
          v
Reports / Export / Spreadsheet Integration
```

## 7.2 Komponen teknologi

| Komponen | Teknologi awal | Tanggung jawab |
|---|---|---|
| Frontend | React + Vite + TypeScript | UI, form, navigasi, validasi UX |
| PWA | Web App Manifest + Service Worker | Instalasi dan cache aplikasi |
| Penyimpanan lokal | IndexedDB | Draft, pending transaction queue, cache terbatas |
| QR scanner | ZXing Browser | Scan QR/barcode di browser |
| Backend | Firebase Cloud Functions | Validasi aturan bisnis dan transaksi penting |
| Database | Cloud Firestore | Master, unit, movement, cycle, audit |
| Authentication | Firebase Authentication | Identitas pengguna |
| Authorization | Firestore Security Rules + backend checks | Pembatasan akses |
| Abuse protection | Firebase App Check | Proteksi tambahan terhadap klien tidak sah |
| Hosting | Firebase Hosting | Hosting HTTPS dan deployment |
| Source control | GitHub | Versioning, review, issue, CI/CD |
| Reporting | CSV/XLSX/PDF export | Laporan dan rekonsiliasi |

## 7.3 Pola transaksi backend

Untuk transaksi alat yang mengubah beberapa dokumen, gunakan backend transaction service yang melakukan hal-hal berikut:

1. Memverifikasi user dan role.
2. Membaca status alat terkini.
3. Memvalidasi transisi state dan lokasi.
4. Memastikan ID transaksi belum pernah diproses.
5. Memvalidasi field wajib dan referensi master.
6. Membuat dokumen Movement Log yang tidak dapat ditimpa.
7. Memperbarui current-state Tool Unit secara atomik.
8. Membuat atau memperbarui Sharpening Cycle bila relevan.
9. Menulis audit event.
10. Mengembalikan hasil sukses/gagal yang dapat ditampilkan UI.

Transaksi Firestore harus menangani kemungkinan retry akibat concurrent edit. Fungsi callback transaksi harus idempotent dan tidak mengirim email/notifikasi atau mengubah state UI sebagai side effect sebelum commit berhasil.

## 7.4 Rekomendasi struktur repository

```text
/ docs
  PROJECT_CHARTER.md
  BUSINESS_PROCESS.md
  BUSINESS_RULES.md
  DATA_DICTIONARY.md
  DATABASE_SCHEMA.md
  STATE_TRANSITION.md
  ROLE_PERMISSION.md
  UI_UX_SPECIFICATION.md
  API_DOCUMENTATION.md
  SECURITY_SPECIFICATION.md
  MIGRATION_PLAN.md
  TEST_PLAN.md
  UAT_REPORT.md
  USER_GUIDE.md
  SOP_WAREHOUSE.md
  DEPLOYMENT_GUIDE.md
  BACKUP_RECOVERY.md
/src
  /app
  /components
  /features
    /dashboard
    /scan
    /master-tools
    /tool-units
    /movement
    /sharpening
    /vendors
    /machines
    /reports
    /admin
  /services
  /repositories
  /hooks
  /schemas
  /utils
  /styles
/functions
  /src
/firestore.rules
/firestore.indexes.json
/firebase.json
/vite.config.ts
```

Struktur ini adalah baseline, bukan keharusan mutlak. Penyesuaian boleh dilakukan jika alasan teknis terdokumentasi dan seluruh kontrak fitur tetap terjaga.

---

# 8. Rancangan database dan data dictionary

## 8.1 Collection Firestore yang diusulkan

| Collection | Tujuan | Catatan |
|---|---|---|
| `users` | Profil dan role pengguna | Role berasal dari sumber otoritatif, tidak boleh diubah sendiri oleh user |
| `toolTypes` | Master spesifikasi alat | Satu dokumen per jenis/spesifikasi |
| `toolUnits` | Identitas tiap alat fisik | Satu dokumen per Unit_ID |
| `machines` | Master mesin | ID mesin unik |
| `vendors` | Master vendor | Vendor Saw Blade dan Cutter, dapat diperluas melalui administrasi |
| `movementLogs` | Histori transaksi | Append-only |
| `sharpeningCycles` | Satu dokumen untuk setiap siklus asah | Satu Unit_ID dapat memiliki banyak siklus historis |
| `auditLogs` | Aktivitas audit penting | Tidak digunakan sebagai pengganti Movement Log |
| `systemSettings` | Pengaturan sistem | Misalnya kalender kerja, batas waktu vendor |
| `pendingTransactionLogs` | Rekam hasil sinkronisasi/antrean | Hindari menyimpan data sensitif yang tidak diperlukan |
| `problemActions` | Problem, tindakan, PIC, due date | Dapat dibuat sebagai submodul jika fase P2 |

## 8.2 Contoh dokumen Tool Unit

```json
{
  "unitId": "SB-000001",
  "toolCode": "SB-280-72",
  "category": "SAW_BLADE",
  "specification": {
    "diameter": 280,
    "thickness": "4/3",
    "bore": 30,
    "teeth": 72
  },
  "currentStatus": "SIAP PAKAI",
  "currentLocation": "GUDANG",
  "machineId": null,
  "currentCycleId": null,
  "purchaseDate": "2026-01-01",
  "active": true,
  "createdAt": "serverTimestamp",
  "updatedAt": "serverTimestamp"
}
```

Contoh tersebut hanya menggambarkan bentuk awal. Format Unit_ID, detail spesifikasi, field supplier, dokumen pembelian, dan kebijakan tanggal harus difinalisasi melalui audit master data.

## 8.3 Data Movement Log

Data bisnis mengikuti 13 kolom acuan pada Bagian 6.5. Database dapat menyimpan field sistem tambahan seperti:

- `movementId` / document ID.
- `transactionId`.
- `unitId`.
- `toolCode`.
- `activity`.
- `qty`.
- `cycleId` bila berlaku.
- `fromStatus`, `toStatus`.
- `fromLocation`, `toLocation`.
- `machineId`.
- `vendorId`.
- `actorUid` dan `actorDisplayName`.
- `clientCreatedAt` dan `serverCreatedAt`.
- `remark`.
- `source` dan `schemaVersion`.

Snapshot data deskriptif perlu dipertimbangkan untuk mempertahankan konteks histori ketika master berubah. Namun, jangan menggandakan semua data tanpa kebutuhan karena meningkatkan biaya, inkonsistensi, dan kompleksitas query.

## 8.4 Cycle_ID

- Cycle_ID dibuat ketika `KEMBALI KE GUDANG (TUMPUL)`.
- Cycle_ID melekat pada Unit_ID untuk satu rangkaian proses asah.
- Aktivitas KIRIM KE VENDOR ASAH dan SELESAI DIASAH mengacu pada Cycle_ID yang sama.
- Satu Unit_ID dapat mempunyai banyak Cycle_ID sepanjang umur alat.
- Satu Unit_ID tidak boleh memiliki dua siklus asah aktif bersamaan kecuali ada skenario khusus yang disetujui.
- Siklus baru hanya dibuat setelah siklus sebelumnya selesai atau ditutup melalui prosedur koreksi yang disetujui.

Contoh:

| Unit_ID | Cycle_ID | Activity | Hasil |
|---|---|---|---|
| SB-000001 | — | PEMBELIAN BARU | SIAP PAKAI |
| SB-000001 | — | DIPASANG KE MESIN | DIGUNAKAN |
| SB-000001 | CY-000001 | KEMBALI KE GUDANG (TUMPUL) | MENUNGGU ASAH |
| SB-000001 | CY-000001 | KIRIM KE VENDOR ASAH | DIASAH |
| SB-000001 | CY-000001 | SELESAI DIASAH | SIAP PAKAI |
| SB-000001 | CY-000002 | KEMBALI KE GUDANG (TUMPUL) | MENUNGGU ASAH |

## 8.5 Indeks dan query

Indeks Firestore ditentukan berdasarkan kebutuhan layar yang benar-benar digunakan, misalnya:

- Movement Log berdasarkan Unit_ID + tanggal.
- Movement Log berdasarkan Activity + tanggal.
- Tool Unit berdasarkan status + lokasi + kategori.
- Sharpening Cycle berdasarkan vendor + status + tanggal kirim.
- Sharpening Cycle berdasarkan Cycle_ID / Unit_ID.

Indeks harus diuji dengan query nyata dan didokumentasikan. Hindari mengunduh seluruh collection ke browser untuk memfilter data besar.

## 8.6 Agregasi dan dashboard

Angka dashboard sebaiknya dihitung oleh query terkontrol atau ringkasan terpelihara di backend. Tentukan strategi konsistensi untuk agregat. Jangan menjadikan angka hasil kalkulasi frontend sebagai angka stok resmi.

---

# 9. Kontrol asah dan performa vendor

## 9.1 Vendor awal

| Kategori | Vendor awal |
|---|---|
| Saw Blade | PT AKE Prima Sejahtera |
| Cutter | PT Interwood Pratama Graha |

Data vendor harus ditempatkan pada Master Vendor. Nama vendor tidak boleh di-hardcode di komponen UI atau aturan transaksi sehingga dapat dikelola tanpa mengubah source code.

## 9.2 Field kontrol asah

| Field | Keterangan |
|---|---|
| Cycle_ID | Identitas siklus asah |
| Unit_ID | Alat fisik |
| Kode Alat | Jenis alat |
| BC Document | Nomor dokumen BC sesuai kebijakan |
| Tanggal BC | Tanggal dokumen |
| Qty Masuk | Jumlah unit yang diajukan/dikirim sesuai definisi final |
| Qty Terima | Jumlah unit yang diterima kembali |
| Tanggal Tumpul | Tanggal Cycle_ID dibuat |
| Tanggal Kirim | Tanggal alat keluar ke vendor |
| Tanggal Terima | Tanggal hasil diterima |
| Vendor | Master Vendor |
| Lead Time Tunggu | Hari kerja dari tumpul ke kirim |
| Lead Time Asah | Hari kerja dari kirim ke terima |
| Status Siklus | Menunggu kirim / di vendor / diterima / discrepancy / ditutup |
| Hasil Pemeriksaan | Layak, perlu cek, rusak, atau hasil lain sesuai kebijakan |

Status siklus di atas merupakan status workflow internal modul Kontrol Asah, bukan penambahan Activity resmi Movement Log.

## 9.3 Perhitungan lead time

Rancangan formula:

`Lead Time Tunggu = jumlah hari kerja antara Tanggal Tumpul dan Tanggal Kirim`

`Lead Time Asah = jumlah hari kerja antara Tanggal Kirim dan Tanggal Terima`

Aturan awal: Sabtu dan Minggu tidak dihitung. Kalender libur perusahaan dapat dikelola sebagai data pengaturan. Sebelum implementasi harus ditetapkan apakah tanggal awal/akhir ikut dihitung, zona waktu, dan perlakuan transaksi pada hari libur.

## 9.4 Rekonsiliasi qty

- Setiap Unit_ID yang dikirim harus dapat dipasangkan dengan penerimaan.
- Qty kirim dan terima harus dapat dihitung dari daftar Unit_ID, bukan hanya angka bebas.
- Penerimaan parsial harus didukung atau secara eksplisit ditolak melalui kebijakan.
- Selisih harus menghasilkan discrepancy dengan PIC, alasan, tanggal, dan status penyelesaian.
- Siklus tidak boleh otomatis ditutup bila ada Unit_ID belum diterima atau discrepancy terbuka.
- Jika alat diterima tetapi kondisinya tidak layak, alat tidak boleh otomatis menjadi SIAP PAKAI.

## 9.5 Dashboard vendor

KPI yang dapat dikembangkan:

- Jumlah Unit_ID sedang di vendor.
- Jumlah unit menunggu pengiriman.
- Rata-rata Lead Time Asah.
- Median Lead Time Asah.
- Jumlah pengiriman terlambat.
- Jumlah discrepancy pengiriman/penerimaan.
- Persentase penerimaan sesuai target SLA, setelah SLA disepakati.
- Riwayat per unit dan per Cycle_ID.

Jangan membuat ranking vendor sebelum definisi SLA, periode, dan jumlah sampel ditetapkan.

---

# 10. Dashboard, laporan, dan KPI

## 10.1 Dashboard utama

Dashboard harus menjawab tiga lapisan:

1. **Kondisi saat ini:** berapa alat dan berada di mana.
2. **Masalah:** apa yang terlambat, tidak cocok, rusak, atau memerlukan pemeriksaan.
3. **Tindakan:** siapa PIC, apa langkah berikutnya, dan kapan harus selesai.

## 10.2 Laporan minimum

- Stock Status by Category.
- Stock Status by Location.
- Stock Status by Current Status.
- Movement Log by Date / Unit_ID / Activity / PIC.
- Tool Unit History.
- Machine Installation History.
- Sharpening Cycle History.
- Vendor Lead Time Report.
- Vendor Discrepancy Report.
- Scrap / Damage / Rust Report.
- Problem & Action Report.
- Data Quality / Reconciliation Report.

## 10.3 KPI yang perlu didefinisikan

| KPI | Definisi yang harus disepakati |
|---|---|
| Total unit aktif | Apakah mencakup rusak/scrap atau hanya alat aktif |
| Ready stock | Tool Unit berstatus SIAP PAKAI dan lokasi GUDANG |
| In-use | Unit berstatus DIGUNAKAN dan lokasi MESIN |
| Waiting sharpening | Unit berstatus MENUNGGU ASAH |
| At vendor | Unit berstatus DIASAH dan lokasi VENDOR |
| Average sharpening lead time | Metode rata-rata, rentang tanggal, hari kerja, dan populasi |
| Vendor overdue | SLA dan titik awal pengukuran |
| Tool usage / Counter | Definisi Counter dan unit ukur |
| Scrap rate | Denominator dan periode perhitungan |

---

# 11. UI/UX dan pengalaman pengguna

## 11.1 Arah visual

- Gaya: Premium Industrial, data-grade, sederhana dan fungsional.
- Palet: dark navy, amber sebagai aksen, cool gray, hijau terbatas untuk status baik, merah untuk kondisi kritis, kuning untuk perhatian.
- Grid dan panel boleh memberi nuansa teknis, tetapi informasi tetap menjadi prioritas.
- Kontras teks, ukuran font, dan touch target harus nyaman digunakan di area gudang.

## 11.2 Layout desktop

Cocok untuk Warehouse Admin, Supervisor, Manager, Purchasing, Exim, dan Auditor:

- Sidebar/navigation yang konsisten.
- Dashboard dan KPI.
- Tabel data dengan pencarian, filter, sort, pagination.
- Detail alat dengan histori.
- Form administrasi.
- Panel laporan dan ekspor.

## 11.3 Layout mobile

Cocok untuk operator dan transaksi di lapangan:

- Bottom navigation sederhana.
- Tombol Scan jelas dan mudah dijangkau.
- Form transaksi bertahap.
- Status Unit_ID terlihat jelas.
- Input manual tersedia jika kamera gagal.
- Tombol kamera mulai/berhenti dan izin kamera eksplisit.
- Pencegahan double tap/double submit.
- Konfirmasi detail alat sebelum commit transaksi.

## 11.4 Prinsip UX transaksi

1. Scan Unit_ID.
2. Tampilkan nama/spesifikasi alat dan current status/lokasi.
3. Tampilkan hanya aktivitas yang valid untuk state tersebut.
4. Ambil field wajib sesuai aktivitas.
5. Tampilkan ringkasan sebelum kirim.
6. Submit dengan tombol yang terkunci selama proses.
7. Tampilkan hasil backend: berhasil, ditolak, perlu koreksi, atau masuk antrean offline.
8. Sediakan link/detail ke transaksi yang baru dibuat.

---

# 12. Role, permission, dan keamanan

## 12.1 Matriks role awal

| Role | Hak akses utama | Batasan awal |
|---|---|---|
| Admin Sistem | User, role, konfigurasi, monitoring teknis | Tidak boleh mengubah histori transaksi tanpa prosedur koreksi |
| Warehouse Admin | Master alat, registrasi unit, transaksi, stok, laporan | Approval khusus mengikuti kebijakan |
| Warehouse Operator | Scan dan transaksi operasional yang ditugaskan | Tidak mengelola user/role dan master kritis |
| Warehouse SPV | Monitoring, approval, koreksi sesuai kewenangan | Semua approval terekam |
| Production Leader | Informasi mesin dan transaksi pengembalian sesuai kewenangan | Tidak mengubah master dan data vendor |
| Production Manager | Dashboard dan laporan | Read-only kecuali diberikan kewenangan tertulis |
| Purchasing | Informasi supplier dan kebutuhan pembelian | Tidak mengubah Movement Log |
| Exim / Bea Cukai | Informasi dokumen BC dan transaksi terkait | Akses dibatasi pada dokumen/kolom yang diperlukan |
| Auditor | Baca histori dan bukti audit | Read-only |

Matriks final harus menentukan izin per aksi dan per collection, bukan hanya daftar role.

## 12.2 Keamanan wajib

- Firebase Authentication.
- Role dan permission disimpan di sumber otoritatif dan tidak dapat diubah sendiri oleh pengguna.
- Firestore Security Rules bersifat deny-by-default.
- Cloud Functions memvalidasi transaksi bisnis yang kritis.
- App Check diaktifkan setelah monitoring dan pengujian.
- Audit log untuk tindakan penting.
- Tidak ada secret/API private key di frontend.
- Pembatasan domain authentication dan environment.
- Validasi input di frontend dan backend.
- Pengendalian sesi pada perangkat bersama.
- Backup dan uji pemulihan.
- Review akses berkala ketika karyawan pindah peran atau keluar.

## 12.3 Audit Log minimum

- User ID / actor.
- Timestamp server.
- Event/action.
- Target collection/document.
- Hasil (success/denied/failure).
- Correlation ID / transaction ID.
- Reason atau change summary.
- Before/after terbatas sesuai kebutuhan audit.

Jangan menyimpan password, token, secret, atau informasi sensitif yang tidak diperlukan ke log.

---

# 13. Strategi offline dan sinkronisasi

## 13.1 Prinsip

PWA dapat dibuka saat offline jika resource aplikasi telah dicache. Data yang telah dicache dapat ditampilkan sesuai kebijakan. Namun, transaksi yang memengaruhi stok resmi harus divalidasi server sebelum dianggap sah.

## 13.2 Dua jenis data offline

**A. Offline cache/read data**

- Cache file aplikasi melalui Service Worker.
- Cache data terbatas yang dibutuhkan untuk operasi.
- Tampilkan waktu terakhir sinkronisasi.
- Tampilkan indikator bahwa data mungkin sudah tidak terbaru.

**B. Pending transaction queue**

- Draft transaksi disimpan di IndexedDB.
- Setiap item diberi client-generated unique ID/idempotency key.
- Status antrean: DRAFT, PENDING_SYNC, SYNCING, ACCEPTED, REJECTED, NEEDS_REVIEW.
- Status Tool Unit resmi tidak berubah ketika transaksi masih pending.
- Ketika koneksi pulih, server memeriksa state terkini dan hak akses.
- Jika state sudah berubah, transaksi ditolak/masuk NEEDS_REVIEW dan tidak boleh otomatis menimpa transaksi yang lebih baru.

## 13.3 Alur sinkronisasi

```text
User membuat draft saat offline
          |
          v
Simpan ke IndexedDB sebagai PENDING_SYNC
          |
          v
Koneksi kembali
          |
          v
Kirim ke backend dengan idempotency key
          |
          v
Backend validasi user, state, dan business rules
          |
      +---+---+
      |       |
      v       v
 ACCEPTED  REJECTED / NEEDS_REVIEW
      |       |
      v       v
Update      Tampilkan alasan,
status resmi tindakan manual
```

## 13.4 Kebijakan perangkat bersama

Perangkat gudang dapat digunakan oleh beberapa operator. Karena itu:

- Gunakan login individual.
- Logout harus menghapus atau mengunci cache user-specific sesuai kebijakan.
- Jangan menyimpan semua data sensitif secara lokal.
- Tentukan apakah offline transaction diperbolehkan pada perangkat bersama.
- Pertimbangkan timeout sesi dan re-authentication untuk tindakan berisiko.
- Uji perilaku saat user A logout dan user B login di perangkat yang sama.

**Catatan teknis:** Firestore web offline persistence memiliki perilaku dan dukungan browser yang perlu diuji pada browser target; cache dapat bertahan antarsesi. Karena itu, kebijakan cache tidak boleh diputuskan hanya dari sisi kenyamanan.

---

# 14. Audit dan migrasi data lama

## 14.1 Baseline data untuk diverifikasi

Dalam diskusi sebelumnya pernah disebut baseline sekitar 68 tipe alat, 524 unit, dan 1.062 transaksi valid. Angka ini adalah **acuan historis untuk audit**, bukan angka final yang otomatis dinyatakan benar. Semua jumlah harus dihitung ulang dari workbook sumber yang disetujui.

## 14.2 Urutan migrasi

1. Identifikasi dan backup workbook sumber.
2. Inventarisasi sheet, kolom, formula, named range, dan relasi.
3. Audit Master Tools.
4. Audit Unit_ID dan cari duplikasi.
5. Audit Movement Log.
6. Audit Cycle_ID dan siklus yang belum selesai.
7. Hitung status terakhir per Unit_ID.
8. Periksa tanggal, PIC, mesin, vendor, dan Qty.
9. Cocokkan stok sistem dengan stok fisik.
10. Bersihkan data di staging tanpa mengubah file sumber.
11. Import ke database staging.
12. Jalankan rekonsiliasi dan perbandingan jumlah.
13. Minta persetujuan pemilik proses/Warehouse SPV.
14. Import ke production melalui prosedur terkontrol.
15. Simpan backup dan laporan migrasi.

## 14.3 Data Quality Checks

- Unit_ID unik dan tidak kosong.
- Kode Alat mengacu ke Master Tools.
- Activity hanya berisi delapan nama resmi.
- Tanggal valid dan zona waktu konsisten.
- PIC dapat ditelusuri.
- Mesin dan Kode Mesin konsisten.
- Cycle_ID hanya muncul sesuai aturan, terutama saat KEMBALI KE GUDANG (TUMPUL) sebagai titik pembentukan.
- Status akhir sesuai histori terakhir yang sah.
- Tidak ada alat berada di lebih dari satu lokasi aktif.
- Qty pengiriman dan penerimaan dapat direkonsiliasi.
- Data yang tidak bisa dipastikan diberi status exception untuk keputusan manusia.

## 14.4 Jejak asal data

Setiap record hasil migrasi sebaiknya menyimpan metadata sumber seperti nama file, sheet, nomor baris, batch migrasi, waktu import, dan hasil validasi. Data lama tidak boleh dihapus setelah migrasi hanya karena data baru telah tersedia.

## 14.5 Kasus uji spesifikasi

Kasus ketidaksesuaian spesifikasi Saw Blade yang pernah ditemukan—misalnya 280×4/3×30 Z72 dengan keterangan diamond/TCT yang tidak sesuai—dapat dijadikan skenario uji penerimaan. Jika spesifikasi tidak cocok, alat masuk pemeriksaan/exception dan tidak otomatis menjadi siap pakai.

---

# 15. Roadmap pengembangan PHASE 0–12

Setiap fase harus mempunyai deliverable, test evidence, daftar isu terbuka, dan keputusan gerbang. Jangan melanjutkan hanya karena kode sudah dibuat.

## PHASE 0 — Project Discovery & Scope

**Tujuan:** menyepakati proses, pengguna, batas proyek, dan kriteria berhasil.

**Aktivitas:** wawancara role, pemetaan proses as-is, definisi to-be, inventaris masalah, identifikasi constraint TI, definisi istilah, prioritas MVP.

**Deliverables:**
- `PROJECT_CHARTER.md`
- Scope in/out.
- Stakeholder list.
- Requirement Register.
- Assumption & Risk Register.
- Acceptance criteria awal.

**Gate:** scope dan tujuan disetujui pemilik proses.

## PHASE 1 — Audit Data Lama

**Tujuan:** memahami workbook/sumber data secara menyeluruh sebelum merancang migrasi.

**Aktivitas:** audit sheet dan kolom, formula, duplikasi, data kosong, status terakhir, Cycle_ID, hubungan antar tabel, konsistensi tanggal, dan rekonsiliasi fisik.

**Deliverables:**
- `DATA_AUDIT_REPORT.md`
- Data Dictionary aktual.
- Data Quality Report.
- Exception List.
- Migration Mapping.

**Gate:** data dan exception dipahami; data tidak dipaksa bersih tanpa keputusan manusia.

## PHASE 2 — Business Process & System Blueprint

**Tujuan:** finalisasi aturan operasional dan kontrak data.

**Aktivitas:** State Transition Matrix, Activity Rules, Cycle_ID Rules, approval matrix, role-permission matrix, data model, query patterns, error handling.

**Deliverables:**
- `BUSINESS_PROCESS.md`
- `BUSINESS_RULES.md`
- `STATE_TRANSITION.md`
- `DATABASE_SCHEMA.md`
- `ROLE_PERMISSION.md`
- `API_CONTRACT.md`

**Gate:** owner proses menyetujui seluruh transisi dan aturan kritis.

## PHASE 3 — UI/UX Design

**Tujuan:** menyelesaikan alur antarmuka sebelum implementasi.

**Aktivitas:** sitemap, user flow, wireframe desktop/mobile, prototype transaksi, scan, detail unit, kontrol asah, dashboard.

**Deliverables:**
- `UI_UX_SPECIFICATION.md`
- Wireframe.
- Prototype.
- Design tokens dan component inventory.
- Responsive behavior specification.

**Gate:** prototype dan alur utama disetujui pengguna perwakilan.

## PHASE 4 — Project & Infrastructure Setup

**Tujuan:** menyiapkan repository dan lingkungan kerja.

**Aktivitas:** GitHub repo, branching strategy, lint/test, Firebase project dev/staging/prod, secret management, environment config, CI/CD, emulator.

**Deliverables:**
- Repository baseline.
- README dan setup guide.
- Development/Staging environments.
- Firebase emulator configuration.
- CI checks.
- Baseline Security Rules.

**Gate:** developer lain dapat menjalankan proyek dan test dasar berhasil.

## PHASE 5 — Core Data Management

**Tujuan:** membangun master dan identitas unit.

**Aktivitas:** CRUD Master Tools, Tool Unit, Machine, Vendor, Unit_ID, QR generator, import staging.

**Deliverables:**
- Master data screens.
- Unit registration.
- QR label generation.
- Search/filter/pagination.
- Field validation.

**Gate:** data master unik, tervalidasi, dan terhubung dengan benar.

## PHASE 6 — Movement Transaction Engine

**Tujuan:** mengimplementasikan delapan aktivitas resmi.

**Aktivitas:** backend validation, state transition, movement log, idempotency, concurrent transaction handling, audit events, correction workflow.

**Deliverables:**
- Transaction service.
- Movement Log.
- State update projection.
- Duplicate prevention.
- Error/denial handling.
- Automated transition tests.

**Gate:** seluruh transisi yang disetujui lolos tes; tidak ada status ilegal.

## PHASE 7 — Sharpening Management

**Tujuan:** mengelola Cycle_ID dan rekonsiliasi vendor.

**Aktivitas:** Cycle creation, BC field, shipment/receipt, partial receipt policy, discrepancy, lead time, calendar.

**Deliverables:**
- Kontrol Asah.
- Cycle history.
- Vendor reference.
- Lead Time engine.
- Qty reconciliation.
- Delay/discrepancy indicators.

**Gate:** satu unit dapat ditelusuri dari tumpul sampai diterima/ditutup.

## PHASE 8 — Dashboard & Reporting

**Tujuan:** menyediakan informasi operasional dan manajerial.

**Aktivitas:** definisi KPI, agregasi, filter, export, problem/action, dashboard role-based.

**Deliverables:**
- Stock Dashboard.
- Machine Dashboard.
- Sharpening Dashboard.
- Vendor Report.
- Problem & Action.
- Export templates.

**Gate:** angka laporan cocok dengan query sumber dan hasil rekonsiliasi.

## PHASE 9 — Offline & Mobile Optimization

**Tujuan:** memastikan penggunaan PWA dan penanganan koneksi buruk.

**Aktivitas:** manifest, service worker, caching policy, IndexedDB queue, sync lifecycle, conflict UI, QR camera, mobile performance.

**Deliverables:**
- Installable PWA.
- Offline app shell.
- Limited offline read.
- Pending transaction queue.
- Sync status UI.
- Conflict/rejection workflow.
- QR scanner mobile/desktop.

**Gate:** perangkat target diuji pada kondisi online/offline dan multi-user.

## PHASE 10 — Full System Testing

**Tujuan:** menguji fungsi, integritas, keamanan, dan performa sistem.

**Aktivitas:** unit, integration, end-to-end, security, browser/device, concurrency, offline, recovery, load test yang relevan.

**Deliverables:**
- `TEST_PLAN.md`
- Test execution report.
- Defect list.
- Security Rules test evidence.
- Performance baseline.
- Regression report.

**Gate:** tidak ada blocker atau critical defect yang terbuka.

## PHASE 11 — UAT & Pilot Production

**Tujuan:** membuktikan bahwa aplikasi cocok dengan pekerjaan nyata.

**Aktivitas:** data pilot, training terbatas, skenario nyata, rekonsiliasi stok, pengumpulan feedback, perbaikan, sign-off.

**Deliverables:**
- UAT scenarios.
- UAT result.
- Pilot issue log.
- Reconciliation report.
- Operational sign-off.

**Gate:** pemilik proses menyetujui kesiapan penggunaan.

## PHASE 12 — Go Live & Handover

**Tujuan:** meluncurkan aplikasi dan menyerahkan sistem untuk operasional.

**Aktivitas:** freeze data, backup, final migration, user provisioning, production deploy, monitoring, SOP training, handover.

**Deliverables:**
- Production release.
- `USER_GUIDE.md`
- `SOP_WAREHOUSE.md`
- `DEPLOYMENT_GUIDE.md`
- `BACKUP_RECOVERY.md`
- Training material.
- Release notes.
- Support/escalation procedure.

**Gate:** aplikasi aktif, user terdaftar, data tervalidasi, support dan recovery siap.

---

# 16. Strategi pengujian dan UAT

## 16.1 Skenario uji minimum

| No. | Skenario | Hasil yang diharapkan |
|---:|---|---|
| 1 | Registrasi Unit_ID baru | Unit tercatat dan QR terbentuk |
| 2 | Registrasi Unit_ID ganda | Ditolak |
| 3 | Scan Unit_ID valid | Detail sesuai database |
| 4 | Scan QR tidak dikenal | Pesan tidak ditemukan; tidak ada transaksi |
| 5 | Pasang alat siap pakai | Status DIGUNAKAN, lokasi MESIN |
| 6 | Pasang alat yang sudah digunakan | Ditolak |
| 7 | Kembali dengan kondisi siap | Status SIAP PAKAI, lokasi GUDANG |
| 8 | Kembali dalam kondisi tumpul | Cycle_ID baru dibuat dan MENUNGGU ASAH |
| 9 | Kirim alat yang belum tumpul | Ditolak |
| 10 | Kirim ke vendor | Status DIASAH, lokasi VENDOR |
| 11 | Kirim alat yang sama dua kali | Duplikat ditolak |
| 12 | Terima hasil asah | Qty dan kondisi tercatat; siklus ditutup jika lengkap |
| 13 | Qty terima berbeda | Discrepancy dibuat; siklus tidak ditutup otomatis |
| 14 | Pasang alat RUSAK | Ditolak |
| 15 | Pasang alat PERLU CEK | Ditolak |
| 16 | Operator menghapus Movement Log | Ditolak |
| 17 | User tanpa role mencoba transaksi | Ditolak dan tercatat |
| 18 | Dua operator submit unit sama bersamaan | Hanya transaksi sah yang berhasil; konflik terlihat |
| 19 | Internet terputus sebelum submit | Draft tertunda, stok resmi tidak berubah |
| 20 | Internet pulih | Backend memvalidasi ulang sebelum menerima |
| 21 | User A logout lalu User B login | Data/cache A tidak bocor ke B |
| 22 | Backup lalu restore | Data pulih dan dapat diverifikasi |

## 16.2 Tingkatan pengujian

- Unit Test: fungsi validasi, formula lead time, ID generation, mapping status.
- Integration Test: Firestore, Cloud Functions, Authentication, Security Rules.
- End-to-End Test: alur operator dari scan sampai histori.
- Security Test: hak akses, akses langsung ke API, manipulasi payload, rules bypass.
- Concurrency Test: dua user pada Unit_ID yang sama.
- Offline Test: queue, konflik, retry, duplikasi, perangkat bersama.
- Data Migration Test: count, referential integrity, sample record trace.
- Performance Test: daftar Unit, pencarian, dashboard, scan-to-detail.
- Recovery Test: backup dan restore.

## 16.3 Kriteria bug

- **Blocker/Critical:** data hilang/korup, transaksi ilegal diterima, akses tidak sah, stok resmi salah, transaksi ganda.
- **High:** fitur utama gagal, scanner tidak bekerja pada perangkat target, sinkronisasi tidak aman.
- **Medium:** masalah UX atau report yang memiliki workaround tetapi tetap harus diperbaiki.
- **Low:** kosmetik dan penyempurnaan minor.

---

# 17. Kriteria penerimaan dan Go Live

Aplikasi belum boleh dinyatakan siap hanya karena dapat dibuka atau tampilan sudah selesai.

## 17.1 Definition of Done

- [ ] Semua Unit_ID aktif unik.
- [ ] Setiap Unit_ID terkait dengan Master Tool yang valid.
- [ ] Movement Log mencatat actor, timestamp, ID transaksi, activity, dan Unit_ID.
- [ ] Aktivitas hanya memakai delapan nama resmi.
- [ ] Status dan lokasi konsisten dengan histori terakhir yang sah.
- [ ] Tidak ada transisi status ilegal yang berhasil.
- [ ] Double submit dan retry tidak menghasilkan transaksi ganda.
- [ ] Riwayat tidak dapat dihapus oleh operator biasa.
- [ ] Cycle_ID dapat ditelusuri untuk setiap siklus asah.
- [ ] Qty kirim/terima dapat direkonsiliasi.
- [ ] QR berfungsi pada perangkat target.
- [ ] Offline queue tidak mengubah stok resmi sebelum validasi server.
- [ ] Role/permission diuji untuk setiap jenis pengguna.
- [ ] Dashboard dan laporan cocok dengan data sumber.
- [ ] Backup dan pemulihan sudah diuji.
- [ ] SOP dan panduan pengguna tersedia.
- [ ] UAT ditandatangani pemilik proses.

## 17.2 Checklist Go Live

**Sebelum deployment:**
- Freeze perubahan schema.
- Backup sistem lama dan database staging.
- Selesaikan blocker/critical defects.
- Verifikasi rules dan konfigurasi production.
- Verifikasi domain, HTTPS, App Check, dan environment secrets.
- Siapkan akun/role dan dukungan pengguna.

**Saat cutover:**
- Tetapkan waktu cutover.
- Ambil snapshot data final.
- Jalankan migrasi final.
- Rekonsiliasi total record, status, dan sampel Unit_ID.
- Aktifkan production access.
- Monitor transaksi pertama.

**Setelah Go Live:**
- Monitor error dan antrean transaksi.
- Cek konsistensi stok.
- Kumpulkan issue pengguna.
- Tinjau akses dan log.
- Pastikan backup terjadwal berjalan.
- Lakukan review pasca-implementasi.

---

# 18. Dokumen proyek yang wajib tersedia

| Nama file | Isi |
|---|---|
| `PROJECT_CHARTER.md` | Tujuan, sponsor, ruang lingkup, batas proyek |
| `BUSINESS_PROCESS.md` | Proses as-is dan to-be |
| `BUSINESS_RULES.md` | Aturan transaksi dan pengecualian |
| `DATA_DICTIONARY.md` | Field, tipe, definisi, wajib/opsional |
| `DATABASE_SCHEMA.md` | Collection, relasi, contoh dokumen, indeks |
| `STATE_TRANSITION.md` | State machine dan transisi yang sah |
| `ROLE_PERMISSION.md` | Matriks hak akses |
| `UI_UX_SPECIFICATION.md` | Wireframe, flow, komponen, responsif |
| `API_DOCUMENTATION.md` | Callable API, request/response, error code |
| `SECURITY_SPECIFICATION.md` | Auth, rules, App Check, threat model |
| `MIGRATION_PLAN.md` | Mapping, ETL, validasi, cutover |
| `TEST_PLAN.md` | Kasus uji, expected result, evidence |
| `UAT_REPORT.md` | Hasil UAT dan sign-off |
| `USER_GUIDE.md` | Panduan pengguna |
| `SOP_WAREHOUSE.md` | SOP aktivitas alat dan proses asah |
| `DEPLOYMENT_GUIDE.md` | Setup, build, deploy, rollback |
| `BACKUP_RECOVERY.md` | Backup, restore, RPO/RTO yang disepakati |
| `CHANGELOG.md` | Riwayat perubahan versi |

---

# 19. Risiko, asumsi, dan keputusan terbuka

## 19.1 Risiko utama

| Risiko | Dampak | Mitigasi |
|---|---|---|
| Data lama tidak konsisten | Stok awal salah | Audit, exception list, rekonsiliasi fisik |
| Unit_ID ganda/tidak stabil | Riwayat bercampur | Unique ID policy dan duplicate check |
| Transaksi bersamaan | Status/stock conflict | Server-side transaction dan idempotency |
| Offline disalahartikan sebagai sukses | Data resmi tidak konsisten | Pending queue dan status pending yang jelas |
| Hak akses terlalu luas | Perubahan tidak sah | Deny-by-default, least privilege, review role |
| Cycle_ID salah | Lead time dan histori asah salah | State transition tests dan validasi unit aktif |
| Dokumen BC tidak lengkap | Audit/Exim bermasalah | Definisi field dan approval sebelum PHASE 7 |
| Counter tidak jelas | KPI pemakaian salah | Definisikan sumber, unit, reset, dan PIC |
| Vendor qty tidak cocok | Alat tidak terlacak | Discrepancy workflow dan rekonsiliasi per Unit_ID |
| Ketergantungan konektivitas | Operasi terhambat | Offline read/queue yang terkendali dan SOP fallback |
| Biaya Firebase membesar | Biaya operasi meningkat | Query terukur, pagination, indeks, monitoring biaya |

## 19.2 Asumsi awal

- Satu Unit_ID mewakili satu alat fisik.
- Aktivitas resmi terdiri dari delapan aktivitas di Bagian 4.
- Lokasi resmi terdiri dari GUDANG, MESIN, dan VENDOR.
- Cycle_ID dibuat saat KEMBALI KE GUDANG (TUMPUL).
- Saw Blade diarahkan ke PT AKE Prima Sejahtera dan Cutter ke PT Interwood Pratama Graha sebagai mapping vendor awal.
- Sabtu dan Minggu tidak dihitung dalam lead time; kalender libur perusahaan belum ditetapkan.
- Firestore direkomendasikan sebagai database target, tetapi persetujuan TI/organisasi masih diperlukan.

## 19.3 Keputusan yang harus difinalisasi sebelum coding transaksi

| No. | Pertanyaan | Dampak | Rekomendasi awal / catatan |
|---:|---|---|---|
| 1 | Apa definisi Counter? | Data pemakaian, KPI, umur alat | Tentukan apakah counter mesin, jumlah produksi, atau jumlah pemakaian; definisikan unit dan sumber |
| 2 | Bagaimana aturan dokumen BC? | Kontrol asah, Exim, audit | Tentukan jenis dokumen, kapan wajib, field nomor/tanggal/lampiran, siapa PIC |
| 3 | Siapa memeriksa spesifikasi barang baru? | Penerimaan dan status awal | Tentukan pemeriksa dan approver; barang mismatch tidak langsung menjadi SIAP PAKAI |
| 4 | Transaksi apa yang perlu approval SPV? | Role dan workflow | Minimal evaluasi scrap/rusak, koreksi transaksi, dan discrepancy |
| 5 | Bolehkah transaksi dibuat offline? | Desain queue dan SOP | Rekomendasi: boleh sebagai pending/draft, tetapi stok resmi berubah hanya setelah server menerima |
| 6 | Apakah penerimaan vendor boleh parsial? | Cycle closure | Perlu keputusan; rekomendasi: dukung parsial dengan daftar unit yang belum diterima |
| 7 | Bagaimana kondisi KARAT diselesaikan? | State transition | Tentukan pemeriksa, hasil cek, dan aktivitas resmi yang dapat dipakai untuk kembali ke status normal |
| 8 | Bagaimana scrap secara fisik dicatat? | Lokasi dan stok | Jangan menambah enum lokasi sebelum disetujui; tentukan area fisik dan bukti disposal |
| 9 | Bagaimana format Unit_ID? | Label, QR, migrasi | Pertahankan ID lama yang valid atau tetapkan format baru dengan mapping historis |
| 10 | SLA vendor berapa hari kerja? | Overdue dan vendor KPI | Definisikan per kategori vendor dan tanggal mulai hitung |
| 11 | Bagaimana Counter reset saat alat diasah? | Riwayat umur/pemakaian | Tentukan counter cumulative atau per cycle |
| 12 | Apakah unit bisa hilang/tidak kembali? | Rekonsiliasi status dan tanggung jawab | Definisikan exception dan approval, tanpa membuat activity baru tanpa persetujuan |

---

# 20. Referensi teknis dan industri

Referensi berikut digunakan sebagai landasan konsep. Fitur dan paket produk pihak ketiga bukan spesifikasi wajib untuk aplikasi ini; rancangan harus disesuaikan dengan kebutuhan proses internal.

## 20.1 Referensi industri

1. **ZOLLER — Tool Management**: referensi pengelolaan cutting-tool, transparansi tool warehouse, lifecycle di shopfloor, storage, dan integrasi manufaktur.  
   https://zoller-usa.com/products/tool-management

2. **Ingersoll MATRIX — Tool Storage and Management**: referensi kontrol inventory cutting tools, supplier, stock, lokasi, technical data, usage history, KPI, dan laporan.  
   https://www.ingersoll-imc.com/product-lines/matrix

## 20.2 Referensi PWA dan frontend

3. **MDN — Making PWAs Installable**: manifest, icon, HTTPS, dan kriteria instalasi PWA.  
   https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Making_PWAs_Installable

4. **MDN — Offline and Background Operation**: peran service worker dan cache untuk pengalaman offline.  
   https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/Guides/Offline_and_background_operation

5. **Vite — Getting Started**: setup project dan build tool frontend.  
   https://vite.dev/guide/

6. **React — Learn**: dokumentasi resmi React.  
   https://react.dev/learn

7. **ZXing Browser**: library pembaca barcode/QR pada browser; kompatibilitas harus tetap diuji pada perangkat target.  
   https://github.com/zxing-js/browser

## 20.3 Referensi Firebase

8. **Firestore — Access Data Offline**: cache lokal dan sinkronisasi offline; perhatikan bahwa perubahan pada dokumen yang sama dapat menerapkan last-write-wins dan web persistence perlu dikonfigurasi.  
   https://firebase.google.com/docs/firestore/manage-data/enable-offline

9. **Firestore — Transactions and Batched Writes**: atomic transaction, retry ketika terjadi concurrent edit, serta batasan bahwa transaction gagal saat client offline.  
   https://firebase.google.com/docs/firestore/manage-data/transactions

10. **Firebase Authentication for Web**: autentikasi web dan metode sign-in.  
    https://firebase.google.com/docs/auth/web/start

11. **Firebase App Check**: perlindungan tambahan untuk backend dari klien yang tidak sah; bukan pengganti autentikasi/authorization.  
    https://firebase.google.com/docs/app-check

12. **Firestore Security Rules**: kontrol akses dan validasi permintaan database.  
    https://firebase.google.com/docs/firestore/security/get-started

13. **Firebase Local Emulator Suite — Authentication Emulator**: pengujian lokal terhadap autentikasi dan integrasi sebelum produksi.  
    https://firebase.google.com/docs/emulator-suite/connect_auth

## 20.4 Referensi keamanan

14. **OWASP Application Security Verification Standard (ASVS)**: kerangka persyaratan keamanan aplikasi web dan layanan, dapat digunakan sebagai checklist review keamanan.  
    https://asvs.owasp.org/

---

# 21. Rekomendasi urutan eksekusi

Mulai dari **PHASE 0 — Project Discovery & Scope**, lalu PHASE 1 audit workbook, PHASE 2 blueprint bisnis/data, dan PHASE 3 desain UI/UX. Jangan mulai dari dashboard atau scanner sebelum definisi Unit_ID, status, lokasi, Cycle_ID, Counter, approval, dan aturan penerimaan vendor disetujui.

Setiap fase harus menghasilkan:

- Dokumen deliverable.
- Bukti pengujian atau validasi.
- Daftar asumsi dan isu terbuka.
- Daftar perubahan terhadap rancangan sebelumnya.
- Keputusan gate yang disetujui pihak berwenang.

**Prinsip penutup:** keberhasilan sistem ditentukan oleh integritas identitas Unit_ID, Movement Log, Cycle_ID, aturan status/lokasi, rekonsiliasi vendor, dan audit trail. Tampilan yang baik mendukung pekerjaan, tetapi tidak dapat menggantikan proses bisnis dan data yang benar.

---

**Akhir dokumen — Master Plan PWA Monitoring Saw Blade & Cutter, Versi 1.0**
