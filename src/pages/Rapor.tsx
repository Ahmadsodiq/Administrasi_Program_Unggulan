import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type {
  BarisCatatanRapor,
  BarisNilaiRapor,
  DataCetakRapor,
  LegerRapor,
  PengaturanPublik,
  PengaturanRapor,
  PilihanRapor,
  Saklar,
  SemesterRapor,
  Siswa,
  User,
} from "../lib/api";
import { exportLegerRapor } from "../lib/excel";
import {
  LOGO_KOP_URL,
  PesanError,
  PesanSukses,
  SKRIP_CETAK,
  cetakTabel,
  inputClass,
  labelClass,
  tombolKedua,
  tombolUtama,
} from "./komponen";

type Props = {
  user: User;
  pengaturan: PengaturanPublik;
  saklar: Saklar;
};

type Tab = "nilai" | "catatan" | "leger" | "cetak" | "pengaturan";
type SumberDaftar = "kelompok" | "kelas_umum";

const TAB_LABEL: Record<Tab, string> = {
  nilai: "Input Nilai",
  catatan: "Catatan Pembina",
  leger: "Leger",
  cetak: "Cetak Rapor",
  pengaturan: "Pengaturan",
};

function formatAngka(nilai: number | null): string {
  if (nilai === null) return "—";
  return Number.isInteger(nilai) ? String(nilai) : nilai.toFixed(1).replace(".", ",");
}

function nilaiAkhirTampil(
  harian: string,
  ujian: string,
  pengaturan: PengaturanRapor | null,
): number | null {
  if (!pengaturan || harian.trim() === "" || ujian.trim() === "") return null;
  const h = Number(harian.replace(",", "."));
  const u = Number(ujian.replace(",", "."));
  if (!Number.isFinite(h) || !Number.isFinite(u)) return null;
  return (
    Math.round(
      ((h * pengaturan.bobot_harian + u * pengaturan.bobot_ujian) / 100) * 10,
    ) / 10
  );
}

function predikatTampil(akhir: number | null): string {
  if (akhir === null) return "—";
  if (akhir >= 90) return "A";
  if (akhir >= 80) return "B";
  if (akhir >= 70) return "C";
  return "D";
}

