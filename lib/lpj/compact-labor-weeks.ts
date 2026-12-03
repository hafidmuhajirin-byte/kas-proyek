import {
  attendanceAuditNote,
  laborPayrollPeriodKey,
  laborWeekLabel,
} from "@/lib/labor-period";
import { prisma } from "@/lib/prisma";

type DbClient = Pick<
  typeof prisma,
  "transaction" | "payrollHokLine" | "workerAttendance"
>;

function tmpPayrollKeyForTx(txId: string): string {
  return `__dateorder_${txId}__`;
}

function tmpPayrollKey(oldIndex: number): string {
  return `__compact_${oldIndex}__`;
}

/**
 * Rapikan nomor minggu gaji proyek menjadi 1, 2, 3… tanpa loncat.
 * Idempotent — aman dipanggil berulang.
 */
export async function compactLaborWeekIndices(
  projectId: string,
  db: DbClient = prisma,
): Promise<{ renumbered: number }> {
  const txs = await db.transaction.findMany({
    where: {
      projectId,
      isMandorExpense: true,
      laborWeekIndex: { not: null },
      isSplitParent: false,
    },
    orderBy: [{ laborWeekIndex: "asc" }, { date: "asc" }],
    select: { id: true, laborWeekIndex: true },
  });

  const uniqueOld = [
    ...new Set(txs.map((t) => t.laborWeekIndex!).filter((n) => n > 0)),
  ].sort((a, b) => a - b);

  const mapping = new Map<number, number>();
  uniqueOld.forEach((old, i) => mapping.set(old, i + 1));

  const changes = [...mapping.entries()].filter(([old, neu]) => old !== neu);
  if (changes.length === 0) return { renumbered: 0 };

  for (const [old] of changes) {
    await db.payrollHokLine.updateMany({
      where: {
        projectId,
        periodMonth: laborPayrollPeriodKey(old),
      },
      data: { periodMonth: tmpPayrollKey(old) },
    });
  }

  for (const [old, neu] of changes) {
    await db.payrollHokLine.updateMany({
      where: { projectId, periodMonth: tmpPayrollKey(old) },
      data: { periodMonth: laborPayrollPeriodKey(neu) },
    });
  }

  for (const tx of txs) {
    const old = tx.laborWeekIndex!;
    const neu = mapping.get(old);
    if (neu == null || old === neu) continue;
    await db.transaction.update({
      where: { id: tx.id },
      data: {
        laborWeekIndex: neu,
        description: laborWeekLabel(neu),
      },
    });
  }

  return { renumbered: changes.length };
}

/**
 * Renumber minggu gaji 1, 2, 3… menurut urutan tanggal nota (terlama = minggu 1).
 * Idempotent — aman dipanggil setelah ubah tanggal nota gaji.
 */
export async function renumberLaborWeeksByDate(
  projectId: string,
  db: DbClient = prisma,
): Promise<{ renumbered: number }> {
  const txs = await db.transaction.findMany({
    where: {
      projectId,
      isMandorExpense: true,
      laborWeekIndex: { not: null },
      isSplitParent: false,
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      laborWeekIndex: true,
      date: true,
      createdAt: true,
    },
  });

  if (txs.length === 0) return { renumbered: 0 };

  const newWeekByTx = new Map<string, number>();
  txs.forEach((tx, i) => newWeekByTx.set(tx.id, i + 1));

  const changing = txs.filter(
    (tx) => tx.laborWeekIndex !== newWeekByTx.get(tx.id),
  );
  if (changing.length === 0) return { renumbered: 0 };

  for (const tx of changing) {
    const oldWeek = tx.laborWeekIndex!;
    const audit = attendanceAuditNote(tx.id);
    const attendances = await db.workerAttendance.findMany({
      where: { auditNote: audit },
      select: { workerId: true },
      distinct: ["workerId"],
    });
    const workerIds = attendances.map((a) => a.workerId);
    if (workerIds.length === 0) continue;

    await db.payrollHokLine.updateMany({
      where: {
        projectId,
        workerId: { in: workerIds },
        periodMonth: laborPayrollPeriodKey(oldWeek),
      },
      data: { periodMonth: tmpPayrollKeyForTx(tx.id) },
    });
  }

  for (const tx of txs) {
    const neu = newWeekByTx.get(tx.id)!;
    if (tx.laborWeekIndex === neu) continue;
    await db.transaction.update({
      where: { id: tx.id },
      data: {
        laborWeekIndex: neu,
        description: laborWeekLabel(neu),
      },
    });
  }

  for (const tx of changing) {
    const neu = newWeekByTx.get(tx.id)!;
    await db.payrollHokLine.updateMany({
      where: {
        projectId,
        periodMonth: tmpPayrollKeyForTx(tx.id),
      },
      data: { periodMonth: laborPayrollPeriodKey(neu) },
    });
  }

  return { renumbered: changing.length };
}
