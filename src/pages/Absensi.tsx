import { useCallback, useEffect, useMemo, useState } from "react";
import { api, SESI_ABSENSI, SESI_LABEL } from "../lib/api";
import type {
  BarisAbsensi,
  Kelas,
  PengaturanPublik,
  RekapAbsensi,
  Saklar,
  SesiAbsensi,
  StatusAbsensi,
  User,
} from "../lib/api";
import { exportRekapAbsensi } from "../lib/excel";
import {
  PesanError,
  PesanSukses,
  cetakTabel,
  inputClass,
  tombolKedua,
  tombolUtama,
} from "./komponen";

type Props = {
  user: User;
  pengaturan: PengaturanPublik;
  saklar: Saklar;
};

type Mode = "absensi" | "rekap";
type Isian = { status: StatusAbsensi | null; keterangan: string };

const STATUS_PILIHAN: Array<{
  kunci: StatusAbsensi;
  label: string;
  judul: string;
  warnaAktif: string;
}> = [
  { kunci: "H", label: "H", judul: "Hadir", warnaAktif: "bg-emerald-500 text-white" },
  { kunci: "S", label: "S", judul: "Sakit", warnaAktif: "bg-sky-500 text-white" },
  { kunci: "I", label: "I", judul: "Izin", warnaAktif: "bg-amber-500 text-white" },
  { kunci: "A", label: "A", judul: "Alpa", warnaAktif: "bg-red-500 text-white" },
];

const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

const NAMA_HARI = ["Senin", "Selasa", "Rabu", "Kamis", "Jumat", "Sabtu", "Minggu"];

function tanggalHariIni(): string {
  const sekarang = new Date();
  const tahun = sekarang.getFullYear();
  const bulan = String(sekarang.getMonth() + 1).padStart(2, "0");
  const tanggal = String(sekarang.getDate()).padStart(2, "0");
  return `${tahun}-${bulan}-${tanggal}`;
}

function labelBulan(bulan: string): string {
  const [tahun, angka] = bulan.split("-");
  const nama = NAMA_BULAN[Number(angka) - 1];
  return nama ? `${nama} ${tahun}` : bulan;
}

function labelTanggal(tanggal: string): string {
  const [tahun, bulan, hari] = tanggal.split("-");
  const nama = NAMA_BULAN[Number(bulan) - 1];
  const hariJs = new Date(`${tanggal}T00:00:00Z`).getUTCDay();
  const namaHari = NAMA_HARI[hariJs === 0 ? 6 : hariJs - 1];
  return nama ? `${namaHari}, ${Number(hari)} ${nama} ${tahun}` : tanggal;
}