function escapeHtml(teks: string): string {
  return teks
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function tanggalIndonesiaHariIni(): string {
  const sekarang = new Date();
  return `${sekarang.getDate()} ${NAMA_BULAN[sekarang.getMonth()]} ${sekarang.getFullYear()}`;
}

// Cetakan rapor resmi ala dokumen Word: Times New Roman, kop dengan garis
// ganda, hitam putih, tabel bergaris, satu siswa satu halaman.
function cetakDokumenRapor(data: DataCetakRapor) {
  const jendela = window.open("", "_blank");
  if (!jendela) {
    throw new Error("Jendela cetak diblokir browser. Izinkan pop-up lalu coba lagi.");
  }
  const semesterLabel = data.periode.semester === "ganjil" ? "Ganjil" : "Genap";
  const pakaiBobot = data.pengaturan.pakai_bobot !== false;
  const tempatTanggal = [data.pengaturan.tempat, tanggalIndonesiaHariIni()]
    .filter(Boolean)
    .join(", ");
  const halaman = data.daftar
    .map((item, indeks) => {
      const { siswa } = item;
      const barisNilai =
        item.nilai.length > 0
          ? item.nilai
              .map(
                (nilai, urut) => `<tr>
                  <td class="tengah">${urut + 1}</td>
                  <td>${escapeHtml(nilai.mapel_nama)}</td>
                  ${
                    pakaiBobot
                      ? `<td class="tengah">${formatAngka(nilai.nilai_harian)}</td>
                  <td class="tengah">${formatAngka(nilai.nilai_ujian)}</td>`
                      : ""
                  }
                  <td class="tengah"><strong>${formatAngka(nilai.nilai_akhir)}</strong></td>
                  <td class="tengah">${nilai.predikat ?? "—"}</td>
                  <td>${escapeHtml(nilai.deskripsi_tampil)}</td>
                </tr>`,
              )
              .join("")
          : `<tr><td colspan="${pakaiBobot ? 7 : 5}" class="tengah">Belum ada nilai pada periode ini.</td></tr>`;
      const kehadiran = item.kehadiran
        ? `<table class="kecil">
             <tr><th>Sakit</th><th>Izin</th><th>Alpa</th></tr>
             <tr>
               <td class="tengah">${item.kehadiran.sakit} hari</td>
               <td class="tengah">${item.kehadiran.izin} hari</td>
               <td class="tengah">${item.kehadiran.alpa} hari</td>
             </tr>
           </table>`
        : `<p class="catatan-kecil">Rentang tanggal kehadiran semester belum diatur di menu Rapor &gt; Pengaturan.</p>`;
      return `<section class="rapor${indeks < data.daftar.length - 1 ? " putus" : ""}">
        <div class="kop">
          <img class="logo" src="${LOGO_KOP_URL}" alt="Logo madrasah">
          <h1>${escapeHtml(data.nama_madrasah)}</h1>
          <h2>LAPORAN HASIL BELAJAR PROGRAM UNGGULAN</h2>
          <p>Tahun Ajaran ${escapeHtml(data.periode.tahun_ajaran)} &middot; Semester ${semesterLabel}</p>
        </div>
        <table class="identitas">
          <tr><td class="label">Nama Siswa</td><td>: ${escapeHtml(siswa.nama)}</td>
              <td class="label">Kelas Umum</td><td>: ${escapeHtml(siswa.kelas_umum_nama ?? "-")}</td></tr>
          <tr><td class="label">NIS / NISN</td><td>: ${escapeHtml(siswa.nis ?? "-")} / ${escapeHtml(siswa.nisn ?? "-")}</td>
              <td class="label">Kelompok</td><td>: ${escapeHtml(siswa.kelompok_nama ?? "-")}</td></tr>
        </table>
        <table class="nilai">
          <thead><tr>
            <th style="width:6%">No</th><th style="width:${pakaiBobot ? 22 : 30}%">Mata Pelajaran / Program</th>
            ${
              pakaiBobot
                ? `<th style="width:10%">Harian</th><th style="width:10%">Ujian</th>`
                : ""
            }
            <th style="width:11%">Nilai Akhir</th><th style="width:9%">Predikat</th>
            <th>Deskripsi</th>
          </tr></thead>
          <tbody>${barisNilai}</tbody>
          <tfoot><tr>
            <td colspan="${pakaiBobot ? 4 : 2}" class="kanan"><strong>Rata-rata</strong></td>
            <td class="tengah"><strong>${formatAngka(item.rata_rata)}</strong></td>
            <td class="tengah"><strong>${predikatTampil(item.rata_rata)}</strong></td>
            <td></td>
          </tr></tfoot>
        </table>
        <h3>Kehadiran</h3>
        ${kehadiran}
        <h3>Catatan Pembina</h3>
        <div class="kotak-catatan">${escapeHtml(item.catatan ?? "-")}</div>
        <p class="tempat-tanggal">${escapeHtml(tempatTanggal)}</p>
        <table class="ttd">
          <tr>
            <td>Orang Tua / Wali</td>
            <td>Wali Kelas</td>
            <td>Kepala Madrasah</td>
          </tr>
          <tr class="ruang"><td></td><td></td><td></td></tr>
          <tr>
            <td>(....................................)</td>
            <td>${siswa.wali_kelas_umum ? escapeHtml(siswa.wali_kelas_umum) : "(....................................)"}</td>
            <td>${data.pengaturan.nama_kepala ? escapeHtml(data.pengaturan.nama_kepala) : "(....................................)"}</td>
          </tr>
        </table>
      </section>`;
    })
    .join("");
  jendela.document.write(`<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<title>Rapor Program Unggulan ${escapeHtml(data.nama_sumber)}</title>
<style>
  body { font-family: "Times New Roman", Times, serif; color: #000; margin: 0; font-size: 12pt; }
  .rapor { padding: 0; }
  .putus { page-break-after: always; }
  .kop { position: relative; text-align: center; border-bottom: 4px double #000;
    padding: 0 96px 8px; margin-bottom: 14px; min-height: 80px; }
  .kop img.logo { position: absolute; left: 0; top: 50%; transform: translateY(-50%);
    width: 80px; height: 80px; object-fit: contain; }
  .kop h1 { font-size: 16pt; margin: 0; text-transform: uppercase; }
  .kop h2 { font-size: 13pt; margin: 4px 0 2px; }
  .kop p { margin: 0; font-size: 11pt; }
  table { width: 100%; border-collapse: collapse; }
  .identitas { margin-bottom: 12px; font-size: 11.5pt; }
  .identitas td { padding: 2px 4px; vertical-align: top; }
  .identitas td.label { width: 16%; }
  .nilai th, .nilai td, .kecil th, .kecil td {
    border: 1px solid #000; padding: 5px 7px; vertical-align: top; font-size: 11.5pt;
  }
  .nilai th, .kecil th { text-align: center; }
  .kecil { width: 45%; }
  .tengah { text-align: center; }
  .kanan { text-align: right; }
  h3 { font-size: 12pt; margin: 14px 0 6px; }
  .kotak-catatan { border: 1px solid #000; min-height: 52px; padding: 7px 9px; font-size: 11.5pt; white-space: pre-wrap; }
  .catatan-kecil { font-size: 11pt; font-style: italic; margin: 0; }
  .tempat-tanggal { text-align: right; margin: 16px 0 4px; font-size: 11.5pt; }
  .ttd { margin-top: 4px; text-align: center; font-size: 11.5pt; }
  .ttd td { width: 33.33%; padding: 2px 6px; vertical-align: top; }
  .ttd tr.ruang td { height: 64px; }
  @page { size: A4; margin: 15mm; }
  @media screen { body { margin: 24px; } .putus { border-bottom: 1px dashed #999; margin-bottom: 32px; padding-bottom: 32px; } }
</style></head><body>
${halaman}
${SKRIP_CETAK}
</body></html>`);
  jendela.document.close();
}

export default function Rapor({ user, pengaturan, saklar }: Props) {
  const bolehAtur = user.role === "admin" || user.role === "pengelola";
  const [tab, setTab] = useState<Tab>("nilai");
  const [tahunAjaran, setTahunAjaran] = useState(pengaturan.tahun_ajaran);
  const [semester, setSemester] = useState<SemesterRapor>(() =>
    pengaturan.semester.trim().toLowerCase() === "genap" ? "genap" : "ganjil",
  );
  const [pilihan, setPilihan] = useState<PilihanRapor | null>(null);
  const [pengaturanRapor, setPengaturanRapor] = useState<PengaturanRapor | null>(null);
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [memuatAwal, setMemuatAwal] = useState(true);

  const periodeQuery = useMemo(
    () =>
      `tahun_ajaran=${encodeURIComponent(tahunAjaran.trim())}&semester=${semester}`,
    [tahunAjaran, semester],
  );

  const muatPengaturan = useCallback(async () => {
    const data = await api<{ ok: boolean; pengaturan: PengaturanRapor }>(
      `/api/rapor/pengaturan?${periodeQuery}`,
    );
    setPengaturanRapor(data.pengaturan);
    return data.pengaturan;
  }, [periodeQuery]);

  useEffect(() => {
    let aktif = true;
    async function mulai() {
      setMemuatAwal(true);
      try {
        const dataPilihan = await api<PilihanRapor>("/api/rapor/pilihan");
        if (!aktif) return;
        setPilihan(dataPilihan);
        await muatPengaturan();
      } catch (err) {
        if (aktif) {
          setError(err instanceof Error ? err.message : "Menu Rapor gagal dimuat.");
        }
      } finally {
        if (aktif) setMemuatAwal(false);
      }
    }
    mulai();
    return () => {
      aktif = false;
    };
    // Hanya muat awal; perubahan periode ditangani tombol Terapkan periode.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function terapkanPeriode() {
    setError("");
    setSukses("");
    if (!/^\d{4}\/\d{4}$/.test(tahunAjaran.trim())) {
      setError("Tahun ajaran harus berformat 2026/2027.");
      return;
    }
    try {
      await muatPengaturan();
      setSukses(
        `Periode ${tahunAjaran.trim()} semester ${semester === "ganjil" ? "Ganjil" : "Genap"} diterapkan.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Periode gagal diterapkan.");
    }
  }

  const tabTampil = (Object.keys(TAB_LABEL) as Tab[]).filter(
    (item) => item !== "pengaturan" || bolehAtur,
  );

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <h3 className="text-base font-bold text-gray-900">Rapor Program Unggulan</h3>
        <p className="mt-1 text-sm leading-6 text-gray-600">
          Input nilai, catatan pembina, leger, dan cetak rapor dalam satu menu.{" "}
          {pengaturanRapor && !pengaturanRapor.pakai_bobot
            ? "Saklar bobot mati untuk periode ini: nilai akhir diisi langsung karena nilainya sudah matang/fix."
            : `Nilai akhir dihitung dari bobot Harian : Ujian${
                pengaturanRapor
                  ? ` ${pengaturanRapor.bobot_harian} : ${pengaturanRapor.bobot_ujian}`
                  : ""
              }; satu komponen kosong berarti belum lengkap, bukan nilai 0.`}
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label className={labelClass} htmlFor="rapor-tahun">
              Tahun ajaran
            </label>
            <input
              id="rapor-tahun"
              className={inputClass}
              value={tahunAjaran}
              onChange={(event) => setTahunAjaran(event.target.value)}
              placeholder="2026/2027"
              inputMode="numeric"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="rapor-semester">
              Semester
            </label>
            <select
              id="rapor-semester"
              className={inputClass}
              value={semester}
              onChange={(event) => setSemester(event.target.value as SemesterRapor)}
            >
              <option value="ganjil">Ganjil</option>
              <option value="genap">Genap</option>
            </select>
          </div>
          <button type="button" className={tombolUtama} onClick={terapkanPeriode}>
            Terapkan periode
          </button>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {tabTampil.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => {
                setTab(item);
                setError("");
                setSukses("");
              }}
              className={`min-h-11 rounded-full px-4 py-2 text-sm font-semibold transition ${
                tab === item
                  ? "bg-gray-900 text-white"
                  : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {TAB_LABEL[item]}
            </button>
          ))}
        </div>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      {memuatAwal ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 shadow-sm">
          Memuat menu Rapor...
        </section>
      ) : !pilihan ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-900 shadow-sm">
          Menu Rapor belum dapat digunakan. Ikuti pesan di atas, lalu muat ulang
          halaman ini. Menu lain tetap dapat digunakan seperti biasa.
        </section>
      ) : tab === "nilai" ? (
        <TabNilai
          pilihan={pilihan}
          periodeQuery={periodeQuery}
          pengaturanRapor={pengaturanRapor}
          onError={setError}
          onSukses={setSukses}
        />
      ) : tab === "catatan" ? (
        <TabCatatan
          pilihan={pilihan}
          periodeQuery={periodeQuery}
          onError={setError}
          onSukses={setSukses}
        />
      ) : tab === "leger" ? (
        <TabLeger
          pilihan={pilihan}
          periodeQuery={periodeQuery}
          saklar={saklar}
          onError={setError}
          onSukses={setSukses}
        />
      ) : tab === "cetak" ? (
        <TabCetak
          pilihan={pilihan}
          periodeQuery={periodeQuery}
          saklar={saklar}
          onError={setError}
          onSukses={setSukses}
        />
      ) : (
        <TabPengaturan
          key={`${tahunAjaran}-${semester}-${pengaturanRapor?.tersimpan ? "ada" : "baru"}`}
          tahunAjaran={tahunAjaran.trim()}
          semester={semester}
          awal={pengaturanRapor}
          onError={setError}
          onSukses={(pesan, tersimpan) => {
            setPengaturanRapor(tersimpan);
            setSukses(pesan);
          }}
        />
      )}
    </div>
  );
}

