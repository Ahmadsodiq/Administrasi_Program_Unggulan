ALTER TABLE rapor_pengaturan ADD COLUMN pakai_bobot INTEGER NOT NULL DEFAULT 1 CHECK (pakai_bobot IN (0, 1));
ALTER TABLE rapor_nilai ADD COLUMN nilai_akhir REAL CHECK (nilai_akhir IS NULL OR (nilai_akhir BETWEEN 0 AND 100));
