import { useCallback, useEffect, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import type { Kelas, Mapel } from "../lib/api";
import {
  LencanaAktif,
  Modal,
  PesanError,
  PesanSukses,
  inputClass,
  labelClass,
  tombolKecil,
  tombolKecilMerah,
  tombolKedua,
  tombolUtama,
} from "./komponen";

type Tab = "kelas" | "mapel";

export default function Master() {
  const [tab, setTab] = useState<Tab>("kelas");
  const [kelas, setKelas] = useState<Kelas[]>([]);
  const [mapel, setMapel] = useState<Mapel[]>([]);
  const [cari, setCari] = useState("");
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [formTerbuka, setFormTerbuka] = useState(false);
  const [sedangEdit, setSedangEdit] = useState<Kelas | Mapel | null>(null);
  const [nama, setNama] = useState("");
  const [tingkat, setTingkat] = useState("");
  const [waliKelas, setWaliKelas] = useState("");
  const [kode, setKode] = useState("");
  const [aktif, setAktif] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const query = cari.trim() ? `?cari=${encodeURIComponent(cari.trim())}` : "";
      const [dataKelas, dataMapel] = await Promise.all([
        api<{ ok: boolean; kelas: Kelas[] }>(`/api/kelas${query}`),
        api<{ ok: boolean; mapel: Mapel[] }>(`/api/mapel${query}`),
      ]);
      setKelas(dataKelas.kelas);
      setMapel(dataMapel.mapel);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data master gagal dimuat.");
    } finally {
      setMemuat(false);
    }
  }, [cari]);

  useEffect(() => {
    const timer = setTimeout(muat, 300);
    return () => clearTimeout(timer);
  }, [muat]);

  function bukaTambah() {
    setSedangEdit(null);
    setNama("");
    setTingkat("");
    setWaliKelas("");
    setKode("");
    setAktif(true);
    setFormTerbuka(true);
  }

  function bukaEdit(item: Kelas | Mapel) {
    setSedangEdit(item);
    setNama(item.nama);
    setAktif(item.aktif);
    if (tab === "kelas") {
      const k = item as Kelas;
      setTingkat(k.tingkat ?? "");
      setWaliKelas(k.wali_kelas ?? "");
    } else {
      setKode((item as Mapel).kode ?? "");
    }
    setFormTerbuka(true);
  }

  async function simpan(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSukses("");
    setMenyimpan(true);
    try {
      const body =
        tab === "kelas"
          ? { nama, tingkat, wali_kelas: waliKelas, aktif }
          : { nama, kode, aktif };
      const data = await api<{ ok: boolean; message: string }>(
        sedangEdit ? `/api/${tab}/${sedangEdit.id}` : `/api/${tab}`,
        { method: sedangEdit ? "PUT" : "POST", body: JSON.stringify(body) },
      );
      setSukses(data.message);
      setFormTerbuka(false);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function hapus(item: Kelas | Mapel) {
    const label = tab === "kelas" ? "kelas/kelompok" : "mapel/program";
    if (!window.confirm(`Hapus ${label} "${item.nama}"?`)) return;
    setError("");
    setSukses("");
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/${tab}/${item.id}`,
        { method: "DELETE" },
      );
      setSukses(data.message);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data gagal dihapus.");
    }
  }

  async function ubahAktif(item: Kelas | Mapel) {
    setError("");
    setSukses("");
    try {
      const body =
        tab === "kelas"
          ? {
              nama: item.nama,
              tingkat: (item as Kelas).tingkat ?? "",
              wali_kelas: (item as Kelas).wali_kelas ?? "",
              aktif: !item.aktif,
            }
          : { nama: item.nama, kode: (item as Mapel).kode ?? "", aktif: !item.aktif };
      await api(`/api/${tab}/${item.id}`, {
        method: "PUT",
        body: JSON.stringify(body),
      });
      setSukses(
        `"${item.nama}" sekarang ${item.aktif ? "nonaktif" : "aktif"}.`,
      );
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status gagal diubah.");
    }
  }

  const daftar = tab === "kelas" ? kelas : mapel;

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl bg-gray-100 p-1">
            {(
              [
                ["kelas", "Kelas/Kelompok"],
                ["mapel", "Mapel/Program"],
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
          <button type="button" className={`${tombolUtama} ml-auto`} onClick={bukaTambah}>
            + Tambah {tab === "kelas" ? "Kelas" : "Mapel"}
          </button>
        </div>
        <input
          className={`${inputClass} mt-4`}
          placeholder={
            tab === "kelas"
              ? "Cari nama kelas, tingkat, atau wali kelas..."
              : "Cari nama mapel/program atau kode..."
          }
          value={cari}
          onChange={(event) => setCari(event.target.value)}
        />
        <p className="mt-3 text-sm leading-6 text-gray-500">
          {tab === "kelas"
            ? "Kelas/kelompok di sini menjadi pilihan pada data siswa dan kolom Kelas/Kelompok saat import Excel."
            : "Mapel/program di sini menjadi pilihan pada data ustadz dan kolom Mapel/Program saat import Excel."}
        </p>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        {memuat ? (
          <p className="p-5 text-sm text-gray-500">Memuat data master...</p>
        ) : daftar.length === 0 ? (
          <p className="p-5 text-sm leading-6 text-gray-500">
            Belum ada data {tab === "kelas" ? "kelas/kelompok" : "mapel/program"}.
            Klik tombol tambah untuk membuat yang pertama.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Nama</th>
                  <th className="px-4 py-3">{tab === "kelas" ? "Tingkat" : "Kode"}</th>
                  <th className="px-4 py-3">
                    {tab === "kelas" ? "Wali Kelas" : "Ustadz Pengampu"}
                  </th>
                  <th className="px-4 py-3">
                    {tab === "kelas" ? "Siswa Aktif" : "Status"}
                  </th>
                  {tab === "kelas" ? <th className="px-4 py-3">Status</th> : null}
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {daftar.map((item) => (
                  <tr key={item.id} className="border-t border-gray-100">
                    <td className="px-4 py-3 font-semibold text-gray-900">{item.nama}</td>
                    <td className="px-4 py-3 text-gray-600">
                      {tab === "kelas"
                        ? ((item as Kelas).tingkat ?? "—")
                        : ((item as Mapel).kode ?? "—")}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {tab === "kelas"
                        ? ((item as Kelas).wali_kelas ?? "—")
                        : `${(item as Mapel).jumlah_ustadz} ustadz`}
                    </td>
                    <td className="px-4 py-3 text-gray-600">
                      {tab === "kelas" ? (
                        `${(item as Kelas).jumlah_siswa} siswa`
                      ) : (
                        <LencanaAktif aktif={item.aktif} />
                      )}
                    </td>
                    {tab === "kelas" ? (
                      <td className="px-4 py-3">
                        <LencanaAktif aktif={item.aktif} />
                      </td>
                    ) : null}
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          className={tombolKecil}
                          onClick={() => ubahAktif(item)}
                        >
                          {item.aktif ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button
                          type="button"
                          className={tombolKecil}
                          onClick={() => bukaEdit(item)}
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          className={tombolKecilMerah}
                          onClick={() => hapus(item)}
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
        )}
      </section>

      {formTerbuka ? (
        <Modal
          judul={`${sedangEdit ? "Ubah" : "Tambah"} ${tab === "kelas" ? "Kelas/Kelompok" : "Mapel/Program"}`}
          onTutup={() => setFormTerbuka(false)}
        >
          <form onSubmit={simpan} className="space-y-4">
            <div>
              <label className={labelClass} htmlFor="master-nama">
                Nama {tab === "kelas" ? "kelas/kelompok" : "mapel/program"} *
              </label>
              <input
                id="master-nama"
                className={inputClass}
                value={nama}
                onChange={(event) => setNama(event.target.value)}
                placeholder={tab === "kelas" ? "Contoh: 7A Unggulan" : "Contoh: Tahfidz"}
                required
              />
            </div>
            {tab === "kelas" ? (
              <>
                <div>
                  <label className={labelClass} htmlFor="master-tingkat">
                    Tingkat
                  </label>
                  <input
                    id="master-tingkat"
                    className={inputClass}
                    value={tingkat}
                    onChange={(event) => setTingkat(event.target.value)}
                    placeholder="Contoh: VII"
                  />
                </div>
                <div>
                  <label className={labelClass} htmlFor="master-wali">
                    Wali kelas
                  </label>
                  <input
                    id="master-wali"
                    className={inputClass}
                    value={waliKelas}
                    onChange={(event) => setWaliKelas(event.target.value)}
                    placeholder="Nama wali kelas/kelompok"
                  />
                </div>
              </>
            ) : (
              <div>
                <label className={labelClass} htmlFor="master-kode">
                  Kode
                </label>
                <input
                  id="master-kode"
                  className={inputClass}
                  value={kode}
                  onChange={(event) => setKode(event.target.value)}
                  placeholder="Contoh: THF"
                />
              </div>
            )}
            <label className="flex items-center gap-2 text-sm font-medium text-gray-700">
              <input
                type="checkbox"
                checked={aktif}
                onChange={(event) => setAktif(event.target.checked)}
                className="h-4 w-4 accent-yellow-500"
              />
              Aktif
            </label>
            <div className="flex gap-2">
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
    </div>
  );
}
