import { SESI_LABEL } from "./api";
import type {
  LegerRapor,
  RekapAbsensi,
  RekapKelasUmumAbsensi,
  RekapNonMuqim,
  RekapSiswaAbsensi,
  Siswa,
  StatusAbsensi,
  Ustadz,
} from "./api";

// Library Excel dimuat malas (dynamic import) agar bundle utama tetap ringan.
async function muatXlsx() {
  return import("xlsx");
}

export const KOLOM_SISWA = [
  "NIS",
  "NISN",
  "Nama Siswa",
  "Jenis Kelamin",
  "Kelas Umum",
  "Kelompok",
  "Tempat Lahir",
  "Tanggal Lahir",
  "Nama Orang Tua",
  "No HP Orang Tua",
  "Alamat",
  "Tahun Ajaran",
  "Aktif",
];

export const KOLOM_USTADZ = [
  "Nama Ustadz/Guru",
  "NIP/NUPTK",
  "Jenis Kelamin",
  "No HP",
  "Email",
  "Mapel/Program",
  "Aktif",
];

function unduhBerkas(blob: Blob, namaFile: string) {
  const url = URL.createObjectURL(blob);
  const tautan = document.createElement("a");
  tautan.href = url;
  tautan.download = namaFile;
  tautan.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function buatBuku(
  namaLembar: string,
  kolom: string[],
  baris: Array<Array<string | number>>,
  petunjuk: string[],
): Promise<Blob> {
  const XLSX = await muatXlsx();
  const buku = XLSX.utils.book_new();
  const lembar = XLSX.utils.aoa_to_sheet([kolom, ...baris]);
  lembar["!cols"] = kolom.map((judul) => ({
    wch: Math.max(14, Math.min(30, judul.length + 6)),
  }));
  XLSX.utils.book_append_sheet(buku, lembar, namaLembar);
  if (petunjuk.length > 0) {
    const lembarPetunjuk = XLSX.utils.aoa_to_sheet(
      petunjuk.map((teks) => [teks]),
    );
    lembarPetunjuk["!cols"] = [{ wch: 110 }];
    XLSX.utils.book_append_sheet(buku, lembarPetunjuk, "Petunjuk");
  }
  const data = XLSX.write(buku, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  return new Blob([data], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export async function unduhTemplateSiswa() {
  const blob = await buatBuku(
    "Data Siswa",
    KOLOM_SISWA,
    [
      [
        "1001",
        "0012345678",
        "Contoh Nama Siswa",
        "L",
        "7A",
        "Tahfidz A",
        "Jember",
        "2012-05-17",
        "Nama Ayah/Ibu",
        "081234567890",
        "Alamat rumah",
        "2026/2027",
        "Ya",
      ],
    ],
    [
      "PETUNJUK IMPORT DATA SISWA — Administrasi Unggulan Sore",
      "",
      "1. Isi data mulai baris ke-2 pada lembar Data Siswa. Baris contoh boleh dihapus atau ditimpa.",
      "2. Kolom yang wajib hanya Nama Siswa. Kolom lain boleh kosong.",
      "3. Jenis Kelamin isi L (laki-laki) atau P (perempuan).",
      "4. Kelas Umum adalah kelas pagi (7A sampai 9F) atau kelas Aliyah (misalnya 10A). Bila kelas umum belum ada, kelas itu dibuat otomatis saat import dan disebut di pratinjau. Kolom ini boleh dikosongkan; pada siswa lama, kosong berarti kelas umum lama dipertahankan.",
      "5. Kelompok adalah kelompok pembelajaran unggulan dan harus sama persis dengan nama kelompok di menu Kelompok. Bila kelompok belum dibuat, baris itu ditandai bermasalah saat pratinjau. Kolom ini boleh dikosongkan; pada siswa lama, kosong berarti kelompok lama dipertahankan.",
      "6. Tanggal Lahir berformat YYYY-MM-DD, contoh 2012-05-17.",
      "7. NIS dan NISN dipakai sebagai kunci: bila NIS/NISN sudah ada, data siswa lama diperbarui; bila belum ada, siswa baru ditambahkan. NIS/NISN yang sama tidak boleh muncul dua kali dalam satu file.",
      "8. Aktif isi Ya atau Tidak. Kosong dianggap Ya.",
      "9. NIS, NISN, dan nomor HP sebaiknya diformat sebagai Teks di Excel agar angka nol di depan tidak hilang.",
      "10. Setelah file dipilih di aplikasi, periksa pratinjau dulu. Baris bermasalah ditandai dan tidak ikut diimport.",
    ],
  );
  unduhBerkas(blob, "template-import-siswa.xlsx");
}

export async function unduhTemplateUstadz() {
  const blob = await buatBuku(
    "Data Ustadz",
    KOLOM_USTADZ,
    [
      [
        "Contoh Nama Ustadz",
        "198001012005011001",
        "L",
        "081234567890",
        "ustadz@contoh.id",
        "Tahfidz, Bahasa Arab",
        "Ya",
      ],
    ],
    [
      "PETUNJUK IMPORT DATA USTADZ/GURU — Administrasi Unggulan Sore",
      "",
      "1. Isi data mulai baris ke-2 pada lembar Data Ustadz. Baris contoh boleh dihapus atau ditimpa.",
      "2. Kolom yang wajib hanya Nama Ustadz/Guru. Kolom lain boleh kosong.",
      "3. Jenis Kelamin isi L (laki-laki) atau P (perempuan).",
      "4. Mapel/Program harus sama persis dengan nama mapel di menu Kelompok & Mapel. Satu ustadz boleh mengajar lebih dari satu mapel: tulis semua namanya dipisah koma, misalnya Tahfidz, Bahasa Arab (titik koma juga diterima). Bila ada nama mapel yang belum dibuat, baris itu ditandai bermasalah saat pratinjau dan nama yang tidak dikenal disebutkan.",
      "5. Kolom Mapel/Program boleh dikosongkan. Pada ustadz lama, kosong berarti mapel lama dipertahankan (mengosongkan mapel dilakukan lewat centang di form Ubah Data Ustadz); pada ustadz baru, kosong berarti belum bermapel.",
      "6. NIP/NUPTK dipakai sebagai kunci: bila sudah ada, data lama diperbarui. Bila NIP/NUPTK kosong, nama yang sama persis dianggap data yang sama dan diperbarui.",
      "7. Aktif isi Ya atau Tidak. Kosong dianggap Ya.",
      "8. NIP/NUPTK dan nomor HP sebaiknya diformat sebagai Teks di Excel agar angka nol di depan tidak hilang.",
      "9. Setelah file dipilih di aplikasi, periksa pratinjau dulu. Baris bermasalah ditandai dan tidak ikut diimport.",
    ],
  );
  unduhBerkas(blob, "template-import-ustadz.xlsx");
}

export async function exportSiswa(siswa: Siswa[]) {
  const blob = await buatBuku(
    "Data Siswa",
    KOLOM_SISWA,
    siswa.map((s) => [
      s.nis ?? "",
      s.nisn ?? "",
      s.nama,
      s.jenis_kelamin ?? "",
      s.kelas_umum_nama ?? "",
      s.kelompok_nama ?? "",
      s.tempat_lahir ?? "",
      s.tanggal_lahir ?? "",
      s.nama_orang_tua ?? "",
      s.no_hp_orang_tua ?? "",
      s.alamat ?? "",
      s.tahun_ajaran ?? "",
      s.aktif ? "Ya" : "Tidak",
    ]),
    [],
  );
  unduhBerkas(blob, "data-siswa-unggulan-sore.xlsx");
}

export async function exportUstadz(ustadz: Ustadz[]) {
  const blob = await buatBuku(
    "Data Ustadz",
    KOLOM_USTADZ,
    ustadz.map((u) => [
      u.nama,
      u.nip_nuptk ?? "",
      u.jenis_kelamin ?? "",
      u.no_hp ?? "",
      u.email ?? "",
      u.mapel_nama ?? "",
      u.aktif ? "Ya" : "Tidak",
    ]),
    [],
  );
  unduhBerkas(blob, "data-ustadz-unggulan-sore.xlsx");
}

export async function exportRekapNonMuqim(rekap: RekapNonMuqim[], bulan: string) {
  const blob = await buatBuku(
    "Rekap Non Muqim",
    [
      "No",
      "Nama Siswa",
      "NIS",
      "NISN",
      "Kelas Umum",
      "Kelompok",
      "Hadir",
      "Sakit",
      "Izin",
      "Alpa",
      "Total Tercatat",
      "Persentase Hadir (%)",
    ],
    rekap.map((r, indeks) => [
      indeks + 1,
      r.nama,
      r.nis ?? "",
      r.nisn ?? "",
      r.kelas_umum_nama ?? "",
      r.kelompok_nama ?? "",
      r.hadir,
      r.sakit,
      r.izin,
      r.alpa,
      r.total,
      r.persen_hadir ?? "",
    ]),
    [],
  );
  unduhBerkas(blob, `rekap-absensi-non-muqim-${bulan}.xlsx`);
}

export async function exportRekapAbsensi(
  rekap: RekapAbsensi[],
  bulan: string,
  sesiLabel: string,
  kelasNama: string,
) {
  const blob = await buatBuku(
    `Rekap Absen ${sesiLabel}`,
    [
      "No",
      "Nama Siswa",
      "NIS",
      "NISN",
      "Kelas Umum",
      "Kelompok Utama",
      "Hadir",
      "Sakit",
      "Izin",
      "Alpa",
      "Total Tercatat",
      "Persentase Hadir (%)",
    ],
    rekap.map((r, indeks) => [
      indeks + 1,
      r.nama,
      r.nis ?? "",
      r.nisn ?? "",
      r.kelas_umum_nama ?? "",
      r.kelompok_utama_nama ?? "",
      r.hadir,
      r.sakit,
      r.izin,
      r.alpa,
      r.total,
      r.persen_hadir ?? "",
    ]),
    [],
  );
  const namaKelas = kelasNama.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "");
  unduhBerkas(
    blob,
    `rekap-absen-${sesiLabel.toLowerCase()}-${namaKelas || "kelompok"}-${bulan}.xlsx`,
  );
}

const LABEL_STATUS: Record<StatusAbsensi, string> = {
  H: "Hadir",
  S: "Sakit",
  I: "Izin",
  A: "Alpa",
};

function namaFileAman(teks: string): string {
  return teks.replace(/[^a-zA-Z0-9]+/g, "-").replace(/^-|-$/g, "") || "data";
}

export async function exportRekapSiswaAbsensi(
  data: RekapSiswaAbsensi,
  bulanLabel: string,
) {
  const XLSX = await muatXlsx();
  const buku = XLSX.utils.book_new();
  const { siswa } = data;
  const ringkasanBaris: Array<Array<string | number>> = [
    ["Rekap Absensi Per Siswa"],
    ["Nama Siswa", siswa.nama],
    ["NIS", siswa.nis ?? ""],
    ["NISN", siswa.nisn ?? ""],
    ["Kelas Umum", siswa.kelas_umum_nama ?? ""],
    ["Kelompok/Mapel", siswa.kelompok_utama_nama ?? "Belum berkelompok"],
    [
      "Cabang Kelompok",
      siswa.cabang
        .map((c) => `${c.nama_hari}: ${c.kelas_nama}`)
        .join("; "),
    ],
    ["Status Siswa", siswa.aktif ? "Aktif" : "Nonaktif"],
    ["Bulan", bulanLabel],
    [],
    ["Sesi", "Hadir", "Sakit", "Izin", "Alpa", "Total Tercatat", "Persentase Hadir (%)"],
    ...data.sesi_aktif.map((sesi) => {
      const r = data.ringkasan[sesi];
      return [
        SESI_LABEL[sesi],
        r?.hadir ?? 0,
        r?.sakit ?? 0,
        r?.izin ?? 0,
        r?.alpa ?? 0,
        r?.total ?? 0,
        r?.persen_hadir ?? "",
      ];
    }),
    [
      "Gabungan",
      data.ringkasan.gabungan.hadir,
      data.ringkasan.gabungan.sakit,
      data.ringkasan.gabungan.izin,
      data.ringkasan.gabungan.alpa,
      data.ringkasan.gabungan.total,
      data.ringkasan.gabungan.persen_hadir ?? "",
    ],
  ];
  const lembarRingkasan = XLSX.utils.aoa_to_sheet(ringkasanBaris);
  lembarRingkasan["!cols"] = [
    { wch: 24 },
    { wch: 18 },
    { wch: 14 },
    { wch: 14 },
    { wch: 14 },
    { wch: 18 },
    { wch: 24 },
  ];
  XLSX.utils.book_append_sheet(buku, lembarRingkasan, "Ringkasan");
  const lembarRincian = XLSX.utils.aoa_to_sheet([
    ["Tanggal", "Hari", "Sesi", "Status", "Keterangan", "Kelompok Terabsen", "Cabang"],
    ...data.rincian.map((r) => [
      r.tanggal,
      r.nama_hari,
      r.sesi_label,
      LABEL_STATUS[r.status] ?? r.status,
      r.keterangan ?? "",
      r.kelompok_nama ?? "",
      r.cabang ? "Ya" : "",
    ]),
  ]);
  lembarRincian["!cols"] = [
    { wch: 14 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 30 },
    { wch: 24 },
    { wch: 10 },
  ];
  XLSX.utils.book_append_sheet(buku, lembarRincian, "Rincian");
  const isi = XLSX.write(buku, { bookType: "xlsx", type: "array" }) as ArrayBuffer;
  unduhBerkas(
    new Blob([isi], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    }),
    `rekap-absen-siswa-${namaFileAman(siswa.nama)}-${data.bulan}.xlsx`,
  );
}

export async function exportRekapKelasUmumAbsensi(
  data: RekapKelasUmumAbsensi,
  bulanLabel: string,
) {
  const kolom = [
    "No",
    "Nama Siswa",
    "NIS",
    "NISN",
    "Kelompok/Mapel",
    "Cabang Kelompok",
    "Status Siswa",
    ...data.sesi_aktif.flatMap((sesi) => [
      `${SESI_LABEL[sesi]} Hadir`,
      `${SESI_LABEL[sesi]} Sakit`,
      `${SESI_LABEL[sesi]} Izin`,
      `${SESI_LABEL[sesi]} Alpa`,
      `${SESI_LABEL[sesi]} Total`,
      `${SESI_LABEL[sesi]} Persentase Hadir (%)`,
    ]),
    "Gabungan Total",
    "Gabungan Persentase Hadir (%)",
  ];
  const blob = await buatBuku(
    `Rekap Kelas ${data.kelas_umum.nama}`.slice(0, 31),
    kolom,
    data.rekap.map((r, indeks) => [
      indeks + 1,
      r.nama,
      r.nis ?? "",
      r.nisn ?? "",
      r.kelompok_utama_nama ?? "",
      r.cabang.map((c) => `${c.nama_hari}: ${c.kelas_nama}`).join("; "),
      r.aktif ? "Aktif" : "Nonaktif",
      ...data.sesi_aktif.flatMap((sesi) => {
        const ringkas = r.sesi[sesi];
        return [
          ringkas?.hadir ?? 0,
          ringkas?.sakit ?? 0,
          ringkas?.izin ?? 0,
          ringkas?.alpa ?? 0,
          ringkas?.total ?? 0,
          ringkas?.persen_hadir ?? "",
        ];
      }),
      r.gabungan.total,
      r.gabungan.persen_hadir ?? "",
    ]),
    [
      `Rekap absensi kelas umum ${data.kelas_umum.nama} bulan ${bulanLabel}.`,
      "Kolom Kelompok/Mapel adalah kelompok pembelajaran utama siswa; kolom Cabang Kelompok berisi kelompok lain yang diikuti pada hari tertentu.",
      "Siswa nonaktif hanya tampil bila masih punya catatan absensi pada bulan ini.",
      "Persentase hadir dihitung dari hari yang tercatat pada sesi tersebut.",
    ],
  );
  unduhBerkas(
    blob,
    `rekap-absen-kelas-umum-${namaFileAman(data.kelas_umum.nama)}-${data.bulan}.xlsx`,
  );
}

export async function exportLegerRapor(data: LegerRapor) {
  const semesterLabel = data.periode.semester === "ganjil" ? "Ganjil" : "Genap";
  const sumberLabel = data.sumber === "kelas_umum" ? "Kelas Umum" : "Kelompok";
  const blob = await buatBuku(
    "Leger Rapor",
    [
      "No",
      "Nama Siswa",
      "NIS",
      "NISN",
      "Kelas Umum",
      "Kelompok",
      ...data.mapel.map((item) => item.nama),
      "Rata-rata",
      "Mapel Belum Lengkap",
    ],
    data.baris.map((row, indeks) => [
      indeks + 1,
      row.nama,
      row.nis ?? "",
      row.nisn ?? "",
      row.kelas_umum_nama ?? "",
      row.kelompok_nama ?? "",
      ...data.mapel.map((item) => row.nilai[String(item.id)] ?? ""),
      row.rata_rata ?? "",
      row.mapel_belum,
    ]),
    [
      `Leger nilai rapor program unggulan ${sumberLabel} ${data.nama}, tahun ajaran ${data.periode.tahun_ajaran} semester ${semesterLabel}.`,
      data.pengaturan.pakai_bobot
        ? `Nilai akhir dihitung dari bobot Harian ${data.pengaturan.bobot_harian} dan Ujian ${data.pengaturan.bobot_ujian}.`
        : "Nilai akhir diisi langsung (saklar bobot mati), tanpa perhitungan bobot Harian/Ujian.",
      data.pengaturan.pakai_bobot
        ? "Sel kosong berarti nilai belum lengkap (salah satu komponen belum diisi), bukan nilai 0."
        : "Sel kosong berarti nilai akhir belum diisi, bukan nilai 0.",
      "Rata-rata dihitung dari nilai akhir mapel yang sudah lengkap saja.",
    ],
  );
  unduhBerkas(
    blob,
    `leger-rapor-${data.sumber === "kelas_umum" ? "kelas-umum" : "kelompok"}-${namaFileAman(data.nama)}-${data.periode.tahun_ajaran.replace("/", "-")}-${data.periode.semester}.xlsx`,
  );
}

const PETA_KOLOM: Record<string, string> = {
  nis: "nis",
  nisn: "nisn",
  "nama siswa": "nama",
  nama: "nama",
  "nama ustadz/guru": "nama",
  "nama ustadz": "nama",
  "nama guru": "nama",
  "jenis kelamin": "jenis_kelamin",
  jk: "jenis_kelamin",
  "kelas umum": "kelas_umum_nama",
  "kelas/kelompok": "kelompok_nama",
  kelas: "kelas_umum_nama",
  kelompok: "kelompok_nama",
  "tempat lahir": "tempat_lahir",
  "tanggal lahir": "tanggal_lahir",
  "nama orang tua": "nama_orang_tua",
  "no hp orang tua": "no_hp_orang_tua",
  "no. hp orang tua": "no_hp_orang_tua",
  alamat: "alamat",
  "tahun ajaran": "tahun_ajaran",
  aktif: "aktif",
  "nip/nuptk": "nip_nuptk",
  nip: "nip_nuptk",
  nuptk: "nip_nuptk",
  "no hp": "no_hp",
  "no. hp": "no_hp",
  email: "email",
  "mapel/program": "mapel_nama",
  mapel: "mapel_nama",
  program: "mapel_nama",
};

function nilaiKeTeks(nilai: unknown): string {
  if (nilai === null || nilai === undefined) return "";
  if (nilai instanceof Date) {
    const tahun = nilai.getFullYear();
    const bulan = String(nilai.getMonth() + 1).padStart(2, "0");
    const tanggal = String(nilai.getDate()).padStart(2, "0");
    return `${tahun}-${bulan}-${tanggal}`;
  }
  if (typeof nilai === "number") {
    return Number.isInteger(nilai) ? String(nilai) : String(nilai).replace(".", ",");
  }
  return String(nilai).trim();
}

export type BarisExcel = Record<string, string | number> & { baris: number };

export async function bacaFileExcel(file: File): Promise<BarisExcel[]> {
  const XLSX = await muatXlsx();
  const data = await file.arrayBuffer();
  const buku = XLSX.read(data, { type: "array", cellDates: true });
  const namaLembar =
    buku.SheetNames.find((nama) => nama.trim().toLowerCase() !== "petunjuk") ??
    buku.SheetNames[0];
  if (!namaLembar) throw new Error("File Excel tidak memiliki lembar data.");
  const lembar = buku.Sheets[namaLembar];
  const tabel = XLSX.utils.sheet_to_json<unknown[]>(lembar, {
    header: 1,
    defval: "",
    raw: true,
  });
  if (tabel.length < 2) {
    throw new Error("File Excel hanya berisi judul kolom, belum ada baris data.");
  }
  const judul = (tabel[0] as unknown[]).map((sel) =>
    nilaiKeTeks(sel).toLowerCase().replace(/\s+/g, " "),
  );
  const kunciKolom = judul.map((judulKolom) => PETA_KOLOM[judulKolom] ?? null);
  if (!kunciKolom.includes("nama")) {
    throw new Error(
      "Kolom nama tidak ditemukan. Gunakan template import yang disediakan aplikasi.",
    );
  }
  const hasil: BarisExcel[] = [];
  for (let i = 1; i < tabel.length; i += 1) {
    const barisMentah = tabel[i] as unknown[];
    const baris: BarisExcel = { baris: i + 1 };
    let adaIsi = false;
    kunciKolom.forEach((kunci, kolom) => {
      if (!kunci) return;
      const teks = nilaiKeTeks(barisMentah[kolom]);
      if (teks) adaIsi = true;
      baris[kunci] = teks;
    });
    if (adaIsi) hasil.push(baris);
  }
  if (hasil.length === 0) throw new Error("Tidak ada baris data yang dapat dibaca.");
  if (hasil.length > 1000) {
    throw new Error("Data lebih dari 1000 baris. Bagi file menjadi beberapa bagian.");
  }
  return hasil;
}

// ===== Baca file Excel nilai untuk Import Nilai Rapor Sementara =====
// Dua format diterima:
// 1. Format daftar nilai ASAS Ahmad: header dua baris, misalnya
//    NO | Nama Siswa | Kelas Umum | AMTSILATI | (kosong) | AL-QUR'AN | ...
//    dengan subheader JILID | NILAI di bawah AMTSILATI dan kolom
//    tersendiri FIQIH JUNIOR untuk nilai anak non muqim. Kolom JILID
//    diteruskan per baris untuk file lama (label "Fiqih Junior" = nilai
//    Fiqih Junior anak non muqim), kolom NILAI memakai nama mapel pada
//    header di atasnya.
// 2. Format sederhana satu baris header:
//    Nama Siswa | Kelas Umum | <nama mapel> | <nama mapel> | ...
// Nilai kosong dikembalikan null (dilewati server, tidak menghapus nilai
// lama); nilai teks seperti "80 (Tilawati)" diteruskan apa adanya agar
// dilaporkan server sebagai nilai bermasalah, bukan ditebak di sini.

export type KolomNilaiExcel = {
  kunci: string;
  label: string;
  // Kolom NILAI yang berpasangan dengan kolom JILID di sebelahnya
  // (daftar Amtsilati): baris berlabel "Fiqih Junior" pada kolom JILID
  // nilainya adalah nilai Fiqih Junior anak non muqim, bukan Amtsilati.
  ada_jilid?: boolean;
  // Kolom nilai tersendiri berjudul FIQIH JUNIOR (format ASAS terbaru):
  // dipetakan sebagai kolom mapel sendiri, dan jalur label JILID lama
  // dinonaktifkan supaya tidak bentrok/duplikat.
  kolom_fiqih_junior?: boolean;
};

export type BarisNilaiExcel = {
  baris: number;
  nama: string;
  kelas_umum: string;
  nilai: Record<string, string | number | null>;
  // Isi kolom JILID baris ini (mis. "Fiqih Junior", "Akselerasi",
  // "JILID 3", "SAFINAH", atau kosong), diteruskan apa adanya.
  jilid?: string;
};

export type FileNilaiExcel = {
  kolom: KolomNilaiExcel[];
  baris: BarisNilaiExcel[];
};

function normalisasiJudulKolom(teks: string): string {
  return teks
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

export async function bacaFileNilaiExcel(file: File): Promise<FileNilaiExcel> {
  const XLSX = await muatXlsx();
  const data = await file.arrayBuffer();
  const buku = XLSX.read(data, { type: "array", cellDates: true });
  const namaLembar =
    buku.SheetNames.find((nama) => nama.trim().toLowerCase() !== "petunjuk") ??
    buku.SheetNames[0];
  if (!namaLembar) throw new Error("File Excel tidak memiliki lembar data.");
  const lembar = buku.Sheets[namaLembar];
  const tabel = XLSX.utils.sheet_to_json<unknown[]>(lembar, {
    header: 1,
    defval: "",
    raw: true,
  });
  if (tabel.length < 2) {
    throw new Error("File Excel hanya berisi judul kolom, belum ada baris data.");
  }
  const teksSel = (baris: unknown[] | undefined, kolom: number): string =>
    nilaiKeTeks(baris?.[kolom]).trim();
  const header = tabel[0] as unknown[];
  const jumlahKolom = Math.max(
    header.length,
    ...tabel.slice(0, 5).map((baris) => (baris as unknown[]).length),
  );
  let kolomNama = -1;
  let kolomKelas = -1;
  for (let kolom = 0; kolom < jumlahKolom; kolom += 1) {
    const judul = normalisasiJudulKolom(teksSel(header, kolom));
    if (kolomNama < 0 && judul.includes("NAMA")) kolomNama = kolom;
    if (
      kolomKelas < 0 &&
      (judul === "KELAS UMUM" || judul === "KELAS" || judul.startsWith("KELAS "))
    ) {
      kolomKelas = kolom;
    }
  }
  if (kolomNama < 0) {
    throw new Error(
      "Kolom Nama Siswa tidak ditemukan. File harus mempunyai kolom Nama Siswa dan Kelas Umum, lalu kolom nilai tiap mapel.",
    );
  }
  if (kolomKelas < 0) {
    throw new Error(
      "Kolom Kelas Umum tidak ditemukan. File harus mempunyai kolom Nama Siswa dan Kelas Umum, lalu kolom nilai tiap mapel.",
    );
  }
  // Header dua baris dikenali bila baris kedua kosong pada kolom nama
  // dan kelas, tetapi mempunyai subheader (mis. JILID/NILAI).
  const barisKedua = tabel[1] as unknown[];
  const adaSubheader = barisKedua.some(
    (sel, kolom) =>
      kolom !== kolomNama && kolom !== kolomKelas && teksSel(barisKedua, kolom),
  );
  const headerDuaBaris =
    !teksSel(barisKedua, kolomNama) &&
    !teksSel(barisKedua, kolomKelas) &&
    adaSubheader;
  const barisDataMulai = headerDuaBaris ? 2 : 1;

  const kolomNilai: Array<KolomNilaiExcel & { indeks: number }> = [];
  let headerTerakhir = "";
  let kolomJilid = -1;
  for (let kolom = 0; kolom < jumlahKolom; kolom += 1) {
    const judulAtas = teksSel(header, kolom);
    if (judulAtas) headerTerakhir = judulAtas;
    if (kolom === kolomNama || kolom === kolomKelas) continue;
    const judul = normalisasiJudulKolom(judulAtas);
    if (["NO", "NOMOR", "NIS", "NISN", "NO INDUK"].includes(judul)) continue;
    let label = "";
    if (headerDuaBaris) {
      const sub = teksSel(barisKedua, kolom);
      const subNormal = normalisasiJudulKolom(sub);
      if (subNormal === "JILID") {
        kolomJilid = kolom;
        continue;
      }
      if (subNormal === "NILAI") label = headerTerakhir;
      else if (judulAtas && !sub) label = judulAtas;
      else if (!judulAtas && sub) label = sub;
      else if (judulAtas && sub) label = `${judulAtas} ${sub}`;
    } else {
      label = judulAtas;
    }
    if (!label) continue;
    kolomNilai.push({
      kunci: `kolom_${kolom}`,
      label: label.slice(0, 80),
      indeks: kolom,
      ada_jilid: kolomJilid >= 0 && kolom === kolomJilid + 1,
      kolom_fiqih_junior: ["FIQIH JUNIOR", "FIQH JUNIOR"].includes(
        normalisasiJudulKolom(label),
      ),
    });
  }
  if (kolomNilai.length === 0) {
    throw new Error(
      "Kolom nilai mapel tidak ditemukan. Sesudah kolom Nama Siswa dan Kelas Umum harus ada kolom nilai tiap mapel.",
    );
  }
  if (kolomNilai.length > 20) {
    throw new Error("Kolom nilai lebih dari 20. Periksa kembali file Excel-nya.");
  }

  const baris: BarisNilaiExcel[] = [];
  for (let i = barisDataMulai; i < tabel.length; i += 1) {
    const barisMentah = tabel[i] as unknown[];
    const nama = teksSel(barisMentah, kolomNama);
    if (!nama) continue;
    const nilai: Record<string, string | number | null> = {};
    for (const kolom of kolomNilai) {
      const sel = barisMentah[kolom.indeks];
      if (sel === null || sel === undefined || String(sel).trim() === "") {
        nilai[kolom.kunci] = null;
      } else if (typeof sel === "number") {
        nilai[kolom.kunci] = sel;
      } else {
        nilai[kolom.kunci] = String(sel).trim();
      }
    }
    baris.push({
      baris: i + 1,
      nama,
      kelas_umum: teksSel(barisMentah, kolomKelas),
      nilai,
      jilid: kolomJilid >= 0 ? teksSel(barisMentah, kolomJilid) : "",
    });
  }
  if (baris.length === 0) {
    throw new Error("Tidak ada baris siswa yang dapat dibaca dari file ini.");
  }
  if (baris.length > 1000) {
    throw new Error("Data lebih dari 1000 baris. Bagi file menjadi beberapa bagian.");
  }
  return {
    kolom: kolomNilai.map(({ kunci, label, ada_jilid, kolom_fiqih_junior }) => ({
      kunci,
      label,
      ada_jilid,
      kolom_fiqih_junior,
    })),
    baris,
  };
}
