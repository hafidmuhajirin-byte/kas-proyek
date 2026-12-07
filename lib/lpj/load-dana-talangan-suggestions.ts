import { prisma } from "@/lib/prisma";
import {
  listTalanganMonthSuggestions,
  type CashFlowEvent,
  type MonthTalanganSuggestion,
} from "@/lib/buku-kas/dana-talangan";
import {
  collectOwnerPengambilan,
  lpjIncomeAmount,
} from "@/lib/lpj/owner-pengambilan";

export async function loadCashEventsForTalangan(
  projectId: string,
): Promise<{ openingCash: number; events: CashFlowEvent[] } | null> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { openingBalance: true },
  });
  if (!project) return null;

  const txs = await prisma.transaction.findMany({
    where: {
      projectId,
      isOwnerPersonal: false,
      isFeeTransfer: false,
      isSchoolCarry: false,
      isMandorDisbursement: false,
      isTaxPayment: false,
    },
    orderBy: [{ date: "asc" }, { id: "asc" }],
    select: {
      id: true,
      date: true,
      type: true,
      amount: true,
      description: true,
      lpjAmount: true,
      susulanOfId: true,
      isOwnerPersonal: true,
      isFeeTransfer: true,
      isSchoolCarry: true,
      isMandorExpense: true,
      breakdownStatus: true,
      category: { select: { name: true } },
      cashSource: { select: { type: true } },
    },
  });

  const pengambilan = collectOwnerPengambilan(
    txs.map((tx) => ({
      ...tx,
      categoryName: tx.category.name,
    })),
  );
  const byId = new Map(pengambilan.map((p) => [p.id, p] as const));

  const events: CashFlowEvent[] = txs
    .filter((tx) => {
      if (tx.type === "INCOME") return true;
      // Nota Mandor belum APPROVED tidak menggerakkan saran talangan / kas LPJ
      if (tx.isMandorExpense) return tx.breakdownStatus === "APPROVED";
      return tx.cashSource.type === "CASH";
    })
    .map((tx) => {
      const p = byId.get(tx.id);
      return {
        date: tx.date,
        type: tx.type as "INCOME" | "EXPENSE",
        amount: tx.type === "INCOME" ? lpjIncomeAmount(tx) : tx.amount,
        description: p?.pengambilanLabel ?? tx.description,
      };
    });

  return { openingCash: project.openingBalance, events };
}

export async function loadDanaTalanganMonthSuggestions(
  projectId: string,
): Promise<MonthTalanganSuggestion[]> {
  const data = await loadCashEventsForTalangan(projectId);
  if (!data) return [];

  const loans = await prisma.projectCashLoan.findMany({
    where: { projectId },
    orderBy: [{ year: "asc" }, { month: "asc" }],
    select: {
      id: true,
      year: true,
      month: true,
      date: true,
      amount: true,
      agreementNo: true,
      status: true,
    },
  });

  return listTalanganMonthSuggestions({
    openingCash: data.openingCash,
    events: data.events,
    existingLoans: loans.map((l) => ({
      id: l.id,
      year: l.year,
      month: l.month,
      date: l.date,
      amount: l.amount,
      agreementNo: l.agreementNo,
      status: l.status,
    })),
  });
}
