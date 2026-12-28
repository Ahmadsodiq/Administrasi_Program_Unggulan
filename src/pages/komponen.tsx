import { useState } from "react";
import type { ChangeEvent, ReactNode } from "react";
import { api } from "../lib/api";
import type { BarisPratinjau, Paginasi, RingkasanPratinjau } from "../lib/api";
import { bacaFileExcel } from "../lib/excel";
import type { BarisExcel } from "../lib/excel";

export const inputClass =
  "w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none transition focus:border-yellow-500 focus:ring-2 focus:ring-yellow-100";
export const labelClass = "mb-1.5 block text-sm font-medium text-gray-700";
export const tombolUtama =
  "rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-bold text-gray-900 transition hover:bg-yellow-300 disabled:cursor-not-allowed disabled:opacity-50";
export const tombolKedua =
  "rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50";
export const tombolKecil =
  "rounded-lg border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-gray-700 transition hover:bg-gray-50 disabled:opacity-50";
export const tombolKecilMerah =
  "rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50";

export function PesanError({ pesan }: { pesan: string }) {
  if (!pesan) return null;
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
      {pesan}
    </div>
  );
}

export function PesanSukses({ pesan }: { pesan: string }) {
  if (!pesan) return null;
  return (
    <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
      {pesan}
    </div>
  );
}

