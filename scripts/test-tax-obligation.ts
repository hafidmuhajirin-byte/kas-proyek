/**
 * Uji pecahan kewajiban pajak (tanpa DB).
 */
import assert from "node:assert/strict";
import { computeVoucherTax } from "../lib/lpj/tax-compliance";
import { taxResultToObligationLines } from "../lib/tax-obligations";
import { buildBkuMonthBlocks } from "../lib/buku-kas/bku";
import { buildTaxRekapFromObligations } from "../lib/lpj/build-tax-rekap-from-obligations";
import { buildBkkProofMap, parseBkkProofNo, stripBkkFromNoteDescription } from "../lib/lpj/bkk-proof-map";
import { buildPajakBkkRincian } from "../lib/lpj/build-pajak-bkk-rincian";

function ok(cond: unknown, msg: string) {
  assert.ok(cond, msg);
  console.log("ok:", msg);
}

const material = computeVoucherTax({
  amount: 5_000_000,
  description: "Besi beton",
  categoryName: "Material",
  isMandorExpense: true,
  breakdownStatus: "APPROVED",
  lines: [
    {
      amount: 5_000_000,
      description: "Besi",
      kind: "MATERIAL",
      isMaterialAlam: false,
    },
  ],
});
ok(material.kind === "PPN_PPH", "material >2jt → PPN_PPH");
const lines = taxResultToObligationLines(material, 5_000_000);
ok(lines.length === 2, "dua kewajiban: PPN + PPh");
ok(
  lines.some((l) => l.kind === "PPN_11" && l.taxAmount === Math.round(5e6 * 0.11)),
  "PPN 11%",
);
ok(
  lines.some((l) => l.kind === "PPH_15" && l.taxAmount === Math.round(5e6 * 0.015)),
  "PPh 1,5%",
);

const pending = computeVoucherTax({
  amount: 5_000_000,
  description: "Besi beton",
  categoryName: "Material",
  isMandorExpense: true,
  breakdownStatus: "PENDING",
});
ok(
  taxResultToObligationLines(pending, 5_000_000).length === 0,
  "PENDING → belum ada kewajiban",
);

// Default BKU: pajak virtual langsung potong kas saat nota
const bkuDefault = buildBkuMonthBlocks([
  {
    id: "n1",
    date: new Date("2026-03-10"),
    description: "Besi",
    type: "EXPENSE",
    amount: 5_000_000,
    isMandorExpense: true,
    breakdownStatus: "APPROVED",
    categoryName: "Material",
    expenseLines: [
      {
        amount: 5_000_000,
        description: "Besi",
        kind: "MATERIAL",
      },
    ],
  },
]);
ok(bkuDefault.length === 1, "satu bulan BKU");
ok(
  bkuDefault[0]!.expenses.some((e) => e.isTaxRow),
  "default: ada baris pajak virtual (potong kas)",
);
const taxAmt = Math.round(5e6 * 0.11) + Math.round(5e6 * 0.015);
ok(
  bkuDefault[0]!.totalExpense === 5_000_000 + taxAmt,
  "pengeluaran = belanja + pajak",
);

// isTaxPayment tidak dobel jika immediateTaxCash (default)
const bkuNoDouble = buildBkuMonthBlocks([
  {
    id: "n1",
    date: new Date("2026-03-10"),
    description: "Besi",
    type: "EXPENSE",
    amount: 5_000_000,
    isMandorExpense: true,
    breakdownStatus: "APPROVED",
    categoryName: "Material",
    expenseLines: [
      {
        amount: 5_000_000,
        description: "Besi",
        kind: "MATERIAL",
      },
    ],
  },
  {
    id: "pay1",
    date: new Date("2026-03-15"),
    description: "Bayar Pajak PPN (11%) · billing ABC",
    type: "EXPENSE",
    amount: Math.round(5e6 * 0.11),
    isTaxPayment: true,
    categoryName: "Pembayaran Pajak",
  },
]);
ok(
  bkuNoDouble[0]!.totalExpense === 5_000_000 + taxAmt,
  "bukti bayar tidak dobel potong kas BKU",
);

// Mode uji: tanpa pajak virtual
const bkuDeferred = buildBkuMonthBlocks(
  [
    {
      id: "n1",
      date: new Date("2026-03-10"),
      description: "Besi",
      type: "EXPENSE",
      amount: 5_000_000,
      isMandorExpense: true,
      breakdownStatus: "APPROVED",
      categoryName: "Material",
      expenseLines: [
        {
          amount: 5_000_000,
          description: "Besi",
          kind: "MATERIAL",
        },
      ],
    },
  ],
  { immediateTaxCash: false },
);
ok(
  !bkuDeferred[0]!.expenses.some((e) => e.isTaxRow),
  "immediateTaxCash:false → tanpa pajak virtual",
);

