import { useCallback, useEffect, useMemo, useState } from "react";
import type { FormEvent } from "react";
import { api } from "../lib/api";
import type { KelasUmum, SiswaAnggotaKelasUmum } from "../lib/api";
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

export default function KelasUmumPage() {
  const [daftar, setDaftar] = useState<KelasUmum[]>([]);
  const [cari, setCari] = useState("");
  const [error, setError] = useState("");
  const [sukses, setSukses] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [formTerbuka, setFormTerbuka] = useState(false);
  const [sedangEdit, setSedangEdit] = useState<KelasUmum | null>(null);
  const [nama, setNama] = useState("");
  const [tingkat, setTingkat] = useState("");
  const [waliKelas, setWaliKelas] = useState("");
  const [aktif, setAktif] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);
  const [kelasAnggota, setKelasAnggota] = useState<KelasUmum | null>(null);

  const muat = useCallback(async () => {
    setMemuat(true);
    try {
      const query = cari.trim() ? `?cari=${encodeURIComponent(cari.trim())}` : "";
      const data = await api<{ ok: boolean; kelas_umum: KelasUmum[] }>(
        `/api/kelas-umum${query}`,
      );
      setDaftar(data.kelas_umum);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Data kelas umum gagal dimuat.");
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
    setAktif(true);
    setFormTerbuka(true);
  }

  function bukaEdit(item: KelasUmum) {
    setSedangEdit(item);
    setNama(item.nama);
    setTingkat(item.tingkat ?? "");
    setWaliKelas(item.wali_kelas ?? "");
    setAktif(item.aktif);
    setFormTerbuka(true);
  }

  async function simpan(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSukses("");
    setMenyimpan(true);
    try {
      const data = await api<{ ok: boolean; message: string }>(
        sedangEdit ? `/api/kelas-umum/${sedangEdit.id}` : "/api/kelas-umum",
        {
          method: sedangEdit ? "PUT" : "POST",
          body: JSON.stringify({ nama, tingkat, wali_kelas: waliKelas, aktif }),
        },
      );
      setSukses(data.message);
      setFormTerbuka(false);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kelas umum gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  async function hapus(item: KelasUmum) {
    if (!window.confirm(`Hapus kelas umum "${item.nama}"?`)) return;
    setError("");
    setSukses("");
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/kelas-umum/${item.id}`,
        { method: "DELETE" },
      );
      setSukses(data.message);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Kelas umum gagal dihapus.");
    }
  }

  async function ubahAktif(item: KelasUmum) {
    setError("");
    setSukses("");
    try {
      await api(`/api/kelas-umum/${item.id}`, {
        method: "PUT",
        body: JSON.stringify({
          nama: item.nama,
          tingkat: item.tingkat ?? "",
          wali_kelas: item.wali_kelas ?? "",
          aktif: !item.aktif,
        }),
      });
      setSukses(`"${item.nama}" sekarang ${item.aktif ? "nonaktif" : "aktif"}.`);
      await muat();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Status gagal diubah.");
    }
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-4">
      <section className="rounded-2xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-base font-bold text-gray-900">Kelas Umum</h3>
          <button type="button" className={`${tombolUtama} ml-auto`} onClick={bukaTambah}>
            + Tambah Kelas
          </button>
        </div>
        <input
          className={`${inputClass} mt-4`}
          placeholder="Cari nama kelas, tingkat, atau wali kelas..."
          value={cari}
          onChange={(event) => setCari(event.target.value)}
        />
        <p className="mt-3 text-sm leading-6 text-gray-500">
          Kelas umum mengikuti Administrasi Madrasah pagi (7A sampai 9F). Siswa
          Aliyah yang ikut pembelajaran juga bisa dimasukkan dengan kelas
          Aliyah-nya, misalnya 10A, 11B, atau 12A. Kelompok pembelajaran
          unggulan diatur terpisah di menu Kelompok.
        </p>
      </section>

      <PesanError pesan={error} />
      <PesanSukses pesan={sukses} />

      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-sm">
        {memuat ? (
          <p className="p-5 text-sm text-gray-500">Memuat data kelas umum...</p>
        ) : daftar.length === 0 ? (
          <p className="p-5 text-sm leading-6 text-gray-500">
            Belum ada kelas umum. Klik tombol tambah, atau import file siswa
            berisi kolom Kelas Umum agar kelasnya dibuat otomatis.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                <tr>
                  <th className="px-4 py-3">Nama Kelas</th>
                  <th className="px-4 py-3">Tingkat</th>
                  <th className="px-4 py-3">Wali Kelas</th>
                  <th className="px-4 py-3">Siswa Aktif</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {daftar.map((item) => (
                  <tr key={item.id} className="border-t border-gray-100">
                    <td className="px-4 py-3 font-semibold text-gray-900">{item.nama}</td>
                    <td className="px-4 py-3 text-gray-600">{item.tingkat ?? "—"}</td>
                    <td className="px-4 py-3 text-gray-600">{item.wali_kelas ?? "—"}</td>
                    <td className="px-4 py-3 text-gray-600">{item.jumlah_siswa} siswa</td>
                    <td className="px-4 py-3">
                      <LencanaAktif aktif={item.aktif} />
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          type="button"
                          className="rounded-lg bg-yellow-400 px-2.5 py-1.5 text-xs font-bold text-gray-900 transition hover:bg-yellow-300"
                          onClick={() => setKelasAnggota(item)}
                        >
                          Anggota
                        </button>
                        <button type="button" className={tombolKecil} onClick={() => ubahAktif(item)}>
                          {item.aktif ? "Nonaktifkan" : "Aktifkan"}
                        </button>
                        <button type="button" className={tombolKecil} onClick={() => bukaEdit(item)}>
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
        <ModalAnggotaKelasUmum
          kelasUmum={kelasAnggota}
          onTutup={() => setKelasAnggota(null)}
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
          judul={`${sedangEdit ? "Ubah" : "Tambah"} Kelas Umum`}
          onTutup={() => setFormTerbuka(false)}
        >
          <form onSubmit={simpan} className="space-y-4">
            <div>
              <label className={labelClass} htmlFor="kelas-umum-nama">
                Nama kelas umum *
              </label>
              <input
                id="kelas-umum-nama"
                className={inputClass}
                value={nama}
                onChange={(event) => setNama(event.target.value)}
                placeholder="Contoh: 7A atau 10A (Aliyah)"
                required
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="kelas-umum-tingkat">
                Tingkat
              </label>
              <input
                id="kelas-umum-tingkat"
                className={inputClass}
                value={tingkat}
                onChange={(event) => setTingkat(event.target.value)}
                placeholder="Contoh: VII atau X Aliyah"
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="kelas-umum-wali">
                Wali kelas
              </label>
              <input
                id="kelas-umum-wali"
                className={inputClass}
                value={waliKelas}
                onChange={(event) => setWaliKelas(event.target.value)}
                placeholder="Nama wali kelas"
              />
            </div>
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
              <button type="button" className={tombolKedua} onClick={() => setFormTerbuka(false)}>
                Batal
              </button>
            </div>
          </form>
        </Modal>
      ) : null}
    </div>
  );
}

type Saring = "semua" | "anggota" | "belum" | "lain";

function ModalAnggotaKelasUmum({
  kelasUmum,
  onTutup,
  onSelesai,
}: {
  kelasUmum: KelasUmum;
  onTutup: () => void;
  onSelesai: (pesan: string) => Promise<void>;
}) {
  const [daftar, setDaftar] = useState<SiswaAnggotaKelasUmum[]>([]);
  const [awal, setAwal] = useState<Set<number>>(new Set());
  const [terpilih, setTerpilih] = useState<Set<number>>(new Set());
  const [cari, setCari] = useState("");
  const [saring, setSaring] = useState<Saring>("semua");
  const [error, setError] = useState("");
  const [memuat, setMemuat] = useState(true);
  const [menyimpan, setMenyimpan] = useState(false);

  useEffect(() => {
    let hidup = true;
    api<{ ok: boolean; siswa: SiswaAnggotaKelasUmum[]; anggota_ids: number[] }>(
      `/api/kelas-umum/${kelasUmum.id}/anggota`,
    )
      .then((data) => {
        if (!hidup) return;
        setDaftar(data.siswa);
        setAwal(new Set(data.anggota_ids));
        setTerpilih(new Set(data.anggota_ids));
      })
      .catch((err: unknown) => {
        if (hidup) {
          setError(err instanceof Error ? err.message : "Daftar siswa gagal dimuat.");
        }
      })
      .finally(() => {
        if (hidup) setMemuat(false);
      });
    return () => {
      hidup = false;
    };
  }, [kelasUmum.id]);

  const tampil = useMemo(() => {
    const kata = cari.trim().toLowerCase();
    return daftar.filter((siswa) => {
      if (saring === "anggota" && !awal.has(siswa.id)) return false;
      if (saring === "belum" && siswa.kelas_umum_id !== null) return false;
      if (
        saring === "lain" &&
        (siswa.kelas_umum_id === null || siswa.kelas_umum_id === kelasUmum.id)
      )
        return false;
      if (!kata) return true;
      return (
        siswa.nama.toLowerCase().includes(kata) ||
        (siswa.nis ?? "").toLowerCase().includes(kata) ||
        (siswa.nisn ?? "").toLowerCase().includes(kata) ||
        (siswa.kelas_umum_nama ?? "").toLowerCase().includes(kata) ||
        (siswa.kelompok_nama ?? "").toLowerCase().includes(kata)
      );
    });
  }, [daftar, cari, saring, awal, kelasUmum.id]);

  const perubahan = useMemo(() => {
    let masuk = 0;
    let pindah = 0;
    let keluar = 0;
    const asal = new Map(daftar.map((s) => [s.id, s.kelas_umum_id]));
    for (const id of terpilih) {
      if (awal.has(id)) continue;
      if (asal.get(id) === null || asal.get(id) === undefined) masuk += 1;
      else pindah += 1;
    }
    for (const id of awal) if (!terpilih.has(id)) keluar += 1;
    return { masuk, pindah, keluar, total: masuk + pindah + keluar };
  }, [terpilih, awal, daftar]);

  function alih(id: number, dipilih: boolean) {
    setTerpilih((sebelum) => {
      const berikut = new Set(sebelum);
      if (dipilih) berikut.add(id);
      else berikut.delete(id);
      return berikut;
    });
  }

  async function simpan() {
    if (perubahan.pindah > 0 || perubahan.keluar > 0) {
      const rincian = [
        perubahan.pindah > 0
          ? `${perubahan.pindah} siswa pindah dari kelas umum lain`
          : "",
        perubahan.keluar > 0
          ? `${perubahan.keluar} siswa keluar dari kelas umum ini`
          : "",
      ]
        .filter(Boolean)
        .join(", ");
      if (!window.confirm(`Simpan perubahan anggota "${kelasUmum.nama}"? ${rincian}.`)) {
        return;
      }
    }
    setError("");
    setMenyimpan(true);
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/kelas-umum/${kelasUmum.id}/anggota`,
        { method: "PUT", body: JSON.stringify({ siswa_ids: [...terpilih] }) },
      );
      await onSelesai(data.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Anggota kelas umum gagal disimpan.");
    } finally {
      setMenyimpan(false);
    }
  }

  const chip = (kunci: Saring, teks: string) => (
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
    <Modal judul={`Anggota ${kelasUmum.nama}`} onTutup={onTutup} lebar="max-w-2xl">
      <div className="space-y-3">
        <p className="text-sm leading-6 text-gray-600">
          Centang siswa untuk masuk ke kelas umum ini, lepas centang untuk
          keluar. Siswa berlabel kelas lain akan <strong>pindah</strong> ke
          kelas ini setelah disimpan. Kelompok unggulannya tidak berubah.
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
          {chip("anggota", "Anggota saat ini")}
          {chip("belum", "Belum berkelas umum")}
          {chip("lain", "Dari kelas lain")}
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
          <button type="button" className={tombolKecil} onClick={() => setTerpilih(new Set())}>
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
                          siswa.kelompok_nama ? `Kelompok ${siswa.kelompok_nama}` : "",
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
                      ) : siswa.kelas_umum_nama ? (
                        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          dari {siswa.kelas_umum_nama}
                        </span>
                      ) : (
                        <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-semibold text-gray-600">
                          Belum berkelas umum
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
              ? "Belum ada perubahan dari anggota saat ini."
              : `Perubahan: ${perubahan.masuk} masuk, ${perubahan.pindah} pindah dari kelas umum lain, ${perubahan.keluar} keluar.`}
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className={`${tombolUtama} flex-1 sm:flex-none`}
              disabled={memuat || menyimpan || perubahan.total === 0}
              onClick={simpan}
            >
              {menyimpan ? "Menyimpan..." : `Simpan anggota (${terpilih.size} siswa)`}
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
