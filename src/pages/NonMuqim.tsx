import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type {
  BarisAbsensiNonMuqim,
  PengaturanPublik,
  RekapNonMuqim,
  Saklar,
  SiswaNonMuqim,
  StatusAbsensi,
  User,
} from "../lib/api";
import { exportRekapNonMuqim } from "../lib/excel";
import {
  Modal,
  PesanError,
  PesanSukses,
  cetakTabel,
  inputClass,
  tombolKecil,
  tombolKedua,
  tombolUtama,
} from "./komponen";

type Props = {
  user: User;
  pengaturan: PengaturanPublik;
  saklar: Saklar;
};

type Tab = "absensi" | "rekap";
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
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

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
  return nama ? `${Number(hari)} ${nama} ${tahun}` : tanggal;
}

export default function NonMuqim({ user, pengaturan, saklar }: Props) {
  const bisaTulis = user.role !== "ustadz";
  const [tab, setTab] = useState<Tab>("absensi");
  const [tanggal, setTanggal] = useState(tanggalHariIni);
  const [bulan, setBulan] = useState(() => tanggalHariIni().slice(0, 7));
  const [baris, setBaris] = useState<BarisAbsensiNonMuqim[]>([]);
  const [isian, setIsian] = useState<Record<number, Isian>>({});
  const [diubahManual, setDiubahManual] = useState<Set<number>>(new Set());
  const [rekap, setRekap] = useState<RekapNonMuqim[]>([]);
  const [cari, setCari] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [memuatRekap, setMemuatRekap] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [aturTerbuka, setAturTerbuka] = useState(false);

  const muatAbsensi = useCallback(async () => {
    setMemuat(true);
    try {
      const data = await api<{
        ok: boolean;
        baris: BarisAbsensiNonMuqim[];
      }>(`/api/non-muqim/absensi?tanggal=${encodeURIComponent(tanggal)}`);
      setBaris(data.baris);
      const awal: Record<number, Isian> = {};
      const tersimpan = new Set<number>();
      for (const item of data.baris) {
        awal[item.siswa_id] = {
          status: item.status,
          keterangan: item.keterangan ?? "",
        };
        // Status yang sudah tersimpan dianggap pilihan manual agar tombol
        // "Hadir semua" tidak menimpanya.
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
  }, [tanggal]);

  const muatRekap = useCallback(async () => {
    setMemuatRekap(true);
    try {
      const data = await api<{ ok: boolean; rekap: RekapNonMuqim[] }>(
        `/api/non-muqim/rekap?bulan=${encodeURIComponent(bulan)}`,
      );
      setRekap(data.rekap);
      setError("");
    } catch (err) {
      setRekap([]);
      setError(err instanceof Error ? err.message : "Rekap gagal dimuat.");
    } finally {
      setMemuatRekap(false);
    }
  }, [bulan]);

  useEffect(() => {
    muatAbsensi();
  }, [muatAbsensi]);

  useEffect(() => {
    if (tab === "rekap") muatRekap();
  }, [tab, muatRekap]);

  const tampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    if (!kata) return baris;
    return baris.filter(
      (item) =>
        item.nama.toLowerCase().includes(kata) ||
        (item.nis ?? "").toLowerCase().includes(kata) ||
        (item.nisn ?? "").toLowerCase().includes(kata) ||
        (item.kelompok_nama ?? "").toLowerCase().includes(kata) ||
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
      const data = await api<{ ok: boolean; message: string }>("/api/non-muqim/absensi", {
        method: "PUT",
        body: JSON.stringify({ tanggal, baris: terisi }),
      });
      setSukses(data.message);
      await muatAbsensi();
      if (tab === "rekap") await muatRekap();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Absensi gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function eksporRekap() {
    setError("");
    try {
      const data = await api<{ ok: boolean; rekap: RekapNonMuqim[] }>(
        `/api/non-muqim/rekap/export-data?bulan=${encodeURIComponent(bulan)}`,
      );
      await exportRekapNonMuqim(data.rekap, bulan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export Excel gagal.");
    }
  }

  async function cetakRekap() {
    setError("");
    try {
      const data = await api<{ ok: boolean; rekap: RekapNonMuqim[] }>(
        `/api/non-muqim/rekap/cetak-data?bulan=${encodeURIComponent(bulan)}`,
      );
      cetakTabel({
        judul: `Rekap Absensi Siswa Non Muqim — ${labelBulan(bulan)}`,
        namaMadrasah: pengaturan.nama_madrasah,
        tahunAjaran: pengaturan.tahun_ajaran,
        semester: pengaturan.semester,
        kolom: ["No", "Nama Siswa", "Kelas Umum", "Kelompok", "Hadir", "Sakit", "Izin", "Alpa", "Total", "% Hadir"],
        baris: data.rekap.map((r, indeks) => [
          String(indeks + 1),
          r.nama,
          r.kelas_umum_nama ?? "—",
          r.kelompok_nama ?? "—",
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

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-gray-100 p-1">
            {(
              [
                ["absensi", "Absensi Harian"],
                ["rekap", "Rekap Bulanan"],
              ] as Array<[Tab, string]>
            ).map(([kunci, teks]) => (
              <button
                key={kunci}
                type="button"
                onClick={() => setTab(kunci)}
                className={`rounded-lg px-3 py-2 text-sm font-semibold transition ${
                  tab === kunci
                    ? "bg-yellow-400 text-gray-900"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {teks}
              </button>
            ))}
          </div>
          {bisaTulis ? (
            <button
              type="button"
              className={`${tombolUtama} ml-auto`}
              onClick={() => setAturTerbuka(true)}
            >
              Atur Siswa Non Muqim
            </button>
          ) : null}
        </div>
        <p className="mt-3 text-sm leading-6 text-gray-500">
          Absensi kehadiran kegiatan sore khusus siswa non muqim. Daftarnya diatur
          dengan centang oleh admin/pengelola; ustadz dapat mengisi absensi.
        </p>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      {tab === "absensi" ? (
        <section className="rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="space-y-3 border-b border-gray-100 p-4 sm:p-5">
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-[170px] flex-1 sm:max-w-[220px]">
                <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="non-muqim-tanggal">
                  Tanggal
                </label>
                <input
                  id="non-muqim-tanggal"
                  type="date"
                  className={inputClass}
                  value={tanggal}
                  onChange={(event) => {
                    setTanggal(event.target.value || tanggalHariIni());
                    setSukses("");
                  }}
                />
              </div>
              <button
                type="button"
                className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                disabled={memuat || baris.length === 0}
                onClick={hadirSemua}
              >
                Hadir semua
              </button>
              <span className="ml-auto text-sm font-semibold text-gray-900">
                {baris.length} siswa non muqim
              </span>
            </div>
            <input
              className={inputClass}
              placeholder="Cari nama, NIS, NISN, kelas umum, atau kelompok..."
              value={cari}
              onChange={(event) => setCari(event.target.value)}
            />
            <p className="text-xs leading-5 text-gray-500">
              {labelTanggal(tanggal)} · H = Hadir, S = Sakit, I = Izin, A = Alpa.
              Tombol Hadir semua tidak menimpa status yang sudah dipilih manual atau
              sudah tersimpan.
            </p>
          </div>

          {memuat ? (
            <p className="p-5 text-sm text-gray-500">Memuat daftar siswa non muqim...</p>
          ) : baris.length === 0 ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              {error
                ? "Daftar siswa non muqim belum dapat dimuat."
                : bisaTulis
                  ? "Belum ada siswa non muqim aktif. Klik tombol Atur Siswa Non Muqim untuk mencentang siswa yang non muqim."
                  : "Belum ada siswa non muqim aktif. Hubungi admin/pengelola untuk mengatur daftarnya."}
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
                        <span className="block truncate text-xs text-gray-500">
                          {[
                            item.kelas_umum_nama ? `Kelas ${item.kelas_umum_nama}` : "Belum berkelas umum",
                            item.kelompok_nama ? `Kelompok ${item.kelompok_nama}` : "Belum berkelompok",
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
                {menyimpan ? "Menyimpan..." : "Simpan absensi"}
              </button>
            </div>
          ) : null}
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-end gap-2 border-b border-gray-100 p-4 sm:p-5">
            <div className="min-w-[170px] sm:max-w-[220px]">
              <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="non-muqim-bulan">
                Bulan
              </label>
              <input
                id="non-muqim-bulan"
                type="month"
                className={inputClass}
                value={bulan}
                onChange={(event) => {
                  if (event.target.value) setBulan(event.target.value);
                  setSukses("");
                }}
              />
            </div>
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
          <p className="px-4 pt-3 text-sm text-gray-500 sm:px-5">
            Rekap {labelBulan(bulan)} · {rekap.length} siswa non muqim aktif.
            Persentase dihitung dari hari yang tercatat.
          </p>
          {memuatRekap ? (
            <p className="p-5 text-sm text-gray-500">Memuat rekap...</p>
          ) : rekap.length === 0 ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              {error
                ? "Rekap belum dapat dimuat."
                : "Belum ada siswa non muqim aktif untuk direkap."}
            </p>
          ) : (
            <div className="overflow-x-auto p-2 sm:p-3">
              <table className="w-full min-w-[640px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2.5">No</th>
                    <th className="sticky left-0 bg-gray-50 px-3 py-2.5">Nama Siswa</th>
                    <th className="px-3 py-2.5">Kelas Umum</th>
                    <th className="px-3 py-2.5">Kelompok</th>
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
                      <td className="px-3 py-2.5 text-gray-600">{r.kelompok_nama ?? "—"}</td>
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

      {aturTerbuka ? (
        <ModalAturNonMuqim
          onTutup={() => setAturTerbuka(false)}
          onSelesai={async (pesan) => {
            setAturTerbuka(false);
            setError("");
            setSukses(pesan);
            await muatAbsensi();
            if (tab === "rekap") await muatRekap();
          }}
        />
      ) : null}
    </div>
  );
}

type SaringDaftar = "semua" | "non_muqim" | "bukan";

function ModalAturNonMuqim({
  onTutup,
  onSelesai,
}: {
  onTutup: () => void;
  onSelesai: (pesan: string) => void | Promise<void>;
}) {
  const [daftar, setDaftar] = useState<SiswaNonMuqim[]>([]);
  const [awal, setAwal] = useState<Set<number>>(new Set());
  const [terpilih, setTerpilih] = useState<Set<number>>(new Set());
  const [cari, setCari] = useState("");
  const [saring, setSaring] = useState<SaringDaftar>("semua");
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const data = await api<{
          ok: boolean;
          siswa: SiswaNonMuqim[];
          non_muqim_ids: number[];
        }>("/api/non-muqim/daftar");
        if (batal) return;
        setDaftar(data.siswa);
        setAwal(new Set(data.non_muqim_ids));
        setTerpilih(new Set(data.non_muqim_ids));
      } catch (err) {
        if (!batal) {
          setError(err instanceof Error ? err.message : "Daftar siswa gagal dimuat.");
        }
      } finally {
        if (!batal) setMemuat(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, []);

  const tampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return daftar.filter((siswa) => {
      if (saring === "non_muqim" && !awal.has(siswa.id)) return false;
      if (saring === "bukan" && awal.has(siswa.id)) return false;
      if (!kata) return true;
      return (
        siswa.nama.toLowerCase().includes(kata) ||
        (siswa.nis ?? "").toLowerCase().includes(kata) ||
        (siswa.nisn ?? "").toLowerCase().includes(kata) ||
        (siswa.kelompok_nama ?? "").toLowerCase().includes(kata) ||
        (siswa.kelas_umum_nama ?? "").toLowerCase().includes(kata)
      );
    });
  }, [daftar, cari, saring, awal]);

  const perubahan = useMemo(() => {
    let masuk = 0;
    let keluar = 0;
    for (const siswa of daftar) {
      if (terpilih.has(siswa.id) && !awal.has(siswa.id)) masuk += 1;
      if (!terpilih.has(siswa.id) && awal.has(siswa.id)) keluar += 1;
    }
    return { masuk, keluar, total: masuk + keluar };
  }, [daftar, terpilih, awal]);

  function alih(id: number, dipilih: boolean) {
    setTerpilih((sebelum) => {
      const berikut = new Set(sebelum);
      if (dipilih) berikut.add(id);
      else berikut.delete(id);
      return berikut;
    });
  }

  async function simpan() {
    setError("");
    setMenyimpan(true);
    try {
      const data = await api<{ ok: boolean; message: string }>("/api/non-muqim/daftar", {
        method: "PUT",
        body: JSON.stringify({ siswa_ids: [...terpilih] }),
      });
      await onSelesai(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Daftar non muqim gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  const chip = (kunci: SaringDaftar, teks: string) => (
    <button
      key={kunci}
      type="button"
      onClick={() => setSaring(kunci)}
      className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
        saring === kunci
          ? "bg-yellow-400 text-gray-900"
          : "bg-gray-100 text-gray-600 hover:text-gray-900"
      }`}
    >
      {teks}
    </button>
  );

  return (
    <Modal judul="Atur Siswa Non Muqim" onTutup={onTutup} lebar="max-w-2xl">
      <div className="space-y-3">
        <p className="text-sm leading-6 text-gray-600">
          Centang siswa yang <strong>non muqim</strong>, lepas centang bila bukan.
          Hanya siswa tercentang yang muncul di absensi dan rekap menu ini.
        </p>
        <PesanError pesan={error} />
        <input
          className={inputClass}
          placeholder="Cari nama, NIS, NISN, kelas umum, atau kelompok..."
          value={cari}
          onChange={(event) => setCari(event.target.value)}
        />
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {chip("semua", "Semua siswa")}
          {chip("non_muqim", "Non muqim saat ini")}
          {chip("bukan", "Bukan non muqim")}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <button
            type="button"
            className={tombolKecil}
            onClick={() =>
              setTerpilih((sebelum) => {
                const berikut = new Set(sebelum);
                for (const siswa of tampil) berikut.add(siswa.id);
                return berikut;
              })
            }
          >
            Pilih semua tampil ({tampil.length})
          </button>
          <button
            type="button"
            className={tombolKecil}
            onClick={() => setTerpilih(new Set())}
          >
            Kosongkan pilihan
          </button>
          <span className="ml-auto font-semibold text-gray-900">
            {terpilih.size} siswa terpilih
          </span>
        </div>

        {memuat ? (
          <p className="rounded-xl border border-gray-200 p-4 text-sm text-gray-500">
            Memuat daftar siswa...
          </p>
        ) : tampil.length === 0 ? (
          <p className="rounded-xl border border-gray-200 p-4 text-sm leading-6 text-gray-500">
            Tidak ada siswa yang cocok dengan pencarian/saringan ini.
          </p>
        ) : (
          <ul className="max-h-[46vh] divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
            {tampil.map((siswa) => {
              const dipilih = terpilih.has(siswa.id);
              const awalNonMuqim = awal.has(siswa.id);
              return (
                <li key={siswa.id}>
                  <label
                    className={`flex min-h-[54px] cursor-pointer items-center gap-3 px-3 py-2 transition ${
                      dipilih ? "bg-yellow-50" : "hover:bg-gray-50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={dipilih}
                      onChange={(event) => alih(siswa.id, event.target.checked)}
                      className="h-6 w-6 shrink-0 accent-yellow-500"
                      aria-label={`Pilih ${siswa.nama} sebagai non muqim`}
                    />
                    <span className="min-w-0 flex-1">
                      <span
                        className="block truncate text-sm font-semibold text-gray-900"
                        title={siswa.nama}
                      >
                        {siswa.nama}
                      </span>
                      <span className="block truncate text-xs text-gray-500">
                        {[
                          siswa.kelas_umum_nama ? `Kelas ${siswa.kelas_umum_nama}` : "Belum berkelas umum",
                          siswa.kelompok_nama ? `Kelompok ${siswa.kelompok_nama}` : "Belum berkelompok",
                          siswa.nis ? `NIS ${siswa.nis}` : "",
                          siswa.nisn ? `NISN ${siswa.nisn}` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {awalNonMuqim ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          Non muqim
                        </span>
                      ) : (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                          Bukan non muqim
                        </span>
                      )}
                      {!siswa.aktif ? (
                        <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                          Nonaktif
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}

        <div className="sticky bottom-0 -mx-5 border-t border-gray-100 bg-white px-5 pb-1 pt-3">
          <p className="mb-2 text-xs leading-5 text-gray-500">
            {perubahan.total === 0
              ? "Belum ada perubahan dari daftar non muqim saat ini."
              : `Perubahan: ${perubahan.masuk} menjadi non muqim, ${perubahan.keluar} bukan non muqim lagi.`}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className={`${tombolUtama} flex-1 sm:flex-none`}
              disabled={memuat || menyimpan || perubahan.total === 0}
              onClick={simpan}
            >
              {menyimpan
                ? "Menyimpan..."
                : `Simpan daftar (${terpilih.size} siswa)`}
            </button>
            <button type="button" className={tombolKedua} onClick={onTutup}>
              Batal
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
