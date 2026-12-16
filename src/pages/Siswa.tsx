import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import type {
  Kelas,
  KelasUmum,
  Paginasi,
  PengaturanPublik,
  Saklar,
  Siswa as SiswaTipe,
  User,
} from "../lib/api";
import { exportSiswa, unduhTemplateSiswa } from "../lib/excel";
import {
  LencanaAktif,
  Modal,
  ModalImportExcel,
  NavigasiHalaman,
  PesanError,
  PesanSukses,
  cetakTabel,
  inputClass,
  labelClass,
  tombolKecil,
  tombolKecilMerah,
  tombolKedua,
  tombolUtama,
} from "./komponen";

type Props = {
  user: User;
  pengaturan: PengaturanPublik;
  saklar: Saklar;
};

type FormSiswa = {
  nis: string;
  nisn: string;
  nama: string;
  jenis_kelamin: string;
  kelas_id: string;
  kelas_umum_id: string;
  tempat_lahir: string;
  tanggal_lahir: string;
  nama_orang_tua: string;
  no_hp_orang_tua: string;
  alamat: string;
  tahun_ajaran: string;
  aktif: boolean;
};

const FORM_KOSONG: FormSiswa = {
  nis: "",
  nisn: "",
  nama: "",
  jenis_kelamin: "",
  kelas_id: "",
  kelas_umum_id: "",
  tempat_lahir: "",
  tanggal_lahir: "",
  nama_orang_tua: "",
  no_hp_orang_tua: "",
  alamat: "",
  tahun_ajaran: "",
  aktif: true,
};

