import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import type {
  Mapel,
  Paginasi,
  PengaturanPublik,
  Saklar,
  Ustadz as UstadzTipe,
} from "../lib/api";
import { exportUstadz, unduhTemplateUstadz } from "../lib/excel";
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
  pengaturan: PengaturanPublik;
  saklar: Saklar;
};

type FormUstadz = {
  nama: string;
  nip_nuptk: string;
  jenis_kelamin: string;
  no_hp: string;
  email: string;
  mapel_ids: number[];
  aktif: boolean;
};

const FORM_KOSONG: FormUstadz = {
  nama: "",
  nip_nuptk: "",
  jenis_kelamin: "",
  no_hp: "",
  email: "",
  mapel_ids: [],
  aktif: true,
};

export default function Ustadz({ pengaturan, saklar }: Props) {
  const [daftar, setDaftar] = useState<UstadzTipe[]>([]);
  const [mapel, setMapel] = useState<Mapel[]>([]);
  const [paginasi, setPaginasi] = useState<Paginasi>({
    total: 0,
    halaman: 1,
    per_halaman: 20,
    total_halaman: 1,
  });
  const [halaman, setHalaman] = useState(1);
  const [cari, setCari] = useState("");
  const [mapelFilter, setMapelFilter] = useState("");
  const [aktifFilter, setAktifFilter] = useState("1");
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [formTerbuka, setFormTerbuka] = useState(false);
  const [sedangEdit, setSedangEdit] = useState<UstadzTipe | null>(null);
  const [form, setForm] = useState<FormUstadz>(FORM_KOSONG);
  const [menyimpan, setMenyimpan] = useState(false);
  const [importTerbuka, setImportTerbuka] = useState(false);
  const [memproses, setMemproses] = useState(false);

  const querySaring = useCallback(() => {
    const params = new URLSearchParams();
    if (cari.trim()) params.set("cari", cari.trim());
    if (mapelFilter) params.set("mapel_id", mapelFilter);
    if (aktifFilter) params.set("aktif", aktifFilter);
    return params;
  }, [cari, mapelFilter, aktifFilter]);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const params = querySaring();
      params.set("halaman", String(halaman));
      params.set("per_halaman", "20");
      const data = await api<{
        ok: boolean;
        ustadz: UstadzTipe[];
        paginasi: Paginasi;
      }>(`/api/ustadz?${params.toString()}`);
      setDaftar(data.ustadz);
      setPaginasi(data.paginasi);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data ustadz gagal dimuat.");
    } finally {
      setMemuat(false);
    }
  }, [querySaring, halaman]);

  useEffect(() => {
    const timer = setTimeout(muat, 300);
    return () => clearTimeout(timer);
  }, [muat]);

  useEffect(() => {
    api<{ ok: boolean; mapel: Mapel[] }>("/api/mapel")
      .then((data) => setMapel(data.mapel))
      .catch(() => undefined);
  }, []);

  function ubahForm(kunci: keyof FormUstadz, nilai: string | boolean) {
    setForm((sebelumnya) => ({ ...sebelumnya, [kunci]: nilai }));
  }

  function alihMapel(mapelId: number, dicentang: boolean) {
    setForm((sebelumnya) => ({
      ...sebelumnya,
      mapel_ids: dicentang
        ? [...sebelumnya.mapel_ids, mapelId]
        : sebelumnya.mapel_ids.filter((id) => id !== mapelId),
    }));
  }

  function bukaTambah() {
    setSedangEdit(null);
    setForm(FORM_KOSONG);
    setFormTerbuka(true);
  }

  function bukaEdit(ustadz: UstadzTipe) {
    setSedangEdit(ustadz);
    setForm({
      nama: ustadz.nama,
      nip_nuptk: ustadz.nip_nuptk ?? "",
      jenis_kelamin: ustadz.jenis_kelamin ?? "",
      no_hp: ustadz.no_hp ?? "",
      email: ustadz.email ?? "",
      mapel_ids: ustadz.mapel_ids ?? (ustadz.mapel_id ? [ustadz.mapel_id] : []),
      aktif: ustadz.aktif,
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
        sedangEdit ? `/api/ustadz/${sedangEdit.id}` : "/api/ustadz",
        {
          method: sedangEdit ? "PUT" : "POST",
          body: JSON.stringify(form),
        },
      );
      setSukses(data.message);
      setFormTerbuka(false);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data ustadz gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function hapus(ustadz: UstadzTipe) {
    if (!window.confirm(`Hapus data ustadz "${ustadz.nama}"?`)) return;
    setError("");
    setSukses("");
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/ustadz/${ustadz.id}`,
        { method: "DELETE" },
      );
      setSukses(data.message);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data ustadz gagal dihapus.");
    }
  }

  async function jalankanExport() {
    setError("");
    setMemproses(true);
    try {
      const data = await api<{ ok: boolean; ustadz: UstadzTipe[] }>(
        `/api/ustadz/export-data?${querySaring().toString()}`,
      );
      await exportUstadz(data.ustadz);
      setSukses(`${data.ustadz.length} data ustadz diexport ke Excel.`);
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
      const data = await api<{ ok: boolean; ustadz: UstadzTipe[] }>(
        `/api/ustadz/cetak-data?${querySaring().toString()}`,
      );
      cetakTabel({
        judul: "Daftar Ustadz/Guru Program Unggulan Sore",
        namaMadrasah: pengaturan.nama_madrasah,
        tahunAjaran: pengaturan.tahun_ajaran,
        semester: pengaturan.semester,
        kolom: ["No", "Nama Ustadz/Guru", "NIP/NUPTK", "JK", "Mapel/Program", "No HP", "Email"],
        baris: data.ustadz.map((u, i) => [
          String(i + 1),
          u.nama,
          u.nip_nuptk ?? "",
          u.jenis_kelamin ?? "",
          u.mapel_nama ?? "",
          u.no_hp ?? "",
          u.email ?? "",
        ]),
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cetak daftar ustadz gagal.");
    } finally {
      setMemproses(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div>
            <h3 className="font-bold text-gray-900">Data Ustadz/Guru</h3>
            <p className="text-sm text-gray-500">
              {paginasi.total} ustadz sesuai saringan
            </p>
          </div>
          <div className="ml-auto flex flex-wrap gap-2">
            {saklar.fitur.import_excel ? (
              <button
                type="button"
                className={tombolKedua}
                onClick={() => setImportTerbuka(true)}
              >
                Import Excel
              </button>
            ) : null}
            {saklar.fitur.export_excel ? (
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
            <button type="button" className={tombolUtama} onClick={bukaTambah}>
              + Tambah Ustadz
            </button>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-3">
          <input
            className={inputClass}
            placeholder="Cari nama, NIP/NUPTK, email, mapel..."
            value={cari}
            onChange={(event) => {
              setCari(event.target.value);
              setHalaman(1);
            }}
          />
          <select
            className={inputClass}
            value={mapelFilter}
            onChange={(event) => {
              setMapelFilter(event.target.value);
              setHalaman(1);
            }}
          >
            <option value="">Semua mapel/program</option>
            <option value="tanpa">Belum bermapel</option>
            {mapel.map((item) => (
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
            <option value="1">Ustadz aktif</option>
            <option value="0">Ustadz nonaktif</option>
            <option value="">Semua status</option>
          </select>
        </div>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        {memuat ? (
          <p className="p-5 text-sm text-gray-500">Memuat data ustadz...</p>
        ) : daftar.length === 0 ? (
          <p className="p-5 text-sm leading-6 text-gray-500">
            Belum ada ustadz yang cocok. Tambahkan satu-satu atau import dari Excel.
          </p>
        ) : (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-left text-sm">
                <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="sticky left-0 bg-gray-50 px-4 py-3">Nama Ustadz/Guru</th>
                    <th className="px-4 py-3">NIP/NUPTK</th>
                    <th className="px-4 py-3">JK</th>
                    <th className="px-4 py-3">Mapel/Program</th>
                    <th className="px-4 py-3">Kontak</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {daftar.map((ustadz) => (
                    <tr key={ustadz.id} className="border-t border-gray-100">
                      <td className="sticky left-0 bg-white px-4 py-3 font-semibold text-gray-900">
                        {ustadz.nama}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {ustadz.nip_nuptk ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {ustadz.jenis_kelamin ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {ustadz.mapel_nama ?? "Belum bermapel"}
                      </td>
                      <td className="px-4 py-3 text-gray-600">
                        {ustadz.no_hp ?? "—"}
                        <span className="block text-xs text-gray-400">
                          {ustadz.email ?? ""}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <LencanaAktif aktif={ustadz.aktif} />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            className={tombolKecil}
                            onClick={() => bukaEdit(ustadz)}
                          >
                            Ubah
                          </button>
                          <button
                            type="button"
                            className={tombolKecilMerah}
                            onClick={() => hapus(ustadz)}
                          >
                            Hapus
                          </button>
                        </div>
                      </td>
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
          judul={sedangEdit ? "Ubah Data Ustadz" : "Tambah Ustadz"}
          onTutup={() => setFormTerbuka(false)}
          lebar="max-w-2xl"
        >
          <form onSubmit={simpan} className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label className={labelClass} htmlFor="ustadz-nama">
                Nama ustadz/guru *
              </label>
              <input
                id="ustadz-nama"
                className={inputClass}
                value={form.nama}
                onChange={(e) => ubahForm("nama", e.target.value)}
                required
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="ustadz-nip">NIP/NUPTK</label>
              <input
                id="ustadz-nip"
                className={inputClass}
                value={form.nip_nuptk}
                onChange={(e) => ubahForm("nip_nuptk", e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="ustadz-jk">Jenis kelamin</label>
              <select
                id="ustadz-jk"
                className={inputClass}
                value={form.jenis_kelamin}
                onChange={(e) => ubahForm("jenis_kelamin", e.target.value)}
              >
                <option value="">Belum diisi</option>
                <option value="L">Laki-laki</option>
                <option value="P">Perempuan</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <span className={labelClass}>
                Mapel/program yang diajar (boleh lebih dari satu)
              </span>
              {mapel.filter(
                (item) => item.aktif || form.mapel_ids.includes(item.id),
              ).length === 0 ? (
                <p className="rounded-xl border border-dashed border-gray-300 px-3 py-2.5 text-sm text-gray-500">
                  Belum ada mapel aktif. Buat dulu di menu Kelompok &amp; Mapel.
                </p>
              ) : (
                <div className="grid max-h-48 gap-2 overflow-y-auto pr-1 sm:grid-cols-2">
                  {mapel
                    .filter(
                      (item) => item.aktif || form.mapel_ids.includes(item.id),
                    )
                    .map((item) => {
                      const dicentang = form.mapel_ids.includes(item.id);
                      return (
                        <label
                          key={item.id}
                          className={`flex min-h-[44px] cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2 text-sm font-medium ${
                            dicentang
                              ? "border-yellow-400 bg-yellow-50 text-gray-900"
                              : "border-gray-300 bg-white text-gray-700"
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={dicentang}
                            onChange={(e) => alihMapel(item.id, e.target.checked)}
                            className="h-5 w-5 shrink-0 accent-yellow-500"
                          />
                          <span className="min-w-0 truncate">
                            {item.nama}
                            {item.aktif ? "" : " (nonaktif)"}
                          </span>
                        </label>
                      );
                    })}
                </div>
              )}
              <p className="mt-1.5 text-xs text-gray-500">
                {form.mapel_ids.length === 0
                  ? "Belum bermapel."
                  : `${form.mapel_ids.length} mapel dipilih.`}
              </p>
            </div>
            <div>
              <label className={labelClass} htmlFor="ustadz-hp">No HP</label>
              <input
                id="ustadz-hp"
                className={inputClass}
                inputMode="tel"
                value={form.no_hp}
                onChange={(e) => ubahForm("no_hp", e.target.value)}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="ustadz-email">Email</label>
              <input
                id="ustadz-email"
                type="email"
                className={inputClass}
                value={form.email}
                onChange={(e) => ubahForm("email", e.target.value)}
              />
            </div>
            <label className="flex items-center gap-2 self-end pb-2 text-sm font-medium text-gray-700">
              <input
                type="checkbox"
                checked={form.aktif}
                onChange={(e) => ubahForm("aktif", e.target.checked)}
                className="h-4 w-4 accent-yellow-500"
              />
              Ustadz aktif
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
          jenis="ustadz"
          label="Data Ustadz"
          onTutup={() => setImportTerbuka(false)}
          unduhTemplate={unduhTemplateUstadz}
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
