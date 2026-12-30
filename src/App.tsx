import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api, ROLE_LABEL } from "./lib/api";
import type { MenuKey, Role, StatusAplikasi, User } from "./lib/api";

const Dashboard = lazy(() => import("./pages/Dashboard"));
const Siswa = lazy(() => import("./pages/Siswa"));
const Ustadz = lazy(() => import("./pages/Ustadz"));
const Master = lazy(() => import("./pages/Master"));
const KelasUmum = lazy(() => import("./pages/KelasUmum"));
const NonMuqim = lazy(() => import("./pages/NonMuqim"));
const Absensi = lazy(() => import("./pages/Absensi"));
const Rapor = lazy(() => import("./pages/Rapor"));
const RaporSementara = lazy(() => import("./pages/RaporSementara"));
const Pengaturan = lazy(() => import("./pages/Pengaturan"));
const Placeholder = lazy(() => import("./pages/Placeholder"));

type MenuItem = {
  key: MenuKey;
  label: string;
  grup: string;
  roles: Role[];
  keterangan?: string;
  tahap?: string;
};

const SEMUA_PERAN: Role[] = ["admin", "pengelola", "ustadz"];

const MENU: MenuItem[] = [
  { key: "dashboard", label: "Dashboard", grup: "Utama", roles: SEMUA_PERAN },
  {
    key: "siswa",
    label: "Data Siswa",
    grup: "Data",
    roles: SEMUA_PERAN,
  },
  {
    key: "ustadz",
    label: "Data Ustadz/Guru",
    grup: "Data",
    roles: ["admin", "pengelola"],
  },
  {
    key: "kelas",
    label: "Kelas",
    grup: "Data",
    roles: ["admin", "pengelola"],
  },
  {
    key: "kelompok",
    label: "Kelompok & Mapel",
    grup: "Data",
    roles: ["admin", "pengelola"],
  },
  {
    key: "jadwal",
    label: "Jadwal",
    grup: "Operasional",
    roles: SEMUA_PERAN,
    keterangan:
      "Jadwal pelajaran sore per kelompok, per hari dan jam, beserta ustadz pengampunya.",
    tahap: "Tahap 3 · Operasional",
  },
  {
    key: "absensi",
    label: "Absensi",
    grup: "Operasional",
    roles: SEMUA_PERAN,
  },
  {
    key: "non_muqim",
    label: "Siswa Non Muqim",
    grup: "Operasional",
    roles: SEMUA_PERAN,
  },
  {
    // Menu Nilai placeholder lama digantikan menu Rapor yang sekalian
    // memuat input nilai; kunci saklar lama "nilai" tidak ditampilkan lagi.
    key: "rapor",
    label: "Rapor",
    grup: "Operasional",
    roles: SEMUA_PERAN,
  },
  {
    // Format Pencapaian Kompetensi (KKM + nilai angka/huruf); menu Rapor
    // lama tetap utuh untuk dipakai lagi nanti.
    key: "rapor_sementara",
    label: "Rapor Sementara",
    grup: "Operasional",
    roles: SEMUA_PERAN,
  },
  {
    key: "persuratan",
    label: "Persuratan",
    grup: "Operasional",
    roles: ["admin", "pengelola"],
    keterangan:
      "Surat masuk, surat keluar, dan penomoran surat khusus pengelolaan program sore.",
    tahap: "Tahap 4 · Nilai & persuratan",
  },
  {
    key: "pengaturan",
    label: "Pengaturan",
    grup: "Sistem",
    roles: ["admin"],
  },
];