export default function Siswa({ user, pengaturan, saklar }: Props) {
  const bisaTulis = user.role === "admin" || user.role === "pengelola";
  const [daftar, setDaftar] = useState<SiswaTipe[]>([]);
  const [kelas, setKelas] = useState<Kelas[]>([]);
  const [kelasUmum, setKelasUmum] = useState<KelasUmum[]>([]);
  const [paginasi, setPaginasi] = useState<Paginasi>({
    total: 0,
    halaman: 1,
    per_halaman: 20,
    total_halaman: 1,
  });
  const [halaman, setHalaman] = useState(1);
  const [cari, setCari] = useState("");
  const [kelasFilter, setKelasFilter] = useState("");
  const [kelasUmumFilter, setKelasUmumFilter] = useState("");
  const [aktifFilter, setAktifFilter] = useState("1");
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [formTerbuka, setFormTerbuka] = useState(false);
  const [sedangEdit, setSedangEdit] = useState<SiswaTipe | null>(null);
  const [form, setForm] = useState<FormSiswa>(FORM_KOSONG);
  const [menyimpan, setMenyimpan] = useState(false);
  const [importTerbuka, setImportTerbuka] = useState(false);
  const [memproses, setMemproses] = useState(false);

  const querySaring = useCallback(() => {
    const params = new URLSearchParams();
    if (cari.trim()) params.set("cari", cari.trim());
    if (kelasFilter) params.set("kelompok_id", kelasFilter);
    if (kelasUmumFilter) params.set("kelas_umum_id", kelasUmumFilter);
    if (aktifFilter) params.set("aktif", aktifFilter);
    return params;
  }, [cari, kelasFilter, kelasUmumFilter, aktifFilter]);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const params = querySaring();
      params.set("halaman", String(halaman));
      params.set("per_halaman", "20");
      const data = await api<{
        ok: boolean;
        siswa: SiswaTipe[];
        paginasi: Paginasi;
      }>(`/api/siswa?${params.toString()}`);
      setDaftar(data.siswa);
      setPaginasi(data.paginasi);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data siswa gagal dimuat.");
    } finally {
      setMemuat(false);
    }
  }, [querySaring, halaman]);

  useEffect(() => {
    const timer = setTimeout(muat, 300);
    return () => clearTimeout(timer);
  }, [muat]);

  useEffect(() => {
    api<{ ok: boolean; kelas: Kelas[] }>("/api/kelas")
      .then((data) => setKelas(data.kelas))
      .catch(() => undefined);
    api<{ ok: boolean; kelas_umum: KelasUmum[] }>("/api/kelas-umum")
      .then((data) => setKelasUmum(data.kelas_umum))
      .catch(() => undefined);
  }, []);

  function ubahForm(kunci: keyof FormSiswa, nilai: string | boolean) {
    setForm((sebelumnya) => ({ ...sebelumnya, [kunci]: nilai }));
  }

  function bukaTambah() {
    setSedangEdit(null);
    setForm({ ...FORM_KOSONG, tahun_ajaran: pengaturan.tahun_ajaran });
    setFormTerbuka(true);
  }

  function bukaEdit(siswa: SiswaTipe) {
    setSedangEdit(siswa);
    setForm({
      nis: siswa.nis ?? "",
      nisn: siswa.nisn ?? "",
      nama: siswa.nama,
      jenis_kelamin: siswa.jenis_kelamin ?? "",
      kelas_id: siswa.kelas_id ? String(siswa.kelas_id) : "",
      kelas_umum_id: siswa.kelas_umum_id ? String(siswa.kelas_umum_id) : "",
      tempat_lahir: siswa.tempat_lahir ?? "",
      tanggal_lahir: siswa.tanggal_lahir ?? "",
      nama_orang_tua: siswa.nama_orang_tua ?? "",
      no_hp_orang_tua: siswa.no_hp_orang_tua ?? "",
      alamat: siswa.alamat ?? "",
      tahun_ajaran: siswa.tahun_ajaran ?? "",
      aktif: siswa.aktif,
    });
    setFormTerbuka(true);
  }

  async function simpan(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSukses("");
    setMenyimpan(true);
    try {
      const data = await api<{ ok: boolean; message: string }>(
        sedangEdit ? `/api/siswa/${sedangEdit.id}` : "/api/siswa",
        {
          method: sedangEdit ? "PUT" : "POST",
          body: JSON.stringify({
            ...form,
            kelas_id: form.kelas_id ? Number(form.kelas_id) : null,
            kelas_umum_id: form.kelas_umum_id ? Number(form.kelas_umum_id) : null,
          }),
        },
      );
      setSukses(data.message);
      setFormTerbuka(false);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data siswa gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function hapus(siswa: SiswaTipe) {
    if (!window.confirm(`Hapus data siswa "${siswa.nama}"?`)) return;
    setError("");
    setSukses("");
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/siswa/${siswa.id}`,
        { method: "DELETE" },
      );
      setSukses(data.message);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data siswa gagal dihapus.");
    }
  }

  async function jalankanExport() {
    setError("");
    setMemproses(true);
    try {
      const data = await api<{ ok: boolean; siswa: SiswaTipe[] }>(
        `/api/siswa/export-data?${querySaring().toString()}`,
      );
      await exportSiswa(data.siswa);
      setSukses(`${data.siswa.length} data siswa diexport ke Excel.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Export Excel gagal.");
    } finally {
      setMemproses(false);
    }
  }

  async function jalankanCetak() {
    setError("");
    setMemproses(true);
    try {
      const data = await api<{ ok: boolean; siswa: SiswaTipe[] }>(
        `/api/siswa/cetak-data?${querySaring().toString()}`,
      );
      cetakTabel({
        judul: "Daftar Siswa Program Unggulan Sore",
        namaMadrasah: pengaturan.nama_madrasah,
        tahunAjaran: pengaturan.tahun_ajaran,
        semester: pengaturan.semester,
        kolom: ["No", "NIS", "NISN", "Nama Siswa", "JK", "Kelas Umum", "Kelompok", "Nama Orang Tua", "No HP Orang Tua"],
        baris: data.siswa.map((s, i) => [
          String(i + 1),
          s.nis ?? "",
          s.nisn ?? "",
          s.nama,
          s.jenis_kelamin ?? "",
          s.kelas_umum_nama ?? "",
          s.kelompok_nama ?? "",
          s.nama_orang_tua ?? "",
          s.no_hp_orang_tua ?? "",
        ]),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cetak daftar siswa gagal.");
    } finally {
      setMemproses(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <h3 className="font-bold text-gray-900">Data Siswa</h3>
            <p className="text-sm text-gray-500">
              {paginasi.total} siswa sesuai saringan
              {bisaTulis ? "" : " · akun ustadz hanya dapat melihat"}
            </p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {bisaTulis && saklar.fitur.import_excel ? (
              <button
                type="button"
                className={tombolKedua}
                onClick={() => setImportTerbuka(true)}
              >
                Import Excel
              </button>
            ) : null}
            {bisaTulis && saklar.fitur.export_excel ? (
              <button
                type="button"
                className={tombolKedua}
                disabled={memproses}
                onClick={jalankanExport}
              >
                Export Excel
              </button>
            ) : null}
            {saklar.fitur.cetak ? (
              <button
                type="button"
                className={tombolKedua}
                disabled={memproses}
                onClick={jalankanCetak}
              >
                Cetak
              </button>
            ) : null}
            {bisaTulis ? (
              <button type="button" className={tombolUtama} onClick={bukaTambah}>
                + Tambah Siswa
              </button>
            ) : null}
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
          <input
            className={inputClass}
            placeholder="Cari nama, NIS, NISN, kelas, atau kelompok..."
            value={cari}
            onChange={(event) => {
              setCari(event.target.value);
              setHalaman(1);
            }}
          />
          <select
            className={inputClass}
            value={kelasUmumFilter}
            onChange={(event) => {
              setKelasUmumFilter(event.target.value);
              setHalaman(1);
            }}
            aria-label="Saring kelas umum"
          >
            <option value="">Semua kelas umum</option>
            <option value="tanpa">Belum berkelas umum</option>
            {kelasUmum.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nama}
                {item.aktif ? "" : " (nonaktif)"}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            value={kelasFilter}
            onChange={(event) => {
              setKelasFilter(event.target.value);
              setHalaman(1);
            }}
          >
            <option value="">Semua kelompok</option>
            <option value="tanpa">Belum berkelompok</option>
            {kelas.map((item) => (
              <option key={item.id} value={item.id}>
                {item.nama}
                {item.aktif ? "" : " (nonaktif)"}
              </option>
            ))}
          </select>
          <select
            className={inputClass}
            value={aktifFilter}
            onChange={(event) => {
              setAktifFilter(event.target.value);
              setHalaman(1);
            }}
          >
            <option value="1">Siswa aktif</option>
            <option value="0">Siswa nonaktif</option>
            <option value="">Semua status</option>
          </select>
        </div>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        {memuat ? (
          <p className="p-5 text-sm text-gray-500">Memuat data siswa...</p>
        ) : daftar.length === 0 ? (
          <p className="p-5 text-sm leading-6 text-gray-500">
            Belum ada siswa yang cocok.{" "}
            {bisaTulis
              ? "Tambahkan siswa satu-satu atau import dari Excel."
              : "Data akan tampil setelah diisi pengelola."}
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="sticky left-0 bg-gray-50 px-4 py-3">Nama Siswa</th>
                    <th className="px-4 py-3">NIS / NISN</th>
                    <th className="px-4 py-3">JK</th>
                    <th className="px-4 py-3">Kelas Umum</th>
                    <th className="px-4 py-3">Kelompok</th>
                    <th className="px-4 py-3">Orang Tua</th>
                    <th className="px-4 py-3">Status</th>
                    {bisaTulis ? <th className="px-4 py-3 text-right">Aksi</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {daftar.map((siswa) => (
                    <tr key={siswa.id} className="border-t border-gray-100">
                      <td className="sticky left-0 bg-white px-4 py-3 font-semibold text-gray-900">
                        {siswa.nama}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {siswa.nis ?? "—"}
                        <span className="block text-xs text-gray-400">
                          {siswa.nisn ?? ""}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {siswa.jenis_kelamin ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {siswa.kelas_umum_nama ?? "Belum berkelas umum"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {siswa.kelompok_nama ?? "Belum berkelompok"}
                        {(siswa.cabang ?? []).length > 0 ? (
                          <span className="block text-xs text-sky-700">
                            {(siswa.cabang ?? [])
                              .map((c) => `${c.nama_hari}: ${c.kelas_nama}`)
                              .join(" · ")}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {siswa.nama_orang_tua ?? "—"}
                        <span className="block text-xs text-gray-400">
                          {siswa.no_hp_orang_tua ?? ""}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <LencanaAktif aktif={siswa.aktif} />
                      </td>
                      {bisaTulis ? (
                        <td className="px-4 py-3">
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              className={tombolKecil}
                              onClick={() => bukaEdit(siswa)}
                            >
                              Ubah
                            </button>
                            <button
                              type="button"
                              className={tombolKecilMerah}
                              onClick={() => hapus(siswa)}
                            >
                              Hapus
                            </button>
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="border-t border-gray-100 px-3">
              <NavigasiHalaman paginasi={paginasi} onHalaman={setHalaman} />
            </div>
          </>
        )}
      </section>

      {formTerbuka ? (
        <Modal
          judul={sedangEdit ? "Ubah Data Siswa" : "Tambah Siswa"}
          onTutup={() => setFormTerbuka(false)}
          lebar="max-w-2xl"
        >
          <form onSubmit={simpan} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="siswa-nama">Nama siswa *</label>
              <input
                id="siswa-nama"
                className={inputClass}
                value={form.nama}
                onChange={(e) => ubahForm("nama", e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-nis">NIS</label>
              <input
                id="siswa-nis"
                className={inputClass}
                value={form.nis}
                onChange={(e) => ubahForm("nis", e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-nisn">NISN</label>
              <input
                id="siswa-nisn"
                className={inputClass}
                inputMode="numeric"
                value={form.nisn}
                onChange={(e) => ubahForm("nisn", e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-jk">Jenis kelamin</label>
              <select
                id="siswa-jk"
                className={inputClass}
                value={form.jenis_kelamin}
                onChange={(e) => ubahForm("jenis_kelamin", e.target.value)}
              >
                <option value="">Belum diisi</option>
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-kelas-umum">Kelas umum</label>
              <select
                id="siswa-kelas-umum"
                className={inputClass}
                value={form.kelas_umum_id}
                onChange={(e) => ubahForm("kelas_umum_id", e.target.value)}
              >
                <option value="">Belum berkelas umum</option>
                {kelasUmum.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.nama}
                    {item.aktif ? "" : " (nonaktif)"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-kelas">Kelompok</label>
              <select
                id="siswa-kelas"
                className={inputClass}
                value={form.kelas_id}
                onChange={(e) => ubahForm("kelas_id", e.target.value)}
              >
                <option value="">Belum berkelompok</option>
                {kelas.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.nama}
                    {item.aktif ? "" : " (nonaktif)"}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-tempat">Tempat lahir</label>
              <input
                id="siswa-tempat"
                className={inputClass}
                value={form.tempat_lahir}
                onChange={(e) => ubahForm("tempat_lahir", e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-tanggal">Tanggal lahir</label>
              <input
                id="siswa-tanggal"
                type="date"
                className={inputClass}
                value={form.tanggal_lahir}
                onChange={(e) => ubahForm("tanggal_lahir", e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-ortu">Nama orang tua</label>
              <input
                id="siswa-ortu"
                className={inputClass}
                value={form.nama_orang_tua}
                onChange={(e) => ubahForm("nama_orang_tua", e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-hp">No HP orang tua</label>
              <input
                id="siswa-hp"
                className={inputClass}
                inputMode="tel"
                value={form.no_hp_orang_tua}
                onChange={(e) => ubahForm("no_hp_orang_tua", e.target.value)}
              />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="siswa-alamat">Alamat</label>
              <textarea
                id="siswa-alamat"
                className={inputClass}
                rows={2}
                value={form.alamat}
                onChange={(e) => ubahForm("alamat", e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="siswa-tapel">Tahun ajaran</label>
              <input
                id="siswa-tapel"
                className={inputClass}
                value={form.tahun_ajaran}
                onChange={(e) => ubahForm("tahun_ajaran", e.target.value)}
                placeholder="2026/2027"
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-gray-700">
              <input
                type="checkbox"
                checked={form.aktif}
                onChange={(e) => ubahForm("aktif", e.target.checked)}
                className="h-4 w-4 accent-yellow-500"
              />
              Siswa aktif
            </label>
            <div className="flex gap-2 sm:col-span-2">
              <button type="submit" className={tombolUtama} disabled={menyimpan}>
                {menyimpan ? "Menyimpan..." : "Simpan"}
              </button>
              <button
                type="button"
                className={tombolKedua}
                onClick={() => setFormTerbuka(false)}
              >
                Batal
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {importTerbuka ? (
        <ModalImportExcel
          jenis="siswa"
          label="Data Siswa"
          onTutup={() => setImportTerbuka(false)}
          unduhTemplate={unduhTemplateSiswa}
          onSelesai={(pesan) => {
            setSukses(pesan);
            setHalaman(1);
            muat();
          }}
        />
      ) : null}
    </div>
  );
}
