CREATE TABLE IF NOT EXISTS siswa_kelas_hari (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  siswa_id INTEGER NOT NULL REFERENCES siswa(id) ON DELETE CASCADE,
  hari INTEGER NOT NULL CHECK (hari BETWEEN 1 AND 7),
  kelas_id INTEGER NOT NULL REFERENCES kelas(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (siswa_id, hari)
);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas_hari_hari_kelas ON siswa_kelas_hari(hari, kelas_id);
CREATE INDEX IF NOT EXISTS idx_siswa_kelas_hari_kelas ON siswa_kelas_hari(kelas_id);
