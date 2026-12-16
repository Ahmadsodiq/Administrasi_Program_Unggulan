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
  h1 { font-size: 17px; margin: 0; text-align: center; text-transform: uppercase; }
  h2 { font-size: 14px; margin: 4px 0 2px; text-align: center; }
  p { margin: 0 0 14px; text-align: center; font-size: 12px; color: #444; }
  p.info { margin: 0 0 3px; text-align: left; color: #111; }
  p.info:last-of-type { margin-bottom: 12px; }
  table { width: 100%; border-collapse: collapse; font-size: 12px; }
  th, td { border: 1px solid #999; padding: 5px 7px; text-align: left; vertical-align: top; }
  th { background: #f0f0f0; }
  ${landscape ? "@page { size: landscape; }" : ""}
  @media print { body { margin: 10mm; } }
</style></head><body>
<h1>${escapeHtml(namaMadrasah)}</h1>
<h2>${escapeHtml(judul)}</h2>
<p>Tahun Ajaran ${escapeHtml(tahunAjaran)} · Semester ${escapeHtml(semester)} · Total ${baris.length} data</p>
${infoHtml}
<table><thead><tr>${kepala}</tr></thead><tbody>${isi}</tbody></table>
<script>window.onload = function () { window.print(); };</script>
</body></html>`);
  jendela.document.close();
}