export function LencanaAktif({ aktif }: { aktif: boolean }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${
        aktif ? "bg-emerald-100 text-emerald-800" : "bg-gray-200 text-gray-600"
      }`}
    >
      {aktif ? "Aktif" : "Nonaktif"}
    </span>
  );
}

export function Modal({
  judul,
  onTutup,
  children,
  lebar = "max-w-lg",
}: {
  judul: string;
  onTutup: () => void;
  children: ReactNode;
  lebar?: string;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-gray-950/60 p-0 sm:items-center sm:p-4">
      <section
        className={`max-h-[92vh] w-full ${lebar} overflow-y-auto rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl`}
      >
        <div className="sticky top-0 flex items-center gap-3 border-b border-gray-100 bg-white px-5 py-4">
          <h3 className="text-base font-bold text-gray-900">{judul}</h3>
          <button
            type="button"
            aria-label="Tutup"
            onClick={onTutup}
            className="ml-auto rounded-lg px-2 py-1 text-xl leading-none text-gray-500 hover:bg-gray-100"
          >
            ×
          </button>
        </div>
        <div className="px-5 py-4">{children}</div>
      </section>
    </div>
  );
}

export function NavigasiHalaman({
  paginasi,
  onHalaman,
}: {
  paginasi: Paginasi;
  onHalaman: (halaman: number) => void;
}) {
  if (paginasi.total === 0) return null;
  const awal = (paginasi.halaman - 1) * paginasi.per_halaman + 1;
  const akhir = Math.min(paginasi.total, paginasi.halaman * paginasi.per_halaman);
  return (
    <div className="flex flex-wrap items-center gap-2 px-1 py-3 text-sm text-gray-600">
      <span>
        Menampilkan {awal}–{akhir} dari {paginasi.total} data
      </span>
      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          className={tombolKecil}
          disabled={paginasi.halaman <= 1}
          onClick={() => onHalaman(paginasi.halaman - 1)}
        >
          Sebelumnya
        </button>
        <span className="text-xs font-semibold">
          {paginasi.halaman} / {paginasi.total_halaman}
        </span>
        <button
          type="button"
          className={tombolKecil}
          disabled={paginasi.halaman >= paginasi.total_halaman}
          onClick={() => onHalaman(paginasi.halaman + 1)}
        >
          Berikutnya
        </button>
      </div>
    </div>
  );
}

type PropsImport = {
  jenis: "siswa" | "ustadz";
  label: string;
  onTutup: () => void;
  onSelesai: (pesan: string) => void;
  unduhTemplate: () => Promise<void>;
};

export function ModalImportExcel({
  jenis,
  label,
  onTutup,
  onSelesai,
  unduhTemplate,
}: PropsImport) {
  const [barisExcel, setBarisExcel] = useState<BarisExcel[]>([]);
  const [namaFile, setNamaFile] = useState("");
  const [pratinjau, setPratinjau] = useState<BarisPratinjau[]>([]);
  const [ringkasan, setRingkasan] = useState<RingkasanPratinjau | null>(null);
  const [error, setError] = useState("");
  const [memproses, setMemproses] = useState(false);

  async function pilihFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    setError("");
    setPratinjau([]);
    setRingkasan(null);
    setMemproses(true);
    try {
      // Pastikan saklar import aktif di backend sebelum membaca file.
      await api(`/api/excel/template/${jenis}`);
      const rows = await bacaFileExcel(file);
      setBarisExcel(rows);
      setNamaFile(file.name);
      const data = await api<{
        ok: boolean;
        ringkasan: RingkasanPratinjau;
        baris: BarisPratinjau[];
      }>(`/api/import/${jenis}/pratinjau`, {
        method: "POST",
        body: JSON.stringify({ rows }),
      });
      setPratinjau(data.baris);
      setRingkasan(data.ringkasan);
    } catch (err) {
      setError(err instanceof Error ? err.message : "File Excel gagal dibaca.");
    } finally {
      setMemproses(false);
    }
  }

  async function jalankanImport() {
    setError("");
    setMemproses(true);
    try {
      const data = await api<{ ok: boolean; message: string }>(
        `/api/import/${jenis}`,
        { method: "POST", body: JSON.stringify({ rows: barisExcel }) },
      );
      onSelesai(data.message);
      onTutup();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import gagal.");
    } finally {
      setMemproses(false);
    }
  }

  const warnaStatus = {
    baru: "bg-emerald-100 text-emerald-800",
    perbarui: "bg-sky-100 text-sky-800",
    bermasalah: "bg-red-100 text-red-700",
  } as const;
  const labelStatus = {
    baru: "Baru",
    perbarui: "Perbarui",
    bermasalah: "Bermasalah",
  } as const;

  return (
    <Modal judul={`Import Excel ${label}`} onTutup={onTutup} lebar="max-w-3xl">
      <div className="space-y-4">
        <p className="text-sm leading-6 text-gray-600">
          Unduh template, isi datanya, lalu pilih file-nya di sini. Data diperiksa
          dulu dalam pratinjau dan belum tersimpan sebelum tombol import ditekan.
        </p>
        <PesanError pesan={error} />
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            className={tombolKedua}
            disabled={memproses}
            onClick={() => {
              setError("");
              api(`/api/excel/template/${jenis}`)
                .then(() => unduhTemplate())
                .catch((err: unknown) =>
                  setError(
                    err instanceof Error ? err.message : "Template gagal diunduh.",
                  ),
                );
            }}
          >
            Unduh template
          </button>
          <label className={`${tombolUtama} cursor-pointer`}>
            {memproses ? "Memproses..." : "Pilih file Excel"}
            <input
              type="file"
              accept=".xlsx,.xls"
              className="hidden"
              disabled={memproses}
              onChange={pilihFile}
            />
          </label>
          {namaFile ? (
            <span className="self-center text-sm text-gray-500">{namaFile}</span>
          ) : null}
        </div>

        {ringkasan ? (
          <>
            <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
              {[
                ["Total baris", ringkasan.total, "bg-gray-100 text-gray-800"],
                ["Baru", ringkasan.baru, "bg-emerald-50 text-emerald-800"],
                ["Diperbarui", ringkasan.perbarui, "bg-sky-50 text-sky-800"],
                ["Bermasalah", ringkasan.bermasalah, "bg-red-50 text-red-700"],
              ].map(([teks, jumlah, warna]) => (
                <div key={teks} className={`rounded-xl px-3 py-2.5 ${warna}`}>
                  <p className="text-lg font-bold leading-tight">{jumlah}</p>
                  <p className="text-xs font-medium">{teks}</p>
                </div>
              ))}
            </div>
            <div className="max-h-80 overflow-auto rounded-xl border border-gray-200">
              <table className="w-full text-left text-sm">
                <thead className="sticky top-0 bg-gray-50 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-3 py-2">Baris</th>
                    <th className="px-3 py-2">Nama</th>
                    <th className="px-3 py-2">Status</th>
                    <th className="px-3 py-2">Keterangan</th>
                  </tr>
                </thead>
                <tbody>
                  {pratinjau.map((item) => (
                    <tr
                      key={item.baris}
                      className={`border-t border-gray-100 ${
                        item.status === "bermasalah" ? "bg-red-50/60" : ""
                      }`}
                    >
                      <td className="px-3 py-2 text-gray-500">{item.baris}</td>
                      <td className="px-3 py-2 font-medium text-gray-900">{item.nama}</td>
                      <td className="px-3 py-2">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold ${warnaStatus[item.status]}`}
                        >
                          {labelStatus[item.status]}
                        </span>
                      </td>
                      <td className="px-3 py-2 text-gray-600">{item.pesan}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className={tombolUtama}
                disabled={
                  memproses || ringkasan.baru + ringkasan.perbarui === 0
                }
                onClick={jalankanImport}
              >
                {memproses
                  ? "Mengimport..."
                  : `Import ${ringkasan.baru + ringkasan.perbarui} baris valid`}
              </button>
              <button type="button" className={tombolKedua} onClick={onTutup}>
                Batal
              </button>
              {ringkasan.bermasalah > 0 ? (
                <span className="text-xs text-red-600">
                  {ringkasan.bermasalah} baris bermasalah akan dilewati.
                </span>
              ) : null}
            </div>
          </>
        ) : null}
      </div>
    </Modal>
  );
}