const ppnAmt = Math.round(5e6 * 0.11);
const pphAmt = Math.round(5e6 * 0.015);
const rekapUnpaid = buildTaxRekapFromObligations(
  [
    {
      kind: "PPN_11",
      taxAmount: ppnAmt,
      monthKey: "2026-03",
      status: "UNPAID",
    },
    {
      kind: "PPH_15",
      taxAmount: pphAmt,
      monthKey: "2026-03",
      status: "UNPAID",
    },
  ],
  2026,
);
ok(
  rekapUnpaid.pajakTertanggung === ppnAmt + pphAmt,
  "rekap tertanggung = PPN + PPh",
);
ok(
  rekapUnpaid.terhutangTotal === rekapUnpaid.pajakTertanggung,
  "semua UNPAID → terhutang = tertanggung",
);
ok(rekapUnpaid.paidTotal === 0, "belum ada yang dibayar");

const rekapMixed = buildTaxRekapFromObligations(
  [
    {
      kind: "PPN_11",
      taxAmount: ppnAmt,
      monthKey: "2026-03",
      status: "PAID",
    },
    {
      kind: "PPH_15",
      taxAmount: pphAmt,
      monthKey: "2026-03",
      status: "UNPAID",
    },
  ],
  2026,
);
ok(
  rekapMixed.pajakTertanggung === ppnAmt + pphAmt,
  "rekap mixed tertanggung",
);
ok(rekapMixed.terhutangTotal === pphAmt, "rekap mixed terhutang = UNPAID saja");
ok(rekapMixed.paidTotal === ppnAmt, "rekap mixed paid = PAID saja");
ok(
  rekapMixed.pajakTertanggung ===
    (rekapMixed.terhutangTotal ?? 0) + (rekapMixed.paidTotal ?? 0),
  "tertanggung = terhutang + sudah bayar",
);

// Split nota Mandor: tiap BKK ≤ 2 jt → tidak kena pajak
const splitBkk1 = computeVoucherTax({
  amount: 1_500_000,
  description: "Semen (BKK.1)",
  categoryName: "Belanja Mandor",
  isMandorExpense: true,
  breakdownStatus: "APPROVED",
  lines: [
    {
      amount: 1_500_000,
      description: "Semen",
      kind: "MATERIAL",
      isMaterialAlam: false,
    },
  ],
});
ok(splitBkk1.totalTax === 0, "split BKK.1 1,5 jt → 0 pajak");
ok(
  /≤ Rp 2 jt/i.test(splitBkk1.label),
  "label split BKK ≤ 2 jt",
);

const splitBkk3 = computeVoucherTax({
  amount: 2_000_000,
  description: "Pasir (BKK.3)",
  categoryName: "Belanja Mandor",
  isMandorExpense: true,
  breakdownStatus: "APPROVED",
  lines: [
    {
      amount: 2_000_000,
      description: "Pasir",
      kind: "MATERIAL",
      isMaterialAlam: false,
    },
  ],
});
ok(splitBkk3.totalTax === 0, "split BKK tepat 2 jt → 0 pajak");

const mixedBkk = computeVoucherTax({
  amount: 2_500_000,
  description: "Material + gaji",
  categoryName: "Belanja Mandor",
  isMandorExpense: true,
  breakdownStatus: "APPROVED",
  lines: [
    {
      amount: 1_500_000,
      description: "Semen",
      kind: "MATERIAL",
      isMaterialAlam: false,
    },
    {
      amount: 1_000_000,
      description: "Upah angkut",
      kind: "LABOR",
      isMaterialAlam: false,
    },
  ],
});
ok(mixedBkk.totalTax === 0, "BKK campuran material 1,5 jt + gaji → 0 pajak");

const pureOver = computeVoucherTax({
  amount: 2_500_000,
  description: "Besi",
  categoryName: "Belanja Mandor",
  isMandorExpense: true,
  breakdownStatus: "APPROVED",
  lines: [
    {
      amount: 2_500_000,
      description: "Besi",
      kind: "MATERIAL",
      isMaterialAlam: false,
    },
  ],
});
ok(pureOver.kind === "PPN_PPH", "BKK murni material 2,5 jt → kena pajak");

