import { useCallback, useEffect, useMemo, useState } from "react";
import { api, SESI_ABSENSI, SESI_LABEL } from "../lib/api";
import type {
  BarisAbsensi,
  CabangSiswa,
  Kelas,
  KelasUmum,
  PengaturanPublik,
  RekapAbsensi,
  RekapKelasUmumAbsensi,
  RekapSiswaAbsensi,
  RingkasanAbsensiSesi,
  Saklar,
  SesiAbsensi,
  Siswa,
  StatusAbsensi,
  User,
} from "../lib/api";
import {
  exportRekapAbsensi,
  exportRekapKelasUmumAbsensi,
  exportRekapSiswaAbsensi,
} from "../lib/excel";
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
type TampilanRekap = "kelompok" | "siswa" | "kelas_umum";

const LABEL_STATUS: Record<StatusAbsensi, string> = {
  H: "Hadir",
  S: "Sakit",
  I: "Izin",
  A: "Alpa",
};

const WARNA_STATUS: Record<StatusAbsensi, string> = {
  H: "bg-emerald-100 text-emerald-800",
  S: "bg-sky-100 text-sky-800",
  I: "bg-amber-100 text-amber-800",
  A: "bg-red-100 text-red-700",
};

function cabangTeks(cabang: CabangSiswa[]): string {
  return cabang.map((c) => `${c.nama_hari}: ${c.kelas_nama}`).join(" · ");
}

