import { useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type {
  DataCetakRaporSementara,
  PengaturanPublik,
  PilihanRaporSementara,
  Saklar,
  SemesterRapor,
  Siswa,
  User,
} from "../lib/api";
import {
  LOGO_KOP_URL,
  PesanError,
  PesanSukses,
  SKRIP_CETAK,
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

type Sumber = "siswa" | "kelompok" | "kelas_umum";

function escapeHtml(teks: string): string {
  return teks
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatAngka(nilai: number): string {
  return Number.isInteger(nilai)
    ? String(nilai)
    : String(nilai).replace(".", ",");
}

const NAMA_BULAN = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember",
];

function tanggalIndonesia(iso: string): string {
  const [tahun, bulan, hari] = iso.split("-").map(Number);
  if (!tahun || !bulan || !hari) return iso;
  return `${hari} ${NAMA_BULAN[bulan - 1]} ${tahun}`;
}

// Cetakan meniru format contoh Ahmad: kop Kementerian Agama, kotak judul
// Pencapaian Kompetensi, tabel KKM + Nilai Angka/Huruf + Keterangan,
// tanda tangan Orang Tua Siswa, Wali Kelas, dan Kepala Madrasah.
function cetakDokumenRaporSementara(data: DataCetakRaporSementara) {
  const jendela = window.open("", "_blank");
  if (!jendela) {
    throw new Error("Jendela cetak diblokir browser. Izinkan pop-up lalu coba lagi.");
  }
  const semesterLabel = data.periode.semester === "ganjil" ? "GANJIL" : "GENAP";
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
                  <td class="tengah">${formatAngka(data.kkm)}</td>
                  <td class="tengah">${formatAngka(nilai.angka)}</td>
                  <td>${escapeHtml(nilai.huruf)}</td>
                  <td>${escapeHtml(nilai.keterangan)}</td>
                </tr>`,
              )
              .join("")
          : `<tr><td colspan="6" class="tengah">Belum ada mata pelajaran aktif.</td></tr>`;
      return `<section class="rapor${indeks < data.daftar.length - 1 ? " putus" : ""}">
        <div class="kop">
          <img class="logo" src="${LOGO_KOP_URL}" alt="Logo madrasah">
          <h1>KEMENTERIAN AGAMA</h1>
          <h2>MTs. &quot;UNGGULAN&quot; AL-QODIRI I JEMBER</h2>
          ${data.alamat_kop ? `<p class="alamat">${escapeHtml(data.alamat_kop)}</p>` : ""}
          ${data.kontak_kop ? `<p class="kontak">${escapeHtml(data.kontak_kop)}</p>` : ""}
          <p class="kabupaten">Kabupaten Jember</p>
        </div>
        <div class="kotak-judul">
          <p>PENCAPAIAN KOMPETENSI PESERTA DIDIK</p>
          <p>PROGRAM UNGGULAN</p>
        </div>
        <table class="identitas">
          <tr>
            <td class="label">No. Absen</td><td class="isi">: ${siswa.no_absen ?? "-"}</td>
            <td class="label">Kelas</td><td>: ${escapeHtml(siswa.kelas_tampil)}</td>
          </tr>
          <tr>
            <td class="label">Nama Siswa</td><td class="isi">: ${escapeHtml(siswa.nama.toUpperCase())}</td>
            <td class="label">Semester</td><td>: ${semesterLabel}</td>
          </tr>
          <tr>
            <td class="label">No. Induk</td><td class="isi">: ${escapeHtml(siswa.nis ?? "-")}</td>
            <td class="label">Tahun Pelajaran</td><td>: ${escapeHtml(data.periode.tahun_ajaran)}</td>
          </tr>
          <tr>
            <td class="label">NISN</td><td class="isi">: ${escapeHtml(siswa.nisn ?? "0")}</td>
            <td></td><td></td>
          </tr>
        </table>
        <table class="nilai">
          <thead>
            <tr>
              <th rowspan="2" style="width:6%">NO</th>
              <th rowspan="2" style="width:26%">Mata Pelajaran Program<br>Unggulan</th>
              <th rowspan="2" style="width:9%">KKM</th>
              <th colspan="2">Nilai</th>
              <th rowspan="2" style="width:27%">Keterangan</th>
            </tr>
            <tr>
              <th style="width:10%">Angka</th>
              <th style="width:21%">Huruf</th>
            </tr>
          </thead>
          <tbody>${barisNilai}</tbody>
        </table>
        <table class="ttd">
          <tr>
            <td class="kiri">Orang Tua Siswa</td>
            <td class="tengah-ttd">Wali Kelas&nbsp;&nbsp;&nbsp;${escapeHtml(siswa.kelas_tampil)}</td>
            <td class="kanan">
              Diberikan di : ${escapeHtml(data.tempat)}<br>
              Tanggal&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;: ${tanggalIndonesia(data.tanggal_diberikan)}<br>
              Kepala Madrasah
            </td>
          </tr>
          <tr class="ruang"><td></td><td></td><td></td></tr>
          <tr>
            <td class="kiri"><span class="garis-nama garis-kosong"></span></td>
            <td class="tengah-ttd">${
              siswa.wali_kelas_umum
                ? `<span class="garis-nama"><strong>${escapeHtml(siswa.wali_kelas_umum)}</strong></span>`
                : `<span class="garis-nama garis-kosong"></span>`
            }</td>
            <td class="kanan"><span class="garis-nama"><strong>${escapeHtml(data.nama_kepala)}</strong></span></td>
          </tr>
        </table>
      </section>`;
    })
    .join("");
  jendela.document.write(`<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<title>Rapor Sementara ${escapeHtml(data.nama_sumber)}</title>
<style>
  @page { size: A4 portrait; margin: 12mm 14mm; }
  body { font-family: "Times New Roman", Times, serif; color: #000; margin: 0; font-size: 12pt; }
  .putus { page-break-after: always; }
  .kop { position: relative; text-align: center; border-bottom: 2.5px solid #000;
    padding: 0 92px 6px; margin-bottom: 14px; min-height: 78px; }
  .kop img.logo { position: absolute; left: 0; top: 2px; width: 78px; height: 78px; object-fit: contain; }
  .kop h1 { font-size: 15pt; margin: 0; letter-spacing: 0.5px; }
  .kop h2 { font-size: 14pt; margin: 1px 0 3px; }
  .kop p { margin: 0; }
  .kop .alamat { font-size: 9.5pt; font-style: italic; }
  .kop .kontak { font-size: 9pt; }
  .kop .kabupaten { font-size: 12.5pt; font-weight: bold; margin-top: 5px; }
  .kotak-judul { border: 1.5px solid #000; text-align: center; padding: 10px 8px; margin-bottom: 18px; }
  .kotak-judul p { margin: 2px 0; font-size: 13pt; font-weight: bold; letter-spacing: 0.4px; }
  table.identitas { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 11.5pt; }
  table.identitas td { padding: 2px 0; vertical-align: top; }
  table.identitas td.label { width: 15%; }
  table.identitas td.isi { width: 38%; }
  table.nilai { width: 100%; border-collapse: collapse; font-size: 11.5pt; }
  table.nilai th, table.nilai td { border: 1px solid #000; padding: 6px 8px; vertical-align: middle; }
  table.nilai th { text-align: center; }
  table.nilai tbody td { height: 34px; }
  table.nilai td.tengah { text-align: center; }
  table.ttd { width: 100%; border-collapse: collapse; margin-top: 34px; font-size: 11.5pt; }
  table.ttd td { vertical-align: top; padding: 0; }
  table.ttd td.kiri { width: 30%; }
  table.ttd td.tengah-ttd { width: 34%; }
  table.ttd td.kanan { width: 36%; }
  table.ttd tr.ruang td { height: 64px; }
  .garis-nama { display: inline-block; min-width: 170px; border-bottom: 1.5px solid #000; padding-bottom: 1px; }
  .garis-kosong { height: 15px; }
</style></head><body>${halaman}${SKRIP_CETAK}</body></html>`);
  jendela.document.close();
}

export default function RaporSementara({ user, pengaturan, saklar }: Props) {
  const bolehAtur = user.role === "admin" || user.role === "pengelola";
  const [tahunAjaran, setTahunAjaran] = useState(pengaturan.tahun_ajaran);
  const [semester, setSemester] = useState<SemesterRapor>(() =>
    pengaturan.semester.trim().toLowerCase() === "genap" ? "genap" : "ganjil",
  );
  const [pilihan, setPilihan] = useState<PilihanRaporSementara | null>(null);
  const [kkm, setKkm] = useState("78");
  const [tanggal, setTanggal] = useState("");
  const [alamatKop, setAlamatKop] = useState("");
  const [kontakKop, setKontakKop] = useState("");
  const [sumber, setSumber] = useState<Sumber>("kelas_umum");
  const [id, setId] = useState<number | null>(null);
  const [cari, setCari] = useState("");
  const [hasilCari, setHasilCari] = useState<Siswa[]>([]);
  const [siswaTerpilih, setSiswaTerpilih] = useState<Siswa | null>(null);
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [memproses, setMemproses] = useState(false);

  const periodeQuery = useMemo(
    () =>
      `tahun_ajaran=${encodeURIComponent(tahunAjaran.trim())}&semester=${semester}`,
    [tahunAjaran, semester],
  );

  async function muatPilihan(query: string) {
    const data = await api<PilihanRaporSementara>(
      `/api/rapor-sementara/pilihan?${query}`,
    );
    setPilihan(data);
    setKkm(String(data.pengaturan.kkm));
    setTanggal(data.pengaturan.tanggal_diberikan);
    setAlamatKop(data.pengaturan.alamat_kop);
    setKontakKop(data.pengaturan.kontak_kop);
    return data;
  }

  useEffect(() => {
    let aktif = true;
    async function mulai() {
      setMemuat(true);
      try {
        await muatPilihan(periodeQuery);
      } catch (err) {
        if (aktif) {
          setError(
            err instanceof Error ? err.message : "Menu Rapor Sementara gagal dimuat.",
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
      await muatPilihan(periodeQuery);
      setSukses(
        `Periode ${tahunAjaran.trim()} semester ${semester === "ganjil" ? "Ganjil" : "Genap"} diterapkan.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Periode gagal diterapkan.");
    }
  }

  async function simpanPengaturan() {
    if (menyimpan) return;
    setMenyimpan(true);
    setError("");
    setSukses("");
    try {
      const data = await api<{
        ok: boolean;
        message: string;
        pengaturan: PilihanRaporSementara["pengaturan"];
      }>("/api/rapor-sementara/pengaturan", {
        method: "PUT",
        body: JSON.stringify({
          kkm: kkm.trim(),
          tanggal_diberikan: tanggal,
          alamat_kop: alamatKop.trim(),
          kontak_kop: kontakKop.trim(),
        }),
      });
      setKkm(String(data.pengaturan.kkm));
      setTanggal(data.pengaturan.tanggal_diberikan);
      setAlamatKop(data.pengaturan.alamat_kop);
      setKontakKop(data.pengaturan.kontak_kop);
      setSukses(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pengaturan gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function cariSiswa() {
    if (!cari.trim()) return;
    setError("");
    try {
      const data = await api<{ ok: boolean; siswa: Siswa[] }>(
        `/api/siswa?cari=${encodeURIComponent(cari.trim())}&aktif=1&per_halaman=20`,
      );
      setHasilCari(data.siswa);
      if (data.siswa.length === 0) setError("Siswa tidak ditemukan.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Pencarian siswa gagal.");
    }
  }

  async function cetak() {
    const targetId = sumber === "siswa" ? siswaTerpilih?.id : id;
    if (!targetId || memproses) return;
    setMemproses(true);
    setError("");
    setSukses("");
    try {
      const data = await api<DataCetakRaporSementara>(
        `/api/rapor-sementara/cetak?sumber=${sumber}&id=${targetId}&${periodeQuery}`,
      );
      if (data.daftar.length === 0) {
        setError("Belum ada siswa aktif pada daftar ini, tidak ada rapor yang dicetak.");
        return;
      }
      cetakDokumenRaporSementara(data);
      setSukses(
        `Jendela cetak ${data.total} rapor sementara dibuka. Satu siswa satu halaman; periksa pratinjau sebelum mencetak.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cetak rapor sementara gagal.");
    } finally {
      setMemproses(false);
    }
  }

  const daftarPilihan =
    sumber === "kelompok" ? (pilihan?.kelompok ?? []) : (pilihan?.kelas_umum ?? []);
  const siapCetak = sumber === "siswa" ? Boolean(siswaTerpilih) : Boolean(id);

  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <h3 className="text-base font-bold text-gray-900">Rapor Sementara</h3>
        <p className="mt-1 text-sm leading-6 text-gray-600">
          Cetak Pencapaian Kompetensi Peserta Didik Program Unggulan dengan
          format KKM, nilai angka dan huruf, serta keterangan Tuntas/Tidak
          Tuntas. Nilai tetap diinput di menu <strong>Rapor</strong> seperti
          biasa
          {pilihan && !pilihan.pakai_bobot
            ? " (saklar bobot periode ini mati, jadi nilai akhir langsung yang dipakai)"
            : " (mengikuti saklar bobot periode ini)"}
          ; mapel yang belum ada nilainya tampil 0 dengan keterangan
          &ldquo;Mapel ini belum dipelajari&rdquo;.
        </p>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <div>
            <label className={labelClass} htmlFor="rapor-sementara-tahun">
              Tahun ajaran
            </label>
            <input
              id="rapor-sementara-tahun"
              className={inputClass}
              value={tahunAjaran}
              onChange={(event) => setTahunAjaran(event.target.value)}
              placeholder="2026/2027"
              inputMode="numeric"
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="rapor-sementara-semester">
              Semester
            </label>
            <select
              id="rapor-sementara-semester"
              className={inputClass}
              value={semester}
              onChange={(event) => setSemester(event.target.value as SemesterRapor)}
            >
              <option value="ganjil">Ganjil</option>
              <option value="genap">Genap</option>
            </select>
          </div>
          <button type="button" className={`${tombolUtama} min-h-11`} onClick={terapkanPeriode}>
            Terapkan periode
          </button>
        </div>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      {memuat ? (
        <section className="rounded-2xl border border-gray-200 bg-white p-6 text-sm text-gray-500 shadow-sm">
          Memuat menu Rapor Sementara...
        </section>
      ) : !pilihan ? (
        <section className="rounded-2xl border border-amber-200 bg-amber-50 p-5 text-sm leading-6 text-amber-900 shadow-sm">
          Menu Rapor Sementara belum dapat digunakan. Ikuti pesan di atas, lalu
          muat ulang halaman ini. Menu lain tetap dapat digunakan seperti biasa.
        </section>
      ) : (
        <>
          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
            <h4 className="text-sm font-bold text-gray-900">
              KKM, tanggal, dan kop cetakan
            </h4>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="rapor-sementara-kkm">
                  KKM (semua mata pelajaran)
                </label>
                <input
                  id="rapor-sementara-kkm"
                  className={inputClass}
                  value={kkm}
                  onChange={(event) => setKkm(event.target.value)}
                  inputMode="decimal"
                  disabled={!bolehAtur}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="rapor-sementara-tanggal">
                  Tanggal diberikan
                </label>
                <input
                  id="rapor-sementara-tanggal"
                  type="date"
                  className={inputClass}
                  value={tanggal}
                  onChange={(event) => setTanggal(event.target.value)}
                  disabled={!bolehAtur}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="rapor-sementara-alamat">
                  Alamat kop
                </label>
                <input
                  id="rapor-sementara-alamat"
                  className={inputClass}
                  value={alamatKop}
                  onChange={(event) => setAlamatKop(event.target.value)}
                  disabled={!bolehAtur}
                />
              </div>
              <div>
                <label className={labelClass} htmlFor="rapor-sementara-kontak">
                  Website / email kop (boleh kosong)
                </label>
                <input
                  id="rapor-sementara-kontak"
                  className={inputClass}
                  value={kontakKop}
                  onChange={(event) => setKontakKop(event.target.value)}
                  placeholder="website : ... Email : ..."
                  disabled={!bolehAtur}
                />
              </div>
            </div>
            <p className="mt-3 text-sm leading-6 text-gray-600">
              Tanda tangan Wali Kelas memakai nama wali kelas umum tiap siswa
              (menu Kelas), dan Kepala Madrasah memakai nama dari Rapor &gt;
              Pengaturan periode ini
              {pilihan.nama_kepala ? ` (${pilihan.nama_kepala})` : ""}, diberikan
              di {pilihan.tempat}.
              {!bolehAtur
                ? " Pengaturan ini hanya dapat diubah admin/pengelola."
                : ""}
            </p>
            {bolehAtur ? (
              <button
                type="button"
                className={`${tombolUtama} mt-3 min-h-11`}
                disabled={menyimpan}
                onClick={simpanPengaturan}
              >
                {menyimpan ? "Menyimpan..." : "Simpan pengaturan"}
              </button>
            ) : null}
          </section>

          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
            <span className={labelClass}>Cetak rapor sementara</span>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["siswa", "Per Siswa"],
                  ["kelompok", "Per Kelompok"],
                  ["kelas_umum", "Per Kelas Umum"],
                ] as Array<[Sumber, string]>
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
                    <button
                      type="button"
                      className={`${tombolKedua} min-h-11 shrink-0`}
                      onClick={cariSiswa}
                    >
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
                      Terpilih:{" "}
                      <strong className="text-gray-900">{siswaTerpilih.nama}</strong>
                    </p>
                  ) : null}
                </div>
              ) : (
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
                    {daftarPilihan.map((item) => (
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
              )}
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <button
                type="button"
                className={`${tombolUtama} min-h-11`}
                disabled={!siapCetak || memproses || !saklar.fitur.cetak}
                onClick={cetak}
              >
                {memproses ? "Menyiapkan..." : "Cetak rapor sementara"}
              </button>
              {!saklar.fitur.cetak ? (
                <span className="text-xs text-gray-500">
                  Fitur cetak sedang dimatikan di Pengaturan.
                </span>
              ) : null}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
