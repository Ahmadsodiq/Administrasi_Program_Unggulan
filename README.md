# Administrasi Unggulan Sore

Web app pengelolaan kegiatan sore MTs Al Qodiri I Jember. Aplikasi ini berdiri sendiri dan terpisah dari Administrasi Madrasah pagi.

Stack: React + Vite + Tailwind CSS + TypeScript, Hono di Cloudflare Workers, database Cloudflare D1. Satu Worker melayani tampilan dan API `/api` di alamat yang sama.

Tahap fondasi (selesai dan sudah live): setup admin pertama, login, peran Admin/Pengelola/Ustadz, dashboard hitungan data, Pengaturan profil aplikasi, saklar aktif/nonaktif menu dan fitur, serta manajemen pengguna.

**Tahap 2 — data master + import Excel** (isi repo saat ini): menu Kelas dan menu Kelompok & Mapel (CRUD + aktif/nonaktif, tombol **Anggota** untuk mencentang siswa masuk/keluar/pindah sekaligus), Data Siswa dan Data Ustadz/Guru (pencarian, saringan, pagination dari server, tambah/ubah/hapus), unduh template import Excel dengan lembar Petunjuk, import dengan pratinjau (baris baru/diperbarui/bermasalah ditandai sebelum disimpan; siswa diperbarui berdasarkan NIS/NISN), export Excel, dan cetak daftar. Saklar fitur import/export/cetak di Pengaturan dihormati tampilan dan backend. Akun Ustadz hanya dapat melihat Data Siswa. Menu Jadwal dan Persuratan masih halaman penanda untuk tahap berikutnya; menu Nilai lama digantikan menu Rapor (lihat di bawah).

Tahap 2 **tidak memerlukan SQL baru**: semua tabelnya sudah dibuat migrasi `0001_fondasi.sql`. Cukup deploy kode terbaru. Urutan pengisian yang disarankan: buat Kelompok dan Mapel/Program dulu di menu Kelompok, baru import siswa dan ustadz agar kolom kelompok/mapel di Excel cocok. Kelas umum yang belum ada dibuat otomatis saat import siswa.

**Kelompok utama + cabang per hari**: kelompok utama siswa diatur lewat tombol **Anggota** di menu Kelompok, tab **Kelompok utama**. Bila pada hari tertentu siswa mengikuti kelompok lain, atur di tab **Hari tertentu**: pilih hari (Senin–Minggu), centang siswa dari kelompok mana pun yang hari itu ikut kelompok ini, lalu simpan. Kelompok utamanya tidak berubah; lepas centang mengembalikannya ke kelompok utama pada hari itu. Satu siswa hanya satu kelompok per hari. Daftar anggota dan Data Siswa menampilkan label cabangnya, dan hitungan kelompok menampilkan jumlah efektif hari ini. Fitur ini **memerlukan SQL baru satu kali**: jalankan isi `migrations/0003_kelas_cabang.sql` di D1 Console **sebelum** deploy kode fitur ini; sebelum itu tab Hari tertentu menampilkan pesan untuk menjalankan SQL 0003 dan menu lain tetap berjalan. Import Excel siswa tidak menimpa pengaturan cabang.

Untuk tahap absensi/jadwal berikutnya, daftar siswa efektif satu kelompok pada satu hari/tanggal diambil dari `GET /api/kelas/:id/efektif?tanggal=YYYY-MM-DD` (atau `?hari=1..7`, 1 = Senin; tanpa parameter berarti hari ini waktu Asia/Jakarta). Responsnya berisi siswa aktif anggota utama yang hari itu tidak cabang keluar (`sumber: "utama"`) ditambah siswa cabang masuk (`sumber: "cabang"`, lengkap dengan kelompok utamanya), beserta `total`, `total_utama`, dan `total_cabang`.

**Menu Siswa Non Muqim** (absensi kehadiran khusus siswa non muqim): tombol **Atur Siswa Non Muqim** untuk mencentang daftarnya (admin/pengelola), absensi harian Hadir/Sakit/Izin/Alpa dengan tombol Hadir semua dan keterangan (ustadz boleh mengisi), serta rekap bulanan H/S/I/A + persentase hadir yang bisa diekspor Excel dan dicetak. Menu ini punya saklar sendiri di Pengaturan. Menu ini **memerlukan SQL baru satu kali**: jalankan isi `migrations/0002_non_muqim.sql` di D1 Console **sebelum** deploy kode menu ini. Sebelum SQL itu dijalankan, menu menampilkan pesan untuk menjalankan SQL 0002 dan dashboard menampilkan tanda strip pada hitungan non muqim; menu lain tetap berjalan.