export default function Absensi({ pengaturan, saklar }: Props) {
  const sesiAktif = SESI_ABSENSI.filter((sesi) => saklar.sesi_absensi[sesi]);
  const [sesi, setSesi] = useState<SesiAbsensi>(() => sesiAktif[0] ?? "pagi");
  const [mode, setMode] = useState<Mode>("absensi");
  const [tanggal, setTanggal] = useState(tanggalHariIni);
  const [bulan, setBulan] = useState(() => tanggalHariIni().slice(0, 7));
  const [daftarKelas, setDaftarKelas] = useState<Kelas[]>([]);
  const [kelasId, setKelasId] = useState<number | null>(null);
  const [baris, setBaris] = useState<BarisAbsensi[]>([]);
  const [isian, setIsian] = useState<Record<number, Isian>>({});
  const [diubahManual, setDiubahManual] = useState<Set<number>>(new Set());
  const [rekap, setRekap] = useState<RekapAbsensi[]>([]);
  const [cari, setCari] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [memuatRekap, setMemuatRekap] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");

  const kelasTerpilih = daftarKelas.find((kelas) => kelas.id === kelasId) ?? null;

  useEffect(() => {
    let batal = false;
    api<{ ok: boolean; kelas: Kelas[] }>("/api/kelas?aktif=1")
      .then((data) => {
        if (batal) return;
        setDaftarKelas(data.kelas);
        setKelasId((sebelum) => sebelum ?? data.kelas[0]?.id ?? null);
        if (data.kelas.length === 0) setMemuat(false);
      })
      .catch((err: unknown) => {
        if (batal) return;
        setError(err instanceof Error ? err.message : "Daftar kelompok gagal dimuat.");
        setMemuat(false);
      });
    return () => {
      batal = true;
    };
  }, []);

  const muatAbsensi = useCallback(async () => {
    if (kelasId === null || sesiAktif.length === 0) return;
    setMemuat(true);
    try {
      const data = await api<{ ok: boolean; baris: BarisAbsensi[] }>(
        `/api/absensi?sesi=${sesi}&tanggal=${encodeURIComponent(tanggal)}&kelas_id=${kelasId}`,
      );
      setBaris(data.baris);
      const awal: Record<number, Isian> = {};
      const tersimpan = new Set<number>();
      for (const item of data.baris) {
        awal[item.siswa_id] = {
          status: item.status,
          keterangan: item.keterangan ?? "",
        };
        if (item.status) tersimpan.add(item.siswa_id);
      }
      setIsian(awal);
      setDiubahManual(tersimpan);
      setError("");
    } catch (err) {
      setBaris([]);
      setError(err instanceof Error ? err.message : "Absensi gagal dimuat.");
    } finally {
      setMemuat(false);
    }
    // sesiAktif hanya penanda ada/tidak sesi; pemicu muat adalah sesi terpilih.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesi, tanggal, kelasId]);

  const muatRekap = useCallback(async () => {
    if (kelasId === null || sesiAktif.length === 0) return;
    setMemuatRekap(true);
    try {
      const data = await api<{ ok: boolean; rekap: RekapAbsensi[] }>(
        `/api/absensi/rekap?sesi=${sesi}&bulan=${encodeURIComponent(bulan)}&kelas_id=${kelasId}`,
      );
      setRekap(data.rekap);
      setError("");
    } catch (err) {
      setRekap([]);
      setError(err instanceof Error ? err.message : "Rekap gagal dimuat.");
    } finally {
      setMemuatRekap(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesi, bulan, kelasId]);

  useEffect(() => {
    muatAbsensi();
  }, [muatAbsensi]);

  useEffect(() => {
    if (mode === "rekap") muatRekap();
  }, [mode, muatRekap]);

  const tampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    if (!kata) return baris;
    return baris.filter(
      (item) =>
        item.nama.toLowerCase().includes(kata) ||
        (item.nis ?? "").toLowerCase().includes(kata) ||
        (item.nisn ?? "").toLowerCase().includes(kata) ||
        (item.kelompok_utama_nama ?? "").toLowerCase().includes(kata) ||
        (item.kelas_umum_nama ?? "").toLowerCase().includes(kata),
    );
  }, [baris, cari]);

  const ringkasan = useMemo(() => {
    const hasil = { hadir: 0, sakit: 0, izin: 0, alpa: 0, belum: 0 };
    for (const item of baris) {
      const status = isian[item.siswa_id]?.status ?? null;
      if (status === "H") hasil.hadir += 1;
      else if (status === "S") hasil.sakit += 1;
      else if (status === "I") hasil.izin += 1;
      else if (status === "A") hasil.alpa += 1;
      else hasil.belum += 1;
    }
    return hasil;
  }, [baris, isian]);

  function pilihStatus(siswaId: number, status: StatusAbsensi) {
    setIsian((sebelum) => ({
      ...sebelum,
      [siswaId]: { keterangan: sebelum[siswaId]?.keterangan ?? "", status },
    }));
    setDiubahManual((sebelum) => new Set(sebelum).add(siswaId));
    setSukses("");
  }

  function isiKeterangan(siswaId: number, keterangan: string) {
    setIsian((sebelum) => ({
      ...sebelum,
      [siswaId]: { status: sebelum[siswaId]?.status ?? null, keterangan },
    }));
  }

  function hadirSemua() {
    setIsian((sebelum) => {
      const berikut = { ...sebelum };
      for (const item of baris) {
        if (diubahManual.has(item.siswa_id)) continue;
        berikut[item.siswa_id] = {
          keterangan: sebelum[item.siswa_id]?.keterangan ?? "",
          status: "H",
        };
      }
      return berikut;
    });
    setSukses("");
  }

  async function simpanAbsensi() {
    if (kelasId === null) return;
    const terisi = baris
      .map((item) => ({
        siswa_id: item.siswa_id,
        status: isian[item.siswa_id]?.status ?? null,
        keterangan: (isian[item.siswa_id]?.keterangan ?? "").trim(),
      }))
      .filter(
        (item): item is { siswa_id: number; status: StatusAbsensi; keterangan: string } =>
          item.status !== null,
      );
    if (terisi.length === 0) {
      setError("Belum ada status yang dipilih. Klik Hadir semua atau pilih status per siswa.");
      return;
    }
    if (
      ringkasan.belum > 0 &&
      !window.confirm(
        `Masih ada ${ringkasan.belum} siswa belum diisi statusnya. Simpan ${terisi.length} siswa yang sudah diisi saja?`,
      )
    ) {
      return;
    }
    setError("");
    setSukses("");
    setMenyimpan(true);
    try {
      const data = await api<{ ok: boolean; message: string }>("/api/absensi", {
        method: "PUT",
        body: JSON.stringify({ sesi, tanggal, kelas_id: kelasId, baris: terisi }),
      });
      setSukses(data.message);
      await muatAbsensi();
      if (mode === "rekap") await muatRekap();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Absensi gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function eksporRekap() {
    if (kelasId === null) return;
    setError("");
    try {
      const data = await api<{ ok: boolean; rekap: RekapAbsensi[] }>(
        `/api/absensi/rekap/export-data?sesi=${sesi}&bulan=${encodeURIComponent(bulan)}&kelas_id=${kelasId}`,
      );
      await exportRekapAbsensi(
        data.rekap,
        bulan,
        SESI_LABEL[sesi],
        kelasTerpilih?.nama ?? "Kelompok",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export Excel gagal.");
    }
  }

  async function cetakRekap() {
    if (kelasId === null) return;
    setError("");
    try {
      const data = await api<{ ok: boolean; rekap: RekapAbsensi[] }>(
        `/api/absensi/rekap/cetak-data?sesi=${sesi}&bulan=${encodeURIComponent(bulan)}&kelas_id=${kelasId}`,
      );
      cetakTabel({
        judul: `Rekap Absen ${SESI_LABEL[sesi]} — ${kelasTerpilih?.nama ?? "Kelompok"} — ${labelBulan(bulan)}`,
        namaMadrasah: pengaturan.nama_madrasah,
        tahunAjaran: pengaturan.tahun_ajaran,
        semester: pengaturan.semester,
        kolom: ["No", "Nama Siswa", "Kelas Umum", "Kelompok Utama", "Hadir", "Sakit", "Izin", "Alpa", "Total", "% Hadir"],
        baris: data.rekap.map((r, indeks) => [
          String(indeks + 1),
          r.nama,
          r.kelas_umum_nama ?? "—",
          r.kelompok_utama_nama ?? "—",
          String(r.hadir),
          String(r.sakit),
          String(r.izin),
          String(r.alpa),
          String(r.total),
          r.persen_hadir === null ? "—" : `${r.persen_hadir}%`,
        ]),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cetak rekap gagal.");
    }
  }

  if (sesiAktif.length === 0) {
    return (
      <div className="mx-auto w-full max-w-6xl">
        <section className="rounded-2xl border border-gray-200 bg-white p-5 shadow-sm">
          <h3 className="font-semibold text-gray-900">Absensi</h3>
          <p className="mt-2 text-sm leading-6 text-gray-600">
            Semua sesi absensi (Pagi, Sore, Malam) sedang dinonaktifkan di
            Pengaturan. Hubungi admin untuk mengaktifkan salah satunya.
          </p>
        </section>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-gray-100 p-1" role="tablist" aria-label="Sesi absensi">
            {sesiAktif.map((kunci) => (
              <button
                key={kunci}
                type="button"
                role="tab"
                aria-selected={sesi === kunci}
                onClick={() => {
                  setSesi(kunci);
                  setSukses("");
                }}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  sesi === kunci
                    ? "bg-yellow-400 text-gray-900"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                Absen {SESI_LABEL[kunci]}
              </button>
            ))}
          </div>
          <div className="ml-auto flex rounded-xl bg-gray-100 p-1">
            {(
              [
                ["absensi", "Isi Absensi"],
                ["rekap", "Rekap Bulanan"],
              ] as Array<[Mode, string]>
            ).map(([kunci, teks]) => (
              <button
                key={kunci}
                type="button"
                onClick={() => setMode(kunci)}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  mode === kunci
                    ? "bg-gray-900 text-white"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {teks}
              </button>
            ))}
          </div>
        </div>
        <p className="mt-3 text-sm leading-6 text-gray-500">
          Absen {SESI_LABEL[sesi]} per kelompok. Daftar siswa mengikuti kelompok
          efektif pada hari tanggal yang dipilih: siswa cabang masuk ikut di
          kelompok cabangnya, siswa yang hari itu cabang keluar tidak muncul di
          kelompok utama. Kelas umum hanya keterangan.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="absensi-kelas">
              Kelompok
            </label>
            <select
              id="absensi-kelas"
              className={inputClass}
              value={kelasId ?? ""}
              onChange={(event) => {
                setKelasId(Number(event.target.value) || null);
                setSukses("");
              }}
            >
              {daftarKelas.length === 0 ? (
                <option value="">Belum ada kelompok aktif</option>
              ) : null}
              {daftarKelas.map((kelas) => (
                <option key={kelas.id} value={kelas.id}>
                  {kelas.nama}
                </option>
              ))}
            </select>
          </div>
          {mode === "absensi" ? (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="absensi-tanggal">
                Tanggal
              </label>
              <input
                id="absensi-tanggal"
                type="date"
                className={inputClass}
                value={tanggal}
                onChange={(event) => {
                  setTanggal(event.target.value || tanggalHariIni());
                  setSukses("");
                }}
              />
            </div>
          ) : (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="absensi-bulan">
                Bulan
              </label>
              <input
                id="absensi-bulan"
                type="month"
                className={inputClass}
                value={bulan}
                onChange={(event) => {
                  if (event.target.value) setBulan(event.target.value);
                  setSukses("");
                }}
              />
            </div>
          )}
        </div>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      {mode === "absensi" ? (
        <section className="rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="space-y-3 border-b border-gray-100 p-4 sm:p-5">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={memuat || baris.length === 0}
                onClick={hadirSemua}
              >
                Hadir semua
              </button>
              <span className="ml-auto text-sm font-semibold text-gray-900">
                {baris.length} siswa
                {kelasTerpilih ? ` · ${kelasTerpilih.nama}` : ""}
              </span>
            </div>
            <input
              className={inputClass}
              placeholder="Cari nama, NIS, NISN, kelas umum, atau kelompok utama..."
              value={cari}
              onChange={(event) => setCari(event.target.value)}
            />
            <p className="text-xs leading-5 text-gray-500">
              {labelTanggal(tanggal)} · Absen {SESI_LABEL[sesi]} · H = Hadir, S =
              Sakit, I = Izin, A = Alpa. Tombol Hadir semua tidak menimpa status
              yang sudah dipilih manual atau sudah tersimpan.
            </p>
          </div>

          {memuat ? (
            <p className="p-5 text-sm text-gray-500">Memuat daftar siswa kelompok ini...</p>
          ) : daftarKelas.length === 0 ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              Belum ada kelompok aktif. Buat kelompok dulu di menu
              Kelompok &amp; Mapel, lalu centang anggotanya.
            </p>
          ) : baris.length === 0 ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              {error
                ? "Daftar siswa belum dapat dimuat."
                : `Tidak ada siswa efektif di kelompok ini pada ${labelTanggal(tanggal)}. Periksa anggota kelompok utama dan cabang hari itu di menu Kelompok & Mapel.`}
            </p>
          ) : tampil.length === 0 ? (
            <p className="p-5 text-sm text-gray-500">
              Tidak ada siswa yang cocok dengan pencarian ini.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {tampil.map((item, indeks) => {
                const status = isian[item.siswa_id]?.status ?? null;
                return (
                  <li key={item.siswa_id} className="px-3 py-2.5 sm:px-5">
                    <div className="flex items-center gap-2">
                      <span className="w-6 shrink-0 text-center text-xs font-semibold text-gray-400">
                        {indeks + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span
                          className="block truncate text-sm font-semibold text-gray-900"
                          title={item.nama}
                        >
                          {item.nama}
                        </span>
                        <span className="flex min-w-0 items-center gap-1.5 text-xs text-gray-500">
                          {item.sumber === "cabang" ? (
                            <span className="shrink-0 rounded-full bg-sky-100 px-1.5 py-px text-[11px] font-semibold text-sky-800">
                              Cabang
                            </span>
                          ) : null}
                          <span className="truncate">
                            {[
                              item.sumber === "cabang"
                                ? `utama: ${item.kelompok_utama_nama ?? "belum berkelompok"}`
                                : "kelompok utama",
                              item.kelas_umum_nama ? `Kelas ${item.kelas_umum_nama}` : "",
                              item.nis ? `NIS ${item.nis}` : "",
                              item.jenis_kelamin === "L"
                                ? "Laki-laki"
                                : item.jenis_kelamin === "P"
                                  ? "Perempuan"
                                  : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </span>
                        </span>
                      </span>
                      <span className="flex shrink-0 gap-1" role="group" aria-label={`Status ${item.nama}`}>
                        {STATUS_PILIHAN.map((pilihan) => (
                          <button
                            key={pilihan.kunci}
                            type="button"
                            title={pilihan.judul}
                            aria-label={`${pilihan.judul} — ${item.nama}`}
                            aria-pressed={status === pilihan.kunci}
                            onClick={() => pilihStatus(item.siswa_id, pilihan.kunci)}
                            className={`h-10 w-9 rounded-lg text-sm font-bold transition sm:w-11 ${
                              status === pilihan.kunci
                                ? pilihan.warnaAktif
                                : "bg-gray-100 text-gray-500 hover:bg-gray-200"
                            }`}
                          >
                            {pilihan.label}
                          </button>
                        ))}
                      </span>
                    </div>
                    <input
                      className="mt-1.5 w-full rounded-lg border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-xs text-gray-800 outline-none transition focus:border-yellow-500 focus:bg-white focus:ring-2 focus:ring-yellow-100"
                      placeholder="Keterangan (bila perlu)"
                      value={isian[item.siswa_id]?.keterangan ?? ""}
                      onChange={(event) => isiKeterangan(item.siswa_id, event.target.value)}
                      aria-label={`Keterangan ${item.nama}`}
                    />
                  </li>
                );
              })}
            </ul>
          )}

          {baris.length > 0 ? (
            <div className="sticky bottom-3 z-10 mx-3 mb-3 mt-1 flex flex-wrap items-center gap-2 rounded-2xl border border-gray-200 bg-white/95 px-3 py-2.5 shadow-lg backdrop-blur sm:mx-5 sm:mb-5">
              <span className="text-xs font-semibold leading-5 text-gray-700 sm:text-sm">
                Hadir {ringkasan.hadir} · Sakit {ringkasan.sakit} · Izin{" "}
                {ringkasan.izin} · Alpa {ringkasan.alpa}
                {ringkasan.belum > 0 ? ` · Belum diisi ${ringkasan.belum}` : ""}
              </span>
              <button
                type="button"
                className={`${tombolUtama} ml-auto`}
                disabled={memuat || menyimpan}
                onClick={simpanAbsensi}
              >
                {menyimpan ? "Menyimpan..." : `Simpan Absen ${SESI_LABEL[sesi]}`}
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-4 sm:p-5">
            <p className="text-sm text-gray-600">
              Rekap Absen {SESI_LABEL[sesi]} · {kelasTerpilih?.nama ?? "—"} ·{" "}
              {labelBulan(bulan)} · {rekap.length} siswa. Persentase dihitung dari
              hari yang tercatat di kelompok ini.
            </p>
            <div className="ml-auto flex gap-2">
              {saklar.fitur.export_excel ? (
                <button
                  type="button"
                  className={tombolKedua}
                  disabled={memuatRekap || rekap.length === 0}
                  onClick={eksporRekap}
                >
                  Export Excel
                </button>
              ) : null}
              {saklar.fitur.cetak ? (
                <button
                  type="button"
                  className={tombolKedua}
                  disabled={memuatRekap || rekap.length === 0}
                  onClick={cetakRekap}
                >
                  Cetak
                </button>
              ) : null}
            </div>
          </div>
          {memuatRekap ? (
            <p className="p-5 text-sm text-gray-500">Memuat rekap...</p>
          ) : rekap.length === 0 ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              {error
                ? "Rekap belum dapat dimuat."
                : "Belum ada siswa untuk direkap di kelompok ini."}
            </p>
          ) : (
            <div className="overflow-x-auto p-2 sm:p-3">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2.5">No</th>
                    <th className="sticky left-0 bg-gray-50 px-3 py-2.5">Nama Siswa</th>
                    <th className="px-3 py-2.5">Kelas Umum</th>
                    <th className="px-3 py-2.5">Kelompok Utama</th>
                    <th className="px-3 py-2.5 text-center">Hadir</th>
                    <th className="px-3 py-2.5 text-center">Sakit</th>
                    <th className="px-3 py-2.5 text-center">Izin</th>
                    <th className="px-3 py-2.5 text-center">Alpa</th>
                    <th className="px-3 py-2.5 text-center">Total</th>
                    <th className="px-3 py-2.5 text-center">% Hadir</th>
                  </tr>
                </thead>
                <tbody>
                  {rekap.map((r, indeks) => (
                    <tr key={r.siswa_id} className="border-t border-gray-100">
                      <td className="px-3 py-2.5 text-gray-500">{indeks + 1}</td>
                      <td className="sticky left-0 max-w-[190px] truncate bg-white px-3 py-2.5 font-semibold text-gray-900" title={r.nama}>
                        {r.nama}
                      </td>
                      <td className="px-3 py-2.5 text-gray-600">{r.kelas_umum_nama ?? "—"}</td>
                      <td className="px-3 py-2.5 text-gray-600">{r.kelompok_utama_nama ?? "—"}</td>
                      <td className="px-3 py-2.5 text-center font-semibold text-emerald-700">{r.hadir}</td>
                      <td className="px-3 py-2.5 text-center text-gray-700">{r.sakit}</td>
                      <td className="px-3 py-2.5 text-center text-gray-700">{r.izin}</td>
                      <td className="px-3 py-2.5 text-center text-gray-700">{r.alpa}</td>
                      <td className="px-3 py-2.5 text-center text-gray-700">{r.total}</td>
                      <td className="px-3 py-2.5 text-center font-semibold text-gray-900">
                        {r.persen_hadir === null ? "—" : `${r.persen_hadir}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
