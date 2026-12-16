CREATE TABLE IF NOT EXISTS kelas_umum (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  nama TEXT NOT NULL UNIQUE,
  tingkat TEXT,
  wali_kelas TEXT,
  aktif INTEGER NOT NULL DEFAULT 1 CHECK (aktif IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
ALTER TABLE siswa ADD COLUMN kelas_umum_id INTEGER REFERENCES kelas_umum(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_kelas_umum_aktif_nama ON kelas_umum(aktif, nama);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas_umum ON siswa(kelas_umum_id);