**Menu Absensi (Pagi, Sore, Malam)**: tiga sub menu **Absen Pagi**, **Absen Sore**, dan **Absen Malam**, masing-masing per tanggal dan per kelompok. Daftar siswa adalah siswa aktif **efektif** kelompok itu pada hari tanggal tersebut (anggota utama yang tidak cabang keluar ditambah siswa cabang masuk, berlabel Cabang), diisi Hadir/Sakit/Izin/Alpa + keterangan dengan tombol Hadir semua yang tidak menimpa pilihan manual/tersimpan. Ketiga sesi tersimpan terpisah per siswa+tanggal+sesi. Kelompok yang dicatat adalah **kelompok efektif saat absen**, sehingga rekap bulanan per kelompok+sesi (H/S/I/A + persentase hadir, export Excel, cetak kop) tetap stabil walau pengaturan cabang berubah sesudahnya; menyimpan ulang status yang sama dari kelompok efektif lain memindahkan catatannya ke kelompok terakhir. Dashboard menampilkan ringkasan hari ini per sesi (kelompok yang sudah diabsen dari total kelompok aktif, jumlah H/S/I/A). Saklar menu Absensi dan saklar tiap sesi (Pagi/Sore/Malam) ada di Pengaturan; sesi yang dimatikan hilang dari menu dan ditolak backend, datanya tetap tersimpan. Admin, pengelola, dan ustadz boleh mengisi dan melihat rekap. Menu ini **memerlukan SQL baru satu kali**: jalankan isi `migrations/0004_absensi.sql` di D1 Console **sebelum** deploy kode menu ini. Sebelum SQL itu dijalankan, menu Absensi menampilkan pesan untuk menjalankan SQL 0004, ringkasan dashboard menampilkan tanda strip, dan menu lain tetap berjalan. Import Excel siswa tidak menyentuh data absensi. Rekap Bulanan punya tiga tampilan: **Per Kelompok** (per kelompok+sesi seperti semula), **Per Siswa** (cari siswa, ringkasan H/S/I/A + persentase per sesi Pagi/Sore/Malam dan gabungan, rincian per tanggal berisi sesi, status, keterangan, dan kelompok tempat terabsen dengan label Cabang bila beda dari kelompok utama; export Excel dua lembar Ringkasan+Rincian dan cetak kop laporan satu siswa), dan **Per Kelas Umum** (semua siswa aktif kelas umum itu termasuk yang belum berkelompok, kolom Kelompok/Mapel berisi kelompok utama plus ringkasan cabang per hari, H/S/I/A + persentase per sesi dan gabungan dalam tabel lebar yang bisa digeser di HP dengan nama siswa tetap terlihat; export Excel dan cetak kop landscape). Siswa nonaktif pada rekap per kelas umum hanya tampil berlabel Nonaktif bila masih punya catatan absensi bulan itu. Sesi yang saklarnya mati tidak ditampilkan dan tidak dihitung pada rekap per siswa maupun per kelas umum. Rekap per siswa dan per kelas umum **tidak memerlukan SQL baru** (memakai tabel absensi dan kelas_umum yang sudah ada); sebelum SQL 0005 dijalankan, rekap per kelas umum menampilkan pesan untuk menjalankan SQL 0005.

