/**
 * Sumber kas untuk BKU/BKT: Mandor/tax/income/jasa Owner selalu CASH
 * agar masuk buku & BKK, meski settle Kas Besar memakai Bank.
 */
export function lpjBookCashSourceType(tx: {
  type: "INCOME" | "EXPENSE" | string;
  isMandorExpense?: boolean | null;
  isTaxPayment?: boolean | null;
  ownerApproval?: string | null;
  cashSourceType: string;
}): string {
  if (
    tx.type === "INCOME" ||
    tx.isMandorExpense ||
    tx.isTaxPayment ||
    tx.ownerApproval === "JASA"
  ) {
    return "CASH";
  }
  return tx.cashSourceType;
}
