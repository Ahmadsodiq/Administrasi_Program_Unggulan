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
    throw new Error(data?.message || "Permintaan gagal. Coba lagi beberapa saat.");
  }
  if (!data) throw new Error("Respons server tidak valid.");
  return data;
}
