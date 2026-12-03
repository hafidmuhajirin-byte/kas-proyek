import type { TaxKind, TaxObligationStatus } from "@/lib/generated/prisma/enums";
import {
  compareBkkProofNo,
  parseBkkProofNo,
  stripBkkFromNoteDescription,
} from "@/lib/lpj/bkk-proof-map";

export type PajakBkkRincianRow = {
  transactionId: string;
  bkkProofNo: string;
  description: string;
  monthKey: string;
  ppn: number;
  pph15: number;
  pphFinal: number;
  status: TaxObligationStatus;
  /** UNPAID jika ada baris belum bayar */
  hasUnpaid: boolean;
};

type ObligationInput = {
  kind: TaxKind;
  taxAmount: number;
  monthKey: string;
  status: TaxObligationStatus;
  label: string;
  transactionId: string | null;
  transaction?: { description: string | null } | null;
};

/** Satu baris per nota sumber — agregasi PPN/PPh/PPh Final per BKK. */
export function buildPajakBkkRincian(
  lines: ObligationInput[],
  year?: number,
): PajakBkkRincianRow[] {
  const byTx = new Map<
    string,
    PajakBkkRincianRow & { paidCount: number; totalCount: number }
  >();

  for (const line of lines) {
    if (!line.transactionId) continue;
    if (year != null && !line.monthKey.startsWith(`${year}-`)) continue;

    const bkk =
      parseBkkProofNo(line.label) ??
      parseBkkProofNo(line.transaction?.description ?? "") ??
      "—";

    let row = byTx.get(line.transactionId);
    if (!row) {
      row = {
        transactionId: line.transactionId,
        bkkProofNo: bkk,
        description: stripBkkFromNoteDescription(line.transaction?.description),
        monthKey: line.monthKey,
        ppn: 0,
        pph15: 0,
        pphFinal: 0,
        status: line.status,
        hasUnpaid: line.status === "UNPAID",
        paidCount: line.status === "PAID" ? 1 : 0,
        totalCount: 1,
      };
      byTx.set(line.transactionId, row);
    } else {
      row.totalCount += 1;
      if (line.status === "PAID") row.paidCount += 1;
      if (line.status === "UNPAID") row.hasUnpaid = true;
      if (bkk !== "—" && row.bkkProofNo === "—") row.bkkProofNo = bkk;
    }

    if (line.kind === "PPN_11") row.ppn += line.taxAmount;
    else if (line.kind === "PPH_15") row.pph15 += line.taxAmount;
    else if (line.kind === "PPH_FINAL_35") row.pphFinal += line.taxAmount;
  }

  const rows = [...byTx.values()].map(({ paidCount, totalCount, ...r }) => ({
    ...r,
    status: (r.hasUnpaid ? "UNPAID" : "PAID") as TaxObligationStatus,
  }));

  rows.sort((a, b) => {
    if (a.bkkProofNo === "—" && b.bkkProofNo !== "—") return 1;
    if (b.bkkProofNo === "—" && a.bkkProofNo !== "—") return -1;
    if (a.bkkProofNo !== "—" && b.bkkProofNo !== "—") {
      const c = compareBkkProofNo(a.bkkProofNo, b.bkkProofNo);
      if (c !== 0) return c;
    }
    return a.monthKey.localeCompare(b.monthKey);
  });

  return rows;
}
