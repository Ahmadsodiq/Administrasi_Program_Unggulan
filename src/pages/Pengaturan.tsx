import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api, ROLE_LABEL, SESI_ABSENSI, SESI_LABEL } from "../lib/api";
import type {
  FiturKey,
  MenuKey,
  PengaturanPublik,
  Role,
  Saklar,
  User,
} from "../lib/api";

type Props = {
  pengaturanAwal: PengaturanPublik;
  saklarAwal: Saklar;
  currentUser: User;
  onChanged: () => Promise<void>;
};

const MENU_LABEL: Record<MenuKey, string> = {
  dashboard: "Dashboard",
  siswa: "Data Siswa",
  ustadz: "Data Ustadz/Guru",
  master: "Master (lama)",
  kelas: "Kelas",
  kelompok: "Kelompok & Mapel",
  jadwal: "Jadwal",
  absensi: "Absensi",
  non_muqim: "Siswa Non Muqim",
  nilai: "Nilai (lama)",
  rapor: "Rapor",
  rapor_sementara: "Rapor Sementara",
  persuratan: "Persuratan",
  pengaturan: "Pengaturan",
};

const FITUR_LABEL: Record<FiturKey, string> = {
  import_excel: "Import Excel",
  export_excel: "Export Excel",
  cetak: "Cetak laporan",
};

// Kunci lama "master" dan "nilai" tidak ditampilkan: Kelas/Kelompok punya
// saklar sendiri, dan menu Nilai lama digantikan menu Rapor.
const MENU_KEYS = (Object.keys(MENU_LABEL) as MenuKey[]).filter(
  (key) => key !== "master" && key !== "nilai",
);
const FITUR_KEYS = Object.keys(FITUR_LABEL) as FiturKey[];

function SaklarToggle({
  label,
  aktif,
  disabled,
  keterangan,
  onChange,
}: {
  label: string;
  aktif: boolean;
  disabled?: boolean;
  keterangan?: string;
  onChange: (aktif: boolean) => void;
}) {
  return (
    <label
      className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 ${
        disabled ? "border-gray-100 bg-gray-50" : "border-gray-200 bg-white"
      }`}
    >
      <span>
        <span className="block text-sm font-medium text-gray-800">{label}</span>
        {keterangan ? (
          <span className="mt-0.5 block text-xs text-gray-500">{keterangan}</span>
        ) : null}
      </span>
      <button
        type="button"
        role="switch"
        aria-checked={aktif}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!aktif)}
        className={`relative h-7 w-12 shrink-0 rounded-full transition ${
          aktif ? "bg-yellow-400" : "bg-gray-300"
        } ${disabled ? "cursor-not-allowed opacity-50" : "cursor-pointer"}`}
      >
        <span
          className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
            aktif ? "left-6" : "left-1"
          }`}
        />
      </button>
    </label>
  );
}

const inputClass =
  "w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-yellow-500 focus:ring-2 focus:ring-yellow-100";
const labelClass = "mb-1.5 block text-sm font-medium text-gray-700";
const buttonClass =
  "rounded-xl bg-gray-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-gray-700 disabled:cursor-not-allowed disabled:opacity-50";

