import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "../lib/api";
import type {
  BarisNilaiRapor,
  DataCetakRaporSementara,
  DataNilaiRaporSementara,
  HasilImportNilaiRaporSementara,
  PengaturanPublik,
  PilihanRaporSementara,
  Saklar,
  SemesterRapor,
  Siswa,
  User,
} from "../lib/api";
import { bacaFileNilaiExcel } from "../lib/excel";
import type { FileNilaiExcel } from "../lib/excel";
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
// Pencapaian Kompetensi, tabel KKM + Nilai Angka/Huruf + Keterangan.
// Blok tanda tangan mengikuti referensi Ahmad: Orang Tua/Wali di kiri,
// tempat+tanggal dan Wali Kelas di kanan, lalu Mengetahui Kepala
// Madrasah agak ke tengah-kiri di bawahnya, masing-masing nama wali dan
// kepala diikuti baris "NIP." tanpa garis bawah nama.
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
                  <td class="tengah">${formatAngka(nilai.kkm ?? data.kkm)}</td>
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
          <h1>KEMENTERIAN AGAMA REPUBLIK INDONESIA</h1>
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
          <colgroup>
            <col style="width:14%"><col style="width:47.1%">
            <col style="width:17.5%"><col style="width:21.4%">
          </colgroup>
          <tr>
            <td class="label">No. Absen</td><td class="isi">: ${siswa.no_absen ?? "-"}</td>
            <td class="label-kanan">Kelas</td><td>: ${escapeHtml(siswa.kelas_tampil)}</td>
          </tr>
          <tr>
            <td class="label">Nama Siswa</td><td class="isi">: ${escapeHtml(siswa.nama.toUpperCase())}</td>
            <td class="label-kanan">Semester</td><td>: ${semesterLabel}</td>
          </tr>
          <tr>
            <td class="label">No. Induk</td><td class="isi">: ${escapeHtml(siswa.nis ?? "-")}</td>
            <td class="label-kanan">Tahun Pelajaran</td><td>: ${escapeHtml(data.periode.tahun_ajaran)}</td>
          </tr>
          <tr>
            <td class="label">NISN</td><td class="isi">: ${escapeHtml(siswa.nisn ?? "0")}</td>
            <td></td><td></td>
          </tr>
        </table>
        <table class="nilai">
          <colgroup>
            <col style="width:5%"><col style="width:26%"><col style="width:8%">
            <col style="width:9%"><col style="width:28%"><col style="width:24%">
          </colgroup>
          <thead>
            <tr>
              <th rowspan="2" style="width:5%">NO</th>
              <th rowspan="2" style="width:26%">Mata Pelajaran Program<br>Unggulan</th>
              <th rowspan="2" style="width:8%">KKM</th>
              <th colspan="2">Nilai</th>
              <th rowspan="2" style="width:24%">Keterangan</th>
            </tr>
            <tr>
              <th style="width:9%">Angka</th>
              <th style="width:28%">Huruf</th>
            </tr>
          </thead>
          <tbody>${barisNilai}</tbody>
        </table>
        <table class="ttd">
          <tr>
            <td class="kiri"></td>
            <td class="kanan">${escapeHtml(data.tempat)}, ${tanggalIndonesia(data.tanggal_diberikan)}</td>
          </tr>
          <tr>
            <td class="kiri">Orang Tua/Wali</td>
            <td class="kanan">Wali Kelas</td>
          </tr>
          <tr class="ruang"><td></td><td></td></tr>
          <tr>
            <td class="kiri"><span class="garis-kosong"></span></td>
            <td class="kanan">${
              siswa.wali_kelas_umum
                ? `<strong>${escapeHtml(siswa.wali_kelas_umum)}</strong>`
                : `<span class="garis-kosong"></span>`
            }<br>NIP.</td>
          </tr>
        </table>
        <div class="ttd-kepala">
          Mengetahui<br>
          Kepala Madrasah
          <div class="ruang-kepala"></div>
          <strong>${escapeHtml(data.nama_kepala)}</strong><br>
          NIP.
        </div>
      </section>`;
    })
    .join("");
  jendela.document.write(`<!doctype html>
