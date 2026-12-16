CREATE TABLE IF NOT EXISTS absensi (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  siswa_id INTEGER NOT NULL REFERENCES siswa(id) ON DELETE CASCADE,
  kelas_id INTEGER NOT NULL REFERENCES kelas(id) ON DELETE CASCADE,
  tanggal TEXT NOT NULL,
  sesi TEXT NOT NULL CHECK (sesi IN ('pagi', 'sore', 'malam')),
  status TEXT NOT NULL CHECK (status IN ('H', 'S', 'I', 'A')),
  keterangan TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (siswa_id, tanggal, sesi)
);
CREATE INDEX IF NOT EXISTS idx_absensi_tanggal_sesi_kelas ON absensi(tanggal, sesi, kelas_id);
CREATE INDEX IF NOT EXISTS idx_absensi_kelas_sesi_tanggal ON absensi(kelas_id, sesi, tanggal);
CREATE INDEX IF NOT EXISTS idx_absensi_siswa_tanggal ON absensi(siswa_id, tanggal);