function MenuIcon({ menuKey }: { menuKey: MenuKey }) {
  const common = {
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    viewBox: "0 0 24 24",
    className: "h-5 w-5 shrink-0",
    "aria-hidden": true,
  };
  switch (menuKey) {
    case "dashboard":
      return (
        <svg {...common}>
          <rect x="4" y="4" width="7" height="7" rx="1.5" />
          <rect x="13" y="4" width="7" height="7" rx="1.5" />
          <rect x="4" y="13" width="7" height="7" rx="1.5" />
          <rect x="13" y="13" width="7" height="7" rx="1.5" />
        </svg>
      );
    case "siswa":
      return (
        <svg {...common}>
          <circle cx="9" cy="8" r="3.5" />
          <path d="M3.5 20c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" />
          <path d="M16 5.2a3.5 3.5 0 0 1 0 5.9M17.8 15.4c1.5.7 2.4 2.2 2.7 4.6" />
        </svg>
      );
    case "ustadz":
      return (
        <svg {...common}>
          <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V4H6.5A2.5 2.5 0 0 0 4 6.5v13Z" />
          <path d="M4 19.5A2.5 2.5 0 0 0 6.5 22H20v-5" />
        </svg>
      );
    case "kelas":
      return (
        <svg {...common}>
          <path d="M3 21h18M5 21V8l7-5 7 5v13" />
          <path d="M9.5 21v-6h5v6" />
        </svg>
      );
    case "kelompok":
    case "master":
      return (
        <svg {...common}>
          <path d="M4 6h16M4 12h16M4 18h16" />
          <circle cx="8" cy="6" r="1" fill="currentColor" />
          <circle cx="16" cy="12" r="1" fill="currentColor" />
          <circle cx="8" cy="18" r="1" fill="currentColor" />
        </svg>
      );
    case "jadwal":
      return (
        <svg {...common}>
          <rect x="3.5" y="5" width="17" height="16" rx="2" />
          <path d="M3.5 10h17M8 3v4M16 3v4M8 15h3" />
        </svg>
      );
    case "absensi":
      return (
        <svg {...common}>
          <rect x="5" y="4" width="14" height="17" rx="2" />
          <path d="m9 13 2 2 4-4M9 4.5h6" />
        </svg>
      );
    case "non_muqim":
      return (
        <svg {...common}>
          <path d="M4 21v-8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8" />
          <path d="M2.5 21h19M12 11V4M9 6.5 12 4l3 2.5" />
          <path d="m9.5 16.5 1.8 1.8 3.2-3.6" />
        </svg>
      );
    case "nilai":
    case "rapor":
    case "rapor_sementara":
      return (
        <svg {...common}>
          <path d="M6 3h9l4 4v14H6z" />
          <path d="M15 3v4h4M9 12h6M9 16h6" />
        </svg>
      );
    case "persuratan":
      return (
        <svg {...common}>
          <rect x="3" y="5" width="18" height="14" rx="2" />
          <path d="m3.5 7 8.5 6 8.5-6" />
        </svg>
      );
    case "pengaturan":
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="3" />
          <path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M18.5 5.5l-2.1 2.1M7.6 16.4l-2.1 2.1" />
        </svg>
      );
  }
}

const authInputClass =
  "w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-yellow-500 focus:ring-2 focus:ring-yellow-100";
const authLabelClass = "mb-1.5 block text-sm font-medium text-gray-700";

