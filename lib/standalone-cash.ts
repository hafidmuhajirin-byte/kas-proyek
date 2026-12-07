/**
 * Proyek mandiri: cukup catat dana masuk. Nota asli Mandor langsung memotong
 * kas proyek; pencairan ke Mandor (data lama) tidak lagi memotong saldo.
 * Proyek biasa: nota Mandor hanya laporan, pencairan yang memotong kas.
 */
export type CashTxFlags = {
  type: string;
  isMandorExpense?: boolean | null;
  isMandorDisbursement?: boolean | null;
  isAdminLpjNota?: boolean | null;
  splitParentId?: string | null;
};

/** Nota upload asli Mandor (bukan BKK hasil split, bukan nota Admin LPJ). */
export function isOriginalMandorNota(tx: CashTxFlags): boolean {
  return (
    tx.type === "EXPENSE" &&
    Boolean(tx.isMandorExpense) &&
    !tx.splitParentId &&
    !tx.isAdminLpjNota
  );
}

export function affectsProjectCash(
  tx: CashTxFlags,
  standalone: boolean,
): boolean {
  if (!standalone) return !tx.isMandorExpense;
  if (tx.isMandorDisbursement) return false;
  if (tx.isMandorExpense) return isOriginalMandorNota(tx);
  return true;
}

/**
 * Nominal yang dihitung untuk dana Mandor / kas proyek: nilai upload Mandor,
 * bukan nilai koreksi LPJ (`amount`).
 */
export function mandorNotaAmount(tx: {
  amount: number;
  mandorAmount?: number | null;
}): number {
  return tx.mandorAmount ?? tx.amount;
}

/** Nominal untuk kas proyek: nota asli Mandor memakai nominal upload Mandor. */
export function projectCashAmount(
  tx: CashTxFlags & { amount: number; mandorAmount?: number | null },
): number {
  return isOriginalMandorNota(tx) ? mandorNotaAmount(tx) : tx.amount;
}

/** Filter Prisma nota asli Mandor (potong kas proyek mandiri). */
export const standaloneNotaWhere = {
  type: "EXPENSE" as const,
  isMandorExpense: true,
  isAdminLpjNota: false,
  splitParentId: null,
};
