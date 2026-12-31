export type Role = "admin" | "pengelola" | "ustadz";

export type User = {
  id: number;
  nama: string;
  username: string;
  role: Role;
  aktif: boolean;
  created_at: string;
};

export type MenuKey =
  | "dashboard"
  | "siswa"
  | "ustadz"
  | "master"
  | "kelas"
  | "kelompok"
  | "jadwal"
  | "absensi"
  | "non_muqim"
  | "nilai"
  | "rapor"
  | "rapor_sementara"
  | "persuratan"
  | "pengaturan";

export type FiturKey = "import_excel" | "export_excel" | "cetak";

export type SesiAbsensi = "pagi" | "sore" | "malam";

export const SESI_ABSENSI: SesiAbsensi[] = ["pagi", "sore", "malam"];

export const SESI_LABEL: Record<SesiAbsensi, string> = {
  pagi: "Pagi",
  sore: "Sore",
  malam: "Malam",
};

export type Saklar = {
  menu: Record<MenuKey, boolean>;
  fitur: Record<FiturKey, boolean>;
  sesi_absensi: Record<SesiAbsensi, boolean>;
};

export type PengaturanPublik = {
  nama_aplikasi: string;
  nama_madrasah: string;
  tahun_ajaran: string;
  semester: string;
};

export type StatusAplikasi = {
  ok: boolean;
  setupNeeded: boolean;
  pengaturan: PengaturanPublik;
  saklar: Saklar;
};

export type Kelas = {
  id: number;
  nama: string;
  tingkat: string | null;
  wali_kelas: string | null;
  aktif: boolean;
  jumlah_siswa: number;
  cabang_masuk_hari_ini: number | null;
  cabang_keluar_hari_ini: number | null;
  jumlah_efektif_hari_ini: number | null;
};

export type KelasUmum = {
  id: number;
  nama: string;
  tingkat: string | null;
  wali_kelas: string | null;
  aktif: boolean;
  jumlah_siswa: number;
};

export type SiswaAnggotaKelasUmum = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_umum_id: number | null;
  kelas_umum_nama: string | null;
  kelompok_nama: string | null;
  aktif: boolean;
  anggota: boolean;
};

export type CabangSiswa = {
  hari: number;
  nama_hari: string;
  kelas_id: number;
  kelas_nama: string;
};

export const NAMA_HARI = [
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
  "Minggu",
] as const;

export type Mapel = {
  id: number;
  nama: string;
  kode: string | null;
  aktif: boolean;
  jumlah_ustadz: number;
};

export type Siswa = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelas_nama: string | null;
  kelompok_id: number | null;
  kelompok_nama: string | null;
  kelas_umum_id: number | null;
  kelas_umum_nama: string | null;
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  nama_orang_tua: string | null;
  no_hp_orang_tua: string | null;
  alamat: string | null;
  tahun_ajaran: string | null;
  aktif: boolean;
  cabang: CabangSiswa[];
};

export type Ustadz = {
  id: number;
  nama: string;
  nip_nuptk: string | null;
  jenis_kelamin: string | null;
  no_hp: string | null;
  email: string | null;
  mapel_id: number | null;
  mapel_nama: string | null;
  mapel_ids: number[];
  mapel_daftar: Array<{ id: number; nama: string; aktif: boolean }>;
  aktif: boolean;
};

export type SiswaAnggotaKelas = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelas_nama: string | null;
  kelompok_nama: string | null;
  kelas_umum_nama: string | null;
  aktif: boolean;
  anggota: boolean;
  cabang: CabangSiswa[];
};

export type SiswaCabangKelas = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelas_nama: string | null;
  aktif: boolean;
  utama_di_sini: boolean;
  cabang_kelas_id: number | null;
  cabang_kelas_nama: string | null;
  cabang_di_sini: boolean;
};

export type StatusAbsensi = "H" | "S" | "I" | "A";

export type SiswaNonMuqim = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_id: number | null;
  kelas_nama: string | null;
  kelompok_nama: string | null;
  kelas_umum_nama: string | null;
  aktif: boolean;
  non_muqim: boolean;
};

