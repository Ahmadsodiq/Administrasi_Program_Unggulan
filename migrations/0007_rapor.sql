CREATE TABLE IF NOT EXISTS rapor_pengaturan (
  tahun_ajaran TEXT NOT NULL,
  semester TEXT NOT NULL CHECK (semester IN ('ganjil', 'genap')),
  bobot_harian INTEGER NOT NULL DEFAULT 60 CHECK (bobot_harian BETWEEN 0 AND 100),
  bobot_ujian INTEGER NOT NULL DEFAULT 40 CHECK (bobot_ujian BETWEEN 0 AND 100),
  tanggal_mulai TEXT,
  tanggal_akhir TEXT,
  nama_pembina TEXT,
  nama_kepala TEXT,
  tempat TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (tahun_ajaran, semester)
);
CREATE TABLE IF NOT EXISTS rapor_nilai (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  siswa_id INTEGER NOT NULL REFERENCES siswa(id) ON DELETE CASCADE,
  mapel_id INTEGER NOT NULL REFERENCES mapel(id) ON DELETE CASCADE,
  kelompok_id INTEGER REFERENCES kelas(id) ON DELETE CASCADE,
  tahun_ajaran TEXT NOT NULL,
  semester TEXT NOT NULL CHECK (semester IN ('ganjil', 'genap')),
  nilai_harian REAL CHECK (nilai_harian IS NULL OR (nilai_harian BETWEEN 0 AND 100)),
  nilai_ujian REAL CHECK (nilai_ujian IS NULL OR (nilai_ujian BETWEEN 0 AND 100)),
  deskripsi TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (siswa_id, mapel_id, tahun_ajaran, semester)
);
CREATE TABLE IF NOT EXISTS rapor_catatan (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  siswa_id INTEGER NOT NULL REFERENCES siswa(id) ON DELETE CASCADE,
  tahun_ajaran TEXT NOT NULL,
  semester TEXT NOT NULL CHECK (semester IN ('ganjil', 'genap')),
  catatan TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (siswa_id, tahun_ajaran, semester)
);
CREATE INDEX IF NOT EXISTS idx_rapor_nilai_periode ON rapor_nilai(tahun_ajaran, semester, mapel_id);
CREATE INDEX IF NOT EXISTS idx_rapor_nilai_siswa ON rapor_nilai(siswa_id, tahun_ajaran, semester);
CREATE INDEX IF NOT EXISTS idx_rapor_nilai_kelompok ON rapor_nilai(kelompok_id);
CREATE INDEX IF NOT EXISTS idx_rapor_catatan_periode ON rapor_catatan(tahun_ajaran, semester);