**Kelas umum + menu Kelompok sendiri (migrasi 0005)**: setiap siswa kini punya **Kelas Umum** mengikuti Administrasi Madrasah pagi (7A sampai 9F) dan **Kelompok** pembelajaran unggulan yang terpisah. Siswa Aliyah yang ikut pembelajaran dimasukkan dengan kelas umum Aliyah-nya (misalnya 10A, 11B, 12A) secara manual atau lewat Excel; daftar kelas umum tidak terkunci 7–9. Menu **Kelas** mengelola kelas umum (CRUD, jumlah siswa, tombol Anggota centang untuk koreksi), menu **Kelompok & Mapel** mengelola kelompok (anggota centang, cabang per hari) dan mapel. Absensi Pagi/Sore/Malam mengikuti **kelompok efektif** hari itu, bukan kelas umum; kelas umum hanya tampil sebagai keterangan. Data Siswa menampilkan dan dapat disaring per kelas umum maupun per kelompok. Template/import/export Excel siswa memakai kolom **Kelas Umum** dan **Kelompok** terpisah: kelas umum yang belum ada **dibuat otomatis** saat import (disebut di pratinjau), sedangkan kelompok harus sudah ada agar salah ketik tidak menjadi kelompok baru (barisnya bermasalah di pratinjau). Kolom Kelompok atau Kelas Umum yang kosong pada siswa lama **tidak menghapus** penempatan lama; pada siswa baru berarti belum berkelompok/berkelas umum. Import tidak menimpa penanda non muqim. Saklar menu Kelas dan Kelompok terpisah di Pengaturan; data saklar lama yang hanya punya kunci "master" membuat keduanya mengikuti nilai master lama. Fitur ini **memerlukan SQL baru satu kali**: jalankan isi `migrations/0005_kelas_umum_kelompok.sql` di D1 Console **sebelum** deploy kode fitur ini. Migrasi ini hanya menambah tabel `kelas_umum` dan kolom `siswa.kelas_umum_id`; tabel lama `kelas` sengaja **tidak di-rename** dan tetap menjadi kelompok secara internal, sehingga data kelompok, cabang, dan absensi yang sudah ada tidak disentuh. Sebelum SQL itu dijalankan, menu Kelas menampilkan pesan untuk menjalankan SQL 0005, hitungan kelas umum di dashboard menampilkan tanda strip, dan menu lain tetap berjalan. File import ulang 378 siswa dengan Kelas Umum terisi ada di folder `import-siswa-unggulan-sore/data-siswa-kelas-umum.xlsx` (kolom Kelompok kosong, aman untuk import ulang).

**Mapel ustadz centang banyak (migrasi 0006)**: satu ustadz/guru bisa mengajar lebih dari satu mapel/program. Di form Tambah/Ubah Data Ustadz, mapel dipilih dengan centang (boleh kosong, satu, atau banyak; mapel nonaktif yang sudah tercentang tetap tampil berlabel nonaktif). Tabel Data Ustadz menampilkan semua mapelnya, pencarian mencakup nama mapel, dan saringan per mapel menampilkan ustadz multi-mapel di tiap mapelnya (saringan Belum bermapel tetap ada). Hitungan ustadz per mapel di menu Kelompok & Mapel mengikuti centangan; menghapus mapel hanya membersihkan centangannya (data ustadz tetap ada), menghapus ustadz membersihkan centangannya. Import/export/template Excel ustadz: kolom Mapel/Program berisi semua nama mapel dipisah koma (titik koma juga diterima saat import), misalnya "Tahfidz, Bahasa Arab"; nama mapel yang belum ada membuat barisnya bermasalah di pratinjau dengan nama yang tidak dikenal disebutkan. Kolom Mapel kosong pada ustadz lama **tidak menghapus** mapel lama (sama seperti import siswa; mengosongkan mapel lewat centang di form), pada ustadz baru berarti belum bermapel. Cetak daftar ustadz memuat semua mapel. Fitur ini **memerlukan SQL baru satu kali**: jalankan isi `migrations/0006_ustadz_mapel.sql` di D1 Console **sebelum** deploy kode fitur ini; SQL itu membuat tabel penghubung `ustadz_mapel` dan menyalin mapel tunggal lama tiap ustadz menjadi centangan pertama, jadi tidak ada data yang hilang. Kolom lama `ustadz.mapel_id` dipertahankan sebagai mapel pertama. Sebelum SQL itu dijalankan, aplikasi tetap jalan dengan mapel tunggal lama; menyimpan ustadz dengan lebih dari satu mapel (form maupun import) ditolak dengan pesan untuk menjalankan SQL 0006.

