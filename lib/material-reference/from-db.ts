import { prisma } from "@/lib/prisma";
import type { MaterialObservation } from "@/lib/material-reference/analyze";
import { toIsoDate } from "@/lib/nota-draft-utils";

/**
 * Rincian material nota yang sudah ada (termasuk anak nota split).
 * Nota Admin LPJ dikecualikan agar hasil generate tidak memperkuat dirinya sendiri;
 * anak split Dana Pengelolaan (non-Mandor) juga dikecualikan.
 */
export async function loadNotaMaterialObservations(): Promise<MaterialObservation[]> {
  const lines = await prisma.mandorExpenseLine.findMany({
    where: {
      kind: "MATERIAL",
      quantity: { gt: 0 },
      unitPrice: { gt: 0 },
      transaction: { isAdminLpjNota: false, isMandorExpense: true, type: "EXPENSE" },
    },
    select: {
      description: true,
      quantity: true,
      unit: true,
      unitPrice: true,
      isMaterialAlam: true,
      transaction: { select: { date: true, projectId: true } },
    },
  });
  return lines.map((l) => ({
    name: l.description,
    unit: l.unit,
    qty: l.quantity,
    price: l.unitPrice,
    date: toIsoDate(l.transaction.date),
    projectId: l.transaction.projectId,
    isMaterialAlam: Boolean(l.isMaterialAlam),
    source: "NOTA" as const,
  }));
}
