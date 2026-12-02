/**
 * Smoke: urutan by-date + pengembalian adaptif + bulat jutaan.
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

  console.log("OK talangan by-date + adaptive repay + bulat jutaan + gabung");
}

main();
