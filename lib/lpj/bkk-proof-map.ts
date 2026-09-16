/**
 * Penomoran BKK selaras BKU/BKT — urut tanggal, skip pencairan & bayar pajak.
 */

export type BkkProofLedgerTx = {
  id: string;
  date: Date;
  type: "INCOME" | "EXPENSE";
  isMandorDisbursement?: boolean;
  isTaxPayment?: boolean;
};

/** transactionId → "BKK.n" (sama urutan dengan buildBkuMonthBlocks). */
export function buildBkkProofMap(
  txs: BkkProofLedgerTx[],
  options?: { immediateTaxCash?: boolean },
): Map<string, string> {
  const immediateTaxCash = options?.immediateTaxCash !== false;
  const sorted = [...txs]
    .filter((tx) => !tx.isMandorDisbursement)
    .filter((tx) => !(immediateTaxCash && tx.isTaxPayment))
    .sort((a, b) => a.date.getTime() - b.date.getTime());

  const map = new Map<string, string>();
  let bkkSeq = 0;
  for (const tx of sorted) {
    if (tx.type !== "EXPENSE") continue;
    bkkSeq += 1;
    map.set(tx.id, `BKK.${bkkSeq}`);
  }
  return map;
}

/** Ambil nomor BKK dari label kewajiban, mis. "Bayar Pajak PPN (11%) BKK.12". */
export function parseBkkProofNo(label: string | null | undefined): string | null {
  if (!label) return null;
  const m = /\b(BKK\.\d+)\b/i.exec(label);
  return m ? m[1]!.toUpperCase().replace(/^BKK\./i, "BKK.") : null;
}

/** Urutkan "BKK.2" sebelum "BKK.10". */
export function compareBkkProofNo(a: string, b: string): number {
  const na = Number(/^BKK\.(\d+)$/i.exec(a)?.[1] ?? 0);
  const nb = Number(/^BKK\.(\d+)$/i.exec(b)?.[1] ?? 0);
  return na - nb;
}

/** Hilangkan semua "(BKK.n)" — kolom BKK sudah terpisah. */
export function stripBkkFromNoteDescription(
  description: string | null | undefined,
): string {
  const trimmed = description?.trim() ?? "";
  if (!trimmed) return "—";
  return (
    trimmed
      .replace(/\s*\(BKK\.\d+\)/gi, "")
      .replace(/\s+/g, " ")
      .trim() || "—"
  );
}
