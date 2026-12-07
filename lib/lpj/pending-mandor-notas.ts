import { prisma } from "@/lib/prisma";

export type PendingMandorNotaCount = {
  projectId: string;
  count: number;
};

/**
 * Nota Mandor yang masih perlu ditinjau AdminOK (tab "Perlu ditinjau"):
 * PENDING atau REJECTED, bukan hasil pecahan BKK.
 * Yang dicentang "abaikan pemberitahuan" (breakdownNotifyMutedAt) tidak dihitung.
 */
export async function countPendingMandorNotasByProject(
  projectIds: string[],
): Promise<PendingMandorNotaCount[]> {
  if (projectIds.length === 0) return [];

  const rows = await prisma.transaction.groupBy({
    by: ["projectId"],
    where: {
      projectId: { in: projectIds },
      isMandorExpense: true,
      splitParentId: null,
      breakdownStatus: { in: ["PENDING", "REJECTED"] },
      breakdownNotifyMutedAt: null,
    },
    _count: { _all: true },
  });

  return rows
    .filter((r): r is typeof r & { projectId: string } => Boolean(r.projectId))
    .map((r) => ({ projectId: r.projectId, count: r._count._all }))
    .sort((a, b) => b.count - a.count);
}

/** Total nota menunggu di semua proyek (untuk badge navigasi). */
export async function countPendingMandorNotasTotal(
  projectIds: string[],
): Promise<number> {
  const rows = await countPendingMandorNotasByProject(projectIds);
  return rows.reduce((s, r) => s + r.count, 0);
}