function ringkasanTeks(r: RingkasanAbsensiSesi | undefined): string {
  if (!r) return "H 0 · S 0 · I 0 · A 0 · Total 0";
  return `H ${r.hadir} · S ${r.sakit} · I ${r.izin} · A ${r.alpa} · Total ${r.total} · ${
    r.persen_hadir === null ? "—" : `${r.persen_hadir}% hadir`
  }`;
}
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
  const [tampilanRekap, setTampilanRekap] = useState<TampilanRekap>("kelompok");
  const [daftarKelasUmum, setDaftarKelasUmum] = useState<KelasUmum[]>([]);
  const [kelasUmumDimuat, setKelasUmumDimuat] = useState(false);
  const [kelasUmumId, setKelasUmumId] = useState<number | null>(null);
  const [cariSiswa, setCariSiswa] = useState("");
  const [hasilCariSiswa, setHasilCariSiswa] = useState<Siswa[]>([]);
  const [mencariSiswa, setMencariSiswa] = useState(false);
  const [siswaTerpilih, setSiswaTerpilih] = useState<Siswa | null>(null);
  const [rekapSiswa, setRekapSiswa] = useState<RekapSiswaAbsensi | null>(null);
  const [rekapKelasUmum, setRekapKelasUmum] =
    useState<RekapKelasUmumAbsensi | null>(null);
  const [cari, setCari] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [memuatRekap, setMemuatRekap] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");

  const kelasTerpilih = daftarKelas.find((kelas) => kelas.id === kelasId) ?? null;
  const kelasUmumTerpilih =
    daftarKelasUmum.find((kelas) => kelas.id === kelasUmumId) ?? null;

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
    if (sesiAktif.length === 0) return;
    if (tampilanRekap === "kelompok" && kelasId === null) return;
    if (tampilanRekap === "siswa" && siswaTerpilih === null) return;
    if (tampilanRekap === "kelas_umum" && kelasUmumId === null) return;
    setMemuatRekap(true);
    try {
      if (tampilanRekap === "siswa" && siswaTerpilih) {
        const data = await api<RekapSiswaAbsensi>(
          `/api/absensi/rekap-siswa?siswa_id=${siswaTerpilih.id}&bulan=${encodeURIComponent(bulan)}`,
        );
        setRekapSiswa(data);
      } else if (tampilanRekap === "kelas_umum" && kelasUmumId !== null) {
        const data = await api<RekapKelasUmumAbsensi>(
          `/api/absensi/rekap-kelas-umum?kelas_umum_id=${kelasUmumId}&bulan=${encodeURIComponent(bulan)}`,
        );
        setRekapKelasUmum(data);
      } else if (kelasId !== null) {
        const data = await api<{ ok: boolean; rekap: RekapAbsensi[] }>(
          `/api/absensi/rekap?sesi=${sesi}&bulan=${encodeURIComponent(bulan)}&kelas_id=${kelasId}`,
        );
        setRekap(data.rekap);
      }
      setError("");
    } catch (err) {
      if (tampilanRekap === "siswa") setRekapSiswa(null);
      else if (tampilanRekap === "kelas_umum") setRekapKelasUmum(null);
      else setRekap([]);
      setError(err instanceof Error ? err.message : "Rekap gagal dimuat.");
    } finally {
      setMemuatRekap(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sesi, bulan, kelasId, tampilanRekap, siswaTerpilih, kelasUmumId]);

  // Daftar kelas umum dimuat saat tampilan Per Kelas Umum pertama dibuka.
  useEffect(() => {
    if (mode !== "rekap" || tampilanRekap !== "kelas_umum" || kelasUmumDimuat) {
      return;
    }
    let batal = false;
    api<{ ok: boolean; kelas_umum: KelasUmum[] }>("/api/kelas-umum")
      .then((data) => {
        if (batal) return;
        setDaftarKelasUmum(data.kelas_umum);
        setKelasUmumId(
          (sebelum) =>
            sebelum ??
            data.kelas_umum.find((kelas) => kelas.aktif)?.id ??
            data.kelas_umum[0]?.id ??
            null,
        );
        setKelasUmumDimuat(true);
      })
      .catch((err: unknown) => {
        if (batal) return;
        setKelasUmumDimuat(true);
        setError(
          err instanceof Error ? err.message : "Daftar kelas umum gagal dimuat.",
        );
      });
    return () => {
      batal = true;
    };
  }, [mode, tampilanRekap, kelasUmumDimuat]);

  // Pencarian siswa untuk rekap per siswa (nama/NIS/NISN).
  useEffect(() => {
    if (tampilanRekap !== "siswa" || siswaTerpilih) return;
    const kata = cariSiswa.trim();
    if (kata.length < 2) {
      setHasilCariSiswa([]);
      setMencariSiswa(false);
      return;
    }
    let batal = false;
    setMencariSiswa(true);
    const jeda = setTimeout(() => {
      api<{ ok: boolean; siswa: Siswa[] }>(
        `/api/siswa?cari=${encodeURIComponent(kata)}&per_halaman=20`,
      )
        .then((data) => {
          if (!batal) setHasilCariSiswa(data.siswa);
        })
        .catch((err: unknown) => {
          if (!batal) {
            setHasilCariSiswa([]);
            setError(
              err instanceof Error ? err.message : "Pencarian siswa gagal.",
            );
          }
        })
        .finally(() => {
          if (!batal) setMencariSiswa(false);
        });
    }, 300);
    return () => {
      batal = true;
      clearTimeout(jeda);
    };
  }, [tampilanRekap, cariSiswa, siswaTerpilih]);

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
    setError("");
    try {
      if (tampilanRekap === "siswa") {
        if (!siswaTerpilih) return;
        const data = await api<RekapSiswaAbsensi>(
          `/api/absensi/rekap-siswa/export-data?siswa_id=${siswaTerpilih.id}&bulan=${encodeURIComponent(bulan)}`,
        );
        await exportRekapSiswaAbsensi(data, labelBulan(bulan));
      } else if (tampilanRekap === "kelas_umum") {
        if (kelasUmumId === null) return;
        const data = await api<RekapKelasUmumAbsensi>(
          `/api/absensi/rekap-kelas-umum/export-data?kelas_umum_id=${kelasUmumId}&bulan=${encodeURIComponent(bulan)}`,
        );
        await exportRekapKelasUmumAbsensi(data, labelBulan(bulan));
      } else {
        if (kelasId === null) return;
        const data = await api<{ ok: boolean; rekap: RekapAbsensi[] }>(
          `/api/absensi/rekap/export-data?sesi=${sesi}&bulan=${encodeURIComponent(bulan)}&kelas_id=${kelasId}`,
        );
        await exportRekapAbsensi(
          data.rekap,
          bulan,
          SESI_LABEL[sesi],
          kelasTerpilih?.nama ?? "Kelompok",
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export Excel gagal.");
    }
  }

  async function cetakRekap() {
    setError("");
    try {
      if (tampilanRekap === "siswa") {
        if (!siswaTerpilih) return;
        const data = await api<RekapSiswaAbsensi>(
          `/api/absensi/rekap-siswa/cetak-data?siswa_id=${siswaTerpilih.id}&bulan=${encodeURIComponent(bulan)}`,
        );
        const s = data.siswa;
        cetakTabel({
          judul: `Rekap Absen Per Siswa — ${s.nama} — ${labelBulan(bulan)}`,
          namaMadrasah: pengaturan.nama_madrasah,
          tahunAjaran: pengaturan.tahun_ajaran,
          semester: pengaturan.semester,
          info: [
            `Nama: ${s.nama}${s.aktif ? "" : " (Nonaktif)"} · NIS: ${s.nis ?? "—"} · NISN: ${s.nisn ?? "—"}`,
            `Kelas Umum: ${s.kelas_umum_nama ?? "—"} · Kelompok/Mapel: ${s.kelompok_utama_nama ?? "Belum berkelompok"}${
              s.cabang.length > 0 ? ` · Cabang: ${cabangTeks(s.cabang)}` : ""
            }`,
            ...data.sesi_aktif.map(
              (kunci) =>
                `Absen ${SESI_LABEL[kunci]}: ${ringkasanTeks(data.ringkasan[kunci])}`,
            ),
            `Gabungan: ${ringkasanTeks(data.ringkasan.gabungan)}`,
          ],
          kolom: ["Tanggal", "Hari", "Sesi", "Status", "Keterangan", "Kelompok Terabsen"],
          baris: data.rincian.map((r) => [
            r.tanggal,
            r.nama_hari,
            r.sesi_label,
            LABEL_STATUS[r.status] ?? r.status,
            r.keterangan ?? "—",
            `${r.kelompok_nama ?? "—"}${r.cabang ? " (cabang)" : ""}`,
          ]),
        });
      } else if (tampilanRekap === "kelas_umum") {
        if (kelasUmumId === null) return;
        const data = await api<RekapKelasUmumAbsensi>(
          `/api/absensi/rekap-kelas-umum/cetak-data?kelas_umum_id=${kelasUmumId}&bulan=${encodeURIComponent(bulan)}`,
        );
        cetakTabel({
          judul: `Rekap Absen Kelas Umum ${data.kelas_umum.nama} — ${labelBulan(bulan)}`,
          namaMadrasah: pengaturan.nama_madrasah,
          tahunAjaran: pengaturan.tahun_ajaran,
          semester: pengaturan.semester,
          landscape: true,
          info: [
            "Kolom Kelompok/Mapel adalah kelompok pembelajaran utama siswa. Siswa nonaktif hanya tampil bila masih punya catatan absensi bulan ini.",
          ],
          kolom: [
            "No",
            "Nama Siswa",
            "Kelompok/Mapel",
            ...data.sesi_aktif.flatMap((kunci) => [
              `${SESI_LABEL[kunci]} H`,
              `${SESI_LABEL[kunci]} S`,
              `${SESI_LABEL[kunci]} I`,
              `${SESI_LABEL[kunci]} A`,
              `${SESI_LABEL[kunci]} Total`,
              `${SESI_LABEL[kunci]} %`,
            ]),
            "Gabungan Total",
            "Gabungan %",
          ],
          baris: data.rekap.map((r, indeks) => [
            String(indeks + 1),
            `${r.nama}${r.aktif ? "" : " (Nonaktif)"}`,
            r.kelompok_utama_nama ?? "Belum berkelompok",
            ...data.sesi_aktif.flatMap((kunci) => {
              const ringkas = r.sesi[kunci];
              return [
                String(ringkas?.hadir ?? 0),
                String(ringkas?.sakit ?? 0),
                String(ringkas?.izin ?? 0),
                String(ringkas?.alpa ?? 0),
                String(ringkas?.total ?? 0),
                ringkas?.persen_hadir === null || ringkas?.persen_hadir === undefined
                  ? "—"
                  : `${ringkas.persen_hadir}%`,
              ];
            }),
            String(r.gabungan.total),
            r.gabungan.persen_hadir === null ? "—" : `${r.gabungan.persen_hadir}%`,
          ]),
        });
      } else {
        if (kelasId === null) return;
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
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cetak rekap gagal.");
    }
  }

  const tombolExportCetak = (nonaktif: boolean) => (
    <div className="ml-auto flex gap-2">
      {saklar.fitur.export_excel ? (
        <button
          type="button"
          className={tombolKedua}
          disabled={memuatRekap || nonaktif}
          onClick={eksporRekap}
        >
          Export Excel
        </button>
      ) : null}
      {saklar.fitur.cetak ? (
        <button
          type="button"
          className={tombolKedua}
          disabled={memuatRekap || nonaktif}
          onClick={cetakRekap}
        >
          Cetak
        </button>
      ) : null}
    </div>
  );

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
          {mode === "absensi" || tampilanRekap === "kelompok" ? (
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
          ) : null}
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
          {mode === "rekap" && tampilanRekap === "siswa"
            ? "Rekap per siswa: ringkasan Hadir/Sakit/Izin/Alpa per sesi Pagi, Sore, dan Malam, lengkap dengan rincian per tanggal dan kelompok tempat siswa terabsen."
            : mode === "rekap" && tampilanRekap === "kelas_umum"
              ? "Rekap per kelas umum: semua siswa kelas umum itu beserta kelompok/mapel yang diikutinya dan total Hadir/Sakit/Izin/Alpa per sesi. Siswa nonaktif hanya tampil bila masih punya catatan bulan ini."
              : `Absen ${SESI_LABEL[sesi]} per kelompok. Daftar siswa mengikuti kelompok efektif pada hari tanggal yang dipilih: siswa cabang masuk ikut di kelompok cabangnya, siswa yang hari itu cabang keluar tidak muncul di kelompok utama. Kelas umum hanya keterangan.`}
        </p>
        {mode === "rekap" ? (
          <div
            className="mt-3 flex rounded-xl bg-gray-100 p-1"
            role="tablist"
            aria-label="Tampilan rekap"
          >
            {(
              [
                ["kelompok", "Per Kelompok"],
                ["siswa", "Per Siswa"],
                ["kelas_umum", "Per Kelas Umum"],
              ] as Array<[TampilanRekap, string]>
            ).map(([kunci, teks]) => (
              <button
                key={kunci}
                type="button"
                role="tab"
                aria-selected={tampilanRekap === kunci}
                onClick={() => {
                  setTampilanRekap(kunci);
                  setSukses("");
                  setError("");
                }}
                className={`flex-1 rounded-lg px-2 py-2 text-sm font-semibold transition ${
                  tampilanRekap === kunci
                    ? "bg-yellow-400 text-gray-900"
                    : "text-gray-600 hover:text-gray-900"
                }`}
              >
                {teks}
              </button>
            ))}
          </div>
        ) : null}
        <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_220px]">
          {mode === "rekap" && tampilanRekap === "siswa" ? (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="rekap-cari-siswa">
                Siswa
              </label>
              {siswaTerpilih ? (
                <div className="flex items-center gap-2 rounded-xl border border-yellow-300 bg-yellow-50 px-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-gray-900">
                      {siswaTerpilih.nama}
                      {siswaTerpilih.aktif ? "" : " (Nonaktif)"}
                    </span>
                    <span className="block truncate text-xs text-gray-500">
                      {[
                        siswaTerpilih.kelas_umum_nama
                          ? `Kelas ${siswaTerpilih.kelas_umum_nama}`
                          : "Belum berkelas umum",
                        siswaTerpilih.kelompok_nama ?? "Belum berkelompok",
                        siswaTerpilih.nis ? `NIS ${siswaTerpilih.nis}` : "",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <button
                    type="button"
                    className="shrink-0 rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 hover:bg-gray-50"
                    onClick={() => {
                      setSiswaTerpilih(null);
                      setRekapSiswa(null);
                      setCariSiswa("");
                      setHasilCariSiswa([]);
                    }}
                  >
                    Ganti siswa
                  </button>
                </div>
              ) : (
                <>
                  <input
                    id="rekap-cari-siswa"
                    className={inputClass}
                    placeholder="Cari nama, NIS, atau NISN siswa..."
                    value={cariSiswa}
                    onChange={(event) => setCariSiswa(event.target.value)}
                  />
                  {cariSiswa.trim().length >= 2 ? (
                    <div className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-gray-200">
                      {mencariSiswa ? (
                        <p className="px-3 py-2.5 text-sm text-gray-500">
                          Mencari siswa...
                        </p>
                      ) : hasilCariSiswa.length === 0 ? (
                        <p className="px-3 py-2.5 text-sm text-gray-500">
                          Tidak ada siswa yang cocok.
                        </p>
                      ) : (
                        hasilCariSiswa.map((s) => (
                          <button
                            key={s.id}
                            type="button"
                            className="block w-full px-3 py-2.5 text-left transition hover:bg-yellow-50"
                            onClick={() => {
                              setSiswaTerpilih(s);
                              setHasilCariSiswa([]);
                              setSukses("");
                            }}
                          >
                            <span className="block truncate text-sm font-semibold text-gray-900">
                              {s.nama}
                              {s.aktif ? "" : " (Nonaktif)"}
                            </span>
                            <span className="block truncate text-xs text-gray-500">
                              {[
                                s.kelas_umum_nama
                                  ? `Kelas ${s.kelas_umum_nama}`
                                  : "Belum berkelas umum",
                                s.kelompok_nama ?? "Belum berkelompok",
                                s.nis ? `NIS ${s.nis}` : "",
                                s.nisn ? `NISN ${s.nisn}` : "",
                              ]
                                .filter(Boolean)
                                .join(" · ")}
                            </span>
                          </button>
                        ))
                      )}
                    </div>
                  ) : (
                    <p className="mt-1.5 text-xs text-gray-500">
                      Ketik minimal 2 huruf nama, NIS, atau NISN, lalu pilih
                      siswanya.
                    </p>
                  )}
                </>
              )}
            </div>
          ) : mode === "rekap" && tampilanRekap === "kelas_umum" ? (
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700" htmlFor="rekap-kelas-umum">
                Kelas Umum
              </label>
              <select
                id="rekap-kelas-umum"
                className={inputClass}
                value={kelasUmumId ?? ""}
                onChange={(event) => {
                  setKelasUmumId(Number(event.target.value) || null);
                  setSukses("");
                }}
              >
                {daftarKelasUmum.length === 0 ? (
                  <option value="">
                    {kelasUmumDimuat
                      ? "Belum ada kelas umum"
                      : "Memuat kelas umum..."}
                  </option>
                ) : null}
                {daftarKelasUmum.map((kelas) => (
                  <option key={kelas.id} value={kelas.id}>
                    {kelas.nama}
                    {kelas.aktif ? "" : " (nonaktif)"} · {kelas.jumlah_siswa} siswa
                  </option>
                ))}
              </select>
            </div>
          ) : (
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
          )}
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
      ) : tampilanRekap === "siswa" ? (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-4 sm:p-5">
            <p className="text-sm text-gray-600">
              {siswaTerpilih
                ? `Rekap absen ${siswaTerpilih.nama} · ${labelBulan(bulan)} · ${rekapSiswa?.total ?? 0} catatan. Persentase dihitung dari hari yang tercatat per sesi.`
                : "Pilih siswa dulu lewat pencarian di atas untuk melihat rekapnya."}
            </p>
            {tombolExportCetak(!siswaTerpilih || !rekapSiswa)}
          </div>
          {!siswaTerpilih ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              Cari nama, NIS, atau NISN siswa, lalu pilih dari hasil pencarian.
            </p>
          ) : memuatRekap ? (
            <p className="p-5 text-sm text-gray-500">Memuat rekap siswa...</p>
          ) : !rekapSiswa ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              Rekap siswa belum dapat dimuat.
            </p>
          ) : (
            <div className="space-y-4 p-4 sm:p-5">
              <div className="rounded-xl bg-gray-50 px-4 py-3 text-sm leading-6 text-gray-700">
                <p className="font-semibold text-gray-900">
                  {rekapSiswa.siswa.nama}
                  {rekapSiswa.siswa.aktif ? "" : " (Nonaktif)"}
                </p>
                <p>
                  Kelas Umum: {rekapSiswa.siswa.kelas_umum_nama ?? "—"} ·
                  Kelompok/Mapel:{" "}
                  {rekapSiswa.siswa.kelompok_utama_nama ?? "Belum berkelompok"}
                  {rekapSiswa.siswa.cabang.length > 0
                    ? ` · Cabang: ${cabangTeks(rekapSiswa.siswa.cabang)}`
                    : ""}
                </p>
                <p className="text-xs text-gray-500">
                  NIS {rekapSiswa.siswa.nis ?? "—"} · NISN{" "}
                  {rekapSiswa.siswa.nisn ?? "—"}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
                {[
                  ...rekapSiswa.sesi_aktif.map((kunci) => ({
                    label: `Absen ${SESI_LABEL[kunci]}`,
                    ringkas: rekapSiswa.ringkasan[kunci],
                  })),
                  { label: "Gabungan", ringkas: rekapSiswa.ringkasan.gabungan },
                ].map(({ label, ringkas }) => (
                  <div
                    key={label}
                    className="rounded-xl border border-gray-200 px-3 py-3 text-center"
                  >
                    <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                      {label}
                    </p>
                    <p className="mt-1 text-xl font-bold text-gray-900">
                      {ringkas?.persen_hadir === null ||
                      ringkas?.persen_hadir === undefined
                        ? "—"
                        : `${ringkas.persen_hadir}%`}
                    </p>
                    <p className="mt-1 text-xs leading-5 text-gray-600">
                      Hadir {ringkas?.hadir ?? 0} · Sakit {ringkas?.sakit ?? 0} ·
                      Izin {ringkas?.izin ?? 0} · Alpa {ringkas?.alpa ?? 0}
                      <br />
                      Total tercatat {ringkas?.total ?? 0}
                    </p>
                  </div>
                ))}
              </div>
              {rekapSiswa.rincian.length === 0 ? (
                <p className="text-sm leading-6 text-gray-500">
                  Belum ada catatan absensi siswa ini pada {labelBulan(bulan)}.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[640px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-3 py-2.5">Tanggal</th>
                        <th className="px-3 py-2.5">Sesi</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5">Kelompok Terabsen</th>
                        <th className="px-3 py-2.5">Keterangan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rekapSiswa.rincian.map((r) => (
                        <tr
                          key={`${r.tanggal}-${r.sesi}`}
                          className="border-t border-gray-100"
                        >
                          <td className="whitespace-nowrap px-3 py-2.5 text-gray-700">
                            {r.nama_hari}, {r.tanggal}
                          </td>
                          <td className="px-3 py-2.5 text-gray-700">
                            {r.sesi_label}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${WARNA_STATUS[r.status]}`}
                            >
                              {LABEL_STATUS[r.status]}
                            </span>
                          </td>
                          <td className="px-3 py-2.5 text-gray-700">
                            {r.kelompok_nama ?? "—"}
                            {r.cabang ? (
                              <span className="ml-1.5 rounded-full bg-sky-100 px-1.5 py-px text-[11px] font-semibold text-sky-800">
                                Cabang
                              </span>
                            ) : null}
                          </td>
                          <td className="px-3 py-2.5 text-gray-600">
                            {r.keterangan ?? "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}
        </section>
      ) : tampilanRekap === "kelas_umum" ? (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-4 sm:p-5">
            <p className="text-sm text-gray-600">
              Rekap kelas umum {kelasUmumTerpilih?.nama ?? "—"} ·{" "}
              {labelBulan(bulan)} · {rekapKelasUmum?.total ?? 0} siswa.
              Persentase dihitung dari hari yang tercatat per sesi. Geser tabel
              ke samping untuk melihat semua sesi.
            </p>
            {tombolExportCetak(!rekapKelasUmum || rekapKelasUmum.total === 0)}
          </div>
          {memuatRekap || !kelasUmumDimuat ? (
            <p className="p-5 text-sm text-gray-500">Memuat rekap kelas umum...</p>
          ) : daftarKelasUmum.length === 0 ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              {error
                ? "Daftar kelas umum belum dapat dimuat."
                : "Belum ada kelas umum. Buat dulu di menu Kelas atau import data siswa."}
            </p>
          ) : !rekapKelasUmum || rekapKelasUmum.total === 0 ? (
            <p className="p-5 text-sm leading-6 text-gray-500">
              {error
                ? "Rekap kelas umum belum dapat dimuat."
                : "Belum ada siswa di kelas umum ini."}
            </p>
          ) : (
            <div className="overflow-x-auto p-2 sm:p-3">
              <table
                className="w-full text-left text-sm"
                style={{
                  minWidth: `${520 + rekapKelasUmum.sesi_aktif.length * 330}px`,
                }}
              >
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2.5" rowSpan={2}>
                      No
                    </th>
                    <th
                      className="sticky left-0 z-10 bg-gray-50 px-3 py-2.5"
                      rowSpan={2}
                    >
                      Nama Siswa
                    </th>
                    <th className="px-3 py-2.5" rowSpan={2}>
                      Kelompok/Mapel
                    </th>
                    {rekapKelasUmum.sesi_aktif.map((kunci) => (
                      <th
                        key={kunci}
                        className="border-l border-gray-200 px-3 py-2.5 text-center"
                        colSpan={6}
                      >
                        Absen {SESI_LABEL[kunci]}
                      </th>
                    ))}
                    <th
                      className="border-l border-gray-200 px-3 py-2.5 text-center"
                      colSpan={2}
                    >
                      Gabungan
                    </th>
                  </tr>
                  <tr>
                    {rekapKelasUmum.sesi_aktif.flatMap((kunci) =>
                      ["H", "S", "I", "A", "Total", "% Hadir"].map((teks, i) => (
                        <th
                          key={`${kunci}-${teks}`}
                          className={`px-2 py-2 text-center ${i === 0 ? "border-l border-gray-200" : ""}`}
                        >
                          {teks}
                        </th>
                      )),
                    )}
                    <th className="border-l border-gray-200 px-2 py-2 text-center">
                      Total
                    </th>
                    <th className="px-2 py-2 text-center">% Hadir</th>
                  </tr>
                </thead>
                <tbody>
                  {rekapKelasUmum.rekap.map((r, indeks) => (
                    <tr key={r.siswa_id} className="border-t border-gray-100">
                      <td className="px-3 py-2.5 text-gray-500">{indeks + 1}</td>
                      <td
                        className="sticky left-0 z-10 max-w-[190px] truncate bg-white px-3 py-2.5 font-semibold text-gray-900"
                        title={r.nama}
                      >
                        {r.nama}
                        {r.aktif ? null : (
                          <span className="ml-1.5 rounded-full bg-gray-200 px-1.5 py-px text-[11px] font-semibold text-gray-600">
                            Nonaktif
                          </span>
                        )}
                      </td>
                      <td className="min-w-[150px] px-3 py-2.5 text-gray-600">
                        {r.kelompok_utama_nama ?? (
                          <span className="text-gray-400">Belum berkelompok</span>
                        )}
                        {r.cabang.length > 0 ? (
                          <span className="block text-xs text-sky-700">
                            Cabang: {cabangTeks(r.cabang)}
                          </span>
                        ) : null}
                      </td>
                      {rekapKelasUmum.sesi_aktif.flatMap((kunci) => {
                        const ringkas = r.sesi[kunci];
                        const sel = [
                          ringkas?.hadir ?? 0,
                          ringkas?.sakit ?? 0,
                          ringkas?.izin ?? 0,
                          ringkas?.alpa ?? 0,
                          ringkas?.total ?? 0,
                        ];
                        return [
                          ...sel.map((nilai, i) => (
                            <td
                              key={`${kunci}-${i}`}
                              className={`px-2 py-2.5 text-center text-gray-700 ${i === 0 ? "border-l border-gray-100 font-semibold text-emerald-700" : ""}`}
                            >
                              {nilai}
                            </td>
                          )),
                          <td
                            key={`${kunci}-persen`}
                            className="px-2 py-2.5 text-center font-semibold text-gray-900"
                          >
                            {ringkas?.persen_hadir === null ||
                            ringkas?.persen_hadir === undefined
                              ? "—"
                              : `${ringkas.persen_hadir}%`}
                          </td>,
                        ];
                      })}
                      <td className="border-l border-gray-100 px-2 py-2.5 text-center text-gray-700">
                        {r.gabungan.total}
                      </td>
                      <td className="px-2 py-2.5 text-center font-semibold text-gray-900">
                        {r.gabungan.persen_hadir === null
                          ? "—"
                          : `${r.gabungan.persen_hadir}%`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
          <div className="flex flex-wrap items-center gap-2 border-b border-gray-100 p-4 sm:p-5">
            <p className="text-sm text-gray-600">
              Rekap Absen {SESI_LABEL[sesi]} · {kelasTerpilih?.nama ?? "—"} ·{" "}
              {labelBulan(bulan)} · {rekap.length} siswa. Persentase dihitung dari
              hari yang tercatat di kelompok ini.
            </p>
            {tombolExportCetak(rekap.length === 0)}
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