**Menu Rapor Program Unggulan (migrasi 0007)**: menu Nilai placeholder lama digantikan menu **Rapor** yang sekalian memuat input nilai (tautan lama `#/nilai` membuka menu Rapor; kunci saklar lama `nilai` dipertahankan di data agar pengaturan lama tidak rusak, tetapi tidak ditampilkan lagi di Pengaturan — saklar menu Rapor memakai kunci baru `rapor`, data saklar lama tanpa kunci itu dianggap aktif). Isinya per periode (tahun ajaran + semester Ganjil/Genap): **Input Nilai** per kelompok + mapel (daftar siswa aktif anggota utama ditambah siswa cabang masuk berlabel Cabang; kolom Nilai Harian, Nilai Ujian 0–100 boleh kosong dengan Nilai Akhir terbobot otomatis — atau satu kolom Nilai Akhir langsung bila saklar bobot dimatikan (lihat saklar bobot di bawah), Predikat A ≥ 90 / B ≥ 80 / C ≥ 70 / D < 70, deskripsi opsional yang bila kosong dicetak dengan teks bawaan sesuai predikat; simpan sekaligus, baris yang dikosongkan seluruhnya dibersihkan, satu komponen kosong berarti belum lengkap dan tidak pernah dianggap 0), **Catatan Pembina** per siswa per periode (daftar per kelompok atau per kelas umum), **Leger** per kelompok dan per kelas umum (baris siswa, kolom nilai akhir semua mapel aktif, rata-rata dari mapel yang lengkap saja, penanda sel kosong, ringkasan kelengkapan, export Excel dan cetak landscape), **Cetak Rapor** per siswa, per kelompok, atau per kelas umum (satu siswa satu halaman, format dokumen resmi Times New Roman berkop garis ganda hitam putih dengan logo madrasah di kiri kop (logo tertanam di bundle agar selalu siap cetak) — logo yang sama juga tampil di kop semua cetakan lain (leger, daftar siswa/ustadz, rekap absen, Non Muqim), dan jendela cetak menunggu logo termuat sebelum mencetak: identitas nama/NIS/NISN/kelas umum/kelompok, tabel mapel yang sudah ada nilainya, rata-rata, kehadiran, catatan pembina, tanda tangan Orang Tua/Wali, Wali Kelas (nama wali kelas umum tiap siswa dari menu Kelas; kosong atau tidak berkelas umum tampil garis kosong), dan Kepala Madrasah; sebelum cetak batch kelengkapan nilai diperiksa dan dimintakan konfirmasi bila masih ada yang kosong), dan **Pengaturan** rapor per periode (admin/pengelola saja: saklar **Pakai bobot nilai** bawaan hidup, bobot Harian : Ujian bawaan 60 : 40 dengan jumlah wajib 100, rentang tanggal kehadiran semester, nama kepala, tempat tanda tangan). Saklar hidup: nilai akhir tidak disimpan terpisah, dihitung saat dibaca dari bobot periode itu, jadi mengubah bobot langsung menghitung ulang semua nilai akhir periode tersebut. Saklar mati (untuk nilai yang sudah matang/fix): Input Nilai hanya satu kolom Nilai Akhir yang diisi langsung, cetak rapor tanpa kolom Harian/Ujian, dan predikat/leger/rata-rata/kelengkapan memakai nilai akhir langsung itu. Kehadiran rapor diambil otomatis dari tabel absensi dalam rentang tanggal pengaturan, sesi yang saklarnya aktif saja, dihitung **unik per tanggal** agar tiga sesi dalam sehari tidak terhitung tiga kali; bila status dalam sehari berbeda, yang dicatat status terberat (Alpa > Sakit > Izin). Bila rentang tanggal belum diatur, kehadiran tampil strip dengan petunjuk mengaturnya. Admin/pengelola penuh; ustadz boleh input nilai, mengisi catatan, melihat leger, dan mencetak rapor, tetapi tidak dapat mengubah pengaturan rapor. Saklar menu Rapor serta saklar fitur export Excel dan cetak dihormati backend (403 bila mati). Menghapus siswa membersihkan nilai dan catatannya, menghapus mapel membersihkan nilai mapel itu, dan menghapus kelompok membersihkan nilai yang diinput lewat kelompok itu. Menu ini **memerlukan SQL baru satu kali**: jalankan isi `migrations/0007_rapor.sql` di D1 Console **sebelum** deploy kode menu ini; SQL itu idempoten (aman bila terlanjur dijalankan dua kali). Sebelum SQL itu dijalankan, menu Rapor menampilkan pesan untuk menjalankan SQL 0007 dan menu lain tetap berjalan.

## Cara pasang

Ikuti urutan ini satu-satu. Jangan loncat, terutama bagian database dan secret.

### 1. Buat repo GitHub