export type BarisAbsensiNonMuqim = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_nama: string | null;
  kelompok_nama: string | null;
  kelas_umum_nama: string | null;
  status: StatusAbsensi | null;
  keterangan: string | null;
};

export type BarisAbsensi = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_utama_id: number | null;
  kelas_utama_nama: string | null;
  kelompok_utama_id: number | null;
  kelompok_utama_nama: string | null;
  kelas_umum_nama: string | null;
  sumber: "utama" | "cabang";
  status: StatusAbsensi | null;
  keterangan: string | null;
};

export type RekapAbsensi = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_utama_nama: string | null;
  kelompok_utama_nama: string | null;
  kelas_umum_nama: string | null;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  total: number;
  persen_hadir: number | null;
};

export type RingkasanAbsensiSesi = {
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  total: number;
  persen_hadir: number | null;
};

export type RincianAbsensiSiswa = {
  tanggal: string;
  hari: number;
  nama_hari: string;
  sesi: SesiAbsensi;
  sesi_label: string;
  status: StatusAbsensi;
  keterangan: string | null;
  kelompok_id: number;
  kelompok_nama: string | null;
  cabang: boolean;
};

export type RekapSiswaAbsensi = {
  ok: boolean;
  bulan: string;
  sesi_aktif: SesiAbsensi[];
  siswa: {
    id: number;
    nis: string | null;
    nisn: string | null;
    nama: string;
    jenis_kelamin: string | null;
    aktif: boolean;
    kelas_umum_id: number | null;
    kelas_umum_nama: string | null;
    kelompok_utama_id: number | null;
    kelompok_utama_nama: string | null;
    cabang: CabangSiswa[];
  };
  ringkasan: Partial<Record<SesiAbsensi, RingkasanAbsensiSesi>> & {
    gabungan: RingkasanAbsensiSesi;
  };
  rincian: RincianAbsensiSiswa[];
  total: number;
};

export type RekapKelasUmumBaris = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  aktif: boolean;
  kelompok_utama_id: number | null;
  kelompok_utama_nama: string | null;
  cabang: CabangSiswa[];
  sesi: Partial<Record<SesiAbsensi, RingkasanAbsensiSesi>>;
  gabungan: RingkasanAbsensiSesi;
};

export type RekapKelasUmumAbsensi = {
  ok: boolean;
  bulan: string;
  sesi_aktif: SesiAbsensi[];
  kelas_umum: { id: number; nama: string; aktif: boolean };
  rekap: RekapKelasUmumBaris[];
  total: number;
};

export type RingkasanSesiHariIni = {
  kelas_sudah: number;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
};

export type AbsensiHariIni = {
  tanggal: string;
  total_kelas: number;
  sesi: Record<SesiAbsensi, RingkasanSesiHariIni>;
};

export type RekapNonMuqim = {
  siswa_id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelas_nama: string | null;
  kelompok_nama: string | null;
  kelas_umum_nama: string | null;
  hadir: number;
  sakit: number;
  izin: number;
  alpa: number;
  total: number;
  persen_hadir: number | null;
};

export type SemesterRapor = "ganjil" | "genap";

export type PengaturanRapor = {
  tahun_ajaran: string;
  semester: SemesterRapor;
  pakai_bobot: boolean;
  saklar_bobot_siap: boolean;
  bobot_harian: number;
  bobot_ujian: number;
  tanggal_mulai: string | null;
  tanggal_akhir: string | null;
  nama_pembina: string | null;
  nama_kepala: string | null;
  tempat: string | null;
  tersimpan: boolean;
};

export type SiswaRapor = {
  id: number;
  nis: string | null;
  nisn: string | null;
  nama: string;
  jenis_kelamin: string | null;
  kelompok_id: number | null;
  kelompok_nama: string | null;
  kelas_umum_id: number | null;
  kelas_umum_nama: string | null;
  wali_kelas_umum: string | null;
  aktif: boolean;
  non_muqim: boolean;
};

