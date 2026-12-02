import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { formatRupiah } from "@/lib/money";

export type DanaTalanganAgreementData = {
  projectName: string;
  location: string;
  agreementNo: string;
  date: Date;
  amount: number;
  year: number;
  month: number;
  lenderName: string;
  lenderNip: string | null;
  borrowerName: string;
  borrowerNip: string | null;
  lenderTtdUrl: string | null;
  borrowerTtdUrl: string | null;
  stempelUrl: string | null;
  notes: string | null;
  kabKota: string | null;
};

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

/** Draft surat perjanjian pinjam dana — Ketua P2SP (penalang) ↔ Kepala Sekolah. */
export function DanaTalanganAgreementDoc({
  data,
}: {
  data: DanaTalanganAgreementData;
}) {
  const dateLabel = format(data.date, "d MMMM yyyy", { locale: localeId });
  const place = data.kabKota?.trim() || data.location.trim() || "…………";

  return (
    <article className="mx-auto max-w-[190mm] bg-white px-2 py-4 text-[11pt] leading-relaxed text-black print:max-w-none print:px-0 print:py-0">
      <header className="text-center space-y-1 mb-6">
        <p className="text-xs uppercase tracking-wide">Draft</p>
        <h1 className="text-base font-bold uppercase">
          Perjanjian Pinjam Dana (Dana Talangan)
        </h1>
        <p className="text-sm">Nomor: {data.agreementNo}</p>
      </header>

      <p>
        Pada hari ini tanggal <strong>{dateLabel}</strong>, yang bertanda tangan
        di bawah ini:
      </p>

      <ol className="mt-3 list-decimal space-y-3 pl-5">
        <li>
          <strong>{data.lenderName}</strong>
          {data.lenderNip ? `, NIP/NIK ${data.lenderNip}` : ""}, selaku{" "}
          <strong>Ketua P2SP</strong> pada kegiatan revitalisasi{" "}
          <strong>{data.projectName.trim().toUpperCase()}</strong> (
          {data.location}), selanjutnya disebut{" "}
          <strong>PIHAK PERTAMA</strong> (yang menalangi / pemberi pinjaman).
        </li>
        <li>
          <strong>{data.borrowerName}</strong>
          {data.borrowerNip ? `, NIP/NIK ${data.borrowerNip}` : ""}, selaku{" "}
          <strong>Kepala Sekolah</strong> pada satuan pendidikan tersebut,
          selanjutnya disebut <strong>PIHAK KEDUA</strong>.
        </li>
      </ol>

      <p className="mt-4">
        Kedua belah pihak sepakat mengadakan perjanjian pinjam dana (dana
        talangan) dengan ketentuan sebagai berikut:
      </p>

      <ol className="mt-3 list-decimal space-y-2 pl-5">
        <li>
          PIHAK PERTAMA memberikan dana talangan kepada kegiatan proyek sebesar{" "}
          <strong>{formatRupiah(data.amount)}</strong> (
          {MONTHS[data.month - 1]} {data.year}) untuk menjaga kelancaran kas
          tunai pada Buku Kas Umum / Buku Kas Tunai.
        </li>
        <li>
          Dana talangan bersifat sementara dan wajib dikembalikan kepada PIHAK
          PERTAMA tanpa mengubah nilai belanja maupun pengambilan bank yang
          tercatat, melalui pencatatan{" "}
          <em>Pengembalian dana talangan</em> setelah terdapat{" "}
          <em>Pengambilan</em> dana dari Buku Bank, sampai lunas.
        </li>
        <li>
          Perjanjian ini bersifat operasional LPJ dan tidak mengubah pencatatan
          kas Owner / Buku Bank di luar pasangan talangan–pengembalian pada
          BKU/BKT.
        </li>
        {data.notes?.trim() ? (
          <li>
            Catatan tambahan: {data.notes.trim()}
          </li>
        ) : null}
      </ol>

      <p className="mt-4">
        Demikian perjanjian ini dibuat untuk dipergunakan sebagaimana mestinya.
      </p>

      <p className="mt-6 text-right">
        {place}, {dateLabel}
      </p>

      <div className="mt-8 grid grid-cols-2 gap-8 text-center text-[10pt]">
        <div>
          <p>PIHAK KEDUA</p>
          <p className="font-semibold">Kepala Sekolah</p>
          <div className="relative mx-auto my-2 flex h-[22mm] w-full items-center justify-center">
            {data.stempelUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.stempelUrl}
                alt=""
                className="absolute left-2 h-[18mm] opacity-70"
              />
            ) : null}
            {data.borrowerTtdUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.borrowerTtdUrl}
                alt=""
                className="relative h-[16mm] object-contain"
              />
            ) : null}
          </div>
          <p className="border-b border-black font-semibold px-2">
            {data.borrowerName}
          </p>
          <p className="text-[8pt]">
            {data.borrowerNip
              ? `NIP/NIK. ${data.borrowerNip}`
              : "\u00a0"}
          </p>
        </div>
        <div>
          <p>PIHAK PERTAMA</p>
          <p className="font-semibold">Ketua P2SP (Penalang)</p>
          <div className="relative mx-auto my-2 flex h-[22mm] w-full items-center justify-center">
            {data.lenderTtdUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={data.lenderTtdUrl}
                alt=""
                className="relative h-[16mm] object-contain"
              />
            ) : null}
          </div>
          <p className="border-b border-black font-semibold px-2">
            {data.lenderName}
          </p>
          <p className="text-[8pt]">
            {data.lenderNip ? `NIP/NIK. ${data.lenderNip}` : "\u00a0"}
          </p>
        </div>
      </div>
    </article>
  );
}
