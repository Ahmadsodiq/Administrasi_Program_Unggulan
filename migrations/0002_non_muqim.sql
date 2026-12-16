ALTER TABLE siswa ADD COLUMN non_muqim INTEGER NOT NULL DEFAULT 0 CHECK (non_muqim IN (0, 1));
CREATE TABLE IF NOT EXISTS absensi_non_muqim (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  siswa_id INTEGER NOT NULL REFERENCES siswa(id) ON DELETE CASCADE,
  tanggal TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('H', 'S', 'I', 'A')),
  keterangan TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (siswa_id, tanggal)
);
CREATE INDEX IF NOT EXISTS idx_absensi_non_muqim_tanggal ON absensi_non_muqim(tanggal);
CREATE INDEX IF NOT EXISTS idx_siswa_non_muqim ON siswa(non_muqim, aktif, nama);