1. Di GitHub, buat repository baru bernama `administrasi-unggulan-sore`.
2. Disarankan pilih **Private**.
3. Upload semua file proyek ini ke repo tersebut **satu-satu dengan struktur folder yang sama persis**. Folder yang harus ada di repo: `migrations/`, `src/`, `src/lib/`, `src/pages/`, dan `src/worker/`.
4. File yang diupload: `package.json`, `package-lock.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `wrangler.jsonc`, `.gitignore`, `README.md`, `migrations/0001_fondasi.sql`, `src/main.tsx`, `src/App.tsx`, `src/index.css`, `src/vite-env.d.ts`, `src/lib/api.ts`, `src/pages/Dashboard.tsx`, `src/pages/Pengaturan.tsx`, `src/pages/Placeholder.tsx`, dan `src/worker/index.ts`.
5. Folder `node_modules/` dan `dist/` **tidak** diupload. Keduanya dibuat otomatis saat build di Cloudflare.

### 2. Buat database D1

1. Masuk ke dashboard Cloudflare.
2. Buka **Workers & Pages**, lalu menu **D1**.
3. Klik **Create database**.
4. Nama database isi persis: `administrasi-unggulan-sore-db`.
5. Setelah database jadi, salin **Database ID**-nya. Database ID ini bukan password, tetapi tetap simpan baik-baik.

### 3. Ganti database_id di wrangler.jsonc

1. Di repo GitHub, buka file `wrangler.jsonc`.
2. Cari tulisan `GANTI_DENGAN_DATABASE_ID_D1_ANDA`.
3. Ganti tulisan itu dengan Database ID dari langkah 2. Tanda kutipnya jangan dihapus.
4. Commit perubahan tersebut.

Tanpa langkah ini aplikasi tidak dapat terhubung ke database D1 yang benar.

### 4. Jalankan SQL migrasi di D1 Console

1. Di Cloudflare, buka database `administrasi-unggulan-sore-db`.
2. Buka tab **Console**.
3. Buka file `migrations/0001_fondasi.sql`, salin **seluruh isinya**, tempel ke Console, lalu klik **Execute**.
4. File SQL ini sengaja berupa SQL polos tanpa komentar karena D1 Console menolak komentar dan perintah selain SQL. Jangan menambahkan komentar atau perintah wrangler ke dalamnya.
5. Migrasi ini membuat tabel pengguna, pengaturan, kelas, mapel, ustadz, dan siswa yang masih kosong. Tidak ada password apa pun di dalam SQL.

### 5. Hubungkan Worker ke repo GitHub

1. Di Cloudflare, buka **Workers & Pages**.
2. Klik **Create**, lalu pilih cara membuat Worker dari repository GitHub / **Import a repository** (nama menu dapat sedikit berbeda mengikuti tampilan Cloudflare).
3. Hubungkan akun GitHub bila diminta, lalu pilih repo `administrasi-unggulan-sore`.
4. Nama Worker isi persis: `administrasi-unggulan-sore`.
5. Root directory biarkan `/` atau kosong.
6. Build command isi: `npm run build`
7. Deploy command isi: `npx wrangler deploy`
8. Simpan, tetapi **jangan deploy dulu sebelum langkah 6 selesai** bila Cloudflare memberi pilihan untuk menunda. Bila deploy pertama terlanjur jalan sebelum secret diisi, tidak apa-apa: isi secret pada langkah 6, lalu deploy ulang.

### 6. Isi JWT_SECRET sebagai Secret

1. Buka Worker `administrasi-unggulan-sore`.
2. Masuk ke **Settings**, lalu **Variables and Secrets**.
3. Klik **Add**.
4. Type pilih **Secret**. Jangan pilih Variable, karena Variable biasa dapat tertimpa atau hilang saat deploy berikutnya, sedangkan Secret tetap tersimpan.
5. Nama isi persis: `JWT_SECRET`
6. Nilai isi kalimat acak yang panjang, minimal 16 karakter. Contoh bentuknya: gabungan beberapa kata acak dan angka yang hanya Anda yang tahu. Jangan memakai password akun lain, jangan menuliskannya di kode, GitHub, atau chat.
7. Simpan.

`JWT_SECRET` dipakai untuk menandatangani cookie sesi login. Bila secret ini diganti, semua pengguna harus masuk kembali.

### 7. Deploy

1. Jalankan deploy dari Cloudflare, atau push/commit perubahan kecil ke repo GitHub agar build otomatis berjalan.
2. Tunggu sampai status build dan deploy berhasil.
3. Buka alamat Worker yang diberikan Cloudflare, biasanya berbentuk `https://administrasi-unggulan-sore.<subdomain-anda>.workers.dev`.

### 8. Buat akun admin pertama

1. Saat alamat aplikasi pertama kali dibuka dan tabel pengguna masih kosong, halaman **Setup awal** akan muncul.
2. Isi nama admin, username, dan password minimal 8 karakter, lalu ulangi passwordnya.
3. Klik **Buat akun admin & masuk**.
4. Setelah akun admin dibuat, halaman setup awal terkunci selamanya. Pengguna Pengelola dan Ustadz ditambahkan dari menu **Pengaturan → Manajemen pengguna**.

