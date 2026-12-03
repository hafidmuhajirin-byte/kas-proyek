/**
 * Smoke: helper tanggal Indo + terbilang + field builder perjanjian talangan.
 */
import {
  buildDanaTalanganAgreementFields,
  formatTanggalIndo,
  terbilangIndonesia,
} from "@/lib/lpj/dana-talangan-agreement";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function main() {
  // 2026-10-01 is Thursday in local calendar when constructed as local date
  const d = new Date(2026, 9, 1, 12, 0, 0);
  const t = formatTanggalIndo(d);
  assert(t.hari === "Kamis", `hari expected Kamis got ${t.hari}`);
  assert(t.tanggalHuruf === "satu", `tgl huruf got ${t.tanggalHuruf}`);
  assert(t.bulanHuruf === "Oktober", `bulan got ${t.bulanHuruf}`);
  assert(
    t.tahunHuruf.includes("dua ribu") && t.tahunHuruf.includes("dua puluh enam"),
    `tahun huruf got ${t.tahunHuruf}`,
  );
  assert(t.ddMmYyyy === "01-10-2026", `ddMmYyyy got ${t.ddMmYyyy}`);
  assert(t.tanggalTandaTangan === "1 Oktober 2026", t.tanggalTandaTangan);
  assert(t.periodeDana === "Oktober 2026", t.periodeDana);

  const terbilang = terbilangIndonesia(50_000_000);
  assert(
    /lima puluh juta rupiah/i.test(terbilang),
    `terbilang got ${terbilang}`,
  );

  const f = buildDanaTalanganAgreementFields({
    agreementNo: "DT/202610/TKMUSLIM",
    date: d,
    amount: 50_000_000,
    year: 2026,
    month: 10,
    lenderName: "NUR AMIN",
    borrowerName: "NUR HIDAYATI, S.Pd.",
    projectName: "TK MUSLIMAT NU 8 AL HIDAYAH",
    location: "Bululawang - Kabupaten Malang",
    kabKota: "Kabupaten Malang",
  });
  assert(f.nomor_dokumen === "DT/202610/TKMUSLIM", f.nomor_dokumen);
  assert(f.nama_ketua_p2sp === "NUR AMIN", f.nama_ketua_p2sp);
  assert(f.periode_dana === "Oktober 2026", f.periode_dana);
  assert(f.nominal_rupiah.includes("50.000.000"), f.nominal_rupiah);
  assert(/Lima Puluh Juta Rupiah/i.test(f.nominal_terbilang), f.nominal_terbilang);
  assert(f.istilah_bku.includes("BKU"), f.istilah_bku);

  // Ganti nominal → terbilang ikut
  const f2 = buildDanaTalanganAgreementFields({
    ...{
      agreementNo: "DT/X",
      date: d,
      amount: 25_000_000,
      year: 2026,
      month: 10,
      lenderName: "A",
      borrowerName: "B",
      projectName: "TK",
      location: "Malang",
      kabKota: null,
    },
  });
  assert(/Dua Puluh Lima Juta Rupiah/i.test(f2.nominal_terbilang), f2.nominal_terbilang);

  console.log("OK dana-talangan-agreement helpers");
}

main();
