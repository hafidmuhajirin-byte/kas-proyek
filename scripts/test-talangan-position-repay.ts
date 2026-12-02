/**
 * Smoke: posisi pertama + pengembalian adaptif dana talangan.
 */
import {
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

  // Multi-defisit: setelah pengambilan 100, masih ada belanja besar → jangan repay penuh
  const remainingMulti = [
    { type: "EXPENSE" as const, amount: 80 },
    { type: "INCOME" as const, amount: 10 },
    { type: "EXPENSE" as const, amount: 40 },
  ];
  // bal after peng = 100; walk: 100-80=20, +10=30, -40=-10 → minBal=-10 → safe 0
  assert(maxSafeRepayBudget(100, remainingMulti) === 0, "multi-defisit → budget 0");

  const out: TalanganOutstanding[] = [
    { loanId: "1", agreementNo: "DT/1", remaining: 50 },
  ];
  const r1 = repayTalanganAmountSafe(out, 100, remainingMulti);
  assert(r1.repayTotal === 0, "repay ditunda");
  assert(out[0].remaining === 50, "outstanding utuh");

  // Aman: sisa bulan tidak minus
  const remainingSafe = [
    { type: "EXPENSE" as const, amount: 20 },
    { type: "INCOME" as const, amount: 5 },
  ];
  // bal 100: 80, 85 → min 80 → safe 80, outstanding 50 → repay 50
  const out2: TalanganOutstanding[] = [
    { loanId: "1", agreementNo: "DT/1", remaining: 50 },
  ];
  const r2 = repayTalanganAmountSafe(out2, 100, remainingSafe);
  assert(r2.repayTotal === 50, `repay aman expected 50 got ${r2.repayTotal}`);
  assert(out2.length === 0, "lunas");

  // Parsial: minBal 30, outstanding 50 → repay 30
  const remainingPartial = [{ type: "EXPENSE" as const, amount: 70 }];
  // bal 100 - 70 = 30 → safe 30
  const out3: TalanganOutstanding[] = [
    { loanId: "1", agreementNo: "DT/1", remaining: 50 },
  ];
  const r3 = repayTalanganAmountSafe(out3, 100, remainingPartial);
  assert(r3.repayTotal === 30, `partial expected 30 got ${r3.repayTotal}`);
  assert(out3[0].remaining === 20, "sisa 20");

  console.log("OK talangan position + adaptive repay");
}

main();