Setelah masuk, periksa menu **Pengaturan**: sesuaikan nama aplikasi, nama madrasah, tahun ajaran, semester, dan saklar menu/fitur. Dashboard dan Pengaturan selalu aktif agar admin tidak terkunci.

## Bila ada kendala

- **Halaman setup awal tidak muncul dan langsung meminta login:** akun pengguna sudah pernah dibuat. Masuk dengan akun admin tersebut.
- **Pesan database belum siap:** migrasi `migrations/0001_fondasi.sql` belum dijalankan di D1 Console, atau `database_id` di `wrangler.jsonc` belum diganti.
- **Menu Siswa Non Muqim meminta SQL 0002:** jalankan isi `migrations/0002_non_muqim.sql` sekali di D1 Console (SQL polos tanpa komentar), lalu muat ulang halaman. Bila muncul error kolom sudah ada, SQL itu sudah pernah dijalankan.
- **Tab Hari tertentu meminta SQL 0003:** jalankan isi `migrations/0003_kelas_cabang.sql` sekali di D1 Console (SQL polos tanpa komentar), lalu muat ulang halaman.
- **Menu Absensi meminta SQL 0004:** jalankan isi `migrations/0004_absensi.sql` sekali di D1 Console (SQL polos tanpa komentar), lalu muat ulang halaman.
- **Menu Kelas meminta SQL 0005:** jalankan isi `migrations/0005_kelas_umum_kelompok.sql` sekali di D1 Console (SQL polos tanpa komentar), lalu muat ulang halaman. Bila muncul error kolom sudah ada, SQL itu sudah pernah dijalankan.
- **Pesan JWT_SECRET belum diisi:** tambahkan `JWT_SECRET` sebagai **Secret** di Settings Worker, lalu deploy ulang.
- **Menu tidak terlihat:** menu sedang dimatikan dari Pengaturan, atau peran akun memang tidak berhak membuka menu itu. Pengaturan hanya untuk Admin.
- **Build gagal karena file tidak ditemukan:** periksa struktur folder di GitHub. File `src/worker/index.ts`, `src/App.tsx`, dan `index.html` harus berada persis di tempatnya.

## Struktur proyek

```text
administrasi-unggulan-sore/
├── index.html
├── package.json
├── package-lock.json
├── tsconfig.json
├── vite.config.ts
├── wrangler.jsonc
├── migrations/
│   ├── 0001_fondasi.sql
│   ├── 0002_non_muqim.sql
│   ├── 0003_kelas_cabang.sql
│   ├── 0004_absensi.sql
│   └── 0005_kelas_umum_kelompok.sql
└── src/
    ├── main.tsx
    ├── App.tsx
    ├── index.css
    ├── vite-env.d.ts
    ├── lib/
    │   └── api.ts
    ├── pages/
    │   ├── Dashboard.tsx
    │   ├── Pengaturan.tsx
    │   └── Placeholder.tsx
    └── worker/
        └── index.ts
```

## Perintah lokal (opsional)

Perintah ini hanya untuk pengujian di komputer, bukan langkah wajib dari MatePad:

```bash
npm install
npm run typecheck
npm run build
npx wrangler d1 migrations apply administrasi-unggulan-sore-db --local
npx wrangler dev
```

Untuk pengujian lokal, `JWT_SECRET` dapat diisi lewat file `.dev.vars` yang tidak boleh di-commit ke GitHub.

**Nama wali kelas umum (SQL data 0008)**: tanda tangan tengah rapor adalah Wali Kelas, namanya diambil dari kolom Wali Kelas pada kelas umum siswa (menu **Kelas**, bisa dikoreksi nama/gelarnya di sana). File `migrations/0008_wali_kelas_umum.sql` mengisikan 17 nama wali kelas 7A–9F tahun ajaran 2026/2027 dari Administrasi Madrasah ke tabel `kelas_umum` yang sudah ada; jalankan isinya sekali di D1 Console database `administrasi-unggulan-sore-db` sebelum kode tanda tangan Wali Kelas dikirim (aman dijalankan ulang, dan kelas yang namanya tidak persis sama tidak dibuatkan baru). Kolom lama nama pembina di pengaturan rapor tidak lagi dipakai dan tidak ditampilkan, tetapi datanya dibiarkan utuh.

