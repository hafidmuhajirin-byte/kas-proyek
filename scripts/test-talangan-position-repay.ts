/**
 * Smoke: urutan by-date + pengembalian adaptif + bulat jutaan + look-ahead pajak.
 */
import {
  calendarDayKey,
  computeSafeRepayBudget,
  maxSafeRepayBudget,
  mergePengembalianSlices,
  repayTalanganAmountSafe,
  sameDayTalanganRank,
  type TalanganOutstanding,
} from "@/lib/buku-kas/dana-talangan";
import {
  expandLedgerTxToTalanganLookAheadEvents,
  expandRemainingLedgerToTalanganLookAheadEvents,
} from "@/lib/buku-kas/talangan-lookahead-events";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function main() {
  const a = new Date(2026, 6, 5, 18, 0, 0);
  const b = new Date(2026, 6, 22, 8, 0, 0);
  const c = new Date(2026, 6, 22, 20, 0, 0);
  assert(calendarDayKey(a) < calendarDayKey(b), "5 Jul < 22 Jul");
  assert(calendarDayKey(b) === calendarDayKey(c), "jam diabaikan");
  assert(
    sameDayTalanganRank({
      type: "INCOME",
      description: "Dana talangan (DT/1)",
    }) <
      sameDayTalanganRank({ type: "INCOME", description: "Pengambilan Ke-1" }),
    "talangan di atas income lain di hari sama",
  );
  assert(
    sameDayTalanganRank({ type: "INCOME", description: "Pengambilan Ke-1" }) <
      sameDayTalanganRank({ type: "EXPENSE", description: "Belanja" }),
    "income sebelum expense",
  );

  const remainingMulti = [
    { type: "EXPENSE" as const, amount: 80_000_000 },
    { type: "INCOME" as const, amount: 10_000_000 },
    { type: "EXPENSE" as const, amount: 40_000_000 },
  ];
  assert(
    maxSafeRepayBudget(100_000_000, remainingMulti) === 0,
    "multi-defisit → budget 0",
  );

  const remainingWonorejo = [
    { type: "EXPENSE" as const, amount: 40_000_000 },
    { type: "EXPENSE" as const, amount: 30_000_000 },
    {
      type: "INCOME" as const,
      amount: 69_410_000,
      description: "Pengambilan Ke-2",
    },
    { type: "EXPENSE" as const, amount: 5_000_000 },
  ];
  const budgetW = computeSafeRepayBudget(
    50_000_000,
    100_000_000,
    remainingWonorejo,
  );
  assert(budgetW === 25_000_000, `share 25jt got ${budgetW}`);

  const out: TalanganOutstanding[] = [
    { loanId: "1", agreementNo: "DT/1", remaining: 50_000_000 },
  ];
  const r = repayTalanganAmountSafe(out, 100_000_000, remainingWonorejo);
  assert(r.repayTotal === 25_000_000, `first repay 25jt got ${r.repayTotal}`);

  const one = mergePengembalianSlices([
    { loanId: "a", agreementNo: "DT/1", amount: 25_000_000 },
  ]);
  assert(Boolean(one), "single slice exists");
  assert(
    Boolean(one && one.description.includes("DT/1") && one.amount === 25_000_000),
    "single slice keep no",
  );
  const two = mergePengembalianSlices([
    { loanId: "a", agreementNo: "DT/202609", amount: 30_000_000 },
    { loanId: "b", agreementNo: "DT/202610", amount: 20_000_000 },
  ]);
  assert(Boolean(two), "merged exists");
  assert(
    Boolean(two && two.amount === 50_000_000),
    `merged amount got ${two?.amount}`,
  );
  assert(
    Boolean(two && two.description === "Pengembalian dana talangan (gabungan)"),
    `merged desc got ${two?.description}`,
  );

  // Partial + safe pecahan: share 80/2=40jt (bukan 41jt)
  const partialFloor = computeSafeRepayBudget(80_000_000, 41_064_530, []);
  assert(
    partialFloor === 40_000_000,
    `partial floor expected 40jt got ${partialFloor}`,
  );
  // Full repay pecahan outstanding → floor jutaan
  const fullPecahan = computeSafeRepayBudget(41_064_530, 41_064_530, []);
  assert(
    fullPecahan === 41_000_000,
    `full pecahan floor expected 41jt got ${fullPecahan}`,
  );
  const fullRound = computeSafeRepayBudget(50_000_000, 100_000_000, []);
  assert(fullRound === 50_000_000, `full round got ${fullRound}`);
  // Debu <1jt tidak dibayar sebagai baris pengembalian
  const residual = computeSafeRepayBudget(645_530, 1_000_000, []);
  assert(residual === 0, `residual <1jt harus 0 got ${residual}`);

  // Semua budget >=1jt harus kelipatan jutaan
  for (const [owed, bal] of [
    [50_000_000, 41_064_530],
    [41_064_530, 41_064_530],
    [107_293_720, 200_000_000],
  ] as const) {
    const b = computeSafeRepayBudget(owed, bal, []);
    assert(b % 1_000_000 === 0, `budget ${b} dari owed=${owed} tidak bulat juta`);
  }

  // Look-ahead: Bayar PPN immediate mengurangi safe → tidak bayar 100% / overpay
  // Babussalam-like: bal 100.861.765, expense DPP 81.544.500 + PPN 1.914.000
  // → end 17.403.265 → floor 17jt (bukan 19jt jika PPN terlewat)
  const dpp = 81_544_500;
  const ppn = 1_914_000;
  const balAfter = 100_861_765;
  const naiveRem = [{ type: "EXPENSE" as const, amount: dpp }];
  const naiveSafe = maxSafeRepayBudget(balAfter, naiveRem);
  assert(naiveSafe === 19_317_265, `naive safe got ${naiveSafe}`);
  assert(
    computeSafeRepayBudget(60_000_000, balAfter, naiveRem) === 19_000_000,
    "naive (tanpa PPN) salah mengizinkan 19jt",
  );

  const withTaxRem = [
    { type: "EXPENSE" as const, amount: dpp },
    { type: "EXPENSE" as const, amount: ppn, description: "Bayar Pajak PPN" },
  ];
  const taxSafe = maxSafeRepayBudget(balAfter, withTaxRem);
  assert(taxSafe === 17_403_265, `tax-aware safe got ${taxSafe}`);
  const taxBudget = computeSafeRepayBudget(60_000_000, balAfter, withTaxRem);
  assert(taxBudget === 17_000_000, `partial aman 17jt got ${taxBudget}`);
  assert(taxBudget < 60_000_000, "tidak bayar 100% jika akhir bulan akan minus");

  // Expand helper: mode 020 (tanpa Terima) → body DPP + Bayar PPN
  const gross = 19_140_000; // DPP 17.4jt + PPN 1.74jt contoh
  const taxBase = 17_400_000;
  const expanded = expandLedgerTxToTalanganLookAheadEvents(
    {
      type: "EXPENSE",
      amount: gross,
      description: "Nota material",
      categoryName: "Belanja Bahan Bangunan",
      priceIncludesPpn: true,
      taxBaseAmount: taxBase,
      fakturPpnCode: "020",
      breakdownStatus: "APPROVED",
      isMandorExpense: true,
      schoolOwnership: "NEGERI",
    },
    { immediateTaxCash: true },
  );
  const expSum = expanded
    .filter((e) => e.type === "EXPENSE")
    .reduce((s, e) => s + e.amount, 0);
  const incSum = expanded
    .filter((e) => e.type === "INCOME")
    .reduce((s, e) => s + e.amount, 0);
  assert(expanded.some((e) => e.type === "EXPENSE" && e.amount === taxBase), "DPP body");
  assert(incSum === 0, `020 tanpa Terima, got inc ${incSum}`);
  assert(expSum > taxBase, `harus ada Bayar PPN di atas DPP, expSum=${expSum}`);

  // flatMap remaining
  const flat = expandRemainingLedgerToTalanganLookAheadEvents(
    [
      { type: "INCOME", amount: 10_000_000, description: "Pengambilan Ke-4" },
      {
        type: "EXPENSE",
        amount: 5_000_000,
        description: "Semen",
        categoryName: "Belanja Bahan Bangunan",
        breakdownStatus: "APPROVED",
        isMandorExpense: true,
      },
    ],
    { immediateTaxCash: true },
  );
  assert(flat[0]?.type === "INCOME" && flat[0].amount === 10_000_000, "income first");
  assert(flat.some((e) => e.type === "EXPENSE"), "expense expanded");

  console.log(
    "OK talangan by-date + adaptive repay + bulat jutaan + gabung + tax look-ahead",
  );
}

main();