type PropsTab = {
  pilihan: PilihanRapor;
  periodeQuery: string;
  onError: (pesan: string) => void;
  onSukses: (pesan: string) => void;
};

function PilihanSumber({
  pilihan,
  sumber,
  setSumber,
  id,
  setId,
}: {
  pilihan: PilihanRapor;
  sumber: SumberDaftar;
  setSumber: (sumber: SumberDaftar) => void;
  id: number | null;
  setId: (id: number | null) => void;
}) {
  const daftar = sumber === "kelompok" ? pilihan.kelompok : pilihan.kelas_umum;
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <div>
        <span className={labelClass}>Daftar siswa per</span>
        <div className="flex gap-2">
          {(
            [
              ["kelompok", "Kelompok"],
              ["kelas_umum", "Kelas Umum"],
            ] as Array<[SumberDaftar, string]>
          ).map(([kunci, label]) => (
            <button
              key={kunci}
              type="button"
              onClick={() => {
                setSumber(kunci);
                setId(null);
              }}
              className={`min-h-11 flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                sumber === kunci
                  ? "bg-gray-900 text-white"
                  : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className={labelClass}>
          {sumber === "kelompok" ? "Kelompok" : "Kelas umum"}
        </label>
        <select
          className={inputClass}
          value={id ?? ""}
          onChange={(event) =>
            setId(event.target.value ? Number(event.target.value) : null)
          }
        >
          <option value="">
            — Pilih {sumber === "kelompok" ? "kelompok" : "kelas umum"} —
          </option>
          {daftar.map((item) => (
            <option key={item.id} value={item.id}>
              {item.nama}
            </option>
          ))}
        </select>
        {sumber === "kelas_umum" && !pilihan.kelas_umum_siap ? (
          <p className="mt-1 text-xs text-amber-700">
            Kelas umum belum siap; jalankan SQL 0005 dulu.
          </p>
        ) : null}
      </div>
    </div>
  );
}

type IsianNilai = { harian: string; ujian: string; akhir: string; deskripsi: string };

function TabNilai({
  pilihan,
  periodeQuery,
  pengaturanRapor,
  onError,
  onSukses,
}: PropsTab & { pengaturanRapor: PengaturanRapor | null }) {
  const pakaiBobot = pengaturanRapor?.pakai_bobot !== false;
  const [kelompokId, setKelompokId] = useState<number | null>(null);
  const [mapelId, setMapelId] = useState<number | null>(null);
  const [baris, setBaris] = useState<BarisNilaiRapor[]>([]);
  const [isian, setIsian] = useState<Record<number, IsianNilai>>({});
  const [memuat, setMemuat] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);

  const muat = useCallback(async () => {
    if (!kelompokId || !mapelId) {
      setBaris([]);
      setIsian({});
      return;
    }
    setMemuat(true);
    onError("");
    try {
      const data = await api<{ ok: boolean; baris: BarisNilaiRapor[] }>(
        `/api/rapor/nilai?kelompok_id=${kelompokId}&mapel_id=${mapelId}&${periodeQuery}`,
      );
      setBaris(data.baris);
      setIsian(
        Object.fromEntries(
          data.baris.map((row) => [
            row.id,
            {
              harian: row.nilai_harian === null ? "" : String(row.nilai_harian),
              ujian: row.nilai_ujian === null ? "" : String(row.nilai_ujian),
              akhir:
                row.nilai_akhir_langsung === null
                  ? ""
                  : String(row.nilai_akhir_langsung),
              deskripsi: row.deskripsi ?? "",
            },
          ]),
        ),
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Daftar nilai gagal dimuat.");
    } finally {
      setMemuat(false);
    }
  }, [kelompokId, mapelId, periodeQuery, onError]);

  useEffect(() => {
    muat();
  }, [muat]);

  const ringkasan = useMemo(() => {
    let lengkap = 0;
    let sebagian = 0;
    let kosong = 0;
    for (const row of baris) {
      const isi = isian[row.id];
      if (!pakaiBobot) {
        if (isi?.akhir.trim()) lengkap += 1;
        else kosong += 1;
        continue;
      }
      const adaHarian = Boolean(isi?.harian.trim());
      const adaUjian = Boolean(isi?.ujian.trim());
      if (adaHarian && adaUjian) lengkap += 1;
      else if (adaHarian || adaUjian) sebagian += 1;
      else kosong += 1;
    }
    return { lengkap, sebagian, kosong };
  }, [baris, isian, pakaiBobot]);

  function ubahIsian(id: number, kunci: keyof IsianNilai, nilai: string) {
    setIsian((lama) => ({
      ...lama,
      [id]: {
        ...(lama[id] ?? { harian: "", ujian: "", akhir: "", deskripsi: "" }),
        [kunci]: nilai,
      },
    }));
  }

  async function simpan() {
    if (!kelompokId || !mapelId || menyimpan) return;
    for (const row of baris) {
      const isi = isian[row.id];
      const kolomDiperiksa = pakaiBobot
        ? [isi?.harian ?? "", isi?.ujian ?? ""]
        : [isi?.akhir ?? ""];
      for (const teks of kolomDiperiksa) {
        if (teks.trim() === "") continue;
        const angka = Number(teks.replace(",", "."));
        if (!Number.isFinite(angka) || angka < 0 || angka > 100) {
          onError(`Nilai ${row.nama} harus angka 0–100 atau dikosongkan.`);
          return;
        }
      }
    }
    setMenyimpan(true);
    onError("");
    onSukses("");
    try {
      const data = await api<{ ok: boolean; message: string }>("/api/rapor/nilai", {
        method: "PUT",
        body: JSON.stringify({
          kelompok_id: kelompokId,
          mapel_id: mapelId,
          tahun_ajaran: new URLSearchParams(periodeQuery).get("tahun_ajaran"),
          semester: new URLSearchParams(periodeQuery).get("semester"),
          // Hanya kolom mode aktif yang dikirim; server mempertahankan
          // kolom mode lain apa adanya.
          baris: baris.map((row) =>
            pakaiBobot
              ? {
                  siswa_id: row.id,
                  nilai_harian: isian[row.id]?.harian.trim()
                    ? Number(isian[row.id].harian.replace(",", "."))
                    : null,
                  nilai_ujian: isian[row.id]?.ujian.trim()
                    ? Number(isian[row.id].ujian.replace(",", "."))
                    : null,
                  deskripsi: isian[row.id]?.deskripsi.trim() || null,
                }
              : {
                  siswa_id: row.id,
                  nilai_akhir_langsung: isian[row.id]?.akhir.trim()
                    ? Number(isian[row.id].akhir.replace(",", "."))
                    : null,
                  deskripsi: isian[row.id]?.deskripsi.trim() || null,
                },
          ),
        }),
      });
      onSukses(data.message);
      await muat();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Nilai gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  const inputAngka =
    "w-16 rounded-lg border border-gray-300 bg-white px-2 py-2 text-center text-base text-gray-900 outline-none transition focus:border-yellow-500 focus:ring-2 focus:ring-yellow-100";

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass}>Kelompok</label>
          <select
            className={inputClass}
            value={kelompokId ?? ""}
            onChange={(event) =>
              setKelompokId(event.target.value ? Number(event.target.value) : null)
            }
          >
            <option value="">— Pilih kelompok —</option>
            {pilihan.kelompok.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nama}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Mapel / program</label>
          <select
            className={inputClass}
            value={mapelId ?? ""}
            onChange={(event) =>
              setMapelId(event.target.value ? Number(event.target.value) : null)
            }
          >
            <option value="">— Pilih mapel —</option>
            {pilihan.mapel.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nama}
                {item.aktif ? "" : " (nonaktif)"}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-gray-600">
        Daftar berisi anggota utama kelompok ditambah siswa cabang masuk
        (berlabel Cabang).{" "}
        {pakaiBobot
          ? "Isi Nilai Harian dan Ujian; nilai akhir dihitung dari bobot periode ini."
          : "Saklar bobot mati: isi Nilai Akhir langsung sesuai nilai yang sudah matang/fix. Nilai Harian/Ujian lama tetap tersimpan dan kembali dipakai bila saklar dihidupkan lagi."}{" "}
        Predikat: A ≥ 90, B ≥ 80, C ≥ 70, D &lt; 70. Deskripsi boleh
        dikosongkan; saat dicetak terisi teks bawaan sesuai predikat. Baris
        yang dikosongkan seluruhnya akan dibersihkan.
      </p>

      {!kelompokId || !mapelId ? (
        <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Pilih kelompok dan mapel untuk mulai mengisi nilai.
        </p>
      ) : memuat ? (
        <p className="mt-4 text-sm text-gray-500">Memuat daftar siswa...</p>
      ) : baris.length === 0 ? (
        <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Kelompok ini belum punya siswa aktif. Isi anggotanya dulu di menu
          Kelompok &amp; Mapel.
        </p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200">
            <table className={`${pakaiBobot ? "min-w-[720px]" : "min-w-[620px]"} w-full text-left text-sm`}>
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="sticky left-0 z-10 w-10 bg-gray-50 px-2 py-2.5 text-center">
                    No
                  </th>
                  <th className="sticky left-10 z-10 min-w-36 max-w-44 bg-gray-50 px-2 py-2.5">
                    Nama Siswa
                  </th>
                  <th className="px-2 py-2.5">Kelas Umum</th>
                  {pakaiBobot ? (
                    <>
                      <th className="px-2 py-2.5 text-center">Harian</th>
                      <th className="px-2 py-2.5 text-center">Ujian</th>
                      <th className="px-2 py-2.5 text-center">Akhir</th>
                    </>
                  ) : (
                    <th className="px-2 py-2.5 text-center">Nilai Akhir</th>
                  )}
                  <th className="px-2 py-2.5 text-center">Predikat</th>
                  <th className="min-w-48 px-2 py-2.5">Deskripsi (opsional)</th>
                </tr>
              </thead>
              <tbody>
                {baris.map((row, indeks) => {
                  const isi = isian[row.id] ?? {
                    harian: "",
                    ujian: "",
                    akhir: "",
                    deskripsi: "",
                  };
                  const akhir = pakaiBobot
                    ? nilaiAkhirTampil(isi.harian, isi.ujian, pengaturanRapor)
                    : isi.akhir.trim() &&
                        Number.isFinite(Number(isi.akhir.replace(",", ".")))
                      ? Math.round(Number(isi.akhir.replace(",", ".")) * 10) / 10
                      : null;
                  return (
                    <tr key={row.id} className="border-t border-gray-100">
                      <td className="sticky left-0 z-10 bg-white px-2 py-2 text-center text-gray-500">
                        {indeks + 1}
                      </td>
                      <td className="sticky left-10 z-10 max-w-44 bg-white px-2 py-2">
                        <span className="block truncate font-medium text-gray-900">
                          {row.nama}
                        </span>
                        {row.cabang ? (
                          <span className="mt-0.5 inline-flex rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                            Cabang
                            {row.nama_hari_cabang.length > 0
                              ? ` · ${row.nama_hari_cabang.join(", ")}`
                              : ""}
                            {row.kelompok_nama ? ` · utama: ${row.kelompok_nama}` : ""}
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-gray-600">
                        {row.kelas_umum_nama ?? "—"}
                      </td>
                      {pakaiBobot ? (
                        <>
                          <td className="px-2 py-2 text-center">
                            <input
                              className={inputAngka}
                              inputMode="decimal"
                              value={isi.harian}
                              onChange={(event) =>
                                ubahIsian(row.id, "harian", event.target.value)
                              }
                              aria-label={`Nilai harian ${row.nama}`}
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            <input
                              className={inputAngka}
                              inputMode="decimal"
                              value={isi.ujian}
                              onChange={(event) =>
                                ubahIsian(row.id, "ujian", event.target.value)
                              }
                              aria-label={`Nilai ujian ${row.nama}`}
                            />
                          </td>
                          <td className="px-2 py-2 text-center font-semibold text-gray-900">
                            {formatAngka(akhir)}
                          </td>
                        </>
                      ) : (
                        <td className="px-2 py-2 text-center">
                          <input
                            className={`${inputAngka} w-20 font-semibold`}
                            inputMode="decimal"
                            value={isi.akhir}
                            onChange={(event) =>
                              ubahIsian(row.id, "akhir", event.target.value)
                            }
                            aria-label={`Nilai akhir ${row.nama}`}
                          />
                        </td>
                      )}
                      <td className="px-2 py-2 text-center font-semibold text-gray-900">
                        {predikatTampil(akhir)}
                      </td>
                      <td className="px-2 py-2">
                        <input
                          className="w-full min-w-44 rounded-lg border border-gray-300 bg-white px-2.5 py-2 text-sm text-gray-900 outline-none transition focus:border-yellow-500 focus:ring-2 focus:ring-yellow-100"
                          value={isi.deskripsi}
                          onChange={(event) =>
                            ubahIsian(row.id, "deskripsi", event.target.value)
                          }
                          placeholder="Kosong = teks bawaan"
                          aria-label={`Deskripsi ${row.nama}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
            <p className="text-sm text-gray-600">
              <strong className="text-gray-900">{ringkasan.lengkap}</strong> lengkap
              {pakaiBobot ? <> · {ringkasan.sebagian} sebagian</> : null} ·{" "}
              {ringkasan.kosong} kosong dari {baris.length} siswa
            </p>
            <button
              type="button"
              className={`${tombolUtama} ml-auto min-h-11`}
              disabled={menyimpan}
              onClick={simpan}
            >
              {menyimpan ? "Menyimpan..." : "Simpan nilai"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function TabCatatan({ pilihan, periodeQuery, onError, onSukses }: PropsTab) {
  const [sumber, setSumber] = useState<SumberDaftar>("kelompok");
  const [id, setId] = useState<number | null>(null);
  const [baris, setBaris] = useState<BarisCatatanRapor[]>([]);
  const [isian, setIsian] = useState<Record<number, string>>({});
  const [memuat, setMemuat] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);

  const muat = useCallback(async () => {
    if (!id) {
      setBaris([]);
      setIsian({});
      return;
    }
    setMemuat(true);
    onError("");
    try {
      const data = await api<{ ok: boolean; baris: BarisCatatanRapor[] }>(
        `/api/rapor/catatan?sumber=${sumber}&id=${id}&${periodeQuery}`,
      );
      setBaris(data.baris);
      setIsian(Object.fromEntries(data.baris.map((row) => [row.id, row.catatan])));
    } catch (err) {
      onError(err instanceof Error ? err.message : "Daftar catatan gagal dimuat.");
    } finally {
      setMemuat(false);
    }
  }, [sumber, id, periodeQuery, onError]);

  useEffect(() => {
    muat();
  }, [muat]);

  async function simpan() {
    if (menyimpan || baris.length === 0) return;
    setMenyimpan(true);
    onError("");
    onSukses("");
    try {
      const params = new URLSearchParams(periodeQuery);
      const data = await api<{ ok: boolean; message: string }>("/api/rapor/catatan", {
        method: "PUT",
        body: JSON.stringify({
          tahun_ajaran: params.get("tahun_ajaran"),
          semester: params.get("semester"),
          baris: baris.map((row) => ({
            siswa_id: row.id,
            catatan: isian[row.id]?.trim() || null,
          })),
        }),
      });
      onSukses(data.message);
      await muat();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Catatan gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <PilihanSumber
        pilihan={pilihan}
        sumber={sumber}
        setSumber={setSumber}
        id={id}
        setId={setId}
      />
      <p className="mt-3 text-sm leading-6 text-gray-600">
        Catatan perkembangan tiap siswa untuk periode ini, dicantumkan pada
        rapor cetak. Catatan yang dikosongkan akan dibersihkan.
      </p>
      {!id ? (
        <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Pilih {sumber === "kelompok" ? "kelompok" : "kelas umum"} untuk mulai
          mengisi catatan.
        </p>
      ) : memuat ? (
        <p className="mt-4 text-sm text-gray-500">Memuat daftar siswa...</p>
      ) : baris.length === 0 ? (
        <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Belum ada siswa aktif pada daftar ini.
        </p>
      ) : (
        <>
          <div className="mt-4 space-y-3">
            {baris.map((row, indeks) => (
              <div
                key={row.id}
                className="rounded-xl border border-gray-200 px-3 py-3 sm:flex sm:gap-3"
              >
                <div className="mb-2 sm:mb-0 sm:w-52 sm:shrink-0">
                  <p className="text-sm font-medium text-gray-900">
                    {indeks + 1}. {row.nama}
                  </p>
                  <p className="mt-0.5 text-xs text-gray-500">
                    Kelas umum {row.kelas_umum_nama ?? "—"} · Kelompok{" "}
                    {row.kelompok_nama ?? "—"}
                  </p>
                </div>
                <textarea
                  className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm leading-6 text-gray-900 outline-none transition focus:border-yellow-500 focus:ring-2 focus:ring-yellow-100"
                  rows={2}
                  value={isian[row.id] ?? ""}
                  onChange={(event) =>
                    setIsian((lama) => ({ ...lama, [row.id]: event.target.value }))
                  }
                  placeholder={`Catatan pembina untuk ${row.nama}`}
                  aria-label={`Catatan pembina ${row.nama}`}
                />
              </div>
            ))}
          </div>
          <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
            <p className="text-sm text-gray-600">
              {baris.filter((row) => isian[row.id]?.trim()).length} dari{" "}
              {baris.length} siswa sudah ber-catatan
            </p>
            <button
              type="button"
              className={`${tombolUtama} ml-auto min-h-11`}
              disabled={menyimpan}
              onClick={simpan}
            >
              {menyimpan ? "Menyimpan..." : "Simpan catatan"}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function TabLeger({
  pilihan,
  periodeQuery,
  saklar,
  onError,
  onSukses,
}: PropsTab & { saklar: Saklar }) {
  const [sumber, setSumber] = useState<SumberDaftar>("kelompok");
  const [id, setId] = useState<number | null>(null);
  const [leger, setLeger] = useState<LegerRapor | null>(null);
  const [memuat, setMemuat] = useState(false);
  const [memproses, setMemproses] = useState(false);

  useEffect(() => {
    let aktif = true;
    async function muat() {
      if (!id) {
        setLeger(null);
        return;
      }
      setMemuat(true);
      onError("");
      try {
        const data = await api<LegerRapor>(
          `/api/rapor/leger?sumber=${sumber}&id=${id}&${periodeQuery}`,
        );
        if (aktif) setLeger(data);
      } catch (err) {
        if (aktif) {
          onError(err instanceof Error ? err.message : "Leger gagal dimuat.");
        }
      } finally {
        if (aktif) setMemuat(false);
      }
    }
    muat();
    return () => {
      aktif = false;
    };
  }, [sumber, id, periodeQuery, onError]);

  async function ambilData(jenis: "export-data" | "cetak-data"): Promise<LegerRapor> {
    return api<LegerRapor>(
      `/api/rapor/leger/${jenis}?sumber=${sumber}&id=${id}&${periodeQuery}`,
    );
  }

  async function ekspor() {
    if (!id || memproses) return;
    setMemproses(true);
    onError("");
    try {
      const data = await ambilData("export-data");
      await exportLegerRapor(data);
      onSukses("File Excel leger nilai diunduh.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Export leger gagal.");
    } finally {
      setMemproses(false);
    }
  }

  async function cetak() {
    if (!id || memproses) return;
    setMemproses(true);
    onError("");
    try {
      const data = await ambilData("cetak-data");
      const semesterLabel = data.periode.semester === "ganjil" ? "Ganjil" : "Genap";
      cetakTabel({
        judul: `Leger Nilai Rapor Program Unggulan — ${
          data.sumber === "kelas_umum" ? "Kelas Umum" : "Kelompok"
        } ${data.nama}`,
        namaMadrasah: "Administrasi Unggulan Sore",
        tahunAjaran: data.periode.tahun_ajaran,
        semester: semesterLabel,
        landscape: true,
        info: [
          data.pengaturan.pakai_bobot
            ? `Bobot Harian ${data.pengaturan.bobot_harian} : Ujian ${data.pengaturan.bobot_ujian}. Sel strip berarti nilai belum lengkap, bukan 0.`
            : "Nilai akhir diisi langsung (saklar bobot mati). Sel strip berarti nilai akhir belum diisi, bukan 0.",
          data.kelengkapan.lengkap
            ? "Kelengkapan: semua nilai mapel aktif sudah lengkap."
            : `Kelengkapan: ${data.kelengkapan.siswa_belum_lengkap} siswa belum lengkap (${data.kelengkapan.sel_kosong} nilai mapel kosong).`,
        ],
        kolom: [
          "No",
          "Nama Siswa",
          "Kelas Umum",
          "Kelompok",
          ...data.mapel.map((item) => item.nama),
          "Rata-rata",
          "Belum Lengkap",
        ],
        baris: data.baris.map((row, indeks) => [
          String(indeks + 1),
          row.nama,
          row.kelas_umum_nama ?? "—",
          row.kelompok_nama ?? "—",
          ...data.mapel.map((item) => formatAngka(row.nilai[String(item.id)] ?? null)),
          formatAngka(row.rata_rata),
          String(row.mapel_belum),
        ]),
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : "Cetak leger gagal.");
    } finally {
      setMemproses(false);
    }
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <PilihanSumber
        pilihan={pilihan}
        sumber={sumber}
        setSumber={setSumber}
        id={id}
        setId={setId}
      />
      <p className="mt-3 text-sm leading-6 text-gray-600">
        Leger berisi nilai akhir tiap mapel aktif. Sel bertanda strip berarti
        nilai belum lengkap, bukan 0. Rata-rata dihitung dari mapel yang sudah
        lengkap saja.
      </p>
      {!id ? (
        <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Pilih {sumber === "kelompok" ? "kelompok" : "kelas umum"} untuk melihat
          legernya.
        </p>
      ) : memuat ? (
        <p className="mt-4 text-sm text-gray-500">Memuat leger...</p>
      ) : leger ? (
        <>
          <div
            className={`mt-4 rounded-xl px-4 py-3 text-sm leading-6 ${
              leger.kelengkapan.lengkap
                ? "bg-emerald-50 text-emerald-800"
                : "bg-amber-50 text-amber-900"
            }`}
          >
            {leger.kelengkapan.lengkap
              ? `Nilai ${leger.kelengkapan.total_siswa} siswa pada ${leger.kelengkapan.total_mapel_aktif} mapel aktif sudah lengkap semua.`
              : `${leger.kelengkapan.siswa_belum_lengkap} dari ${leger.kelengkapan.total_siswa} siswa belum lengkap; ${leger.kelengkapan.sel_kosong} nilai mapel masih kosong dari ${leger.kelengkapan.total_mapel_aktif} mapel aktif.`}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className={`${tombolKedua} min-h-11`}
              disabled={memproses || !saklar.fitur.export_excel}
              onClick={ekspor}
            >
              Export Excel
            </button>
            <button
              type="button"
              className={`${tombolKedua} min-h-11`}
              disabled={memproses || !saklar.fitur.cetak}
              onClick={cetak}
            >
              Cetak leger
            </button>
            {!saklar.fitur.export_excel || !saklar.fitur.cetak ? (
              <span className="self-center text-xs text-gray-500">
                Export/cetak yang dimatikan di Pengaturan tidak dapat digunakan.
              </span>
            ) : null}
          </div>
          {leger.baris.length === 0 ? (
            <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
              Belum ada siswa aktif pada daftar ini.
            </p>
          ) : leger.mapel.length === 0 ? (
            <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
              Belum ada mapel aktif. Buat mapel dulu di menu Kelompok &amp; Mapel.
            </p>
          ) : (
            <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200">
              <table className="w-full text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="sticky left-0 z-10 w-10 bg-gray-50 px-2 py-2.5 text-center">
                      No
                    </th>
                    <th className="sticky left-10 z-10 min-w-36 max-w-44 bg-gray-50 px-2 py-2.5">
                      Nama Siswa
                    </th>
                    <th className="px-2 py-2.5">Kelas Umum</th>
                    <th className="px-2 py-2.5">Kelompok</th>
                    {leger.mapel.map((item) => (
                      <th key={item.id} className="whitespace-nowrap px-2 py-2.5 text-center">
                        {item.nama}
                        {item.aktif ? "" : " (nonaktif)"}
                      </th>
                    ))}
                    <th className="px-2 py-2.5 text-center">Rata-rata</th>
                    <th className="px-2 py-2.5 text-center">Belum</th>
                  </tr>
                </thead>
                <tbody>
                  {leger.baris.map((row, indeks) => (
                    <tr key={row.id} className="border-t border-gray-100">
                      <td className="sticky left-0 z-10 bg-white px-2 py-2.5 text-center text-gray-500">
                        {indeks + 1}
                      </td>
                      <td className="sticky left-10 z-10 max-w-44 bg-white px-2 py-2.5">
                        <span className="block truncate font-medium text-gray-900">
                          {row.nama}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-gray-600">
                        {row.kelas_umum_nama ?? "—"}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2.5 text-gray-600">
                        {row.kelompok_nama ?? "—"}
                      </td>
                      {leger.mapel.map((item) => {
                        const nilai = row.nilai[String(item.id)] ?? null;
                        return (
                          <td
                            key={item.id}
                            className={`px-2 py-2.5 text-center ${
                              nilai === null
                                ? "bg-red-50 font-semibold text-red-600"
                                : "text-gray-900"
                            }`}
                          >
                            {formatAngka(nilai)}
                          </td>
                        );
                      })}
                      <td className="px-2 py-2.5 text-center font-semibold text-gray-900">
                        {formatAngka(row.rata_rata)}
                      </td>
                      <td className="px-2 py-2.5 text-center text-gray-600">
                        {row.mapel_belum}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
}

function TabCetak({
  pilihan,
  periodeQuery,
  saklar,
  onError,
  onSukses,
}: PropsTab & { saklar: Saklar }) {
  const [sumber, setSumber] = useState<"siswa" | SumberDaftar>("kelompok");
  const [id, setId] = useState<number | null>(null);
  const [cari, setCari] = useState("");
  const [hasilCari, setHasilCari] = useState<Siswa[]>([]);
  const [siswaTerpilih, setSiswaTerpilih] = useState<Siswa | null>(null);
  const [memproses, setMemproses] = useState(false);
  const [ringkasan, setRingkasan] = useState("");

  async function cariSiswa() {
    if (!cari.trim()) return;
    onError("");
    try {
      const data = await api<{ ok: boolean; siswa: Siswa[] }>(
        `/api/siswa?cari=${encodeURIComponent(cari.trim())}&aktif=1&per_halaman=20`,
      );
      setHasilCari(data.siswa);
      if (data.siswa.length === 0) onError("Siswa tidak ditemukan.");
    } catch (err) {
      onError(err instanceof Error ? err.message : "Pencarian siswa gagal.");
    }
  }

  async function cetak() {
    const targetId = sumber === "siswa" ? siswaTerpilih?.id : id;
    if (!targetId || memproses) return;
    setMemproses(true);
    onError("");
    onSukses("");
    try {
      const data = await api<DataCetakRapor>(
        `/api/rapor/cetak?sumber=${sumber}&id=${targetId}&${periodeQuery}`,
      );
      if (data.daftar.length === 0) {
        onError("Belum ada siswa aktif pada daftar ini, tidak ada rapor yang dicetak.");
        return;
      }
      const { kelengkapan } = data;
      setRingkasan(
        kelengkapan.lengkap
          ? `${data.total} rapor siap dicetak; nilai semua siswa sudah lengkap.`
          : `${data.total} rapor; ${kelengkapan.siswa_belum_lengkap} siswa belum lengkap (${kelengkapan.sel_kosong} nilai mapel kosong dari ${kelengkapan.total_mapel_aktif} mapel aktif).`,
      );
      if (!kelengkapan.lengkap) {
        const lanjut = window.confirm(
          `Nilai belum lengkap: ${kelengkapan.siswa_belum_lengkap} dari ${kelengkapan.total_siswa} siswa masih punya ${kelengkapan.sel_kosong} nilai mapel kosong.\n\nTetap cetak rapor sekarang?`,
        );
        if (!lanjut) return;
      }
      cetakDokumenRapor(data);
      onSukses(
        `Jendela cetak ${data.total} rapor dibuka. Satu siswa satu halaman; periksa pratinjau sebelum mencetak.`,
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Cetak rapor gagal.");
    } finally {
      setMemproses(false);
    }
  }

  const siapCetak =
    sumber === "siswa" ? Boolean(siswaTerpilih) : Boolean(id);

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <div>
        <span className={labelClass}>Cetak rapor</span>
        <div className="flex flex-wrap gap-2">
          {(
            [
              ["siswa", "Per Siswa"],
              ["kelompok", "Per Kelompok"],
              ["kelas_umum", "Per Kelas Umum"],
            ] as Array<["siswa" | SumberDaftar, string]>
          ).map(([kunci, label]) => (
            <button
              key={kunci}
              type="button"
              onClick={() => {
                setSumber(kunci);
                setRingkasan("");
              }}
              className={`min-h-11 flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                sumber === kunci
                  ? "bg-gray-900 text-white"
                  : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        {sumber === "siswa" ? (
          <div className="space-y-3">
            <div className="flex gap-2">
              <input
                className={inputClass}
                value={cari}
                onChange={(event) => setCari(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") cariSiswa();
                }}
                placeholder="Cari nama, NIS, atau NISN siswa"
                aria-label="Cari siswa"
              />
              <button type="button" className={`${tombolKedua} shrink-0`} onClick={cariSiswa}>
                Cari
              </button>
            </div>
            {hasilCari.length > 0 ? (
              <div className="max-h-64 overflow-y-auto rounded-xl border border-gray-200">
                {hasilCari.map((siswa) => (
                  <button
                    key={siswa.id}
                    type="button"
                    onClick={() => setSiswaTerpilih(siswa)}
                    className={`block w-full px-4 py-2.5 text-left text-sm transition ${
                      siswaTerpilih?.id === siswa.id
                        ? "bg-yellow-50 font-semibold text-gray-900"
                        : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {siswa.nama}
                    <span className="block text-xs font-normal text-gray-500">
                      Kelas umum {siswa.kelas_umum_nama ?? "—"} · Kelompok{" "}
                      {siswa.kelompok_nama ?? siswa.kelas_nama ?? "—"}
                    </span>
                  </button>
                ))}
              </div>
            ) : null}
            {siswaTerpilih ? (
              <p className="text-sm text-gray-600">
                Terpilih: <strong className="text-gray-900">{siswaTerpilih.nama}</strong>
              </p>
            ) : null}
          </div>
        ) : (
          <PilihanSumber
            pilihan={pilihan}
            sumber={sumber}
            setSumber={(baru) => setSumber(baru)}
            id={id}
            setId={setId}
          />
        )}
      </div>

      <p className="mt-3 text-sm leading-6 text-gray-600">
        Rapor dicetak satu siswa satu halaman dengan kop madrasah, tabel nilai
        mapel yang sudah terisi, rata-rata, kehadiran Sakit/Izin/Alpa dari
        absensi dalam rentang tanggal pengaturan (dihitung unik per tanggal,
        sesi aktif saja), catatan pembina, dan tanda tangan Orang Tua/Wali,
        Wali Kelas (nama wali kelas umum tiap siswa, diatur di menu Kelas),
        serta Kepala Madrasah. Sebelum mencetak, kelengkapan nilai
        diperiksa dan dimintakan konfirmasi bila masih ada yang kosong.
      </p>
      {ringkasan ? (
        <p className="mt-3 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-700">
          {ringkasan}
        </p>
      ) : null}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={`${tombolUtama} min-h-11`}
          disabled={!siapCetak || memproses || !saklar.fitur.cetak}
          onClick={cetak}
        >
          {memproses ? "Menyiapkan..." : "Periksa & cetak rapor"}
        </button>
        {!saklar.fitur.cetak ? (
          <span className="text-xs text-gray-500">
            Fitur cetak sedang dimatikan di Pengaturan.
          </span>
        ) : null}
      </div>
    </section>
  );
}

function TabPengaturan({
  tahunAjaran,
  semester,
  awal,
  onError,
  onSukses,
}: {
  tahunAjaran: string;
  semester: SemesterRapor;
  awal: PengaturanRapor | null;
  onError: (pesan: string) => void;
  onSukses: (pesan: string, tersimpan: PengaturanRapor) => void;
}) {
  const [pakaiBobot, setPakaiBobot] = useState(awal?.pakai_bobot !== false);
  const [bobotHarian, setBobotHarian] = useState(String(awal?.bobot_harian ?? 60));
  const [bobotUjian, setBobotUjian] = useState(String(awal?.bobot_ujian ?? 40));
  const [tanggalMulai, setTanggalMulai] = useState(awal?.tanggal_mulai ?? "");
  const [tanggalAkhir, setTanggalAkhir] = useState(awal?.tanggal_akhir ?? "");
  const [namaKepala, setNamaKepala] = useState(awal?.nama_kepala ?? "");
  const [tempat, setTempat] = useState(awal?.tempat ?? "");
  const [menyimpan, setMenyimpan] = useState(false);

  const jumlahBobot = Number(bobotHarian) + Number(bobotUjian);

  async function simpan() {
    if (menyimpan) return;
    setMenyimpan(true);
    onError("");
    try {
      const data = await api<{
        ok: boolean;
        message: string;
        pengaturan: PengaturanRapor;
      }>("/api/rapor/pengaturan", {
        method: "PUT",
        body: JSON.stringify({
          tahun_ajaran: tahunAjaran,
          semester,
          pakai_bobot: pakaiBobot,
          bobot_harian: Number(bobotHarian),
          bobot_ujian: Number(bobotUjian),
          tanggal_mulai: tanggalMulai || null,
          tanggal_akhir: tanggalAkhir || null,
          nama_kepala: namaKepala.trim() || null,
          tempat: tempat.trim() || null,
        }),
      });
      onSukses(data.message, data.pengaturan);
    } catch (err) {
      onError(err instanceof Error ? err.message : "Pengaturan rapor gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <h4 className="text-sm font-bold text-gray-900">
        Pengaturan rapor {tahunAjaran} semester{" "}
        {semester === "ganjil" ? "Ganjil" : "Genap"}
      </h4>
      <p className="mt-1 text-sm leading-6 text-gray-600">
        Pengaturan disimpan per periode. Saklar bobot hidup: nilai akhir
        dihitung dari Harian dan Ujian, dan mengubah bobot langsung
        menghitung ulang semua nilai akhir periode ini. Saklar mati: nilai
        akhir diisi langsung karena nilainya sudah matang/fix; nilai
        Harian/Ujian lama tetap tersimpan. Rentang tanggal menentukan
        kehadiran Sakit/Izin/Alpa yang tampil di rapor; kosongkan keduanya
        bila belum ditentukan. Tanda tangan Wali Kelas di rapor memakai nama
        wali kelas umum tiap siswa dari menu Kelas, jadi tidak diatur di sini.
      </p>
      <div className="mt-4">
        <label className="flex items-center justify-between gap-4 rounded-xl border border-gray-200 bg-white px-4 py-3">
          <span>
            <span className="block text-sm font-medium text-gray-800">
              Pakai bobot nilai
            </span>
            <span className="mt-0.5 block text-xs leading-5 text-gray-500">
              {pakaiBobot
                ? "Hidup: input Harian + Ujian, nilai akhir dihitung dari bobot di bawah."
                : "Mati: input Nilai Akhir langsung, kolom Harian/Ujian hilang dari Input Nilai dan cetak rapor."}
            </span>
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={pakaiBobot}
            aria-label="Pakai bobot nilai"
            onClick={() => setPakaiBobot(!pakaiBobot)}
            className={`relative h-7 w-12 shrink-0 cursor-pointer rounded-full transition ${
              pakaiBobot ? "bg-yellow-400" : "bg-gray-300"
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
                pakaiBobot ? "left-6" : "left-1"
              }`}
            />
          </button>
        </label>
        {awal && !awal.saklar_bobot_siap ? (
          <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-900">
            Saklar ini memerlukan SQL 0009 sekali di D1 Console
            (migrations/0009_saklar_bobot.sql). Sebelum SQL itu dijalankan,
            saklar harus tetap hidup; pengaturan lain tetap bisa disimpan.
          </p>
        ) : null}
      </div>
      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Bobot Harian</label>
            <input
              className={`${inputClass} disabled:bg-gray-50 disabled:text-gray-400`}
              inputMode="numeric"
              value={bobotHarian}
              disabled={!pakaiBobot}
              onChange={(event) => setBobotHarian(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Bobot Ujian</label>
            <input
              className={`${inputClass} disabled:bg-gray-50 disabled:text-gray-400`}
              inputMode="numeric"
              value={bobotUjian}
              disabled={!pakaiBobot}
              onChange={(event) => setBobotUjian(event.target.value)}
            />
          </div>
          <p
            className={`col-span-2 text-xs ${
              !pakaiBobot
                ? "text-gray-500"
                : jumlahBobot === 100
                  ? "text-emerald-700"
                  : "text-red-600"
            }`}
          >
            {pakaiBobot
              ? `Jumlah bobot ${Number.isFinite(jumlahBobot) ? jumlahBobot : "—"} dari 100${
                  jumlahBobot === 100 ? " (pas)" : " (harus tepat 100)"
                }`
              : "Bobot disimpan apa adanya dan dipakai lagi bila saklar dihidupkan."}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Kehadiran mulai</label>
            <input
              type="date"
              className={inputClass}
              value={tanggalMulai}
              onChange={(event) => setTanggalMulai(event.target.value)}
            />
          </div>
          <div>
            <label className={labelClass}>Kehadiran sampai</label>
            <input
              type="date"
              className={inputClass}
              value={tanggalAkhir}
              onChange={(event) => setTanggalAkhir(event.target.value)}
            />
          </div>
        </div>
        <div>
          <label className={labelClass}>Nama Kepala Madrasah</label>
          <input
            className={inputClass}
            value={namaKepala}
            onChange={(event) => setNamaKepala(event.target.value)}
            placeholder="Untuk tanda tangan rapor"
          />
        </div>
        <div>
          <label className={labelClass}>Tempat tanda tangan</label>
          <input
            className={inputClass}
            value={tempat}
            onChange={(event) => setTempat(event.target.value)}
            placeholder="Contoh: Jember"
          />
        </div>
      </div>
      <button
        type="button"
        className={`${tombolUtama} mt-5 min-h-11`}
        disabled={menyimpan}
        onClick={simpan}
      >
        {menyimpan ? "Menyimpan..." : "Simpan pengaturan rapor"}
      </button>
    </section>
  );
}