export type BarisNilaiRapor = SiswaRapor & {
  cabang: boolean;
  hari_cabang: number[];
  nama_hari_cabang: string[];
  nilai_harian: number | null;
  nilai_ujian: number | null;
  nilai_akhir_langsung: number | null;
  nilai_akhir: number | null;
  predikat: string | null;
  deskripsi: string | null;
  kelompok_input_id: number | null;
};

export type PilihanRapor = {
  ok: boolean;
  kelompok: Array<{ id: number; nama: string }>;
  mapel: Array<{ id: number; nama: string; aktif: boolean }>;
  kelas_umum: Array<{ id: number; nama: string }>;
  kelas_umum_siap: boolean;
};

export type BarisCatatanRapor = SiswaRapor & { catatan: string };

export type KelengkapanRapor = {
  total_siswa: number;
  total_mapel_aktif: number;
  siswa_belum_lengkap: number;
  sel_kosong: number;
  lengkap: boolean;
};

export type BarisLegerRapor = SiswaRapor & {
  nilai: Record<string, number | null>;
  rata_rata: number | null;
  mapel_terisi: number;
  mapel_belum: number;
};

export type LegerRapor = {
  ok: boolean;
  periode: { tahun_ajaran: string; semester: SemesterRapor };
  sumber: string;
  id: number;
  nama: string;
  pengaturan: PengaturanRapor;
  mapel: Array<{ id: number; nama: string; aktif: boolean }>;
  baris: BarisLegerRapor[];
  kelengkapan: KelengkapanRapor;
  total: number;
};

export type NilaiCetakRapor = {
  mapel_id: number;
  mapel_nama: string;
  mapel_aktif: boolean;
  nilai_harian: number | null;
  nilai_ujian: number | null;
  nilai_akhir_langsung: number | null;
  nilai_akhir: number | null;
  predikat: string | null;
  deskripsi: string | null;
  deskripsi_tampil: string;
};

export type SiswaCetakRapor = {
  siswa: SiswaRapor;
  nilai: NilaiCetakRapor[];
  rata_rata: number | null;
  kehadiran: { sakit: number; izin: number; alpa: number } | null;
  catatan: string | null;
  mapel_belum: number;
};

export type DataCetakRapor = {
  ok: boolean;
  periode: { tahun_ajaran: string; semester: SemesterRapor };
  sumber: string;
  id: number;
  nama_sumber: string;
  nama_madrasah: string;
  pengaturan: PengaturanRapor;
  rentang_kehadiran_ada: boolean;
  daftar: SiswaCetakRapor[];
  total: number;
  kelengkapan: KelengkapanRapor;
};

export type PengaturanRaporSementara = {
  // KKM umum: bawaan untuk mapel yang belum diatur KKM-nya sendiri.
  kkm: number;
  // KKM per mapel (mapel_id -> KKM); mapel tanpa entri memakai kkm umum.
  kkm_per_mapel: Record<string, number>;
  // Id mapel yang saklar tampilnya di Rapor Sementara dimatikan pada
  // set Umum (siswa muqim) dan set Khusus Non Muqim (siswa non muqim);
  // kosong = semua mapel aktif tampil pada set itu.
  mapel_nonaktif_ids: number[];
  mapel_non_muqim_nonaktif_ids: number[];
  tanggal_tersimpan: string | null;
  tanggal_diberikan: string;
  alamat_kop: string;
  kontak_kop: string;
};

export type PilihanRaporSementara = {
  ok: boolean;
  kelompok: Array<{ id: number; nama: string }>;
  mapel: Array<{
    id: number;
    nama: string;
    aktif: boolean;
    tampil_umum: boolean;
    tampil_non_muqim: boolean;
    // Gabungan kedua set: hidup di minimal satu set.
    tampil_sementara: boolean;
    // KKM efektif mapel ini.
    kkm: number;
  }>;
  kelas_umum: Array<{ id: number; nama: string }>;
  kelas_umum_siap: boolean;
  pengaturan: PengaturanRaporSementara;
  pakai_bobot: boolean;
  tempat: string;
  nama_kepala: string;
};