export default function Pengaturan({
  pengaturanAwal,
  saklarAwal,
  currentUser,
  onChanged,
}: Props) {
  const [pengaturan, setPengaturan] = useState<PengaturanPublik>(pengaturanAwal);
  const [saklar, setSaklar] = useState<Saklar>(saklarAwal);
  const [pengguna, setPengguna] = useState<User[]>([]);
  const [pesan, setPesan] = useState("");
  const [error, setError] = useState("");
  const [menyimpan, setMenyimpan] = useState("");
  const [formPengguna, setFormPengguna] = useState({
    nama: "",
    username: "",
    password: "",
    role: "ustadz" as Role,
  });
  const [draftPengguna, setDraftPengguna] = useState<
    Record<number, { nama: string; role: Role; aktif: boolean }>
  >({});
  const [resetId, setResetId] = useState<number | null>(null);
  const [passwordBaru, setPasswordBaru] = useState("");

  const muatPengguna = useCallback(async () => {
    const data = await api<{ ok: boolean; pengguna: User[] }>("/api/pengguna");
    setPengguna(data.pengguna);
    setDraftPengguna(
      Object.fromEntries(
        data.pengguna.map((user) => [
          user.id,
          { nama: user.nama, role: user.role, aktif: user.aktif },
        ]),
      ),
    );
  }, []);

  useEffect(() => {
    muatPengguna().catch((err: unknown) => {
      setError(err instanceof Error ? err.message : "Data pengguna gagal dimuat.");
    });
  }, [muatPengguna]);

  function tampilkanHasil(message: string) {
    setPesan(message);
    setError("");
  }

  function tampilkanError(err: unknown, fallback: string) {
    setError(err instanceof Error ? err.message : fallback);
    setPesan("");
  }

  async function simpanPengaturan(event: FormEvent) {
    event.preventDefault();
    setMenyimpan("pengaturan");
    try {
      const data = await api<{ ok: boolean; message: string }>("/api/pengaturan", {
        method: "PUT",
        body: JSON.stringify(pengaturan),
      });
      await onChanged();
      tampilkanHasil(data.message);
    } catch (err) {
      tampilkanError(err, "Pengaturan gagal disimpan.");
    } finally {
      setMenyimpan("");
    }
  }

  async function simpanSaklar(event: FormEvent) {
    event.preventDefault();
    setMenyimpan("saklar");
    try {
      const data = await api<{ ok: boolean; saklar: Saklar; message: string }>(
        "/api/saklar",
        {
          method: "PUT",
          body: JSON.stringify(saklar),
        },
      );
      setSaklar(data.saklar);
      await onChanged();
      tampilkanHasil(data.message);
    } catch (err) {
      tampilkanError(err, "Saklar gagal disimpan.");
    } finally {
      setMenyimpan("");
    }
  }

  async function tambahPengguna(event: FormEvent) {
    event.preventDefault();
    setMenyimpan("tambah-pengguna");
    try {
      const data = await api<{ ok: boolean; message: string }>("/api/pengguna", {
        method: "POST",
        body: JSON.stringify(formPengguna),
      });
      setFormPengguna({ nama: "", username: "", password: "", role: "ustadz" });
      await muatPengguna();
      tampilkanHasil(data.message);
    } catch (err) {
      tampilkanError(err, "Pengguna gagal ditambahkan.");
    } finally {
      setMenyimpan("");
    }
  }

  async function simpanPengguna(id: number) {
    const draft = draftPengguna[id];
    if (!draft) return;
    setMenyimpan(`pengguna-${id}`);
    try {
      const data = await api<{ ok: boolean; message: string }>(`/api/pengguna/${id}`, {
        method: "PUT",
        body: JSON.stringify(draft),
      });
      await muatPengguna();
      tampilkanHasil(data.message);
    } catch (err) {
      tampilkanError(err, "Pengguna gagal diperbarui.");
    } finally {
      setMenyimpan("");
    }
  }

  async function resetPassword(id: number) {
    setMenyimpan(`reset-${id}`);
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/pengguna/${id}/reset-password`,
        {
          method: "POST",
          body: JSON.stringify({ password: passwordBaru }),
        },
      );
      setResetId(null);
      setPasswordBaru("");
      tampilkanHasil(data.message);
    } catch (err) {
      tampilkanError(err, "Password gagal direset.");
    } finally {
      setMenyimpan("");
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      {pesan ? (
        <div className="rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-800">
          {pesan}
        </div>
      ) : null}
      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-gray-900">Profil aplikasi</h2>
        <p className="mt-1 text-sm text-gray-500">
          Nama ini tampil di sidebar, halaman masuk, dan kop laporan berikutnya.
        </p>
        <form onSubmit={simpanPengaturan} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className={labelClass} htmlFor="nama-aplikasi">
              Nama aplikasi
            </label>
            <input
              id="nama-aplikasi"
              className={inputClass}
              value={pengaturan.nama_aplikasi}
              onChange={(event) =>
                setPengaturan({ ...pengaturan, nama_aplikasi: event.target.value })
              }
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="nama-madrasah">
              Nama madrasah
            </label>
            <input
              id="nama-madrasah"
              className={inputClass}
              value={pengaturan.nama_madrasah}
              onChange={(event) =>
                setPengaturan({ ...pengaturan, nama_madrasah: event.target.value })
              }
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="tahun-ajaran">
              Tahun ajaran
            </label>
            <input
              id="tahun-ajaran"
              className={inputClass}
              value={pengaturan.tahun_ajaran}
              onChange={(event) =>
                setPengaturan({ ...pengaturan, tahun_ajaran: event.target.value })
              }
              placeholder="2026/2027"
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="semester">
              Semester
            </label>
            <select
              id="semester"
              className={inputClass}
              value={pengaturan.semester}
              onChange={(event) =>
                setPengaturan({ ...pengaturan, semester: event.target.value })
              }
            >
              <option value="Ganjil">Ganjil</option>
              <option value="Genap">Genap</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <button className={buttonClass} disabled={menyimpan === "pengaturan"}>
              {menyimpan === "pengaturan" ? "Menyimpan..." : "Simpan profil"}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-gray-900">Saklar menu & fitur</h2>
        <p className="mt-1 text-sm leading-6 text-gray-500">
          Menu yang dimatikan hilang dari sidebar semua pengguna. Dashboard dan Pengaturan
          selalu aktif agar admin tidak terkunci dari aplikasi.
        </p>
        <form onSubmit={simpanSaklar} className="mt-4 space-y-5">
          <div>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
              Menu
            </h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {MENU_KEYS.map((key) => (
                <SaklarToggle
                  key={key}
                  label={MENU_LABEL[key]}
                  aktif={saklar.menu[key]}
                  disabled={key === "dashboard" || key === "pengaturan"}
                  keterangan={
                    key === "dashboard" || key === "pengaturan"
                      ? "Selalu aktif"
                      : undefined
                  }
                  onChange={(aktif) =>
                    setSaklar({
                      ...saklar,
                      menu: { ...saklar.menu, [key]: aktif },
                    })
                  }
                />
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
              Fitur
            </h3>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {FITUR_KEYS.map((key) => (
                <SaklarToggle
                  key={key}
                  label={FITUR_LABEL[key]}
                  aktif={saklar.fitur[key]}
                  onChange={(aktif) =>
                    setSaklar({
                      ...saklar,
                      fitur: { ...saklar.fitur, [key]: aktif },
                    })
                  }
                />
              ))}
            </div>
          </div>
          <div>
            <h3 className="mb-2 text-sm font-semibold uppercase tracking-wide text-gray-500">
              Sesi absensi
            </h3>
            <p className="mb-2 text-xs leading-5 text-gray-500">
              Sesi yang dimatikan hilang dari menu Absensi dan tidak dapat diisi.
              Data absensi sesi itu yang sudah tercatat tetap tersimpan.
            </p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {SESI_ABSENSI.map((key) => (
                <SaklarToggle
                  key={key}
                  label={`Absen ${SESI_LABEL[key]}`}
                  aktif={saklar.sesi_absensi[key]}
                  onChange={(aktif) =>
                    setSaklar({
                      ...saklar,
                      sesi_absensi: { ...saklar.sesi_absensi, [key]: aktif },
                    })
                  }
                />
              ))}
            </div>
          </div>
          <button className={buttonClass} disabled={menyimpan === "saklar"}>
            {menyimpan === "saklar" ? "Menyimpan..." : "Simpan saklar"}
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-bold text-gray-900">Manajemen pengguna</h2>
        <p className="mt-1 text-sm leading-6 text-gray-500">
          Admin mengelola semua bagian, Pengelola mengelola data dan operasional, Ustadz
          membuka menu pembelajaran sesuai hak aksesnya.
        </p>

        <form
          onSubmit={tambahPengguna}
          className="mt-4 grid gap-3 rounded-2xl bg-gray-50 p-4 sm:grid-cols-2 lg:grid-cols-5"
        >
          <div>
            <label className={labelClass} htmlFor="pengguna-nama">
              Nama
            </label>
            <input
              id="pengguna-nama"
              className={inputClass}
              value={formPengguna.nama}
              onChange={(event) =>
                setFormPengguna({ ...formPengguna, nama: event.target.value })
              }
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pengguna-username">
              Username
            </label>
            <input
              id="pengguna-username"
              className={inputClass}
              value={formPengguna.username}
              onChange={(event) =>
                setFormPengguna({ ...formPengguna, username: event.target.value })
              }
              autoCapitalize="none"
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pengguna-password">
              Password awal
            </label>
            <input
              id="pengguna-password"
              type="password"
              className={inputClass}
              value={formPengguna.password}
              onChange={(event) =>
                setFormPengguna({ ...formPengguna, password: event.target.value })
              }
              minLength={8}
              required
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="pengguna-role">
              Peran
            </label>
            <select
              id="pengguna-role"
              className={inputClass}
              value={formPengguna.role}
              onChange={(event) =>
                setFormPengguna({
                  ...formPengguna,
                  role: event.target.value as Role,
                })
              }
            >
              {(Object.keys(ROLE_LABEL) as Role[]).map((role) => (
                <option key={role} value={role}>
                  {ROLE_LABEL[role]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-end">
            <button
              className={`${buttonClass} w-full`}
              disabled={menyimpan === "tambah-pengguna"}
            >
              {menyimpan === "tambah-pengguna" ? "Menambah..." : "Tambah pengguna"}
            </button>
          </div>
        </form>

        <div className="mt-4 space-y-3">
          {pengguna.length === 0 ? (
            <p className="text-sm text-gray-500">Memuat pengguna...</p>
          ) : (
            pengguna.map((user) => {
              const draft = draftPengguna[user.id] ?? {
                nama: user.nama,
                role: user.role,
                aktif: user.aktif,
              };
              const akunSendiri = user.id === currentUser.id;
              return (
                <article
                  key={user.id}
                  className="rounded-2xl border border-gray-200 p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold text-gray-900">
                        {user.nama}
                        {akunSendiri ? (
                          <span className="ml-2 rounded-full bg-yellow-100 px-2 py-0.5 text-xs font-semibold text-yellow-800">
                            Akun Anda
                          </span>
                        ) : null}
                      </h3>
                      <p className="text-sm text-gray-500">
                        @{user.username} · {ROLE_LABEL[user.role]} ·{" "}
                        {user.aktif ? "Aktif" : "Nonaktif"}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                        user.aktif
                          ? "bg-green-100 text-green-800"
                          : "bg-gray-100 text-gray-600"
                      }`}
                    >
                      {user.aktif ? "Aktif" : "Nonaktif"}
                    </span>
                  </div>

                  <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div>
                      <label className={labelClass}>Nama</label>
                      <input
                        className={inputClass}
                        value={draft.nama}
                        onChange={(event) =>
                          setDraftPengguna({
                            ...draftPengguna,
                            [user.id]: { ...draft, nama: event.target.value },
                          })
                        }
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Peran</label>
                      <select
                        className={inputClass}
                        value={draft.role}
                        disabled={akunSendiri}
                        onChange={(event) =>
                          setDraftPengguna({
                            ...draftPengguna,
                            [user.id]: {
                              ...draft,
                              role: event.target.value as Role,
                            },
                          })
                        }
                      >
                        {(Object.keys(ROLE_LABEL) as Role[]).map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABEL[role]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Status</label>
                      <select
                        className={inputClass}
                        value={draft.aktif ? "aktif" : "nonaktif"}
                        disabled={akunSendiri}
                        onChange={(event) =>
                          setDraftPengguna({
                            ...draftPengguna,
                            [user.id]: {
                              ...draft,
                              aktif: event.target.value === "aktif",
                            },
                          })
                        }
                      >
                        <option value="aktif">Aktif</option>
                        <option value="nonaktif">Nonaktif</option>
                      </select>
                    </div>
                    <div className="flex items-end gap-2">
                      <button
                        type="button"
                        className={buttonClass}
                        disabled={menyimpan === `pengguna-${user.id}`}
                        onClick={() => simpanPengguna(user.id)}
                      >
                        Simpan
                      </button>
                      <button
                        type="button"
                        className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50"
                        onClick={() => {
                          setResetId(resetId === user.id ? null : user.id);
                          setPasswordBaru("");
                        }}
                      >
                        Reset password
                      </button>
                    </div>
                  </div>

                  {resetId === user.id ? (
                    <div className="mt-3 flex flex-col gap-2 rounded-xl bg-yellow-50 p-3 sm:flex-row">
                      <input
                        type="password"
                        className={inputClass}
                        value={passwordBaru}
                        onChange={(event) => setPasswordBaru(event.target.value)}
                        placeholder="Password baru, minimal 8 karakter"
                        minLength={8}
                      />
                      <button
                        type="button"
                        className={`${buttonClass} shrink-0`}
                        disabled={
                          menyimpan === `reset-${user.id}` || passwordBaru.length < 8
                        }
                        onClick={() => resetPassword(user.id)}
                      >
                        {menyimpan === `reset-${user.id}`
                          ? "Mereset..."
                          : "Simpan password baru"}
                      </button>
                    </div>
                  ) : null}
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
