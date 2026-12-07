/**
 * Unit: Dibawa sekolah potong kas proyek, tidak masuk ledger LPJ.
 * npx tsx scripts/test-school-carry.ts
 */
import { signedAmount } from "../lib/money";
import { isMandorLpjBookEligible } from "../lib/lpj/tax-compliance";

function assert(cond: unknown, msg: string) {
  if (!cond) {
    console.error("FAIL:", msg);
    process.exitCode = 1;
  } else {
    console.log("ok:", msg);
  }
}

type Tx = {
  type: "INCOME" | "EXPENSE";
  amount: number;
  isOwnerPersonal?: boolean;
  isFeeTransfer?: boolean;
  isSchoolCarry?: boolean;
  isMandorExpense?: boolean;
  breakdownStatus?: string | null;
};

/** Mirror getProjectCashBalance movement (simplified). */
function projectCashDelta(txs: Tx[]): number {
  return txs.reduce((sum, tx) => {
    if (tx.isOwnerPersonal) return sum;
    if (tx.isMandorExpense) return sum;
    return sum + signedAmount(tx.type, tx.amount);
  }, 0);
}

/** Mirror loadLpjBooks ledger filter. */
function inLpjLedger(tx: Tx): boolean {
  if (tx.isOwnerPersonal) return false;
  if (tx.isFeeTransfer) return false;
  if (tx.isSchoolCarry) return false;
  return isMandorLpjBookEligible({
    isMandorExpense: tx.isMandorExpense,
    breakdownStatus: tx.breakdownStatus,
  });
}

const carry: Tx = {
  type: "EXPENSE",
  amount: 2_500_000,
  isSchoolCarry: true,
};
const normal: Tx = {
  type: "EXPENSE",
  amount: 1_000_000,
};
const income: Tx = { type: "INCOME", amount: 10_000_000 };

assert(projectCashDelta([income, carry]) === 7_500_000, "carry memotong kas proyek");
assert(!inLpjLedger(carry), "carry tidak masuk ledger LPJ");
assert(inLpjLedger(normal), "pengeluaran biasa tetap di LPJ");
assert(inLpjLedger(income), "pemasukan tetap di LPJ");

const residualLike: Tx = {
  type: "EXPENSE",
  amount: 500_000,
  isSchoolCarry: false,
};
assert(inLpjLedger(residualLike), "sisa ke sekolah (tanpa flag) tetap di LPJ");

if (!process.exitCode) console.log("\nAll school-carry checks passed.");
