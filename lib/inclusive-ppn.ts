import { prisma } from "@/lib/prisma";
import { isInclusivePpnCashNeutral } from "@/lib/lpj/faktur-ppn";

/**
 * Legacy inklusif (priceIncludesPpn tanpa kode faktur): "Terima PPN" lalu
 * "Bayar PPN" — bersih 0 di kas. Mode 020 memotong kas (Bayar tanpa Terima);
 * 010 tidak punya PPN_11. PPh dan PPN non-inklusif tetap memotong kas.
 */
export function isInclusivePpnObligation(
  line: { kind: string; paymentTransactionId?: string | null },
  sourceTx:
    | {
        priceIncludesPpn?: boolean | null;
        fakturPpnCode?: string | null;
      }
    | null
    | undefined,
): boolean {
  return (
    line.kind === "PPN_11" &&
    Boolean(line.paymentTransactionId) &&
    isInclusivePpnCashNeutral(sourceTx ?? {})
  );
}

export type InclusivePpnPayment = {
  paymentTxId: string;
  amount: number;
  date: Date;
  createdAt: Date;
  label: string;
  cashSourceType: string;
  projectId: string;
  standalone: boolean;
};

export async function getInclusivePpnPayments(options?: {
  projectId?: string;
  excludeTransactionId?: string;
}): Promise<InclusivePpnPayment[]> {
  const rows = await prisma.taxWithholdingLine.findMany({
    where: {
      kind: "PPN_11",
      paymentTransactionId: { not: null },
      transaction: {
        priceIncludesPpn: true,
        // Legacy saja — 010/020 bukan cash-neutral
        NOT: { fakturPpnCode: { in: ["010", "020"] } },
      },
      ...(options?.projectId ? { projectId: options.projectId } : {}),
      ...(options?.excludeTransactionId
        ? { NOT: { paymentTransactionId: options.excludeTransactionId } }
        : {}),
    },
    select: {
      label: true,
      paymentTransaction: {
        select: {
          id: true,
          type: true,
          amount: true,
          date: true,
          createdAt: true,
          projectId: true,
          cashSource: { select: { type: true } },
          project: { select: { standaloneBookkeeping: true } },
        },
      },
    },
  });
  const out: InclusivePpnPayment[] = [];
  for (const row of rows) {
    const tx = row.paymentTransaction;
    if (!tx || tx.type !== "EXPENSE" || !tx.projectId) continue;
    out.push({
      paymentTxId: tx.id,
      amount: tx.amount,
      date: tx.date,
      createdAt: tx.createdAt,
      label: row.label,
      cashSourceType: tx.cashSource.type,
      projectId: tx.projectId,
      standalone: Boolean(tx.project?.standaloneBookkeeping),
    });
  }
  return out;
}

export async function getInclusivePpnPaymentIds(
  projectId?: string,
): Promise<Set<string>> {
  const payments = await getInclusivePpnPayments({ projectId });
  return new Set(payments.map((p) => p.paymentTxId));
}

/** Total per proyek — untuk menambahkan kembali "Terima PPN" ke kas proyek. */
export function sumInclusivePpnByProject(
  payments: InclusivePpnPayment[],
): Map<string, number> {
  const map = new Map<string, number>();
  for (const p of payments) {
    map.set(p.projectId, (map.get(p.projectId) ?? 0) + p.amount);
  }
  return map;
}

/**
 * Sisipkan baris "Terima PPN" tepat sebelum setiap baris bayar PPN inklusif,
 * supaya buku kas menampilkan pasangan Terima/Bayar seperti BKU.
 */
export function interleaveTerimaPpn<T extends { id: string }>(
  items: T[],
  payments: InclusivePpnPayment[],
  make: (payment: InclusivePpnPayment, payItem: T) => T,
): T[] {
  if (payments.length === 0) return items;
  const byPayId = new Map(payments.map((p) => [p.paymentTxId, p]));
  const out: T[] = [];
  for (const item of items) {
    const payment = byPayId.get(item.id);
    if (payment) out.push(make(payment, item));
    out.push(item);
  }
  return out;
}

/** Keterangan baris virtual "Terima PPN" (pasangan baris bayar). */
export function terimaPpnLabel(payLabel: string): string {
  const bkk = payLabel.match(/BKK\.?\s*\d+/i)?.[0];
  return `Terima PPN${bkk ? ` ${bkk}` : ""} (PPN termasuk nota)`;
}