<html lang="id"><head><meta charset="utf-8">
<title>Rapor Sementara ${escapeHtml(data.nama_sumber)}</title>
<style>
  @page { size: A4 portrait; margin: 10mm; }
  /* border-box di semua elemen + ruang aman kanan 2mm pada section:
     tanpa ini lebar kolom tabel (%) ditambah padding/border sel bisa
     melebihi lebar halaman sehingga garis kanan tabel terpotong saat
     mencetak Scale 100% dengan Margins Default di Chrome. */
  * { box-sizing: border-box; }
  body { font-family: "Times New Roman", Times, serif; color: #000; margin: 0; font-size: 13pt; }
  /* Watermark logo madrasah di tengah halaman, di belakang isi. Elemen img
     position fixed (bukan CSS background) agar tetap tercetak walau
     "background graphics" mati, dan berulang di setiap halaman cetak
     massal. Margin semua sisi 1cm, jadi left 50% tepat di tengah kertas. */
  img.watermark { position: fixed; top: 50%; left: 50%;
    transform: translate(-50%, -50%); width: 120mm; height: auto;
    opacity: 0.1; z-index: 0; pointer-events: none; }
  section.rapor { position: relative; z-index: 1; padding-right: 2mm; }
  .putus { page-break-after: always; }
  .kop { position: relative; text-align: center; border-bottom: 2.5px solid #000;
    padding: 0 92px 6px; margin-bottom: 6px; min-height: 82px; }
  .kop img.logo { position: absolute; left: 0; top: 2px; width: 80px; height: 80px; object-fit: contain; }
  .kop h1 { font-size: 16pt; margin: 0; letter-spacing: 0.2px; white-space: nowrap; }
  .kop h2 { font-size: 15.5pt; margin: 1px 0 3px; }
  .kop p { margin: 0; }
  .kop .alamat { font-size: 10.5pt; font-style: italic; }
  .kop .kontak { font-size: 10pt; }
  .kop .kabupaten { font-size: 13.5pt; font-weight: bold; margin-top: 5px; }
  .kotak-judul { border: 1.5px solid #000; text-align: center; padding: 8px; margin-bottom: 12px; }
  .kotak-judul p { margin: 2px 0; font-size: 14.5pt; font-weight: bold; letter-spacing: 0.4px; }
  /* Kolom kanan identitas (Kelas/Semester/Tahun Pelajaran) mulai di
     61,1% lebar isi, lurus sejajar vertikal dengan tempat+tanggal
     pada kolom Wali Kelas di blok TTD bawah (geser 14mm + kolom kiri
     58% dari sisa lebar). Kolom isi kiri jadi jauh lebih lebar
     (47,1%) agar nama siswa panjang muat tanpa menabrak kolom kanan;
     label kanan 17,5% membuat "Tahun Pelajaran" tetap satu baris. */
  table.identitas { width: 100%; table-layout: fixed; border-collapse: collapse; margin-bottom: 10px; font-size: 12.5pt; }
  table.identitas td { padding: 1px 0; vertical-align: top; }
  table.identitas td.isi { padding-right: 3mm; }
  table.identitas td.label-kanan { white-space: nowrap; }
  /* table-layout fixed: lebar kolom persen dihitung dari lebar tabel
     termasuk padding/border sel, jadi totalnya tidak pernah melebihi
     lebar halaman dan garis kanan selalu utuh di Scale 100%. */
  table.nilai { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12.5pt; }
  table.nilai th, table.nilai td { border: 1px solid #000; padding: 5px 7px; vertical-align: middle; }
  table.nilai th { text-align: center; }
  table.nilai tbody td { height: 26px; }
  table.nilai td.tengah { text-align: center; }
  /* Blok tanda tangan ala referensi: Orang Tua/Wali kiri, Wali Kelas
     kanan, Kepala Madrasah di bawah agak ke tengah-kiri. Nama wali dan
     kepala tanpa garis bawah, diikuti baris NIP. */
  /* Blok TTD digeser ke kanan 14mm agar Orang Tua/Wali tidak mepet
     tepi kiri; lebar dikurangi sebesar itu supaya kolom kanan tetap
     di dalam tepi kanan. */
  table.ttd { width: calc(100% - 14mm); border-collapse: collapse; margin: 20px 0 0 14mm; font-size: 12.5pt; }
  table.ttd td { vertical-align: top; padding: 0; }
  /* Kolom Wali Kelas digeser ke kanan (mulai sekitar 61% lebar isi)
     agar jaraknya proporsional terhadap blok Kepala Madrasah di
     tengah-kiri bawahnya; nama wali panjang tetap muat di kolomnya. */
  table.ttd td.kiri { width: 58%; }
  table.ttd td.kanan { width: 42%; }
  table.ttd tr.ruang td { height: 62px; }
  .ttd-kepala { margin: 10px 0 0 calc(26% + 14mm); font-size: 12.5pt; }
  .ttd-kepala .ruang-kepala { height: 58px; }
  .garis-kosong { display: inline-block; width: 180px; height: 15px;
    border-bottom: 1.5px solid #000; }
</style></head><body><img class="watermark" src="${LOGO_KOP_URL}" alt="">${halaman}${SKRIP_CETAK}</body></html>`);
  jendela.document.close();
}

type IsianNilaiSementara = { harian: string; ujian: string; akhir: string };

// Tebakan awal pemetaan kolom Excel ke mapel aplikasi dari kemiripan
// nama, termasuk ejaan yang biasa dipakai di daftar nilai ASAS:
// AMTSILATI ~ Amtsilaty, AL-QUR'AN ~ Tartilul Qur'an, B. ARAB ~
// Intensif Bahasa Arab, B. INGGRIS ~ Intensif Bahasa Inggris. Tebakan
// selalu bisa diubah pengguna lewat dropdown sebelum pratinjau.
function normalisasiNamaMapel(teks: string): string {
  return teks
    .replace(/['’`]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function skorKemiripanMapel(label: string, namaMapel: string): number {
  const a = normalisasiNamaMapel(label);
  const b = normalisasiNamaMapel(namaMapel);
  if (!a || !b) return 0;
  if (a === b) return 100;
  const kelompokSinonim: string[][] = [
    ["AMTSILAT"],
    ["QURAN", "TARTIL"],
    ["ARAB"],
    ["INGGRIS", "ENGLISH"],
    ["FIQIH", "FIQH"],
  ];
  for (const kelompok of kelompokSinonim) {
    const labelCocok = kelompok.some((kata) => a.includes(kata));
    const mapelCocok = kelompok.some((kata) => b.includes(kata));
    if (labelCocok && mapelCocok) return 90;
  }
  if (b.includes(a) || a.includes(b)) return 80;
  const tokenA = new Set(a.split(" "));
  const tokenB = new Set(b.split(" "));
  const sama = [...tokenA].filter((token) => tokenB.has(token)).length;
  return sama === 0 ? 0 : Math.round((sama / Math.max(tokenA.size, tokenB.size)) * 60);
}

function tebakPemetaanImport(
  kolom: FileNilaiExcel["kolom"],
  mapelAktif: PilihanRaporSementara["mapel"],
): Record<string, string> {
  const pasangan: Array<{ kunci: string; mapelId: number; skor: number }> = [];
  for (const item of kolom) {
    for (const mapel of mapelAktif) {
      const skor = skorKemiripanMapel(item.label, mapel.nama);
      if (skor >= 50) pasangan.push({ kunci: item.kunci, mapelId: mapel.id, skor });
    }
  }
  pasangan.sort((x, y) => y.skor - x.skor);
  const hasil: Record<string, string> = {};
  const mapelTerpakai = new Set<number>();
  for (const item of kolom) hasil[item.kunci] = "";
  for (const pasanganItem of pasangan) {
    if (hasil[pasanganItem.kunci] || mapelTerpakai.has(pasanganItem.mapelId)) {
      continue;
    }
    hasil[pasanganItem.kunci] = String(pasanganItem.mapelId);
    mapelTerpakai.add(pasanganItem.mapelId);
  }
  return hasil;
}

function DaftarMasalahImport({
  judul,
  baris,
}: {
  judul: string;
  baris: string[];
}) {
  if (baris.length === 0) return null;
  return (
    <details className="mt-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
      <summary className="cursor-pointer text-sm font-semibold text-amber-900">
        {judul} ({baris.length})
      </summary>
      <ul className="mt-2 max-h-56 space-y-1 overflow-y-auto text-sm leading-6 text-amber-900">
        {baris.map((teks, indeks) => (
          <li key={indeks}>{teks}</li>
        ))}
      </ul>
    </details>
  );
}

// Import nilai dari Excel (mis. daftar nilai ASAS): file dibaca di
// browser, kolom nilai dipetakan ke mapel, server memberi pratinjau
// pencocokan nama siswa + kelas umum sebelum apa pun disimpan. Nilai
// ditulis sebagai nilai akhir langsung periode terpilih; nilai kosong
// dilewati dan tidak menghapus nilai lama.
function KartuImportNilaiSementara({
  pilihan,
  periodeQuery,
  importExcelAktif,
  onError,
  onSukses,
  onSelesaiImport,
}: {
  pilihan: PilihanRaporSementara;
  periodeQuery: string;
  importExcelAktif: boolean;
  onError: (pesan: string) => void;
  onSukses: (pesan: string) => void;
  onSelesaiImport: () => void;
}) {
  const [namaFile, setNamaFile] = useState("");
  const [fileNilai, setFileNilai] = useState<FileNilaiExcel | null>(null);
  const [pemetaan, setPemetaan] = useState<Record<string, string>>({});
  const [pemetaanFiqih, setPemetaanFiqih] = useState<Record<string, string>>({});
  const [hasil, setHasil] = useState<{
    jenis: "pratinjau" | "selesai";
    data: HasilImportNilaiRaporSementara;
  } | null>(null);
  const [sibuk, setSibuk] = useState<"" | "baca" | "pratinjau" | "import">("");

  const mapelAktif = pilihan.mapel.filter((item) => item.aktif);
  const paramsPeriode = new URLSearchParams(periodeQuery);
  const labelPeriode = `${paramsPeriode.get("tahun_ajaran") ?? ""} semester ${
    paramsPeriode.get("semester") === "genap" ? "Genap" : "Ganjil"
  }`;
  const adaPemetaan = Object.values(pemetaan).some((nilai) => nilai !== "");

  // Pratinjau lama tidak berlaku lagi bila periode diganti.
  useEffect(() => {
    setHasil(null);
  }, [periodeQuery]);

  async function pilihFile(file: File | undefined) {
    if (!file || sibuk) return;
    if (file.size > 5 * 1024 * 1024) {
      onError("File Excel lebih dari 5 MB. Periksa kembali file-nya.");
      return;
    }
    setSibuk("baca");
    onError("");
    onSukses("");
    setHasil(null);
    try {
      const terbaca = await bacaFileNilaiExcel(file);
      setNamaFile(file.name);
      setFileNilai(terbaca);
      setPemetaan(tebakPemetaanImport(terbaca.kolom, mapelAktif));
      // Kolom berpasangan JILID: baris "Fiqih Junior" dipetakan ke mapel
      // Fiqih Junior (tebakan nama); kosong bila mapel itu belum ada.
      const mapelFiqih = mapelAktif.find((item) =>
        ["FIQIH JUNIOR", "FIQH JUNIOR"].includes(normalisasiNamaMapel(item.nama)),
      );
      const fiqihBaru: Record<string, string> = {};
      // File berkolom FIQIH JUNIOR tersendiri: kolom itu dipetakan
      // sebagai mapel sendiri (tebakan nama di atas), jalur label
      // JILID lama tidak dipakai agar tidak bentrok/duplikat.
      const adaKolomFiqih = terbaca.kolom.some(
        (kolom) => kolom.kolom_fiqih_junior,
      );
      for (const kolom of terbaca.kolom) {
        if (kolom.ada_jilid && !adaKolomFiqih)
          fiqihBaru[kolom.kunci] = mapelFiqih ? String(mapelFiqih.id) : "";
      }
      setPemetaanFiqih(fiqihBaru);
    } catch (err) {
      setNamaFile("");
      setFileNilai(null);
      setPemetaan({});
      setPemetaanFiqih({});
      onError(err instanceof Error ? err.message : "File Excel gagal dibaca.");
    } finally {
      setSibuk("");
    }
  }

  function muatanImport() {
    if (!fileNilai) return null;
    const adaKolomFiqih = fileNilai.kolom.some(
      (kolom) => kolom.kolom_fiqih_junior,
    );
    return {
      tahun_ajaran: paramsPeriode.get("tahun_ajaran"),
      semester: paramsPeriode.get("semester"),
      pemetaan: fileNilai.kolom.map((kolom) => ({
        kunci: kolom.kunci,
        label: kolom.label,
        mapel_id: pemetaan[kolom.kunci] ? Number(pemetaan[kolom.kunci]) : null,
        ada_jilid: Boolean(kolom.ada_jilid),
        kolom_fiqih_junior: Boolean(kolom.kolom_fiqih_junior),
        mapel_fiqih_id:
          kolom.ada_jilid && !adaKolomFiqih && pemetaanFiqih[kolom.kunci]
            ? Number(pemetaanFiqih[kolom.kunci])
            : null,
      })),
      baris: fileNilai.baris,
    };
  }

  async function pratinjau() {
    const muatan = muatanImport();
    if (!muatan || sibuk) return;
    setSibuk("pratinjau");
    onError("");
    onSukses("");
    try {
      const data = await api<HasilImportNilaiRaporSementara>(
        "/api/rapor-sementara/import-nilai/pratinjau",
        { method: "POST", body: JSON.stringify(muatan) },
      );
      setHasil({ jenis: "pratinjau", data });
    } catch (err) {
      setHasil(null);
      onError(err instanceof Error ? err.message : "Pratinjau import gagal.");
    } finally {
      setSibuk("");
    }
  }

  async function jalankanImport() {
    const muatan = muatanImport();
    if (!muatan || !hasil || hasil.jenis !== "pratinjau" || sibuk) return;
    const jumlah = hasil.data.ringkasan.nilai_akan_disimpan;
    if (jumlah === 0) {
      onError("Tidak ada nilai yang akan disimpan. Periksa pemetaan kolom dan daftar masalah pada pratinjau.");
      return;
    }
    if (
      !window.confirm(
        `Simpan ${jumlah} nilai dari file ini ke periode ${labelPeriode}? Nilai kosong dilewati dan tidak menghapus nilai lama.`,
      )
    ) {
      return;
    }
    setSibuk("import");
    onError("");
    onSukses("");
    try {
      const data = await api<HasilImportNilaiRaporSementara>(
        "/api/rapor-sementara/import-nilai",
        { method: "POST", body: JSON.stringify(muatan) },
      );
      setHasil({ jenis: "selesai", data });
      onSukses(
        data.message ??
          `${data.tersimpan ?? jumlah} nilai tersimpan. Nilai yang sama tampil di menu Rapor dan langsung dipakai cetakan sementara.`,
      );
      onSelesaiImport();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Import nilai gagal.");
    } finally {
      setSibuk("");
    }
  }

  const ringkasan = hasil?.data.ringkasan;
  const adaKolomFiqihJunior = Boolean(
    fileNilai?.kolom.some((kolom) => kolom.kolom_fiqih_junior),
  );

  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <h4 className="text-sm font-bold text-gray-900">Import Nilai dari Excel</h4>
      <p className="mt-1 text-sm leading-6 text-gray-600">
        Untuk daftar nilai yang sudah matang, misalnya nilai ASAS: pilih
        file Excel-nya, periksa pemetaan kolom ke mapel, lihat pratinjau
        pencocokan nama siswa dan kelas umum, baru simpan. Nilai masuk ke
        periode <strong className="text-gray-900">{labelPeriode}</strong>{" "}
        sebagai nilai akhir langsung. Nilai kosong di Excel dilewati dan
        tidak menghapus nilai lama. Kolom{" "}
        <strong>FIQIH JUNIOR</strong> tersendiri dibaca sebagai mapel
        Fiqih Junior anak non muqim; pada file lama tanpa kolom itu,
        baris yang kolom JILID-nya berlabel <strong>Fiqih Junior</strong>{" "}
        nilainya masuk mapel Fiqih Junior dan baris lain tetap Amtsilaty;
        tanda &ldquo;-&rdquo; dianggap kosong.
      </p>
      {pilihan.pakai_bobot ? (
        <p className="mt-3 rounded-xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          Saklar bobot periode ini sedang <strong>hidup</strong>. Nilai
          import tetap disimpan sebagai nilai akhir langsung, tetapi
          cetakan rapor memakai bobot Harian : Ujian sehingga nilai ini
          belum tampil di cetakan sampai saklar bobot dimatikan di menu
          Rapor &gt; Pengaturan periode ini.
        </p>
      ) : null}
      {!importExcelAktif ? (
        <p className="mt-3 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Fitur import Excel sedang dimatikan di Pengaturan. Hubungi admin
          untuk mengaktifkannya; input nilai manual di bawah tetap bisa
          dipakai.
        </p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            <label
              className={`${tombolKedua} inline-flex min-h-11 cursor-pointer items-center ${
                sibuk ? "pointer-events-none opacity-60" : ""
              }`}
            >
              {sibuk === "baca" ? "Membaca file..." : "Pilih file Excel nilai"}
              <input
                type="file"
                accept=".xlsx,.xls"
                className="hidden"
                disabled={Boolean(sibuk)}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  void pilihFile(file);
                }}
              />
            </label>
            {namaFile && fileNilai ? (
              <span className="text-sm text-gray-600">
                <strong className="text-gray-900">{namaFile}</strong> —{" "}
                {fileNilai.baris.length} baris siswa, {fileNilai.kolom.length}{" "}
                kolom nilai terbaca.
              </span>
            ) : null}
          </div>

          {fileNilai ? (
            <>
              <h5 className="mt-4 text-sm font-bold text-gray-900">
                Pemetaan kolom Excel ke mapel
              </h5>
              <div className="mt-2 space-y-2">
                {fileNilai.kolom.map((kolom) => {
                  const terpilih = pemetaan[kolom.kunci] ?? "";
                  const mapelTerpilih = mapelAktif.find(
                    (item) => String(item.id) === terpilih,
                  );
                  const terpakaiDiLain = new Set(
                    Object.entries(pemetaan)
                      .filter(([kunci, nilai]) => kunci !== kolom.kunci && nilai)
                      .map(([, nilai]) => nilai),
                  );
                  return (
                    <div
                      key={kolom.kunci}
                      className="grid items-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 sm:grid-cols-[1fr_auto_1fr]"
                    >
                      <span className="text-sm font-semibold text-gray-900">
                        {kolom.label}
                      </span>
                      <span className="hidden text-gray-400 sm:block">→</span>
                      <div>
                        <select
                          className={inputClass}
                          value={terpilih}
                          aria-label={`Mapel untuk kolom ${kolom.label}`}
                          onChange={(event) => {
                            setPemetaan((lama) => ({
                              ...lama,
                              [kolom.kunci]: event.target.value,
                            }));
                            setHasil(null);
                          }}
                        >
                          <option value="">Lewati kolom ini</option>
                          {mapelAktif.map((item) => (
                            <option
                              key={item.id}
                              value={item.id}
                              disabled={terpakaiDiLain.has(String(item.id))}
                            >
                              {item.nama}
                              {!item.tampil_sementara
                                ? " (saklar sementara mati)"
                                : ""}
                            </option>
                          ))}
                        </select>
                        {mapelTerpilih && !mapelTerpilih.tampil_sementara ? (
                          <p className="mt-1 text-xs leading-5 text-amber-700">
                            Saklar mapel ini mati di kedua set, jadi nilainya
                            tersimpan tetapi tidak tampil di cetakan Rapor
                            Sementara sampai saklarnya dihidupkan di tab
                            Cetak Rapor.
                          </p>
                        ) : null}
                        {kolom.kolom_fiqih_junior ? (
                          <p className="mt-1 text-xs leading-5 text-gray-500">
                            Kolom khusus nilai Fiqih Junior anak non muqim
                            — dipetakan sebagai mapel sendiri, tidak masuk
                            Amtsilaty.
                            {!terpilih
                              ? " Bila mapel Fiqih Junior belum ada, tambahkan dulu di menu Kelompok & Mapel lalu pilih di sini, atau kolom ini dilewati."
                              : ""}
                          </p>
                        ) : null}
                        {kolom.ada_jilid && adaKolomFiqihJunior ? (
                          <p className="mt-1 text-xs leading-5 text-gray-500">
                            File ini sudah punya kolom FIQIH JUNIOR
                            tersendiri, jadi label JILID tidak dipakai
                            lagi untuk Fiqih Junior.
                          </p>
                        ) : null}
                        {kolom.ada_jilid && !adaKolomFiqihJunior ? (
                          <div className="mt-2">
                            <label
                              className="text-xs font-semibold text-gray-700"
                              htmlFor={`fiqih-${kolom.kunci}`}
                            >
                              Baris berlabel Fiqih Junior (non muqim) →
                            </label>
                            <select
                              id={`fiqih-${kolom.kunci}`}
                              className={`${inputClass} mt-1`}
                              value={pemetaanFiqih[kolom.kunci] ?? ""}
                              aria-label={`Mapel Fiqih Junior untuk kolom ${kolom.label}`}
                              onChange={(event) => {
                                setPemetaanFiqih((lama) => ({
                                  ...lama,
                                  [kolom.kunci]: event.target.value,
                                }));
                                setHasil(null);
                              }}
                            >
                              <option value="">Belum dipilih — nilai Fiqih Junior ditahan</option>
                              {mapelAktif.map((item) => (
                                <option
                                  key={item.id}
                                  value={item.id}
                                  disabled={
                                    terpilih === String(item.id) ||
                                    terpakaiDiLain.has(String(item.id))
                                  }
                                >
                                  {item.nama}
                                </option>
                              ))}
                            </select>
                            {!pemetaanFiqih[kolom.kunci] ? (
                              <p className="mt-1 text-xs leading-5 text-amber-700">
                                Bila file mempunyai baris Fiqih Junior,
                                tambahkan dulu mapel <strong>Fiqih Junior</strong>{" "}
                                di menu Kelompok &amp; Mapel lalu pilih di
                                sini. Selama belum dipilih, nilai Fiqih
                                Junior ditahan dan tidak dimasukkan ke
                                Amtsilaty.
                              </p>
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
              {mapelAktif.length === 0 ? (
                <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
                  Belum ada mata pelajaran aktif. Tambahkan dulu mapelnya di
                  menu Kelompok &amp; Mapel, lalu pilih file ini lagi.
                </p>
              ) : null}
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  type="button"
                  className={`${tombolKedua} min-h-11`}
                  disabled={!adaPemetaan || Boolean(sibuk)}
                  onClick={pratinjau}
                >
                  {sibuk === "pratinjau" ? "Memeriksa..." : "Lihat pratinjau"}
                </button>
                {hasil?.jenis === "pratinjau" ? (
                  <button
                    type="button"
                    className={`${tombolUtama} min-h-11`}
                    disabled={
                      Boolean(sibuk) ||
                      hasil.data.ringkasan.nilai_akan_disimpan === 0
                    }
                    onClick={jalankanImport}
                  >
                    {sibuk === "import"
                      ? "Menyimpan..."
                      : `Simpan ${hasil.data.ringkasan.nilai_akan_disimpan} nilai`}
                  </button>
                ) : null}
              </div>
            </>
          ) : null}

          {hasil && ringkasan ? (
            <div className="mt-4">
              <h5 className="text-sm font-bold text-gray-900">
                {hasil.jenis === "pratinjau"
                  ? "Pratinjau sebelum simpan"
                  : "Hasil import"}
              </h5>
              <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                {[
                  ["Baris terbaca", ringkasan.baris_terbaca],
                  ["Siswa cocok", ringkasan.siswa_cocok],
                  [
                    hasil.jenis === "pratinjau"
                      ? "Nilai akan disimpan"
                      : "Nilai tersimpan",
                    hasil.jenis === "pratinjau"
                      ? ringkasan.nilai_akan_disimpan
                      : (hasil.data.tersimpan ?? ringkasan.nilai_akan_disimpan),
                  ],
                  ["Nilai kosong dilewati", ringkasan.nilai_kosong_dilewati],
                ].map(([label, jumlah]) => (
                  <div
                    key={String(label)}
                    className="rounded-xl bg-gray-50 px-3 py-2.5"
                  >
                    <span className="block text-lg font-bold text-gray-900">
                      {jumlah}
                    </span>
                    <span className="text-gray-600">{label}</span>
                  </div>
                ))}
              </div>
              {hasil.data.per_mapel.length > 0 ? (
                <ul className="mt-2 space-y-1 text-sm leading-6 text-gray-600">
                  {hasil.data.per_mapel.map((item) => (
                    <li key={item.mapel_id}>
                      Kolom <strong className="text-gray-900">{item.kolom}</strong>{" "}
                      → {item.mapel_nama}:{" "}
                      <strong className="text-gray-900">{item.jumlah}</strong>{" "}
                      nilai
                    </li>
                  ))}
                </ul>
              ) : null}
              {hasil.data.peringatan.map((teks, indeks) => (
                <p
                  key={indeks}
                  className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900"
                >
                  {teks}
                </p>
              ))}
              <DaftarMasalahImport
                judul="Nama tidak ditemukan — tidak disimpan"
                baris={hasil.data.tidak_ditemukan.map(
                  (item) =>
                    `Baris ${item.baris}: ${item.nama} (${item.kelas_umum || "kelas kosong"}) — ${item.pesan}`,
                )}
              />
              <DaftarMasalahImport
                judul="Nama cocok tetapi kelas umum beda — tidak disimpan"
                baris={hasil.data.kelas_beda.map(
                  (item) =>
                    `Baris ${item.baris}: ${item.nama} — di Excel kelas ${item.kelas_umum || "(kosong)"}, di aplikasi kelas ${item.kelas_aplikasi}. Perbaiki kelasnya di Excel atau di Data Siswa, lalu import lagi.`,
                )}
              />
              <DaftarMasalahImport
                judul="Nama dan kelas dobel di file — tidak disimpan"
                baris={hasil.data.duplikat.map(
                  (item) =>
                    `${item.nama} (${item.kelas_umum || "kelas kosong"}) muncul di baris ${item.baris.join(", ")}. Sisakan satu baris saja lalu import lagi.`,
                )}
              />
              <DaftarMasalahImport
                judul="Nilai Fiqih Junior ditahan — tidak dimasukkan ke Amtsilaty"
                baris={(hasil.data.fiqih_ditahan ?? []).map(
                  (item) =>
                    `Baris ${item.baris}: ${item.nama} (${item.kelas_umum}), nilai Fiqih Junior ${item.nilai} — tambahkan/pilih mapel Fiqih Junior pada pemetaan, atau pindahkan nilai ini ke kolom FIQIH JUNIOR, lalu import lagi. Nilai ini tidak dimasukkan ke Amtsilaty.`,
                )}
              />
              <DaftarMasalahImport
                judul="Nilai bermasalah — nilai ini saja yang tidak disimpan"
                baris={hasil.data.nilai_bermasalah.map(
                  (item) =>
                    `Baris ${item.baris}: ${item.nama} (${item.kelas_umum}), kolom ${item.kolom} berisi "${item.nilai}" — ${item.pesan}`,
                )}
              />
              {hasil.jenis === "pratinjau" &&
              ringkasan.nilai_akan_disimpan > 0 ? (
                <p className="mt-2 text-sm leading-6 text-gray-600">
                  Periksa daftar masalah di atas. Bila sudah benar, ketuk{" "}
                  <strong className="text-gray-900">
                    Simpan {ringkasan.nilai_akan_disimpan} nilai
                  </strong>
                  . Baris bermasalah tidak ikut tersimpan dan bisa
                  diperbaiki lalu diimport ulang — import ulang memperbarui
                  nilai yang sama, tidak menggandakan.
                </p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

// Tab Input Nilai: datanya satu sumber dengan menu Rapor lama, jadi nilai
// yang diisi di sini langsung tampil di Rapor lama dan di cetakan
// sementara. Deskripsi tidak diisi di sini dan tidak pernah terhapus oleh
// simpan dari tab ini (server mempertahankannya).
function TabInputNilaiSementara({
  pilihan,
  periodeQuery,
  importExcelAktif,
  onError,
  onSukses,
}: {
  pilihan: PilihanRaporSementara;
  periodeQuery: string;
  importExcelAktif: boolean;
  onError: (pesan: string) => void;
  onSukses: (pesan: string) => void;
}) {
  const [kelasUmumId, setKelasUmumId] = useState<number | null>(null);
  const [mapelId, setMapelId] = useState<number | null>(null);
  const [baris, setBaris] = useState<BarisNilaiRapor[]>([]);
  const [isian, setIsian] = useState<Record<number, IsianNilaiSementara>>({});
  const [pakaiBobot, setPakaiBobot] = useState(pilihan.pakai_bobot);
  const [bobotHarian, setBobotHarian] = useState(60);
  const [bobotUjian, setBobotUjian] = useState(40);
  const [kkm, setKkm] = useState(pilihan.pengaturan.kkm);
  const [memuat, setMemuat] = useState(false);
  const [menyimpan, setMenyimpan] = useState(false);

  const muat = useCallback(async () => {
    if (!kelasUmumId || !mapelId) {
      setBaris([]);
      setIsian({});
      return;
    }
    setMemuat(true);
    onError("");
    try {
      const data = await api<DataNilaiRaporSementara>(
        `/api/rapor-sementara/nilai?kelas_umum_id=${kelasUmumId}&mapel_id=${mapelId}&${periodeQuery}`,
      );
      setBaris(data.baris);
      setPakaiBobot(data.pengaturan.pakai_bobot);
      setBobotHarian(data.pengaturan.bobot_harian);
      setBobotUjian(data.pengaturan.bobot_ujian);
      setKkm(data.kkm);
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
            },
          ]),
        ),
      );
    } catch (err) {
      onError(err instanceof Error ? err.message : "Daftar nilai gagal dimuat.");
    } finally {
      setMemuat(false);
    }
  }, [kelasUmumId, mapelId, periodeQuery, onError]);

  useEffect(() => {
    muat();
  }, [muat]);

  const kotor = useMemo(
    () =>
      baris.some((row) => {
        const isi = isian[row.id];
        if (!isi) return false;
        const sama = (teks: string, nilai: number | null) =>
          teks.trim() === (nilai === null ? "" : String(nilai));
        return pakaiBobot
          ? !sama(isi.harian, row.nilai_harian) || !sama(isi.ujian, row.nilai_ujian)
          : !sama(isi.akhir, row.nilai_akhir_langsung);
      }),
    [baris, isian, pakaiBobot],
  );

  function gantiPilihan(aksi: () => void) {
    if (
      kotor &&
      !window.confirm(
        "Ada nilai yang belum disimpan. Pindah pilihan akan membuang isian itu. Lanjutkan?",
      )
    ) {
      return;
    }
    aksi();
  }

  const ringkasan = useMemo(() => {
    let terisi = 0;
    let sebagian = 0;
    let kosong = 0;
    for (const row of baris) {
      const isi = isian[row.id];
      if (!pakaiBobot) {
        if (isi?.akhir.trim()) terisi += 1;
        else kosong += 1;
        continue;
      }
      const adaHarian = Boolean(isi?.harian.trim());
      const adaUjian = Boolean(isi?.ujian.trim());
      if (adaHarian && adaUjian) terisi += 1;
      else if (adaHarian || adaUjian) sebagian += 1;
      else kosong += 1;
    }
    return { terisi, sebagian, kosong };
  }, [baris, isian, pakaiBobot]);

  function ubahIsian(id: number, kunci: keyof IsianNilaiSementara, nilai: string) {
    setIsian((lama) => ({
      ...lama,
      [id]: {
        ...(lama[id] ?? { harian: "", ujian: "", akhir: "" }),
        [kunci]: nilai,
      },
    }));
  }

  function akhirTampil(isi: IsianNilaiSementara): number | null {
    const angka = (teks: string) =>
      teks.trim() && Number.isFinite(Number(teks.replace(",", ".")))
        ? Number(teks.replace(",", "."))
        : null;
    if (!pakaiBobot) {
      const akhir = angka(isi.akhir);
      return akhir === null ? null : Math.round(akhir * 10) / 10;
    }
    const harian = angka(isi.harian);
    const ujian = angka(isi.ujian);
    if (harian === null || ujian === null) return null;
    return Math.round(((harian * bobotHarian + ujian * bobotUjian) / 100) * 10) / 10;
  }

  async function simpan() {
    if (!kelasUmumId || !mapelId || menyimpan) return;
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
      const params = new URLSearchParams(periodeQuery);
      const data = await api<{ ok: boolean; message: string }>(
        "/api/rapor-sementara/nilai",
        {
          method: "PUT",
          body: JSON.stringify({
            kelas_umum_id: kelasUmumId,
            mapel_id: mapelId,
            tahun_ajaran: params.get("tahun_ajaran"),
            semester: params.get("semester"),
            // Hanya kolom mode aktif yang dikirim; deskripsi dan kolom
            // mode lain dipertahankan server apa adanya.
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
                  }
                : {
                    siswa_id: row.id,
                    nilai_akhir_langsung: isian[row.id]?.akhir.trim()
                      ? Number(isian[row.id].akhir.replace(",", "."))
                      : null,
                  },
            ),
          }),
        },
      );
      onSukses(
        `${data.message} Nilai yang sama tampil di menu Rapor dan langsung dipakai cetakan sementara di tab Cetak Rapor.`,
      );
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
    <div className="space-y-4">
      <KartuImportNilaiSementara
        pilihan={pilihan}
        periodeQuery={periodeQuery}
        importExcelAktif={importExcelAktif}
        onError={onError}
        onSukses={onSukses}
        onSelesaiImport={() => void muat()}
      />
    <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
      <h4 className="mb-3 text-sm font-bold text-gray-900">
        Input Nilai Manual per Kelas Umum
      </h4>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass}>Kelas Umum</label>
          <select
            className={inputClass}
            value={kelasUmumId ?? ""}
            onChange={(event) =>
              gantiPilihan(() =>
                setKelasUmumId(event.target.value ? Number(event.target.value) : null),
              )
            }
          >
            <option value="">— Pilih kelas umum —</option>
            {pilihan.kelas_umum.map((item) => (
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
              gantiPilihan(() =>
                setMapelId(event.target.value ? Number(event.target.value) : null),
              )
            }
          >
            <option value="">— Pilih mapel —</option>
            {pilihan.mapel
              .filter((item) => item.tampil_sementara)
              .map((item) => (
                <option key={item.id} value={item.id}>
                  {item.nama}
                  {item.tampil_non_muqim && !item.tampil_umum
                    ? " (khusus Non Muqim)"
                    : item.tampil_umum && !item.tampil_non_muqim
                      ? " (Umum saja)"
                      : ""}
                </option>
              ))}
          </select>
        </div>
      </div>
      <p className="mt-3 text-sm leading-6 text-gray-600">
        Daftar berisi siswa aktif kelas umum ini urut abjad; kelompok tiap
        siswa tampil sebagai keterangan dan siswa Non Muqim berlabel
        khusus. Mapel yang hidup di minimal satu set saklar (Umum atau
        Khusus Non Muqim) bisa dipilih di sini — atur saklarnya di tab
        Cetak Rapor.{" "}
        {pakaiBobot ? (
          <>
            Mode bobot hidup: isi Harian dan Ujian, nilai akhir dihitung
            bobot {bobotHarian}:{bobotUjian}.
          </>
        ) : (
          <>
            Saklar bobot mati: isi <strong>Nilai Akhir</strong> langsung
            sesuai nilai yang sudah matang/fix.
          </>
        )}{" "}
        KKM mapel ini {formatAngka(kkm)} (diatur per mapel di kartu Saklar
        Mapel tab Cetak Rapor): nilai mencapai KKM berpenanda Tuntas, di
        bawahnya Tidak Tuntas, kosong berarti belum dipelajari — sama seperti
        cetakannya. Deskripsi tetap diisi di menu Rapor dan tidak terhapus
        oleh simpan di sini.
      </p>

      {!kelasUmumId || !mapelId ? (
        <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Pilih kelas umum dan mapel untuk mulai mengisi nilai.
          {pilihan.mapel.every((item) => !item.tampil_sementara)
            ? " Semua mapel sedang dimatikan saklarnya di kedua set; hidupkan minimal satu di tab Cetak Rapor."
            : ""}
        </p>
      ) : memuat ? (
        <p className="mt-4 text-sm text-gray-500">Memuat daftar siswa...</p>
      ) : baris.length === 0 ? (
        <p className="mt-4 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Kelas umum ini belum punya siswa aktif. Periksa kelas umum siswa
          di menu Data Siswa.
        </p>
      ) : (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-gray-200">
            <table
              className={`${pakaiBobot ? "min-w-[640px]" : "min-w-[540px]"} w-full text-left text-sm`}
            >
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="sticky left-0 z-10 w-10 bg-gray-50 px-2 py-2.5 text-center">
                    No
                  </th>
                  <th className="sticky left-10 z-10 min-w-36 max-w-44 bg-gray-50 px-2 py-2.5">
                    Nama Siswa
                  </th>
                  <th className="px-2 py-2.5">Kelompok</th>
                  {pakaiBobot ? (
                    <>
                      <th className="px-2 py-2.5 text-center">Harian</th>
                      <th className="px-2 py-2.5 text-center">Ujian</th>
                      <th className="px-2 py-2.5 text-center">Akhir</th>
                    </>
                  ) : (
                    <th className="px-2 py-2.5 text-center">Nilai Akhir</th>
                  )}
                  <th className="px-2 py-2.5 text-center">Keterangan</th>
                </tr>
              </thead>
              <tbody>
                {baris.map((row, indeks) => {
                  const isi = isian[row.id] ?? { harian: "", ujian: "", akhir: "" };
                  const akhir = akhirTampil(isi);
                  const keterangan =
                    akhir === null || akhir <= 0
                      ? {
                          teks: "Belum dipelajari",
                          kelas: "bg-gray-100 text-gray-600",
                        }
                      : akhir >= kkm
                        ? { teks: "Tuntas", kelas: "bg-green-100 text-green-800" }
                        : {
                            teks: "Tidak Tuntas",
                            kelas: "bg-red-100 text-red-800",
                          };
                  return (
                    <tr key={row.id} className="border-t border-gray-100">
                      <td className="sticky left-0 z-10 bg-white px-2 py-2 text-center text-gray-500">
                        {indeks + 1}
                      </td>
                      <td className="sticky left-10 z-10 max-w-44 bg-white px-2 py-2">
                        <span className="block truncate font-medium text-gray-900">
                          {row.nama}
                        </span>
                        {row.non_muqim ? (
                          <span className="mt-0.5 inline-flex rounded-full bg-teal-100 px-2 py-0.5 text-[11px] font-semibold text-teal-800">
                            Non Muqim
                          </span>
                        ) : null}
                        {row.kelompok_nama ? (
                          <span className="block truncate text-xs text-gray-500">
                            {row.kelompok_nama}
                          </span>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-gray-600">
                        {row.kelompok_nama ?? "—"}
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
                            {akhir === null ? "—" : formatAngka(akhir)}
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
                      <td className="whitespace-nowrap px-2 py-2 text-center">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${keterangan.kelas}`}
                        >
                          {keterangan.teks}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="sticky bottom-0 mt-4 flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white/95 px-4 py-3 shadow-sm backdrop-blur">
            <p className="text-sm text-gray-600">
              <strong className="text-gray-900">{ringkasan.terisi}</strong> terisi
              {pakaiBobot ? <> · {ringkasan.sebagian} sebagian</> : null} ·{" "}
              {ringkasan.kosong} kosong dari {baris.length} siswa
              {kotor ? (
                <span className="font-semibold text-amber-700">
                  {" "}
                  · belum disimpan
                </span>
              ) : null}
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
    </div>
  );
}


// Satu set saklar mapel (Umum atau Khusus Non Muqim) pada kartu Saklar
// Mapel; kedua set disimpan bersama oleh satu tombol simpan.
function BagianSaklarMapel({
  judul,
  keterangan,
  mapelAktif,
  mapelMati,
  kkmPerMapel,
  bolehAtur,
  onUbah,
  onUbahKkm,
}: {
  judul: string;
  keterangan: string;
  mapelAktif: PilihanRaporSementara["mapel"];
  mapelMati: number[];
  // Satu KKM per mapel untuk kedua set; kotak yang sama tampil di set
  // mana pun mapel itu saklarnya hidup, isinya selalu sama.
  kkmPerMapel: Record<number, string>;
  bolehAtur: boolean;
  onUbah: (mati: number[]) => void;
  onUbahKkm: (mapelId: number, nilai: string) => void;
}) {
  const jumlahTampil = mapelAktif.filter(
    (item) => !mapelMati.includes(item.id),
  ).length;
  return (
    <div className="mt-4">
      <h5 className="text-sm font-bold text-gray-900">{judul}</h5>
      <p className="mt-0.5 text-sm leading-6 text-gray-600">
        {keterangan}{" "}
        <strong className="text-gray-900">
          {jumlahTampil} dari {mapelAktif.length} mapel tampil.
        </strong>
      </p>
      {mapelAktif.length === 0 ? (
        <p className="mt-2 rounded-xl bg-gray-50 px-4 py-3 text-sm text-gray-600">
          Belum ada mata pelajaran aktif. Tambahkan dulu di menu Kelompok
          &amp; Mapel.
        </p>
      ) : (
        <ul className="mt-2 divide-y divide-gray-100 rounded-xl border border-gray-200">
          {mapelAktif.map((item) => {
            const hidup = !mapelMati.includes(item.id);
            return (
              <li
                key={item.id}
                className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2.5 sm:px-4"
              >
                <span
                  className={`min-w-0 flex-1 basis-32 truncate text-sm ${
                    hidup
                      ? "font-medium text-gray-900"
                      : "text-gray-400 line-through"
                  }`}
                >
                  {item.nama}
                </span>
                {hidup ? (
                  <label className="flex shrink-0 items-center gap-1.5 text-xs font-semibold text-gray-600">
                    KKM
                    <input
                      className="w-16 rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-center text-base text-gray-900 outline-none transition focus:border-yellow-500 focus:ring-2 focus:ring-yellow-100 disabled:opacity-50"
                      inputMode="decimal"
                      value={kkmPerMapel[item.id] ?? String(item.kkm)}
                      onChange={(event) => onUbahKkm(item.id, event.target.value)}
                      disabled={!bolehAtur}
                      aria-label={`KKM ${item.nama} (set ${judul})`}
                    />
                  </label>
                ) : null}
                <span
                  className={`hidden text-xs font-semibold sm:inline ${
                    hidup ? "text-green-700" : "text-gray-400"
                  }`}
                >
                  {hidup ? "Tampil" : "Tidak tampil"}
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hidup}
                  aria-label={`${judul} — tampil di Rapor Sementara: ${item.nama}`}
                  disabled={!bolehAtur}
                  onClick={() =>
                    onUbah(
                      hidup
                        ? [...mapelMati, item.id]
                        : mapelMati.filter((id) => id !== item.id),
                    )
                  }
                  className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:opacity-50 ${
                    hidup ? "bg-green-600" : "bg-gray-300"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${
                      hidup ? "left-[22px]" : "left-0.5"
                    }`}
                  />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {jumlahTampil === 0 && mapelAktif.length > 0 ? (
        <p className="mt-2 rounded-xl bg-amber-50 px-4 py-3 text-sm leading-6 text-amber-900">
          Semua mapel pada set {judul} sedang mati, jadi rapor siswa pada
          set ini tidak bisa dicetak. Hidupkan minimal satu mapel.
        </p>
      ) : null}
    </div>
  );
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
  const [mapelMati, setMapelMati] = useState<number[]>([]);
  const [mapelMatiNonMuqim, setMapelMatiNonMuqim] = useState<number[]>([]);
  const [kkmPerMapel, setKkmPerMapel] = useState<Record<number, string>>({});
  const [sumber, setSumber] = useState<Sumber>("kelas_umum");
  const [id, setId] = useState<number | null>(null);
  const [cari, setCari] = useState("");
  const [hasilCari, setHasilCari] = useState<Siswa[]>([]);
  const [siswaTerpilih, setSiswaTerpilih] = useState<Siswa | null>(null);
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [tab, setTab] = useState<"input" | "cetak">("input");
  const [periodeTerapkan, setPeriodeTerapkan] = useState("");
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
    setPeriodeTerapkan(query);
    setKkm(String(data.pengaturan.kkm));
    setTanggal(data.pengaturan.tanggal_diberikan);
    setAlamatKop(data.pengaturan.alamat_kop);
    setKontakKop(data.pengaturan.kontak_kop);
    setMapelMati(data.pengaturan.mapel_nonaktif_ids);
    setMapelMatiNonMuqim(data.pengaturan.mapel_non_muqim_nonaktif_ids);
    setKkmPerMapel(
      Object.fromEntries(
        data.mapel.filter((item) => item.aktif).map((item) => [item.id, String(item.kkm)]),
      ),
    );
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
    for (const item of pilihan?.mapel ?? []) {
      if (!item.aktif) continue;
      const hidupDiSatuSet =
        !mapelMati.includes(item.id) || !mapelMatiNonMuqim.includes(item.id);
      if (!hidupDiSatuSet) continue;
      const teks = (kkmPerMapel[item.id] ?? "").trim();
      const angka = Number(teks.replace(",", "."));
      if (teks === "" || !Number.isFinite(angka) || angka < 0 || angka > 100) {
        setError(`KKM ${item.nama} harus angka antara 0 sampai 100.`);
        return;
      }
    }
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
          mapel_nonaktif_ids: mapelMati,
          mapel_non_muqim_nonaktif_ids: mapelMatiNonMuqim,
          mapel_saklar_ids: (pilihan?.mapel ?? [])
            .filter((item) => item.aktif)
            .map((item) => item.id),
          kkm_per_mapel: Object.fromEntries(
            Object.entries(kkmPerMapel).map(([id, nilai]) => [
              id,
              nilai.trim(),
            ]),
          ),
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
      setMapelMati(data.pengaturan.mapel_nonaktif_ids);
      setMapelMatiNonMuqim(data.pengaturan.mapel_non_muqim_nonaktif_ids);
      setKkmPerMapel((lama) =>
        Object.fromEntries(
          Object.keys(lama).map((id) => [
            id,
            String(
              data.pengaturan.kkm_per_mapel[id] ?? data.pengaturan.kkm,
            ),
          ]),
        ),
      );
      setPilihan((lama) =>
        lama
          ? {
              ...lama,
              pengaturan: data.pengaturan,
              mapel: lama.mapel.map((item) => {
                const tampilUmum =
                  item.aktif &&
                  !data.pengaturan.mapel_nonaktif_ids.includes(item.id);
                const tampilNonMuqim =
                  item.aktif &&
                  !data.pengaturan.mapel_non_muqim_nonaktif_ids.includes(item.id);
                return {
                  ...item,
                  tampil_umum: tampilUmum,
                  tampil_non_muqim: tampilNonMuqim,
                  tampil_sementara: tampilUmum || tampilNonMuqim,
                  kkm:
                    data.pengaturan.kkm_per_mapel[String(item.id)] ??
                    data.pengaturan.kkm,
                };
              }),
            }
          : lama,
      );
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
        `/api/rapor-sementara/cetak?sumber=${sumber}&id=${targetId}&${periodeTerapkan || periodeQuery}`,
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

  const mapelAktif = (pilihan?.mapel ?? []).filter((item) => item.aktif);
  const samaDaftar = (a: number[], b: number[]) =>
    JSON.stringify([...a].sort((x, y) => x - y)) ===
    JSON.stringify([...b].sort((x, y) => x - y));
  const kkmKotor = (pilihan?.mapel ?? []).some(
    (item) =>
      item.aktif &&
      (!mapelMati.includes(item.id) ||
        !mapelMatiNonMuqim.includes(item.id)) &&
      (kkmPerMapel[item.id] ?? String(item.kkm)).trim() !== String(item.kkm),
  );
  const saklarKotor =
    kkmKotor ||
    !samaDaftar(mapelMati, pilihan?.pengaturan.mapel_nonaktif_ids ?? []) ||
    !samaDaftar(
      mapelMatiNonMuqim,
      pilihan?.pengaturan.mapel_non_muqim_nonaktif_ids ?? [],
    );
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
          Tuntas. Nilai bisa diimport dari Excel (mis. daftar nilai ASAS)
          atau diinput langsung di tab{" "}
          <strong>Input Nilai</strong> di bawah — datanya satu sumber dengan
          menu Rapor, jadi tampil juga di sana
          {pilihan && !pilihan.pakai_bobot
            ? " (saklar bobot periode ini mati, jadi nilai akhir langsung yang diisi)"
            : " (mengikuti saklar bobot periode ini)"}
          ; mapel yang belum ada nilainya tampil 0 dengan keterangan
          &ldquo;Mapel ini belum dipelajari&rdquo;. Mapel yang tidak perlu
          masuk rapor sementara bisa dimatikan saklarnya di tab Cetak
          Rapor — ada set Umum dan set Khusus Non Muqim, jadi mapel anak
          Non Muqim bisa berbeda dari anak muqim.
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
          <div className="flex gap-2" role="tablist" aria-label="Bagian Rapor Sementara">
            {(
              [
                ["input", "Input Nilai"],
                ["cetak", "Cetak Rapor"],
              ] as Array<["input" | "cetak", string]>
            ).map(([kunci, label]) => (
              <button
                key={kunci}
                type="button"
                role="tab"
                aria-selected={tab === kunci}
                onClick={() => setTab(kunci)}
                className={`min-h-11 flex-1 rounded-xl px-3 py-2 text-sm font-semibold transition ${
                  tab === kunci
                    ? "bg-gray-900 text-white"
                    : "border border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "input" ? (
            <TabInputNilaiSementara
              pilihan={pilihan}
              periodeQuery={periodeTerapkan || periodeQuery}
              importExcelAktif={saklar.fitur.import_excel}
              onError={setError}
              onSukses={setSukses}
            />
          ) : (
            <>
          <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
            <h4 className="text-sm font-bold text-gray-900">
              KKM bawaan, tanggal, dan kop cetakan
            </h4>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <div>
                <label className={labelClass} htmlFor="rapor-sementara-kkm">
                  KKM bawaan mapel baru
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
              KKM tiap mata pelajaran diatur sendiri-sendiri di kartu Saklar
              Mapel di bawah; angka di sini hanya bawaan untuk mapel yang
              belum diatur KKM-nya (termasuk mapel baru). Tanda tangan Wali
              Kelas memakai nama wali kelas umum tiap siswa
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
            <h4 className="text-sm font-bold text-gray-900">
              Saklar Mapel — Tampil di Rapor Sementara
            </h4>
            <p className="mt-1 text-sm leading-6 text-gray-600">
              Matikan mapel yang tidak perlu masuk rapor sementara
              (misalnya untuk rapor anak luar yang tidak semua mapelnya
              masuk). Ada dua set: <strong>Umum</strong> untuk siswa muqim
              dan <strong>Khusus Non Muqim</strong> untuk siswa Non Muqim,
              jadi mapel yang tampil bisa berbeda. Mapel yang mati hilang
              dari cetakan siswa pada set itu; di pilihan Input Nilai mapel
              tetap ada selama hidup di minimal satu set. Di menu Rapor
              lama semua mapel tetap tampil seperti biasa dan nilainya
              tidak hilang. Bawaannya: <strong>Fiqih Junior</strong> mati di
              set Umum dan hidup di set Khusus Non Muqim, sedangkan
              Amtsilaty dan Intensif Bahasa Arab mati di set Non Muqim —
              anak non muqim hanya Fiqih Junior, B. Inggris, dan
              Al-Qur'an. Saklar yang sudah kamu atur tidak diubah. Mapel
              yang saklarnya hidup punya kotak <strong>KKM</strong> sendiri
              di sampingnya — satu mapel satu KKM untuk kedua set, jadi
              kotak di set Umum dan set Khusus Non Muqim isinya sama.
              Cetakan dan penanda Tuntas mengikuti KKM mapel itu; tombol
              simpan di bawah menyimpan saklar sekalian KKM-nya.
              {!bolehAtur
                ? " Saklar ini hanya dapat diubah admin/pengelola."
                : ""}
            </p>
            <BagianSaklarMapel
              judul="Umum"
              keterangan="Untuk siswa muqim."
              mapelAktif={mapelAktif}
              mapelMati={mapelMati}
              kkmPerMapel={kkmPerMapel}
              bolehAtur={bolehAtur}
              onUbah={setMapelMati}
              onUbahKkm={(mapelId, nilai) =>
                setKkmPerMapel((lama) => ({ ...lama, [mapelId]: nilai }))
              }
            />
            <BagianSaklarMapel
              judul="Khusus Non Muqim"
              keterangan="Untuk siswa Non Muqim."
              mapelAktif={mapelAktif}
              mapelMati={mapelMatiNonMuqim}
              kkmPerMapel={kkmPerMapel}
              bolehAtur={bolehAtur}
              onUbah={setMapelMatiNonMuqim}
              onUbahKkm={(mapelId, nilai) =>
                setKkmPerMapel((lama) => ({ ...lama, [mapelId]: nilai }))
              }
            />
            {bolehAtur ? (
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  className={`${tombolUtama} min-h-11`}
                  disabled={menyimpan}
                  onClick={simpanPengaturan}
                >
                  {menyimpan ? "Menyimpan..." : "Simpan saklar mapel"}
                </button>
                {saklarKotor ? (
                  <span className="text-sm font-semibold text-amber-700">
                    Saklar/KKM belum disimpan
                  </span>
                ) : null}
              </div>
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
        </>
      )}
    </div>
  );
}
