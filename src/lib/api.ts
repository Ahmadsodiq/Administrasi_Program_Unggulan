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
  | "jadwal"
  | "absensi"
  | "nilai"
  | "persuratan"
  | "pengaturan";

export type FiturKey = "import_excel" | "export_excel" | "cetak";

export type Saklar = {
  menu: Record<MenuKey, boolean>;
  fitur: Record<FiturKey, boolean>;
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
};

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
  tempat_lahir: string | null;
  tanggal_lahir: string | null;
  nama_orang_tua: string | null;
  no_hp_orang_tua: string | null;
  alamat: string | null;
  tahun_ajaran: string | null;
  aktif: boolean;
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
  aktif: boolean;
  anggota: boolean;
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