**Saklar bobot nilai rapor (SQL 0009)**: file `migrations/0009_saklar_bobot.sql` menambah kolom `pakai_bobot` pada `rapor_pengaturan` (bawaan 1/hidup) dan kolom `nilai_akhir` pada `rapor_nilai` untuk nilai akhir langsung. Jalankan isinya sekali di D1 Console database `administrasi-unggulan-sore-db` **sebelum** kode saklar bobot dikirim. SQL ini berisi `ALTER TABLE` sehingga **tidak idempoten**: menjalankannya dua kali menimbulkan error kolom sudah ada — error itu berarti SQL sudah pernah berhasil, jangan diulang. Sebelum SQL 0009 dijalankan, menu Rapor tetap jalan persis seperti semula dalam mode bobot dan pengaturan lain tetap bisa disimpan, tetapi mematikan saklar ditolak dengan pesan untuk menjalankan SQL 0009. Data kedua mode tersimpan terpisah: mematikan saklar tidak menghapus nilai Harian/Ujian, menghidupkannya lagi tidak menghapus nilai akhir langsung, dan menyimpan nilai hanya mengubah kolom mode yang sedang aktif. Baris nilai baru dibersihkan bila Harian, Ujian, nilai akhir langsung, dan deskripsi semuanya kosong. Ustadz tetap boleh menginput nilai pada kedua mode, tetapi saklar hanya dapat diubah admin/pengelola.

**Menu Rapor Sementara (tanpa SQL baru)**: menu terpisah dari menu Rapor lama (yang tetap utuh) untuk mencetak format Pencapaian Kompetensi Peserta Didik Program Unggulan: kop Kementerian Agama, identitas No. Absen (urutan abjad di kelas umum)/Nama/No. Induk/NISN dan Kelas romawi (8A tampil VIII A)/Semester/Tahun Pelajaran, tabel NO | Mata Pelajaran Program Unggulan | KKM | Nilai Angka/Huruf (terbilang) | Keterangan, tanda tangan Orang Tua Siswa, Wali Kelas (nama wali kelas umum siswa), dan Kepala Madrasah. Nilai satu sumber dengan menu Rapor pada periode yang sama dan bisa diinput langsung di tab Input Nilai menu ini (per kelas umum+mapel, siswa aktif kelas umum itu urut abjad dengan kelompoknya sebagai keterangan, penanda Tuntas/Tidak Tuntas mengikuti KKM mapel itu; nilai lama dari input per kelompok tampil dan kelompok barisnya dipertahankan) tanpa bolak-balik ke menu Rapor; kolom mengikuti saklar bobot (mati = satu kolom Nilai Akhir langsung, hidup = Harian+Ujian dengan akhir terhitung), deskripsi tetap diisi di menu Rapor dan tidak terhapus oleh simpan dari tab ini, dan saklar menu Rapor lama yang mati tidak menutup input di sini (gerbangnya saklar menu Rapor Sementara); mata pelajaran punya saklar "Tampil di Rapor Sementara" per mapel di tab Cetak Rapor dalam dua set — Umum untuk siswa muqim dan Khusus Non Muqim untuk siswa Non Muqim (bawaan semua hidup di kedua set dan saling bebas; siswa Non Muqim tercetak dengan mapel set Khusus Non Muqim dan siswa lain dengan set Umum, termasuk cetak massal campuran, nomor urut ulang per siswa; mapel yang mati hilang dari cetakan set itu — misalnya untuk rapor anak luar yang tidak semua mapelnya masuk — tetapi di pilihan Input Nilai tetap ada selama hidup di minimal satu set, berlabel "(khusus Non Muqim)"/"(Umum saja)" bila hanya hidup di satu set, dan yang mati di kedua set tidak bisa diinput di menu ini; di menu Rapor lama semua mapel tetap tampil dan nilainya tidak hilang; semua mapel mati pada set yang dipakai siswa tercetak membuat cetak menolak dengan pesan jelas menyebut setnya; siswa Non Muqim berlabel kecil pada daftar Input Nilai), yang belum ada nilainya tampil 0 / Nol / "Mapel ini belum dipelajari", nilai mencapai KKM mapelnya "Tuntas", di bawahnya "Tidak Tuntas". KKM diatur per mata pelajaran pada kartu Saklar Mapel (kotak KKM di samping mapel yang saklarnya hidup, satu mapel satu KKM untuk set Umum dan Khusus Non Muqim, disimpan bersama tombol Simpan saklar mapel); KKM umum (bawaan 78) hanya menjadi nilai awal mapel yang belum diatur KKM-nya termasuk mapel baru. Tanggal diberikan (bawaan hari ini), dan alamat/website-email kop diatur admin/pengelola di menu Rapor Sementara dan tersimpan pada tabel pengaturan yang sudah ada, jadi tidak perlu SQL baru; nama kepala dan tempat mengikuti Rapor > Pengaturan periode itu (kosong = Hj. Ilmi Mufidah, S.Pd.I dan Jember). Cetak per siswa (cari nama/NIS/NISN), per kelompok, atau per kelas umum, satu siswa satu halaman; saklar menu "Rapor Sementara" dan saklar fitur cetak di Pengaturan dihormati, ustadz boleh melihat, menginput nilai, dan mencetak tetapi tidak mengubah KKM per mapel/KKM bawaan/tanggal/kop/saklar mapel.

