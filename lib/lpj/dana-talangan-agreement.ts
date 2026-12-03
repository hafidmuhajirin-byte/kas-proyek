import { formatRupiah } from "@/lib/money";
import { terbilangRupiah } from "@/lib/lpj/build-bkk-vouchers";

export { formatRupiah };

const HARI = [
  "Minggu",
  "Senin",
  "Selasa",
  "Rabu",
  "Kamis",
  "Jumat",
  "Sabtu",
];

const BULAN = [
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

const SATUAN = [
  "",
  "satu",
  "dua",
  "tiga",
  "empat",
  "lima",
  "enam",
  "tujuh",
  "delapan",
  "sembilan",
  "sepuluh",
  "sebelas",
];

function toWords(x: number): string {
  const n = Math.floor(Math.abs(x));
  if (n < 12) return SATUAN[n] ?? "";
  if (n < 20) return `${SATUAN[n - 10]} belas`;
  if (n < 100) {
    const d = Math.floor(n / 10);
    const r = n % 10;
    return `${SATUAN[d]} puluh${r ? ` ${SATUAN[r]}` : ""}`.trim();
  }
  if (n < 200) return `seratus${n - 100 ? ` ${toWords(n - 100)}` : ""}`;
  if (n < 1000) {
    const d = Math.floor(n / 100);
    const r = n % 100;
    return `${SATUAN[d]} ratus${r ? ` ${toWords(r)}` : ""}`.trim();
  }
  if (n < 2000) return `seribu${n - 1000 ? ` ${toWords(n - 1000)}` : ""}`;
  if (n < 1_000_000) {
    const d = Math.floor(n / 1000);
    const r = n % 1000;
    return `${toWords(d)} ribu${r ? ` ${toWords(r)}` : ""}`.trim();
  }
  if (n < 1_000_000_000) {
    const d = Math.floor(n / 1_000_000);
    const r = n % 1_000_000;
    return `${toWords(d)} juta${r ? ` ${toWords(r)}` : ""}`.trim();
  }
  const d = Math.floor(n / 1_000_000_000);
  const r = n % 1_000_000_000;
  return `${toWords(d)} miliar${r ? ` ${toWords(r)}` : ""}`.trim();
}

/** Terbilang nominal Rupiah (Title Case + "Rupiah"). */
export function terbilangIndonesia(n: number): string {
  return terbilangRupiah(n);
}

export type TanggalIndoParts = {
  hari: string;
  tanggalHuruf: string;
  bulanHuruf: string;
  tahunHuruf: string;
  ddMmYyyy: string;
  tanggalTandaTangan: string;
  periodeDana: string;
  /** Frasa lengkap: "tanggal … bulan … tahun …" */
  frasaTanggalHuruf: string;
};

export function formatTanggalIndo(date: Date): TanggalIndoParts {
  const hari = HARI[date.getDay()] ?? "";
  const d = date.getDate();
  const m = date.getMonth();
  const y = date.getFullYear();
  const tanggalHuruf = toWords(d);
  const bulanHuruf = BULAN[m] ?? "";
  const tahunHuruf = toWords(y);
  const dd = String(d).padStart(2, "0");
  const mm = String(m + 1).padStart(2, "0");
  return {
    hari,
    tanggalHuruf,
    bulanHuruf,
    tahunHuruf,
    ddMmYyyy: `${dd}-${mm}-${y}`,
    tanggalTandaTangan: `${d} ${bulanHuruf} ${y}`,
    periodeDana: `${bulanHuruf} ${y}`,
    frasaTanggalHuruf: `tanggal ${tanggalHuruf} bulan ${bulanHuruf} tahun ${tahunHuruf}`,
  };
}

/** Format tampilan Rp dengan akhiran ,- */
export function formatRupiahDash(amount: number): string {
  const base = formatRupiah(amount).replace(/\s/g, " ").trim();
  if (base.endsWith(",-")) return base;
  return `${base},-`;
}

export type DanaTalanganAgreementInput = {
  agreementNo: string;
  date: Date;
  amount: number;
  year: number;
  month: number;
  lenderName: string;
  borrowerName: string;
  projectName: string;
  location: string;
  kabKota: string | null;
  namaKegiatan?: string | null;
  periodeDana?: string | null;
  istilahBku?: string | null;
  istilahBkt?: string | null;
  istilahPengambilan?: string | null;
  istilahPengembalian?: string | null;
};

export type DanaTalanganAgreementFields = {
  nomor_dokumen: string;
  lokasi_penandatanganan: string;
  nama_ketua_p2sp: string;
  nama_kepala_sekolah: string;
  nama_satuan_pendidikan: string;
  wilayah_satuan_pendidikan: string;
  nama_kegiatan: string;
  nominal_talangan: number;
  nominal_rupiah: string;
  nominal_terbilang: string;
  periode_dana: string;
  istilah_bku: string;
  istilah_bkt: string;
  istilah_pengambilan: string;
  istilah_pengembalian: string;
  tanggal: TanggalIndoParts;
};

export function buildDanaTalanganAgreementFields(
  input: DanaTalanganAgreementInput,
): DanaTalanganAgreementFields {
  const tanggal = formatTanggalIndo(input.date);
  const lokasi =
    input.kabKota?.trim() ||
    extractKabKota(input.location) ||
    input.location.trim() ||
    "…………";
  const wilayah =
    input.location.trim() ||
    input.kabKota?.trim() ||
    "…………";
  const periode =
    input.periodeDana?.trim() ||
    `${BULAN[Math.max(0, Math.min(11, input.month - 1))] ?? tanggal.bulanHuruf} ${input.year}` ||
    tanggal.periodeDana;

  return {
    nomor_dokumen: input.agreementNo.trim() || "-",
    lokasi_penandatanganan: lokasi,
    nama_ketua_p2sp: input.lenderName.trim() || "…………",
    nama_kepala_sekolah: input.borrowerName.trim() || "…………",
    nama_satuan_pendidikan: tidyTitle(input.projectName) || "…………",
    wilayah_satuan_pendidikan: wilayah,
    nama_kegiatan: input.namaKegiatan?.trim() || "kegiatan revitalisasi",
    nominal_talangan: Math.round(input.amount),
    nominal_rupiah: formatRupiahDash(input.amount),
    nominal_terbilang: terbilangIndonesia(input.amount),
    periode_dana: periode,
    istilah_bku: input.istilahBku?.trim() || "Buku Kas Umum (BKU)",
    istilah_bkt: input.istilahBkt?.trim() || "Buku Kas Tunai (BKT)",
    istilah_pengambilan:
      input.istilahPengambilan?.trim() || "Pengambilan Dana dari Buku Bank",
    istilah_pengembalian:
      input.istilahPengembalian?.trim() || "Pengembalian Dana Talangan",
    tanggal,
  };
}

function tidyTitle(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

function extractKabKota(location: string): string | null {
  const loc = location.trim();
  if (!loc) return null;
  // "Bululawang - Kabupaten Malang" → "Kabupaten Malang"
  const m = /(?:Kabupaten|Kota)\s+[^,(-]+/i.exec(loc);
  if (m) return m[0].trim();
  if (/-/.test(loc)) {
    const parts = loc.split("-").map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) return parts[parts.length - 1]!;
  }
  return null;
}

/** Format layout signature khusus halaman cetak dana talangan. */
export const DANA_TALANGAN_SIGN_FORMAT = 91;
