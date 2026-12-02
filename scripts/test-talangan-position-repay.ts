/**
 * Smoke: posisi pertama + pengembalian adaptif + bulat jutaan.
 */
import {
  computeSafeRepayBudget,
  maxSafeRepayBudget,
  prioritizeTalanganFirst,
  repayTalanganAmountSafe,
  type TalanganOutstanding,
} from "@/lib/buku-kas/dana-talangan";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

function main() {
  const ordered = prioritizeTalanganFirst([
    {
      type: "EXPENSE" as const,
      description: "Belanja A",
      amount: 1,
      date: new Date(2026, 6, 5),
    },
    {
      type: "INCOME" as const,
      description: "Dana talangan (DT/1)",
      amount: 10,
      date: new Date(2026, 6, 22),
    },
    {
      type: "INCOME" as const,
      description: "Pengambilan Ke-1",
      amount: 50,
      date: new Date(2026, 6, 10),
    },
  ]);
  assert(
    ordered[0].description === "Dana talangan (DT/1)",
    "talangan harus pertama",
  );

  // Multi-defisit: jangan repay
  const remainingMulti = [
    { type: "EXPENSE" as const, amount: 80_000_000 },
    { type: "INCOME" as const, amount: 10_000_000 },
    { type: "EXPENSE" as const, amount: 40_000_000 },
  ];
  assert(
    maxSafeRepayBudget(100_000_000, remainingMulti) === 0,
    "multi-defisit → budget 0",
  );
  const out: TalanganOutstanding[] = [
    { loanId: "1", agreementNo: "DT/1", remaining: 50_000_000 },
  ];
  const r1 = repayTalanganAmountSafe(out, 100_000_000, remainingMulti);
  assert(r1.repayTotal === 0, "repay ditunda");
  assert(out[0].remaining === 50_000_000, "outstanding utuh");

  // Aman penuh
  const remainingSafe = [
    { type: "EXPENSE" as const, amount: 20_000_000 },
    { type: "INCOME" as const, amount: 5_000_000 },
  ];
  const out2: TalanganOutstanding[] = [
    { loanId: "1", agreementNo: "DT/1", remaining: 50_000_000 },
  ];
  const r2 = repayTalanganAmountSafe(out2, 100_000_000, remainingSafe);
  assert(r2.repayTotal === 50_000_000, `repay aman got ${r2.repayTotal}`);
  assert(out2.length === 0, "lunas");

  // Wonorejo-like: 50jt, safe ~28jt, ada 1 Pengambilan lagi → 25jt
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
  // bal 100jt: 60, 30, 99.41, 94.41 → min 30 → safe 30jt
  const safeW = maxSafeRepayBudget(100_000_000, remainingWonorejo);
  assert(safeW === 30_000_000, `safeW expected 30jt got ${safeW}`);
  const budgetW = computeSafeRepayBudget(
    50_000_000,
    100_000_000,
    remainingWonorejo,
  );
  assert(budgetW === 25_000_000, `share 25jt got ${budgetW}`);

  const out3: TalanganOutstanding[] = [
    { loanId: "1", agreementNo: "DT/1", remaining: 50_000_000 },
  ];
  const r3 = repayTalanganAmountSafe(out3, 100_000_000, remainingWonorejo);
  assert(r3.repayTotal === 25_000_000, `first repay 25jt got ${r3.repayTotal}`);
  assert(out3[0].remaining === 25_000_000, "sisa 25jt");

  // Slot terakhir: lunasi sisa 25jt
  const out4: TalanganOutstanding[] = [
    { loanId: "1", agreementNo: "DT/1", remaining: 25_000_000 },
  ];
  const r4 = repayTalanganAmountSafe(out4, 80_000_000, [
    { type: "EXPENSE" as const, amount: 10_000_000 },
  ]);
  assert(r4.repayTotal === 25_000_000, `last repay 25jt got ${r4.repayTotal}`);

  console.log("OK talangan position + adaptive repay + bulat jutaan");
}

main();
