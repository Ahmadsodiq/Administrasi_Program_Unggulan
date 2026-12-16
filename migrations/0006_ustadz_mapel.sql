CREATE TABLE IF NOT EXISTS ustadz_mapel (
  ustadz_id INTEGER NOT NULL REFERENCES ustadz(id) ON DELETE CASCADE,
  mapel_id INTEGER NOT NULL REFERENCES mapel(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (ustadz_id, mapel_id)
);
INSERT OR IGNORE INTO ustadz_mapel (ustadz_id, mapel_id)
SELECT id, mapel_id FROM ustadz WHERE mapel_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ustadz_mapel_mapel ON ustadz_mapel(mapel_id, ustadz_id);