// Tab Input Nilai Rapor Sementara memakai baris nilai yang sama dengan
// menu Rapor lama (satu sumber data), ditambah KKM untuk penanda
// Tuntas/Tidak Tuntas.
export type DataNilaiRaporSementara = {
  ok: boolean;
  periode: { tahun_ajaran: string; semester: SemesterRapor };
  kelas_umum: { id: number; nama: string };
  mapel: { id: number; nama: string };
  pengaturan: PengaturanRapor;
  kkm: number;
  baris: BarisNilaiRapor[];
  total: number;
};

export type NilaiRaporSementara = {
  mapel_id: number;
  mapel_nama: string;
  kkm: number;
  angka: number;
  huruf: string;
  keterangan: string;
};

export type DataCetakRaporSementara = {
  ok: boolean;
  periode: { tahun_ajaran: string; semester: SemesterRapor };
  sumber: string;
  id: number;
  nama_sumber: string;
  kkm: number;
  tanggal_diberikan: string;
  alamat_kop: string;
  kontak_kop: string;
  tempat: string;
  nama_kepala: string;
  pakai_bobot: boolean;
  daftar: Array<{
    siswa: SiswaRapor & { no_absen: number | null; kelas_tampil: string };
    nilai: NilaiRaporSementara[];
  }>;
  total: number;
};

// Import Excel nilai Rapor Sementara: file dibaca di browser, kolom
// nilai dipetakan ke mapel, server mencocokkan nama siswa + kelas umum
// dan menulis nilai akhir langsung periode terpilih.
export type HasilImportNilaiRaporSementara = {
  ok: boolean;
  periode: { tahun_ajaran: string; semester: SemesterRapor };
  pakai_bobot: boolean;
  peringatan: string[];
  ringkasan: {
    baris_terbaca: number;
    siswa_cocok: number;
    nilai_akan_disimpan: number;
    nilai_kosong_dilewati: number;
    tidak_ditemukan: number;
    kelas_beda: number;
    duplikat: number;
    nilai_bermasalah: number;
    fiqih_ditahan: number;
  };
  per_mapel: Array<{
    kolom: string;
    mapel_id: number;
    mapel_nama: string;
    jumlah: number;
  }>;
  tidak_ditemukan: Array<{
    baris: number;
    nama: string;
    kelas_umum: string;
    pesan: string;
  }>;
  kelas_beda: Array<{
    baris: number;
    nama: string;
    kelas_umum: string;
    kelas_aplikasi: string;
  }>;
  duplikat: Array<{ nama: string; kelas_umum: string; baris: number[] }>;
  nilai_bermasalah: Array<{
    baris: number;
    nama: string;
    kelas_umum: string;
    kolom: string;
    nilai: string;
    pesan: string;
  }>;
  fiqih_ditahan: Array<{
    baris: number;
    nama: string;
    kelas_umum: string;
    nilai: string;
  }>;
  tersimpan?: number;
  message?: string;
};

export type Paginasi = {
  total: number;
  halaman: number;
  per_halaman: number;
  total_halaman: number;
};

export type BarisPratinjau = {
  baris: number;
  nama: string;
  status: "baru" | "perbarui" | "bermasalah";
  pesan: string;
};

export type RingkasanPratinjau = {
  total: number;
  baru: number;
  perbarui: number;
  bermasalah: number;
};

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Admin",
  pengelola: "Pengelola",
  ustadz: "Ustadz",
};

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      credentials: "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(init?.headers ?? {}),
      },
      ...init,
    });
  } catch {
    throw new Error("Tidak dapat terhubung ke server. Periksa koneksi internet Anda.");
  }
  const data = (await response.json().catch(() => null)) as
    | (T & { message?: string })
    | null;
  if (!response.ok) {
    throw new Error(
      data?.message ||
        `Permintaan gagal (kode ${response.status}). Coba lagi beberapa saat; bila tetap gagal, kirim tangkapan layar ini.`,
    );
  }
  if (!data) throw new Error("Respons server tidak valid.");
  return data;
}
