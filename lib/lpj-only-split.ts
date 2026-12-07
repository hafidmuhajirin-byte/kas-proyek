/**
 * Pecahan nota non-Mandor (mis. Dana Pengelolaan): anak split hanya untuk buku LPJ.
 * Kas Owner memakai transaksi induk; anak Mandor sudah dikecualikan via isMandorExpense.
 */
export const excludeLpjOnlySplitWhere = {
  NOT: { splitParentId: { not: null }, isMandorExpense: false },
};

export function isLpjOnlySplitChild(tx: {
  splitParentId?: string | null;
  isMandorExpense?: boolean | null;
}): boolean {
  return Boolean(tx.splitParentId) && !tx.isMandorExpense;
}
