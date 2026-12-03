import { LpjSignatureMark } from "@/components/lpj/LpjSignatureControls";
import {
  buildDanaTalanganAgreementFields,
  type DanaTalanganAgreementInput,
} from "@/lib/lpj/dana-talangan-agreement";

export type DanaTalanganAgreementData = DanaTalanganAgreementInput & {
  lenderNip: string | null;
  borrowerNip: string | null;
  lenderTtdUrl: string | null;
  borrowerTtdUrl: string | null;
  stempelUrl: string | null;
  notes: string | null;
  status?: "DRAFT" | "APPROVED";
};

/** Perjanjian Kerjasama Pendanaan Sementara (Dana Talangan) — formal LPJ, tanpa meterai. */
export function DanaTalanganAgreementDoc({
  data,
}: {
  data: DanaTalanganAgreementData;
}) {
  const f = buildDanaTalanganAgreementFields(data);
  const isDraft = data.status !== "APPROVED";

  return (
    <article className="relative mx-auto max-w-[190mm] bg-white px-2 py-4 text-[10.5pt] leading-[1.45] text-black print:max-w-none print:px-0 print:py-0">
      {isDraft ? (
        <p className="pointer-events-none absolute inset-x-0 top-[40%] text-center text-[48pt] font-bold uppercase tracking-widest text-black/8 rotate-[-18deg] select-none print:text-black/10">
          Draft
        </p>
      ) : null}

      <header className="relative text-center space-y-1 mb-5">
        <h1 className="text-[12pt] font-bold uppercase leading-snug">
          Perjanjian Kerjasama Pendanaan Sementara
          <br />
          (Dana Talangan)
        </h1>
        <p className="text-[10.5pt]">Nomor: {f.nomor_dokumen}</p>
      </header>

      <p className="relative text-justify">
        Pada hari ini, <strong>{f.tanggal.hari}</strong>,{" "}
        <strong>{f.tanggal.frasaTanggalHuruf}</strong> (
        <strong>{f.tanggal.ddMmYyyy}</strong>), bertempat di{" "}
        {f.lokasi_penandatanganan}, yang bertanda tangan di bawah ini:
      </p>

      <ol className="relative mt-3 list-decimal space-y-3 pl-5 text-justify">
        <li>
          <strong>{f.nama_ketua_p2sp}</strong>
          {data.lenderNip ? `, NIP/NIK ${data.lenderNip}` : ""}
          <br />
          <span className="font-semibold">Jabatan:</span> Ketua Panitia
          Pembangunan Satuan Pendidikan (P2SP) pada {f.nama_kegiatan}{" "}
          <strong>{f.nama_satuan_pendidikan}</strong> (
          {f.wilayah_satuan_pendidikan}).
          <br />
          Dalam hal ini bertindak untuk dan atas nama pribadi selaku penyedia
          dana talangan, selanjutnya disebut sebagai{" "}
          <strong>PIHAK PERTAMA</strong>.
        </li>
        <li>
          <strong>{f.nama_kepala_sekolah}</strong>
          {data.borrowerNip ? `, NIP/NIK ${data.borrowerNip}` : ""}
          <br />
          <span className="font-semibold">Jabatan:</span> Kepala Sekolah{" "}
          <strong>{f.nama_satuan_pendidikan}</strong> (
          {f.wilayah_satuan_pendidikan}).
          <br />
          Dalam hal ini bertindak dalam jabatannya tersebut untuk dan atas nama
          satuan pendidikan pelaksana kegiatan, selanjutnya disebut sebagai{" "}
          <strong>PIHAK KEDUA</strong>.
        </li>
      </ol>

      <p className="relative mt-3 text-justify">
        PIHAK PERTAMA dan PIHAK KEDUA secara bersama-sama selanjutnya disebut{" "}
        <strong>PARA PIHAK</strong>, dan secara sendiri-sendiri disebut{" "}
        <strong>PIHAK</strong>.
      </p>

      <h2 className="relative mt-5 mb-2 text-center text-[11pt] font-bold uppercase tracking-wide">
        Menerangkan Bahwa
      </h2>
      <ol className="relative list-decimal space-y-2 pl-5 text-justify">
        <li>
          Untuk menjamin kelancaran operasional dan likuiditas kas tunai pada{" "}
          {f.istilah_bku} dan {f.istilah_bkt} dalam pelaksanaan {f.nama_kegiatan}{" "}
          pada {f.nama_satuan_pendidikan};
        </li>
        <li>
          Bahwa pencairan dana kegiatan melalui rekening bank berlangsung secara
          bertahap sehingga diperlukan dukungan pendanaan sementara (dana
          talangan) guna menjaga kesinambungan pelaksanaan kegiatan;
        </li>
        <li>
          Bahwa PARA PIHAK sepakat untuk mengatur pemberian dan pengembalian
          dana talangan sesuai prinsip tertib administrasi dan tata kelola
          keuangan kegiatan.
        </li>
      </ol>

      <p className="relative mt-3 text-justify">
        Berdasarkan hal-hal tersebut di atas, PARA PIHAK sepakat mengadakan
        Perjanjian Kerjasama Pendanaan Sementara (Dana Talangan) dengan
        ketentuan sebagai berikut:
      </p>

      <section className="relative mt-4 space-y-3 text-justify">
        <div>
          <h3 className="text-center font-bold uppercase text-[10.5pt]">
            Pasal 1
            <br />
            Objek dan Nilai Dana Talangan
          </h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5">
            <li>
              PIHAK PERTAMA memberikan pinjaman sementara (dana talangan) kepada
              PIHAK KEDUA sebesar{" "}
              <strong>
                {f.nominal_rupiah} ({f.nominal_terbilang})
              </strong>{" "}
              pada periode <strong>{f.periode_dana}</strong>.
            </li>
            <li>
              Dana talangan sebagaimana dimaksud pada ayat (1) diperuntukkan
              khusus untuk menjaga kelancaran arus kas tunai pada {f.istilah_bku}{" "}
              dan {f.istilah_bkt} {f.nama_kegiatan} {f.nama_satuan_pendidikan}.
            </li>
            <li>
              Dana talangan bersifat <em>non-komersial</em>, tanpa bunga, tanpa
              biaya administrasi, maupun imbalan jasa dalam bentuk apa pun.
            </li>
          </ol>
        </div>

        <div>
          <h3 className="text-center font-bold uppercase text-[10.5pt]">
            Pasal 2
            <br />
            Tata Cara Pencatatan Administrasi dan Pelaporan (LPJ)
          </h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5">
            <li>
              Perjanjian ini merupakan dokumen pendukung tertib administrasi dan
              pembukuan Laporan Pertanggungjawaban (LPJ) kegiatan.
            </li>
            <li>
              Penerimaan dana talangan dan pengembaliannya dicatat secara
              berpasangan (<em>matching entry</em>) pada {f.istilah_bku} dan{" "}
              {f.istilah_bkt}.
            </li>
            <li>
              Dana talangan <strong>tidak mengubah, menambah, maupun mengurangi</strong>{" "}
              nilai realisasi belanja proyek maupun catatan mutasi penarikan dana
              pada Buku Bank yang sah.
            </li>
            <li>
              Perjanjian ini tidak memengaruhi pencatatan kas internal maupun
              Buku Bank di luar pasangan transaksi{" "}
              <em>talangan—pengembalian</em> pada BKU/BKT.
            </li>
          </ol>
        </div>

        <div>
          <h3 className="text-center font-bold uppercase text-[10.5pt]">
            Pasal 3
            <br />
            Mekanisme dan Jangka Waktu Pengembalian
          </h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5">
            <li>
              Dana talangan bersifat sementara dan wajib dikembalikan seluruhnya
              hingga lunas sebesar{" "}
              <strong>{f.nominal_rupiah}</strong> oleh PIHAK KEDUA kepada PIHAK
              PERTAMA.
            </li>
            <li>
              Pengembalian dilaksanakan secara bertahap maupun sekaligus segera
              setelah terdapat transaksi{" "}
              <strong>{f.istilah_pengambilan}</strong> yang tercatat secara
              resmi dalam pembukuan kegiatan.
            </li>
            <li>
              Setiap transaksi pengembalian dicatat sebagai{" "}
              <em>{f.istilah_pengembalian}</em> pada BKU/BKT dan dilengkapi bukti
              kuitansi atau bukti transfer yang sah.
            </li>
          </ol>
        </div>

        <div>
          <h3 className="text-center font-bold uppercase text-[10.5pt]">
            Pasal 4
            <br />
            Hak dan Kewajiban Para Pihak
          </h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5">
            <li>
              PIHAK PERTAMA berkewajiban menyerahkan dana talangan sesuai Pasal 1
              ayat (1) dan berhak menerima pengembalian penuh sesuai Pasal 3.
            </li>
            <li>
              PIHAK KEDUA berkewajiban mengelola dana sesuai peruntukan,
              mencatat secara transparan pada BKU/BKT, serta mengembalikan dana
              talangan tepat waktu sesuai Pasal 3.
            </li>
          </ol>
        </div>

        <div>
          <h3 className="text-center font-bold uppercase text-[10.5pt]">
            Pasal 5
            <br />
            Penyelesaian Perselisihan
          </h3>
          <p className="mt-2 pl-1">
            Apabila timbul perselisihan dalam pelaksanaan perjanjian ini, PARA
            PIHAK sepakat menyelesaikannya secara musyawarah untuk mufakat dengan
            menjunjung tinggi asas kekeluargaan dan tata kelola lembaga
            pendidikan.
          </p>
        </div>

        <div>
          <h3 className="text-center font-bold uppercase text-[10.5pt]">
            Pasal 6
            <br />
            Penutup
          </h3>
          <ol className="mt-2 list-decimal space-y-1.5 pl-5">
            <li>
              Perjanjian ini dibuat dalam rangkap 2 (dua) dengan bunyi dan
              kekuatan hukum yang sama bagi PARA PIHAK, tanpa menggunakan
              meterai.
            </li>
            <li>
              Perjanjian ini mulai berlaku sejak tanggal ditandatangani oleh
              PARA PIHAK.
            </li>
          </ol>
        </div>
      </section>

      {data.notes?.trim() ? (
        <p className="relative mt-3 text-justify text-[9.5pt]">
          <span className="font-semibold">Catatan:</span> {data.notes.trim()}
        </p>
      ) : null}

      <p className="relative mt-4 text-justify">
        Demikian perjanjian ini dibuat untuk dipergunakan sebagaimana mestinya.
      </p>

      <p className="relative mt-6 text-right">
        {f.lokasi_penandatanganan}, {f.tanggal.tanggalTandaTangan}
      </p>

      <div className="relative mt-8 grid grid-cols-2 gap-8 text-center text-[10pt]">
        <div>
          <p className="font-bold">PIHAK KEDUA</p>
          <p>Kepala Sekolah</p>
          <div className="relative mx-auto my-2 flex h-[24mm] w-full items-center justify-center">
            {data.stempelUrl ? (
              <LpjSignatureMark
                kind="stamp"
                markId="talangan-stempel"
                src={data.stempelUrl}
                alt="Stempel"
              />
            ) : null}
            {data.borrowerTtdUrl ? (
              <LpjSignatureMark
                kind="ttd"
                markId="talangan-kepala"
                src={data.borrowerTtdUrl}
                alt="TTD Kepala Sekolah"
              />
            ) : null}
          </div>
          <p className="border-b border-black font-semibold px-2">
            {f.nama_kepala_sekolah}
          </p>
          <p className="text-[8pt]">
            {data.borrowerNip ? `NIP/NIK. ${data.borrowerNip}` : "\u00a0"}
          </p>
        </div>
        <div>
          <p className="font-bold">PIHAK PERTAMA</p>
          <p>Ketua P2SP (Penalang)</p>
          <div className="relative mx-auto my-2 flex h-[24mm] w-full items-center justify-center">
            {data.lenderTtdUrl ? (
              <LpjSignatureMark
                kind="ttd"
                markId="talangan-ketua"
                src={data.lenderTtdUrl}
                alt="TTD Ketua P2SP"
              />
            ) : null}
          </div>
          <p className="border-b border-black font-semibold px-2">
            {f.nama_ketua_p2sp}
          </p>
          <p className="text-[8pt]">
            {data.lenderNip ? `NIP/NIK. ${data.lenderNip}` : "\u00a0"}
          </p>
        </div>
      </div>
    </article>
  );
}