// Logo madrasah untuk kop semua cetakan, tertanam sebagai data URI agar
// selalu ikut terbawa bundle dan langsung siap cetak tanpa permintaan jaringan.
export const LOGO_KOP_URL =
  "data:image/png;base64," +
  "iVBORw0KGgoAAAANSUhEUgAAAPwAAAEACAMAAACgUuuDAAADAFBMVEUeWCweXyQgYyBZaF8wYlZfkmIZKBpmn5ciKyEYKRonXSwl" +
  "aUxhl2MbIyAom1iu1yZQYVCaopwfb0gajyRMVU1umSBcpmPc3+RNXTVSjzRjml8kaUxXbBGjb6Or2ucsjlIqkE9ioYOk1k/urOzM" +
  "3SPY9FUsji+XpGaosdpPYVRYjzKm26SgzE5KZzKQpyApNUktkmZUNlRLYzB483ml0WtVHiFhdJIriTGKrSml23DO4TBZoxH4/XwA" +
  "AP8ynZLoqqpQnpRetZBr0Z6sf3j2f/YoO0JawoWKsWGPtVOLnpqPn5e50SvZ76Y7iDp//wCMsi6Ns0P/AAA1PEAJHZk5loxEPjx/" +
  "P79qyJ9///+hXeWeyDT/fwD/f3//XaHL6VnZ/ZocPEQ9qIYAkdoA/384xJw94MhCPkB/f/9qqtSqAKqCj4SCx5z/qlXX4TEAAAD9" +
  "/QI7lzo7mEMGBgZBlztEmER8fnz+//4A/wAAfwAKCQlVVVUXFxcWFhYLCwtVqVUAVQAVFRXR5xRMiE1JiUs3iTUUFBRGiUhSh1E3" +
  "oTNsqRJOiFApKCkXFxcLCwsnJyc3ODdEikY2iUVKSUk0NjQVFBROo0xVh1az1hMUFRIAf39Nk0wrKCoMCwxPk04YGRgAVVVReVNO" +
  "hw1ylXLK2BJpaGp/fwBsmG6UmJSOuBBQlg+uyRIwiExOklGqqKkMCwxLojQLCwswaBInJiZuiHDv+idEijba8xUvhxFLe0xTk1N1" +
  "tBH//wBqmA88fzzm7BImJicveA1limaLqQ4NWSkUZhA4iTUulxVHRkdVVQCSxhO4ubcQWg8yNTNViGVFijpopy4MVhMA//8zNTNM" +
  "eAxyo3IAqgBGiznR5ygMVioShi9DkjsAOgAvWAo1iTJTd1JWpBD/AP8VJRjW9i4reysxiE80gkZEkTlRk2NSlXGNpYyJtyoUSAsU" +
  "ehk5oUZDe0lYklUNRw8RZi0AqlUkJCQwNS83RDZQeHBnmWmpuQwhIR41ODYsWCwxaS8nekk6jDRKZw2Vt5RNAAABAHRSTlNcn9oh" +
  "JCNaGuCcIF1dHeLzYAyg5Jru7AkbYZnb8AYQaZnZ4wTq6KoPCt6cDZtm6yEpE5QJVQ4SU5wxogwGAhsEU5cbBwKlj1bnn9ObHjoC" +
  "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";

