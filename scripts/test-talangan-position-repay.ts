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

  console.log("OK talangan by-date + adaptive repay + bulat jutaan + gabung");
}

main();
