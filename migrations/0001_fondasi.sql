CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'ustadz' CHECK (role IN ('admin', 'pengelola', 'ustadz')),
  aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS pengaturan (
  kunci TEXT PRIMARY KEY,
  nilai TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS kelas (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  tingkat TEXT,
  wali_kelas TEXT,
  aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS mapel (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  kode TEXT,
  aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS ustadz (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL,
  nip_nuptk TEXT,
  jenis_kelamin TEXT CHECK (jenis_kelamin IN ('L', 'P') OR jenis_kelamin IS NULL),
  no_hp TEXT,
  email TEXT,
  mapel_id INTEGER REFERENCES mapel(id) ON DELETE SET NULL,
  aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS siswa (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nis TEXT,
  nisn TEXT,
  nama TEXT NOT NULL,
  jenis_kelamin TEXT CHECK (jenis_kelamin IN ('L', 'P') OR jenis_kelamin IS NULL),
  kelas_id INTEGER REFERENCES kelas(id) ON DELETE SET NULL,
  tempat_lahir TEXT,
  tanggal_lahir TEXT,
  nama_orang_tua TEXT,
  no_hp_orang_tua TEXT,
  alamat TEXT,
  tahun_ajaran TEXT,
  aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_users_role_aktif ON users(role, aktif);
CREATE INDEX IF NOT EXISTS idx_kelas_aktif_nama ON kelas(aktif, nama);
CREATE INDEX IF NOT EXISTS idx_mapel_aktif_nama ON mapel(aktif, nama);
CREATE INDEX IF NOT EXISTS idx_ustadz_aktif_nama ON ustadz(aktif, nama);
CREATE INDEX IF NOT EXISTS idx_ustadz_mapel ON ustadz(mapel_id);
CREATE INDEX IF NOT EXISTS idx_siswa_aktif_nama ON siswa(aktif, nama);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas ON siswa(kelas_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_siswa_nis_unik ON siswa(nis) WHERE nis IS NOT NULL AND nis <> '';
CREATE UNIQUE INDEX IF NOT EXISTS idx_siswa_nisn_unik ON siswa(nisn) WHERE nisn IS NOT NULL AND nisn <> '';
INSERT OR IGNORE INTO pengaturan (kunci, nilai) VALUES ('nama_aplikasi', 'Administrasi Unggulan Sore');
INSERT OR IGNORE INTO pengaturan (kunci, nilai) VALUES ('nama_madrasah', 'MTs Al Qodiri I Jember');
INSERT OR IGNORE INTO pengaturan (kunci, nilai) VALUES ('tahun_ajaran', '2026/2027');
INSERT OR IGNORE INTO pengaturan (kunci, nilai) VALUES ('semester', 'Ganjil');
INSERT OR IGNORE INTO pengaturan (kunci, nilai) VALUES ('saklar_menu', '{"dashboard":true,"siswa":true,"ustadz":true,"master":true,"jadwal":true,"absensi":true,"nilai":true,"persuratan":true,"pengaturan":true}');
INSERT OR IGNORE INTO pengaturan (kunci, nilai) VALUES ('saklar_fitur', '{"import_excel":true,"export_excel":true,"cetak":true}');