function LayarAuth({
  status,
  onSelesai,
}: {
  status: StatusAplikasi;
  onSelesai: (user: User) => Promise<void>;
}) {
  const setup = status.setupNeeded;
  const [nama, setNama] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [konfirmasi, setKonfirmasi] = useState("");
  const [error, setError] = useState("");
  const [memproses, setMemproses] = useState(false);

  async function kirim(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (setup && password !== konfirmasi) {
      setError("Konfirmasi password tidak sama.");
      return;
    }
    setMemproses(true);
    try {
      const data = await api<{ ok: boolean; user: User }>(
        setup ? "/api/setup" : "/api/login",
        {
          method: "POST",
          body: JSON.stringify(
            setup ? { nama, username, password } : { username, password },
          ),
        },
      );
      await onSelesai(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Permintaan gagal. Coba lagi.");
    } finally {
      setMemproses(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-gray-950 px-4 py-8">
      <section className="w-full max-w-md overflow-hidden rounded-3xl bg-white shadow-2xl">
        <div className="bg-gray-900 px-6 py-6 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-yellow-400 text-lg font-black text-gray-900">
              AU
            </div>
            <div>
              <h1 className="text-lg font-bold leading-tight">
                {status.pengaturan.nama_aplikasi}
              </h1>
              <p className="text-sm text-gray-300">{status.pengaturan.nama_madrasah}</p>
            </div>
          </div>
        </div>
        <form onSubmit={kirim} className="space-y-4 px-6 py-6">
          <div>
            <h2 className="text-xl font-bold text-gray-900">
              {setup ? "Setup awal" : "Masuk"}
            </h2>
            <p className="mt-1 text-sm leading-6 text-gray-500">
              {setup
                ? "Database masih kosong. Buat akun admin pertama untuk mulai mengelola aplikasi sore."
                : "Masuk dengan akun admin, pengelola, atau ustadz."}
            </p>
          </div>
          {error ? (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
              {error}
            </div>
          ) : null}
          {setup ? (
            <div>
              <label className={authLabelClass} htmlFor="setup-nama">
                Nama admin
              </label>
              <input
                id="setup-nama"
                className={authInputClass}
                value={nama}
                onChange={(event) => setNama(event.target.value)}
                autoComplete="name"
                required
              />
            </div>
          ) : null}
          <div>
            <label className={authLabelClass} htmlFor="auth-username">
              Username
            </label>
            <input
              id="auth-username"
              className={authInputClass}
              value={username}
              onChange={(event) => setUsername(event.target.value)}
              autoCapitalize="none"
              autoComplete="username"
              required
            />
          </div>
          <div>
            <label className={authLabelClass} htmlFor="auth-password">
              Password
            </label>
            <input
              id="auth-password"
              type="password"
              className={authInputClass}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={setup ? "new-password" : "current-password"}
              minLength={setup ? 8 : undefined}
              required
            />
            {setup ? (
              <p className="mt-1 text-xs text-gray-500">Minimal 8 karakter.</p>
            ) : null}
          </div>
          {setup ? (
            <div>
              <label className={authLabelClass} htmlFor="setup-konfirmasi">
                Ulangi password
              </label>
              <input
                id="setup-konfirmasi"
                type="password"
                className={authInputClass}
                value={konfirmasi}
                onChange={(event) => setKonfirmasi(event.target.value)}
                autoComplete="new-password"
                minLength={8}
                required
              />
            </div>
          ) : null}
          <button
            className="w-full rounded-xl bg-yellow-400 px-4 py-3 text-sm font-bold text-gray-900 transition hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={memproses}
          >
            {memproses
              ? "Memproses..."
              : setup
                ? "Buat akun admin & masuk"
                : "Masuk"}
          </button>
          {setup ? (
            <p className="text-center text-xs leading-5 text-gray-500">
              Halaman ini hanya muncul sekali. Setelah akun admin dibuat, setup awal
              terkunci dan pengguna lain ditambahkan dari menu Pengaturan.
            </p>
          ) : null}
        </form>
      </section>
    </main>
  );
}

function menuDariHash(): MenuKey {
  const hash = window.location.hash.replace(/^#\/?/, "");
  // Tautan lama #/master kini membuka menu Kelompok.
  if (hash === "master") return "kelompok";
  // Tautan lama #/nilai kini membuka menu Rapor (input nilai ada di sana).
  if (hash === "nilai") return "rapor";
  return MENU.some((item) => item.key === hash) ? (hash as MenuKey) : "dashboard";
}

export default function App() {
  const [status, setStatus] = useState<StatusAplikasi | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [memuat, setMemuat] = useState(true);
  const [errorAwal, setErrorAwal] = useState("");
  const [menuAktif, setMenuAktif] = useState<MenuKey>(() => menuDariHash());
  const [sidebarTerbuka, setSidebarTerbuka] = useState(false);

  const muatStatus = useCallback(async () => {
    const data = await api<StatusAplikasi>("/api/status");
    setStatus(data);
    return data;
  }, []);

  useEffect(() => {
    let aktif = true;
    async function mulai() {
      try {
        const statusAwal = await muatStatus();
        if (!aktif) return;
        if (!statusAwal.setupNeeded) {
          try {
            const data = await api<{ ok: boolean; user: User }>("/api/me");
            if (aktif) setUser(data.user);
          } catch {
            if (aktif) setUser(null);
          }
        }
      } catch (err) {
        if (aktif) {
          setErrorAwal(
            err instanceof Error ? err.message : "Aplikasi gagal dimuat.",
          );
        }
      } finally {
        if (aktif) setMemuat(false);
      }
    }
    mulai();
    return () => {
      aktif = false;
    };
  }, [muatStatus]);

  useEffect(() => {
    const onHashChange = () => setMenuAktif(menuDariHash());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const menuTerlihat = useMemo(() => {
    if (!status || !user) return [];
    return MENU.filter(
      (item) => status.saklar.menu[item.key] && item.roles.includes(user.role),
    );
  }, [status, user]);

  useEffect(() => {
    if (user && menuTerlihat.length > 0 && !menuTerlihat.some((i) => i.key === menuAktif)) {
      setMenuAktif("dashboard");
      window.location.hash = "/dashboard";
    }
  }, [user, menuTerlihat, menuAktif]);

  async function selesaiAuth(userBaru: User) {
    setUser(userBaru);
    await muatStatus();
    setMenuAktif("dashboard");
    window.location.hash = "/dashboard";
  }

  async function keluar() {
    try {
      await api("/api/logout", { method: "POST", body: "{}" });
    } finally {
      setUser(null);
      setSidebarTerbuka(false);
      await muatStatus().catch(() => undefined);
    }
  }

  function pilihMenu(key: MenuKey) {
    setMenuAktif(key);
    window.location.hash = `/${key}`;
    setSidebarTerbuka(false);
  }

  if (memuat) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
        <div className="text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-yellow-400 text-lg font-black text-gray-900">
            AU
          </div>
          <p className="mt-4 text-sm font-medium text-gray-600">
            Memuat Administrasi Unggulan Sore...
          </p>
        </div>
      </main>
    );
  }

  if (errorAwal || !status) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-100 px-4">
        <section className="w-full max-w-md rounded-3xl bg-white p-6 shadow-sm">
          <h1 className="text-xl font-bold text-gray-900">Aplikasi belum siap</h1>
          <p className="mt-3 text-sm leading-6 text-gray-600">
            {errorAwal || "Status aplikasi tidak dapat dibaca."}
          </p>
          <button
            type="button"
            className="mt-5 w-full rounded-xl bg-gray-900 px-4 py-3 text-sm font-semibold text-white"
            onClick={() => window.location.reload()}
          >
            Muat ulang
          </button>
        </section>
      </main>
    );
  }

  if (!user) {
    return <LayarAuth status={status} onSelesai={selesaiAuth} />;
  }

  const itemAktif = MENU.find((item) => item.key === menuAktif) ?? MENU[0];
  const grupMenu = [...new Set(menuTerlihat.map((item) => item.grup))];

  return (
    <div className="min-h-screen bg-gray-100">
      {sidebarTerbuka ? (
        <button
          type="button"
          aria-label="Tutup menu"
          className="fixed inset-0 z-30 bg-gray-950/60 lg:hidden"
          onClick={() => setSidebarTerbuka(false)}
        />
      ) : null}

      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-72 flex-col bg-gray-900 text-white transition-transform duration-200 lg:translate-x-0 ${
          sidebarTerbuka ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="flex items-center gap-3 border-b border-white/10 px-5 py-5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-yellow-400 font-black text-gray-900">
            AU
          </div>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-bold leading-tight">
              {status.pengaturan.nama_aplikasi}
            </h1>
            <p className="truncate text-xs text-gray-400">
              {status.pengaturan.nama_madrasah}
            </p>
          </div>
          <button
            type="button"
            aria-label="Tutup menu"
            className="ml-auto rounded-lg px-2 py-1 text-xl leading-none text-gray-300 hover:bg-white/10 lg:hidden"
            onClick={() => setSidebarTerbuka(false)}
          >
            ×
          </button>
        </div>

        <nav className="sidebar-scroll flex-1 overflow-y-auto px-3 py-4">
          {grupMenu.map((grup) => (
            <div key={grup} className="mb-5">
              <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-gray-500">
                {grup}
              </p>
              <div className="space-y-1">
                {menuTerlihat
                  .filter((item) => item.grup === grup)
                  .map((item) => {
                    const aktif = item.key === menuAktif;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => pilihMenu(item.key)}
                        className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left text-sm font-medium transition ${
                          aktif
                            ? "bg-yellow-400 text-gray-900"
                            : "text-gray-300 hover:bg-white/10 hover:text-white"
                        }`}
                      >
                        <MenuIcon menuKey={item.key} />
                        <span className="min-w-0 truncate">{item.label}</span>
                      </button>
                    );
                  })}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/10 px-5 py-4">
          <p className="truncate text-sm font-semibold">{user.nama}</p>
          <p className="mt-0.5 truncate text-xs text-gray-400">
            @{user.username} · {ROLE_LABEL[user.role]}
          </p>
          <button
            type="button"
            onClick={keluar}
            className="mt-3 w-full rounded-xl border border-white/15 px-3 py-2 text-sm font-semibold text-gray-200 transition hover:bg-white/10"
          >
            Keluar
          </button>
        </div>
      </aside>

      <div className="lg:pl-72">
        <header className="sticky top-0 z-20 border-b border-gray-200 bg-white/95 backdrop-blur">
          <div className="flex items-center gap-3 px-4 py-3 sm:px-6">
            <button
              type="button"
              aria-label="Buka menu"
              className="rounded-xl border border-gray-200 px-3 py-2 text-lg leading-none text-gray-700 lg:hidden"
              onClick={() => setSidebarTerbuka(true)}
            >
              ☰
            </button>
            <div className="min-w-0">
              <h2 className="truncate text-lg font-bold text-gray-900">
                {itemAktif.label}
              </h2>
              <p className="truncate text-xs text-gray-500">
                {status.pengaturan.nama_madrasah}
              </p>
            </div>
            <span className="ml-auto hidden shrink-0 rounded-full bg-yellow-100 px-3 py-1.5 text-xs font-semibold text-yellow-800 sm:inline-flex">
              {status.pengaturan.tahun_ajaran} · {status.pengaturan.semester}
            </span>
          </div>
        </header>

        <main className="px-4 py-4 sm:px-6 sm:py-6">
          <Suspense
            fallback={
              <div className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 shadow-sm">
                Memuat halaman...
              </div>
            }
          >
            {menuAktif === "dashboard" ? (
              <Dashboard
                user={user}
                pengaturan={status.pengaturan}
                saklar={status.saklar}
              />
            ) : menuAktif === "siswa" ? (
              <Siswa
                user={user}
                pengaturan={status.pengaturan}
                saklar={status.saklar}
              />
            ) : menuAktif === "ustadz" && user.role !== "ustadz" ? (
              <Ustadz pengaturan={status.pengaturan} saklar={status.saklar} />
            ) : menuAktif === "kelas" && user.role !== "ustadz" ? (
              <KelasUmum />
            ) : menuAktif === "kelompok" && user.role !== "ustadz" ? (
              <Master />
            ) : menuAktif === "absensi" ? (
              <Absensi
                user={user}
                pengaturan={status.pengaturan}
                saklar={status.saklar}
              />
            ) : menuAktif === "rapor" ? (
              <Rapor
                user={user}
                pengaturan={status.pengaturan}
                saklar={status.saklar}
              />
            ) : menuAktif === "rapor_sementara" ? (
              <RaporSementara
                user={user}
                pengaturan={status.pengaturan}
                saklar={status.saklar}
              />
            ) : menuAktif === "non_muqim" ? (
              <NonMuqim
                user={user}
                pengaturan={status.pengaturan}
                saklar={status.saklar}
              />
            ) : menuAktif === "pengaturan" && user.role === "admin" ? (
              <Pengaturan
                pengaturanAwal={status.pengaturan}
                saklarAwal={status.saklar}
                currentUser={user}
                onChanged={async () => {
                  await muatStatus();
                }}
              />
            ) : (
              <Placeholder
                judul={itemAktif.label}
                keterangan={itemAktif.keterangan ?? "Menu ini disiapkan pada tahap berikutnya."}
                tahap={itemAktif.tahap ?? "Tahap berikutnya"}
              />
            )}
          </Suspense>
        </main>
      </div>
    </div>
  );
}
