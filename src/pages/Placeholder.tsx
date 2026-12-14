type Props = {
  judul: string;
  keterangan: string;
  tahap: string;
};

export default function Placeholder({ judul, keterangan, tahap }: Props) {
  return (
    <div className="mx-auto w-full max-w-4xl">
      <section className="rounded-2xl border border-gray-200 bg-white p-6 shadow-sm sm:p-8">
        <span className="inline-flex rounded-full bg-yellow-100 px-3 py-1 text-xs font-semibold text-yellow-800">
          {tahap}
        </span>
        <h2 className="mt-4 text-2xl font-bold text-gray-900">{judul}</h2>
        <p className="mt-3 max-w-2xl text-sm leading-6 text-gray-600">{keterangan}</p>
        <div className="mt-6 rounded-xl bg-gray-50 p-4 text-sm leading-6 text-gray-600">
          Menu ini sudah terpasang di fondasi dan mengikuti saklar aktif/nonaktif serta hak
          akses peran. Isi lengkapnya dibangun pada tahap tersebut setelah fondasi dicek.
        </div>
      </section>
    </div>
  );
}