const bkuSplit = buildBkuMonthBlocks([
  {
    id: "s1",
    date: new Date("2026-04-05"),
    description: "Semen (BKK.1)",
    type: "EXPENSE",
    amount: 1_500_000,
    isMandorExpense: true,
    breakdownStatus: "APPROVED",
    categoryName: "Belanja Mandor",
    expenseLines: [
      { amount: 1_500_000, description: "Semen", kind: "MATERIAL" },
    ],
  },
  {
    id: "s2",
    date: new Date("2026-04-06"),
    description: "Keramik (BKK.2)",
    type: "EXPENSE",
    amount: 1_500_000,
    isMandorExpense: true,
    breakdownStatus: "APPROVED",
    categoryName: "Belanja Mandor",
    expenseLines: [
      { amount: 1_500_000, description: "Keramik", kind: "MATERIAL" },
    ],
  },
  {
    id: "s3",
    date: new Date("2026-04-07"),
    description: "Pasir (BKK.3)",
    type: "EXPENSE",
    amount: 2_000_000,
    isMandorExpense: true,
    breakdownStatus: "APPROVED",
    categoryName: "Belanja Mandor",
    expenseLines: [
      { amount: 2_000_000, description: "Pasir", kind: "MATERIAL" },
    ],
  },
]);
ok(bkuSplit.length === 1, "split BKU satu bulan");
ok(
  !bkuSplit[0]!.expenses.some((e) => e.isTaxRow),
  "split 3 BKK ≤ 2 jt → tanpa baris pajak di BKU",
);
ok(
  bkuSplit[0]!.totalExpense === 5_000_000,
  "BKU split hanya belanja tanpa pajak",
);

const bkkMap = buildBkkProofMap([
  {
    id: "tx1",
    date: new Date("2026-01-01"),
    type: "INCOME",
  },
  {
    id: "tx2",
    date: new Date("2026-01-02"),
    type: "EXPENSE",
  },
  {
    id: "tx3",
    date: new Date("2026-01-03"),
    type: "EXPENSE",
    isMandorDisbursement: true,
  },
  {
    id: "tx4",
    date: new Date("2026-01-04"),
    type: "EXPENSE",
  },
]);
ok(bkkMap.get("tx2") === "BKK.1", "BKK map tx2 → BKK.1");
ok(bkkMap.get("tx4") === "BKK.2", "BKK map skip pencairan");
ok(!bkkMap.has("tx3"), "pencairan tidak dapat BKK");

const withBkk = taxResultToObligationLines(material, 5_000_000, {
  bkkProofNo: "BKK.12",
});
ok(
  withBkk.every((l) => l.label.includes("BKK.12")),
  "label kewajiban memuat BKK.12",
);
ok(
  parseBkkProofNo("Bayar Pajak PPN (11%) BKK.12") === "BKK.12",
  "parse BKK dari label",
);

const rekapBkk = buildTaxRekapFromObligations(
  [
    {
      kind: "PPN_11",
      taxAmount: 110_000,
      monthKey: "2026-08",
      status: "UNPAID",
      label: "Bayar Pajak PPN (11%) BKK.3",
    },
    {
      kind: "PPH_15",
      taxAmount: 15_000,
      monthKey: "2026-08",
      status: "UNPAID",
      label: "Bayar Pajak PPH (1,5%) BKK.3",
    },
  ],
  2026,
);
ok(
  rekapBkk.months[7]!.keterangan.includes("BKK.3"),
  "rekap Agustus keterangan memuat BKK.3",
);

const rincian = buildPajakBkkRincian(
  [
    {
      kind: "PPN_11",
      taxAmount: 550_000,
      monthKey: "2026-08",
      status: "UNPAID",
      label: "Bayar Pajak PPN (11%) BKK.5",
      transactionId: "abc",
      transaction: { description: "Belanja semen" },
    },
    {
      kind: "PPH_15",
      taxAmount: 75_000,
      monthKey: "2026-08",
      status: "UNPAID",
      label: "Bayar Pajak PPH (1,5%) BKK.5",
      transactionId: "abc",
      transaction: { description: "Belanja semen" },
    },
  ],
  2026,
);
ok(rincian.length === 1, "rincian satu baris per nota");
ok(rincian[0]!.bkkProofNo === "BKK.5", "rincian BKK.5");
ok(rincian[0]!.ppn === 550_000, "rincian agregasi PPN");
ok(
  rincian[0]!.description === "Belanja semen",
  "rincian uraian tanpa suffix BKK",
);

const rincianStrip = buildPajakBkkRincian(
  [
    {
      kind: "PPN_11",
      taxAmount: 100_000,
      monthKey: "2026-08",
      status: "UNPAID",
      label: "Bayar Pajak PPN (11%) BKK.1",
      transactionId: "tx1",
      transaction: { description: "Belanja Bahan Bangunan (BKK.1)" },
    },
  ],
  2026,
);
ok(
  rincianStrip[0]!.description === "Belanja Bahan Bangunan",
  "strip (BKK.n) dari uraian nota",
);
ok(
  stripBkkFromNoteDescription("Belanja (BKK.1) (BKK.2)") === "Belanja",
  "strip semua (BKK.n) dari uraian",
);

console.log("\nSemua uji tax-obligation lulus.");