// Skrip jendela cetak: tunggu semua gambar (logo kop) benar-benar termuat
// sebelum window.print; gambar yang gagal muat disembunyikan agar kop teks
// tetap utuh, dan batas 3 detik mencegah jendela menggantung.
export const SKRIP_CETAK = `<script>
(function () {
  var gambar = Array.prototype.slice.call(document.images);
  var sudah = false;
  function cetak() {
    if (sudah) return;
    sudah = true;
    setTimeout(function () { window.print(); }, 50);
  }
  if (gambar.length === 0) {
    window.addEventListener("load", cetak);
    return;
  }
  var sisa = gambar.length;
  function satuSelesai(img) {
    if (img.naturalWidth === 0) img.style.display = "none";
    sisa -= 1;
    if (sisa <= 0) cetak();
  }
  gambar.forEach(function (img) {
    if (img.complete) {
      satuSelesai(img);
    } else {
      img.addEventListener("load", function () { satuSelesai(img); });
      img.addEventListener("error", function () { satuSelesai(img); });
    }
  });
  setTimeout(cetak, 3000);
})();
</script>`;

function escapeHtml(teks: string): string {
  return teks
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function cetakTabel({
  judul,
  namaMadrasah,
  tahunAjaran,
  semester,
  kolom,
  baris,
  info = [],
  landscape = false,
}: {
  judul: string;
  namaMadrasah: string;
  tahunAjaran: string;
  semester: string;
  kolom: string[];
  baris: string[][];
  info?: string[];
  landscape?: boolean;
}) {
  const jendela = window.open("", "_blank");
  if (!jendela) {
    throw new Error("Jendela cetak diblokir browser. Izinkan pop-up lalu coba lagi.");
  }
  const kepala = kolom.map((k) => `<th>${escapeHtml(k)}</th>`).join("");
  const isi = baris
    .map(
      (sel) =>
        `<tr>${sel.map((nilai) => `<td>${escapeHtml(nilai)}</td>`).join("")}</tr>`,
    )
    .join("");
  const infoHtml = info
    .map((teks) => `<p class="info">${escapeHtml(teks)}</p>`)
    .join("");
  jendela.document.write(`<!doctype html>
<html lang="id"><head><meta charset="utf-8"><title>${escapeHtml(judul)}</title>
<style>
  body { font-family: Arial, sans-serif; color: #111; margin: 24px; }
  .kop { position: relative; text-align: center; border-bottom: 3px double #333;
    padding: 0 84px 10px; margin-bottom: 14px; min-height: 68px; }
  .kop img.logo { position: absolute; left: 0; top: 50%; transform: translateY(-50%);
    width: 68px; height: 68px; object-fit: contain; }
  h1 { font-size: 17px; margin: 0; text-align: center; text-transform: uppercase; }
  h2 { font-size: 14px; margin: 4px 0 2px; text-align: center; }
  .kop p { margin: 0; text-align: center; font-size: 12px; color: #444; }
  p.info { margin: 0 0 3px; text-align: left; color: #111; }
  p.info:last-of-type { margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #999; padding: 5px 7px; text-align: left; vertical-align: top; }
  th { background: #f0f0f0; }
  ${landscape ? "@page { size: landscape; }" : ""}
  @media print { body { margin: 10mm; } }
</style></head><body>
<div class="kop">
<img class="logo" src="${LOGO_KOP_URL}" alt="Logo madrasah">
<h1>${escapeHtml(namaMadrasah)}</h1>
<h2>${escapeHtml(judul)}</h2>
<p>Tahun Ajaran ${escapeHtml(tahunAjaran)} · Semester ${escapeHtml(semester)} · Total ${baris.length} data</p>
</div>
${infoHtml}
<table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table>
${SKRIP_CETAK}
</body></html>`);
  jendela.document.close();
}
