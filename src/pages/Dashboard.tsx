import { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { PengaturanPublik, Saklar, User } from "../lib/api";

type Hitungan = {
  siswa: number;
  ustadz: number;
  kelas: number;
  mapel: number;
  pengguna: number;
  non_muqim: number | null;
};

type Props = {
  user: User;
  pengaturan: PengaturanPublik;
  saklar: Saklar;
};

const KARTU: Array<{
  kunci: Exclude<keyof Hitungan, "pengguna">;
  label: string;
  keterangan: string;
}> = [
  { kunci: "siswa", label: "Data Siswa", keterangan: "Siswa aktif program sore" },
  {
    kunci: "non_muqim",
    label: "Siswa Non Muqim",
    keterangan: "Siswa non muqim aktif",
  },
  { kunci: "ustadz", label: "Ustadz/Guru", keterangan: "Pengajar aktif program sore" },
  { kunci: "kelas", label: "Kelas/Kelompok", keterangan: "Kelompok belajar aktif" },
  { kunci: "mapel", label: "Mapel/Program", keterangan: "Mata pelajaran atau program aktif" },
];

export default function Dashboard({ user, pengaturan, saklar }: Props) {
  const [hitungan, setHitungan] = useState<Hitungan | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let aktif = true;
    api<{ ok: boolean; hitungan: Hitungan }>("/api/dashboard")
      .then((data) => {
        if (aktif) setHitungan(data.hitungan);
      })
      .catch((err: unknown) => {
        if (aktif) {
          setError(err instanceof Error ? err.message : "Data dashboard gagal dimuat.");
        }
      });
    return () => {
      aktif = false;
    };
  }, []);

  const menuAktif = Object.values(saklar.menu).filter(Boolean).length;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <section className="overflow-hidden rounded-2xl bg-gray-900 text-white shadow-sm">
        <div className="border-l-4 border-yellow-400 p-5 sm:p-6">
          <p className="text-sm text-yellow-300">
            {pengaturan.nama_madrasah} · Tahun Ajaran {pengaturan.tahun_ajaran} · Semester{" "}
            {pengaturan.semester}
          </p>
          <h2 className="mt-1 text-2xl font-bold">Assalamu'alaikum, {user.nama}</h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-gray-300">
            {pengaturan.nama_aplikasi} sudah berjalan. Data master, siswa, dan ustadz dapat
            diisi dari menu Data, lengkap dengan import dan export Excel.
          </p>
        </div>
      </section>

      {error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {KARTU.map((kartu) => (
          <article
            key={kartu.kunci}
            className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm"
          >
            <p className="text-sm font-medium text-gray-500">{kartu.label}</p>
            <p className="mt-2 text-3xl font-bold text-gray-900">
              {hitungan ? (hitungan[kartu.kunci] ?? "—") : "…"}
            </p>
            <p className="mt-1 text-xs leading-5 text-gray-500">
              {kartu.kunci === "non_muqim" && hitungan && hitungan.non_muqim === null
                ? "Jalankan SQL 0002 dulu"
                : kartu.keterangan}
            </p>
          </article>
        ))}
      </section>

      <section className="grid gap-3 md:grid-cols-2">
        <article className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="font-semibold text-gray-900">Status aplikasi</h3>
          <ul className="mt-3 space-y-2 text-sm leading-6 text-gray-600">
            <li>Login dan hak akses peran sudah aktif.</li>
            <li>{menuAktif} menu dalam keadaan aktif.</li>
            <li>{hitungan ? hitungan.pengguna : "…"} akun pengguna aktif.</li>
            <li>Database sore terpisah dari aplikasi pagi.</li>
          </ul>
        </article>
        <article className="rounded-2xl border border-yellow-200 bg-yellow-50 p-5 shadow-sm">
          <h3 className="font-semibold text-gray-900">Tahap berikutnya</h3>
          <p className="mt-3 text-sm leading-6 text-gray-700">
            Tahap berikutnya adalah Jadwal dan Absensi siswa serta ustadz, memakai
            data master yang sudah diisi pada tahap ini.
          </p>
        </article>
      </section>
    </div>
  );
}
