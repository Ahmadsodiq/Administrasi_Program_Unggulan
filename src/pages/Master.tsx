import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { NAMA_HARI, api } from "../lib/api";
import type {
  Kelas,
  Mapel,
  SiswaAnggotaKelas,
  SiswaCabangKelas,
} from "../lib/api";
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
  const [kelasAnggota, setKelasAnggota] = useState<Kelas | null>(null);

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
      setError(err instanceof Error ? err.message : "Data kelompok gagal dimuat.");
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
    const label = tab === "kelas" ? "kelompok" : "mapel/program";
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
                ["kelas", "Kelompok"],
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
            + Tambah {tab === "kelas" ? "Kelompok" : "Mapel"}
          </button>
        </div>
        <input
          className={`${inputClass} mt-4`}
          placeholder={
            tab === "kelas"
              ? "Cari nama kelompok, tingkat, atau pembina..."
              : "Cari nama mapel/program atau kode..."
          }
          value={cari}
          onChange={(event) => setCari(event.target.value)}
        />
        <p className="mt-3 text-sm leading-6 text-gray-500">
          {tab === "kelas"
            ? "Kelompok pembelajaran unggulan di sini menjadi pilihan pada data siswa dan kolom Kelompok saat import Excel. Absensi Pagi/Sore/Malam mengikuti kelompok ini. Kelas umum pagi diatur di menu Kelas."
            : "Mapel/program di sini menjadi pilihan pada data ustadz dan kolom Mapel/Program saat import Excel."}
        </p>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        {memuat ? (
          <p className="p-5 text-sm text-gray-500">Memuat data kelompok...</p>
        ) : daftar.length === 0 ? (
          <p className="p-5 text-sm leading-6 text-gray-500">
            Belum ada data {tab === "kelas" ? "kelompok" : "mapel/program"}.
            Klik tombol tambah untuk membuat yang pertama.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table
              className={`w-full text-left text-sm ${
                tab === "kelas" ? "min-w-[680px]" : "min-w-[560px]"
              }`}
            >
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Nama</th>
                  <th className="px-4 py-3">{tab === "kelas" ? "Tingkat" : "Kode"}</th>
                  <th className="px-4 py-3">
                    {tab === "kelas" ? "Pembina" : "Ustadz Pengampu"}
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
                        <>
                          {(item as Kelas).jumlah_siswa} siswa
                          {(item as Kelas).jumlah_efektif_hari_ini !== null &&
                          ((item as Kelas).cabang_masuk_hari_ini ?? 0) +
                            ((item as Kelas).cabang_keluar_hari_ini ?? 0) >
                            0 ? (
                            <span className="block text-xs text-gray-400">
                              hari ini efektif{" "}
                              {(item as Kelas).jumlah_efektif_hari_ini} (cabang
                              masuk {(item as Kelas).cabang_masuk_hari_ini} ·
                              keluar {(item as Kelas).cabang_keluar_hari_ini})
                            </span>
                          ) : null}
                        </>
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
                        {tab === "kelas" ? (
                          <button
                            type="button"
                            className="rounded-lg bg-yellow-400 px-2.5 py-1.5 text-xs font-bold text-gray-900 transition hover:bg-yellow-300"
                            onClick={() => setKelasAnggota(item as Kelas)}
                          >
                            Anggota
                          </button>
                        ) : null}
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

      {kelasAnggota ? (
        <ModalAnggotaKelas
          kelas={kelasAnggota}
          onTutup={() => setKelasAnggota(null)}
          onBerubah={async () => {
            await muat();
          }}
          onSelesai={async (pesan) => {
            setKelasAnggota(null);
            setError("");
            setSukses(pesan);
            await muat();
          }}
        />
      ) : null}

      {formTerbuka ? (
        <Modal
          judul={`${sedangEdit ? "Ubah" : "Tambah"} ${tab === "kelas" ? "Kelompok" : "Mapel/Program"}`}
          onTutup={() => setFormTerbuka(false)}
        >
          <form onSubmit={simpan} className="space-y-4">
            <div>
              <label className={labelClass} htmlFor="master-nama">
                Nama {tab === "kelas" ? "kelompok" : "mapel/program"} *
              </label>
              <input
                id="master-nama"
                className={inputClass}
                value={nama}
                onChange={(event) => setNama(event.target.value)}
                placeholder={tab === "kelas" ? "Contoh: Tahfidz A" : "Contoh: Tahfidz"}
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
                    Pembina kelompok
                  </label>
                  <input
                    id="master-wali"
                    className={inputClass}
                    value={waliKelas}
                    onChange={(event) => setWaliKelas(event.target.value)}
                    placeholder="Nama pembina kelompok"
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

type SaringAnggota = "semua" | "anggota" | "belum" | "lain";

function ModalAnggotaKelas({
  kelas,
  onTutup,
  onBerubah,
  onSelesai,
}: {
  kelas: Kelas;
  onTutup: () => void;
  onBerubah: () => void | Promise<void>;
  onSelesai: (pesan: string) => void | Promise<void>;
}) {
  const [tabModal, setTabModal] = useState<"utama" | "hari">("utama");
  return (
    <Modal judul={`Anggota ${kelas.nama}`} onTutup={onTutup} lebar="max-w-2xl">
      <div className="mb-3 flex rounded-xl bg-gray-100 p-1">
        {(
          [
            ["utama", "Kelompok utama"],
            ["hari", "Hari tertentu"],
          ] as Array<["utama" | "hari", string]>
        ).map(([kunci, teks]) => (
          <button
            key={kunci}
            type="button"
            onClick={() => setTabModal(kunci)}
            className={`flex-1 rounded-lg px-3 py-2 text-sm font-semibold transition ${
              tabModal === kunci
                ? "bg-yellow-400 text-gray-900"
                : "text-gray-600 hover:text-gray-900"
            }`}
          >
            {teks}
          </button>
        ))}
      </div>
      {tabModal === "utama" ? (
        <IsiAnggotaUtama kelas={kelas} onTutup={onTutup} onSelesai={onSelesai} />
      ) : (
        <IsiAnggotaHariTertentu
          kelas={kelas}
          onTutup={onTutup}
          onBerubah={onBerubah}
        />
      )}
    </Modal>
  );
}

function IsiAnggotaUtama({
  kelas,
  onTutup,
  onSelesai,
}: {
  kelas: Kelas;
  onTutup: () => void;
  onSelesai: (pesan: string) => void | Promise<void>;
}) {
  const [daftar, setDaftar] = useState<SiswaAnggotaKelas[]>([]);
  const [awal, setAwal] = useState<Set<number>>(new Set());
  const [terpilih, setTerpilih] = useState<Set<number>>(new Set());
  const [cari, setCari] = useState("");
  const [saring, setSaring] = useState<SaringAnggota>("semua");
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let batal = false;
    (async () => {
      try {
        const data = await api<{
          ok: boolean;
          siswa: SiswaAnggotaKelas[];
          anggota_ids: number[];
        }>(`/api/kelas/${kelas.id}/anggota`);
        if (batal) return;
        setDaftar(data.siswa);
        setAwal(new Set(data.anggota_ids));
        setTerpilih(new Set(data.anggota_ids));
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
  }, [kelas.id]);

  const tampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return daftar.filter((siswa) => {
      if (saring === "anggota" && !awal.has(siswa.id)) return false;
      if (saring === "belum" && siswa.kelas_id !== null) return false;
      if (
        saring === "lain" &&
        (siswa.kelas_id === null || siswa.kelas_id === kelas.id)
      ) {
        return false;
      }
      if (!kata) return true;
      return (
        siswa.nama.toLowerCase().includes(kata) ||
        (siswa.nis ?? "").toLowerCase().includes(kata) ||
        (siswa.nisn ?? "").toLowerCase().includes(kata)
      );
    });
  }, [daftar, cari, saring, awal, kelas.id]);

  const perubahan = useMemo(() => {
    let masuk = 0;
    let pindah = 0;
    let keluar = 0;
    for (const siswa of daftar) {
      const dipilih = terpilih.has(siswa.id);
      if (dipilih && !awal.has(siswa.id)) {
        if (siswa.kelas_id === null) masuk += 1;
        else pindah += 1;
      }
      if (!dipilih && awal.has(siswa.id)) keluar += 1;
    }
    return { masuk, pindah, keluar, total: masuk + pindah + keluar };
  }, [daftar, terpilih, awal]);

  function alih(id: number, dipilih: boolean) {
    setTerpilih((sebelum) => {
      const berikut = new Set(sebelum);
      if (dipilih) berikut.add(id);
      else berikut.delete(id);
      return berikut;
    });
  }

  function pilihSemuaTampil() {
    setTerpilih((sebelum) => {
      const berikut = new Set(sebelum);
      for (const siswa of tampil) berikut.add(siswa.id);
      return berikut;
    });
  }

  async function simpan() {
    if (perubahan.keluar + perubahan.pindah > 0) {
      const rincian = [
        perubahan.pindah > 0
          ? `${perubahan.pindah} siswa pindah dari kelompok lain`
          : "",
        perubahan.keluar > 0
          ? `${perubahan.keluar} siswa keluar dari kelompok ini`
          : "",
      ]
        .filter(Boolean)
        .join(" dan ");
      if (!window.confirm(`Simpan perubahan anggota "${kelas.nama}"? ${rincian}.`)) {
        return;
      }
    }
    setError("");
    setMenyimpan(true);
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/kelas/${kelas.id}/anggota`,
        {
          method: "PUT",
          body: JSON.stringify({ siswa_ids: [...terpilih] }),
        },
      );
      await onSelesai(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Anggota kelompok gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  const chip = (kunci: SaringAnggota, teks: string) => (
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
      <div className="space-y-3">
        <p className="text-sm leading-6 text-gray-600">
          Centang siswa untuk masuk ke kelompok ini sebagai{" "}
          <strong>kelompok utama</strong>, lepas centang untuk keluar. Siswa
          berlabel kelompok lain akan <strong>pindah</strong> ke kelompok ini setelah
          disimpan. Untuk ikut kelompok ini pada hari tertentu saja, pakai tab{" "}
          <strong>Hari tertentu</strong>.
        </p>
        <PesanError pesan={error} />
        <input
          className={inputClass}
          placeholder="Cari nama, NIS, atau NISN..."
          value={cari}
          onChange={(event) => setCari(event.target.value)}
        />
        <div className="flex gap-1.5 overflow-x-auto pb-0.5">
          {chip("semua", "Semua siswa")}
          {chip("anggota", "Anggota saat ini")}
          {chip("belum", "Belum berkelompok")}
          {chip("lain", "Dari kelompok lain")}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
          <button type="button" className={tombolKecil} onClick={pilihSemuaTampil}>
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
              const anggotaAwal = awal.has(siswa.id);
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
                      aria-label={`Pilih ${siswa.nama}`}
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
                          siswa.nis ? `NIS ${siswa.nis}` : "",
                          siswa.nisn ? `NISN ${siswa.nisn}` : "",
                          siswa.kelas_umum_nama
                            ? `Kelas ${siswa.kelas_umum_nama}`
                            : "",
                          siswa.jenis_kelamin === "L"
                            ? "Laki-laki"
                            : siswa.jenis_kelamin === "P"
                              ? "Perempuan"
                              : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "Tanpa NIS/NISN"}
                      </span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-1">
                      {anggotaAwal ? (
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          Anggota saat ini
                        </span>
                      ) : siswa.kelas_nama ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          dari {siswa.kelas_nama}
                        </span>
                      ) : (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                          Belum berkelompok
                        </span>
                      )}
                      {!siswa.aktif ? (
                        <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                          Nonaktif
                        </span>
                      ) : null}
                      {(siswa.cabang ?? [])
                        .filter((c) =>
                          anggotaAwal
                            ? c.kelas_id !== kelas.id
                            : c.kelas_id === kelas.id,
                        )
                        .map((c) => (
                          <span
                            key={`${c.hari}-${c.kelas_id}`}
                            className="rounded-full bg-sky-100 px-2 py-0.5 text-right text-[11px] font-semibold text-sky-800"
                          >
                            {anggotaAwal
                              ? `${c.nama_hari} ikut ${c.kelas_nama}`
                              : `${c.nama_hari} saja · utama: ${siswa.kelas_nama ?? "belum berkelompok"}`}
                          </span>
                        ))}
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
              ? "Belum ada perubahan dari anggota saat ini."
              : `Perubahan: ${perubahan.masuk} masuk, ${perubahan.pindah} pindah dari kelompok lain, ${perubahan.keluar} keluar.`}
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
                : `Simpan anggota (${terpilih.size} siswa)`}
            </button>
            <button type="button" className={tombolKedua} onClick={onTutup}>
              Batal
            </button>
          </div>
        </div>
      </div>
  );
}

type SaringCabang = "semua" | "cabang" | "utama" | "lain";

function IsiAnggotaHariTertentu({
  kelas,
  onTutup,
  onBerubah,
}: {
  kelas: Kelas;
  onTutup: () => void;
  onBerubah: () => void | Promise<void>;
}) {
  const hariAwal = (() => {
    const hariJs = new Date().getDay();
    return hariJs === 0 ? 7 : hariJs;
  })();
  const [hari, setHari] = useState(hariAwal);
  const [daftar, setDaftar] = useState<SiswaCabangKelas[]>([]);
  const [awal, setAwal] = useState<Set<number>>(new Set());
  const [terpilih, setTerpilih] = useState<Set<number>>(new Set());
  const [cari, setCari] = useState("");
  const [saring, setSaring] = useState<SaringCabang>("semua");
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [muatUlang, setMuatUlang] = useState(0);

  useEffect(() => {
    let batal = false;
    setMemuat(true);
    (async () => {
      try {
        const data = await api<{
          ok: boolean;
          siswa: SiswaCabangKelas[];
          cabang_ids: number[];
        }>(`/api/kelas/${kelas.id}/cabang?hari=${hari}`);
        if (batal) return;
        setDaftar(data.siswa);
        setAwal(new Set(data.cabang_ids));
        setTerpilih(new Set(data.cabang_ids));
        setError("");
      } catch (err) {
        if (!batal) {
          setDaftar([]);
          setAwal(new Set());
          setTerpilih(new Set());
          setError(
            err instanceof Error ? err.message : "Daftar siswa gagal dimuat.",
          );
        }
      } finally {
        if (!batal) setMemuat(false);
      }
    })();
    return () => {
      batal = true;
    };
  }, [kelas.id, hari, muatUlang]);

  const tampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return daftar.filter((siswa) => {
      if (saring === "cabang" && !awal.has(siswa.id)) return false;
      if (saring === "utama" && !siswa.utama_di_sini) return false;
      if (saring === "lain" && (siswa.utama_di_sini || awal.has(siswa.id))) {
        return false;
      }
      if (!kata) return true;
      return (
        siswa.nama.toLowerCase().includes(kata) ||
        (siswa.nis ?? "").toLowerCase().includes(kata) ||
        (siswa.nisn ?? "").toLowerCase().includes(kata) ||
        (siswa.kelas_nama ?? "").toLowerCase().includes(kata)
      );
    });
  }, [daftar, cari, saring, awal]);

  const perubahan = useMemo(() => {
    let masuk = 0;
    let pindahCabang = 0;
    let keluar = 0;
    for (const siswa of daftar) {
      if (siswa.utama_di_sini) continue;
      const dipilih = terpilih.has(siswa.id);
      if (dipilih && !awal.has(siswa.id)) {
        if (siswa.cabang_kelas_id === null) masuk += 1;
        else pindahCabang += 1;
      }
      if (!dipilih && awal.has(siswa.id)) keluar += 1;
    }
    return { masuk, pindahCabang, keluar, total: masuk + pindahCabang + keluar };
  }, [daftar, terpilih, awal]);

  function alih(id: number, dipilih: boolean) {
    setTerpilih((sebelum) => {
      const berikut = new Set(sebelum);
      if (dipilih) berikut.add(id);
      else berikut.delete(id);
      return berikut;
    });
  }

  function pilihSemuaTampil() {
    setTerpilih((sebelum) => {
      const berikut = new Set(sebelum);
      for (const siswa of tampil) {
        if (!siswa.utama_di_sini) berikut.add(siswa.id);
      }
      return berikut;
    });
  }

  async function simpan() {
    if (perubahan.pindahCabang + perubahan.keluar > 0) {
      const rincian = [
        perubahan.pindahCabang > 0
          ? `${perubahan.pindahCabang} siswa pindah cabang dari kelas lain`
          : "",
        perubahan.keluar > 0
          ? `${perubahan.keluar} siswa kembali ke kelompok utamanya`
          : "",
      ]
        .filter(Boolean)
        .join(" dan ");
      if (
        !window.confirm(
          `Simpan anggota hari ${NAMA_HARI[hari - 1]} di "${kelas.nama}"? ${rincian}.`,
        )
      ) {
        return;
      }
    }
    setError("");
    setSukses("");
    setMenyimpan(true);
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/kelas/${kelas.id}/cabang`,
        {
          method: "PUT",
          body: JSON.stringify({ hari, siswa_ids: [...terpilih] }),
        },
      );
      setSukses(data.message);
      setMuatUlang((n) => n + 1);
      await onBerubah();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Anggota hari tertentu gagal disimpan.",
      );
    } finally {
      setMenyimpan(false);
    }
  }

  const chipSaring = (kunci: SaringCabang, teks: string) => (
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
    <div className="space-y-3">
      <p className="text-sm leading-6 text-gray-600">
        Pilih hari, lalu centang siswa dari kelompok mana pun yang pada hari itu
        ikut <strong>{kelas.nama}</strong>. Kelompok utamanya tidak berubah; lepas
        centang untuk mengembalikannya ke kelompok utama pada hari itu.
      </p>
      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {NAMA_HARI.map((namaHari, indeks) => (
          <button
            key={namaHari}
            type="button"
            onClick={() => {
              setHari(indeks + 1);
              setSukses("");
            }}
            className={`shrink-0 rounded-full px-3 py-1.5 text-xs font-semibold transition ${
              hari === indeks + 1
                ? "bg-yellow-400 text-gray-900"
                : "bg-gray-100 text-gray-600 hover:text-gray-900"
            }`}
          >
            {namaHari}
          </button>
        ))}
      </div>
      <input
        className={inputClass}
        placeholder="Cari nama, NIS, NISN, kelas umum, atau kelompok utama..."
        value={cari}
        onChange={(event) => setCari(event.target.value)}
      />
      <div className="flex gap-1.5 overflow-x-auto pb-0.5">
        {chipSaring("semua", "Semua siswa")}
        {chipSaring("cabang", `Cabang ${NAMA_HARI[hari - 1]}`)}
        {chipSaring("utama", "Kelompok utama di sini")}
        {chipSaring("lain", "Lainnya")}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
        <button type="button" className={tombolKecil} onClick={pilihSemuaTampil}>
          Pilih semua tampil
        </button>
        <button
          type="button"
          className={tombolKecil}
          onClick={() => setTerpilih(new Set())}
        >
          Kosongkan pilihan
        </button>
        <span className="ml-auto font-semibold text-gray-900">
          {terpilih.size} siswa cabang {NAMA_HARI[hari - 1]}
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
        <ul className="max-h-[42vh] divide-y divide-gray-100 overflow-y-auto rounded-xl border border-gray-200">
          {tampil.map((siswa) => {
            const dipilih = terpilih.has(siswa.id);
            const cabangAwal = awal.has(siswa.id);
            const cabangKeluar =
              siswa.utama_di_sini &&
              siswa.cabang_kelas_id !== null &&
              siswa.cabang_kelas_id !== kelas.id;
            return (
              <li key={siswa.id}>
                <label
                  className={`flex min-h-[54px] items-center gap-3 px-3 py-2 transition ${
                    siswa.utama_di_sini
                      ? "bg-gray-50"
                      : dipilih
                        ? "cursor-pointer bg-yellow-50"
                        : "cursor-pointer hover:bg-gray-50"
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={siswa.utama_di_sini ? false : dipilih}
                    disabled={siswa.utama_di_sini}
                    onChange={(event) => alih(siswa.id, event.target.checked)}
                    className="h-6 w-6 shrink-0 accent-yellow-500 disabled:opacity-30"
                    aria-label={`Pilih ${siswa.nama} cabang ${NAMA_HARI[hari - 1]}`}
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
                        siswa.nis ? `NIS ${siswa.nis}` : "",
                        siswa.nisn ? `NISN ${siswa.nisn}` : "",
                        siswa.kelas_nama
                          ? `utama: ${siswa.kelas_nama}`
                          : "belum berkelompok",
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-1">
                    {siswa.utama_di_sini ? (
                      <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                        Kelompok utama
                      </span>
                    ) : cabangAwal ? (
                      <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-semibold text-sky-800">
                        {NAMA_HARI[hari - 1]} saja di sini
                      </span>
                    ) : siswa.cabang_kelas_nama ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-right text-[11px] font-semibold text-amber-800">
                        {NAMA_HARI[hari - 1]} cabang ke {siswa.cabang_kelas_nama}
                      </span>
                    ) : null}
                    {cabangKeluar ? (
                      <span className="rounded-full bg-amber-100 px-2 py-0.5 text-right text-[11px] font-semibold text-amber-800">
                        {NAMA_HARI[hari - 1]} ikut {siswa.cabang_kelas_nama}
                      </span>
                    ) : null}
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
            ? `Belum ada perubahan cabang hari ${NAMA_HARI[hari - 1]}.`
            : `Perubahan: ${perubahan.masuk} cabang masuk, ${perubahan.pindahCabang} pindah cabang, ${perubahan.keluar} kembali ke kelompok utama.`}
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
              : `Simpan hari ${NAMA_HARI[hari - 1]} (${terpilih.size} siswa)`}
          </button>
          <button type="button" className={tombolKedua} onClick={onTutup}>
            Tutup
          </button>
        </div>
      </div>
    </div>
  );
}