**Fiqih Junior khusus Non Muqim**: anak non muqim hanya 3 mapel (Fiqih Junior, Intensif Bahasa Inggris, Tartilul Qur'an); siswa lain tetap Amtsilaty. Tambahkan mapel **Fiqih Junior** di menu Kelompok & Mapel — saklar bawaannya mati di set Umum dan hidup di set Khusus Non Muqim, sedangkan Amtsilaty dan Intensif Bahasa Arab bawaan mati di set Non Muqim; saklar yang sudah diatur admin tidak ditimpa.

**Import Nilai dari Excel di Rapor Sementara (tanpa SQL baru)**: di tab Input Nilai ada kartu **Import Nilai dari Excel** untuk daftar nilai yang sudah matang (mis. nilai ASAS). File dibaca di browser; format daftar nilai ASAS dengan header dua baris diterima apa adanya (kolom NILAI di bawahnya memakai nama mapel pada header, dan kolom tersendiri FIQIH JUNIOR dibaca sebagai kolom mapel Fiqih Junior anak non muqim dengan tebakan pemetaan otomatis — bila kolom itu ada, jalur label JILID lama dinonaktifkan agar tidak bentrok/duplikat; pada file lama tanpa kolom FIQIH JUNIOR, baris yang kolom JILID-nya berlabel "Fiqih Junior" nilainya masuk mapel Fiqih Junior yang dipilih pada pemetaan kolom Amtsilati dan baris lain (Akselerasi/JILID 1–5/SAFINAH/kosong) tetap Amtsilaty; bila mapel Fiqih Junior belum ditambahkan/dipilih, nilai Fiqih Junior ditahan/dilewati dan dilaporkan, tidak dimasukkan ke Amtsilaty; tanda "-" dianggap kosong), begitu juga format sederhana satu baris header `Nama Siswa | Kelas Umum | <mapel> | ...`. Setiap kolom nilai dipetakan ke mapel aplikasi lewat dropdown (tebakan awal dari kemiripan nama, mis. AMTSILATI → Amtsilaty, AL-QUR'AN → Tartilul Qur'an, B. ARAB → Intensif Bahasa Arab, B. INGGRIS → Intensif Bahasa Inggris; kolom boleh dilewati), lalu **Lihat pratinjau** mencocokkan siswa berdasarkan nama ternormalisasi (kapital/spasi/tanda baca tidak berpengaruh) + kelas umum sebelum apa pun disimpan: ringkasan baris terbaca, siswa cocok, nilai akan disimpan per mapel, nilai kosong dilewati, serta daftar nama tidak ditemukan, nama cocok tetapi kelas beda, nama+kelas dobel di file (ambigu, tidak disimpan), dan nilai bermasalah (bukan angka/di luar 0–100, hanya nilai itu yang tidak disimpan). Eksekusi menulis nilai ke nilai akhir langsung (`rapor_nilai.nilai_akhir`) periode yang sedang diterapkan dengan batch per 100 setelah memuat data sekali (tidak query per baris); nilai kosong tidak menghapus nilai lama, deskripsi/Harian/Ujian lama utuh, kelompok baris lama utuh dan baris baru mengikuti kelompok utama siswa; import ulang memperbarui nilai yang sama, tidak menggandakan. Bila saklar bobot periode itu hidup, pratinjau memberi peringatan bahwa cetakan masih memakai bobot Harian : Ujian sehingga nilai import belum tampil sampai saklar bobot dimatikan di Rapor > Pengaturan (import tetap boleh jalan); mapel yang saklar sementaranya mati di kedua set juga diperingatkan di pemetaan dan pratinjau (nilai tetap tersimpan dan tampil di menu Rapor lama). Gerbangnya saklar menu Rapor Sementara + saklar fitur import Excel; admin/pengelola/ustadz boleh import seperti menginput nilai manual.
