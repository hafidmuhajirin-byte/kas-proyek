import { prisma } from "@/lib/prisma";
import { getNotaGroups, lpjCategoryName } from "@/lib/lpj/nota-group-store";
import {
  JASA_KINDS,
  jasaKindFromCategoryName,
  type JasaKind,
  type JasaLine,
  type JasaStatus,
} from "@/lib/lpj/jasa-shared";

export * from "@/lib/lpj/jasa-shared";

function emptyLine(kind: JasaKind): JasaLine {
  return {
    kind,
    spk: null,
    paid: 0,
    pending: 0,
    unpaid: null,
    payments: [],
    lpjSplitTotal: 0,
    unsplitAmount: 0,
    unsplitCount: 0,
  };
}

function emptyStatus(): JasaStatus {
  return {
    PERENCANAAN: emptyLine("PERENCANAAN"),
    PENGAWASAN: emptyLine("PENGAWASAN"),
    PENGELOLAAN: emptyLine("PENGELOLAAN"),
  };
}

/** Status bayar jasa untuk banyak proyek sekaligus (satu query per tabel). */
export async function getJasaStatusForProjects(
  projectIds: string[],
): Promise<Map<string, JasaStatus>> {
  const out = new Map<string, JasaStatus>();
  if (projectIds.length === 0) return out;
  for (const id of projectIds) out.set(id, emptyStatus());

  const [spkLines, categories, groups] = await Promise.all([
    prisma.spkBudgetLine.findMany({
      where: { projectId: { in: projectIds }, category: { in: [...JASA_KINDS] } },
      select: { projectId: true, category: true, amount: true },
    }),
    prisma.category.findMany({
      where: { type: "EXPENSE" },
      select: { id: true, name: true },
    }),
    getNotaGroups(),
  ]);

  for (const line of spkLines) {
    const st = out.get(line.projectId);
    if (st && line.amount > 0) st[line.category as JasaKind].spk = line.amount;
  }

  const jasaCategoryIds = categories
    .filter((c) => jasaKindFromCategoryName(c.name))
    .map((c) => c.id);
  const groupedIds = Object.keys(groups);

  const txs = await prisma.transaction.findMany({
    where: {
      projectId: { in: projectIds },
      type: "EXPENSE",
      isOwnerPersonal: false,
      isFeeTransfer: false,
      isSchoolCarry: false,
      isMandorDisbursement: false,
      isTaxPayment: false,
      OR: [
        { categoryId: { in: jasaCategoryIds } },
        ...(groupedIds.length ? [{ id: { in: groupedIds } }] : []),
      ],
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      projectId: true,
      date: true,
      amount: true,
      isAdminLpjNota: true,
      isMandorExpense: true,
      isSplitParent: true,
      splitParentId: true,
      ownerApprovalPending: true,
      category: { select: { name: true } },
    },
  });

  for (const tx of txs) {
    const st = tx.projectId ? out.get(tx.projectId) : undefined;
    if (!st) continue;

    const realKind = jasaKindFromCategoryName(tx.category.name);
    if (realKind && !tx.splitParentId) {
      const line = st[realKind];
      if (tx.ownerApprovalPending) {
        line.pending += tx.amount;
        line.payments.push({ id: tx.id, date: tx.date, amount: tx.amount, pending: true });
      } else if (!tx.isAdminLpjNota) {
        line.paid += tx.amount;
        line.payments.push({ id: tx.id, date: tx.date, amount: tx.amount, pending: false });
        if (realKind === "PENGELOLAAN" && !tx.isSplitParent && !tx.isMandorExpense) {
          line.unsplitAmount += tx.amount;
          line.unsplitCount += 1;
        }
      }
    }

    const lpjKind = jasaKindFromCategoryName(lpjCategoryName(tx.id, tx.category.name, groups));
    const isLpjPiece =
      Boolean(tx.splitParentId) ||
      groups[tx.id] === "PENGELOLAAN" ||
      (tx.isAdminLpjNota && !tx.ownerApprovalPending);
    if (lpjKind === "PENGELOLAAN" && !tx.isSplitParent && isLpjPiece) {
      st.PENGELOLAAN.lpjSplitTotal += tx.amount;
    }
  }

  for (const st of out.values()) {
    for (const kind of JASA_KINDS) {
      const line = st[kind];
      line.unpaid = line.spk == null ? null : line.spk - line.paid - line.pending;
    }
  }
  return out;
}

export async function getJasaStatus(projectId: string): Promise<JasaStatus> {
  return (await getJasaStatusForProjects([projectId])).get(projectId) ?? emptyStatus();
}

