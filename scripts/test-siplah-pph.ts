/**
 * Unit checks SIPLAH — jalankan: npx tsx scripts/test-siplah-pph.ts
 */
import {
  computeInclusiveMaterialTax,
  computeVoucherTax,
} from "../lib/lpj/tax-compliance";
import {
  isInclusivePphCashNeutral,
  shouldWriteTerimaPph010,
  SIPLAH_PPH_RATE_PCT,
} from "../lib/lpj/faktur-ppn";

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("ok:", msg);
  }
}

const dpp = 10_000_000;
const gross = 11_100_000;

{
  const tax = computeInclusiveMaterialTax(gross, dpp, SIPLAH_PPH_RATE_PCT / 100);
  assert(tax.ppn === 1_100_000, `SIPLAH PPN selisih = ${tax.ppn}`);
  assert(tax.pph === 50_000, `SIPLAH PPh 0.5% = ${tax.pph}`);
}

{
  const tax = computeVoucherTax({
    amount: gross,
    description: "Beli meja",
    categoryName: "Belanja Mandor",
    priceIncludesPpn: true,
    taxBaseAmount: dpp,
    fakturPpnCode: "020",
    isSiplah: true,
  });
  assert(tax.kind === "PPN_PPH", "SIPLAH 020 → PPN_PPH");
  assert(tax.pph === 50_000, `voucher SIPLAH pph = ${tax.pph}`);
}

{
  const tax = computeVoucherTax({
    amount: gross,
    description: "Beli meja",
    categoryName: "Belanja Mandor",
    priceIncludesPpn: true,
    taxBaseAmount: dpp,
    fakturPpnCode: "020",
    isSiplah: false,
  });
  assert(tax.pph === 150_000, `tanpa SIPLAH PPh 1.5% = ${tax.pph}`);
}

assert(
  isInclusivePphCashNeutral({
    priceIncludesPpn: true,
    isSiplah: true,
    fakturPpnCode: "020",
  }),
  "SIPLAH 020 → PPh cash-neutral",
);

assert(
  shouldWriteTerimaPph010({
    priceIncludesPpn: true,
    isSiplah: true,
    fakturPpnCode: "020",
  }),
  "SIPLAH 020 tulis Terima PPh",
);

assert(
  !shouldWriteTerimaPph010({
    priceIncludesPpn: true,
    isSiplah: false,
    fakturPpnCode: "020",
    inclusivePphIncluded: false,
  }),
  "020 tanpa SIPLAH tanpa Terima PPh",
);

if (!process.exitCode) console.log("\nAll SIPLAH checks passed.");
