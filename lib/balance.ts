import {
  getInclusivePpnPayments,
  sumInclusivePpnByProject,
} from "@/lib/inclusive-ppn";
import { prisma } from "@/lib/prisma";
import { signedAmount } from "@/lib/money";
import { isOwnerPersonalDraw } from "@/lib/owner-personal";
import { kasBesarTransactionWhere } from "@/lib/standalone-project";
import { excludeLpjOnlySplitWhere } from "@/lib/lpj-only-split";
import {
  getKonsultanCategoryIds,
  isKonsultanChannel,
  konsultanAutoIncomeWhere,
} from "@/lib/konsultan";
import {
  affectsProjectCash,
  projectCashAmount,
  standaloneNotaWhere,
} from "@/lib/standalone-cash";

export type FundingProgress = {
  stageId: string;
  name: string;
  sequence: number;
  percent: number;
  plannedAmount: number;
  receivedAmount: number;
  remainingAmount: number;
  progressPercent: number;
  status: "BELUM" | "SEBAGIAN" | "LUNAS" | "LEBIH";
};

export function calcStageStatus(
  received: number,
  planned: number,
): FundingProgress["status"] {
  if (received <= 0) return "BELUM";
  if (received < planned) return "SEBAGIAN";
  if (received === planned) return "LUNAS";
  return "LEBIH";
}

/** Termin digabung ke Dana ke Mandor — tidak ada lagi potongan advance terpisah. */
async function getProjectAdvanceTotals() {
  return new Map<string, number>();
}

export async function getProjectCashBalance(
  projectId: string,
  options?: { excludeAdvanceId?: string; excludeTransactionId?: string },
) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    include: {
      transactions: {
        where: {
          AND: [
            excludeLpjOnlySplitWhere,
            ...(options?.excludeTransactionId
              ? [{ NOT: { id: options.excludeTransactionId } }]
              : []),
          ],
        },
        select: {
          type: true,
          amount: true,
          mandorAmount: true,
          isOwnerPersonal: true,
          isFeeTransfer: true,
          isMandorExpense: true,
          isMandorDisbursement: true,
          isAdminLpjNota: true,
          splitParentId: true,
        },
      },
      // Termin digabung ke Dana ke Mandor (Transaction isMandorDisbursement)
    },
  });
  if (!project) return 0;

  const standalone = project.standaloneBookkeeping;
  const movement = project.transactions.reduce((sum, tx) => {
    // Ambil pribadi owner dari kas besar — tidak mengubah kas proyek
    if (isOwnerPersonalDraw(tx)) return sum;
    if (!affectsProjectCash(tx, standalone)) return sum;
    return sum + signedAmount(tx.type, projectCashAmount(tx));
  }, 0);
  const inclusivePpn = await getInclusivePpnPayments({
    projectId,
    excludeTransactionId: options?.excludeTransactionId,
  });
  const terimaPpn = inclusivePpn.reduce((sum, p) => sum + p.amount, 0);
  return project.openingBalance + movement + terimaPpn;
}

export async function getProjectBalances() {
  const [
    projects,
    advanceByProject,
    txGroups,
    standaloneNotaGroups,
    standaloneNotaCorrections,
    stageIncomeGroups,
    inclusivePpnPayments,
  ] = await Promise.all([
      prisma.project.findMany({
        orderBy: [{ status: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          location: true,
          address: true,
          latitude: true,
          longitude: true,
          status: true,
          jenjang: true,
          billingMode: true,
          openingBalance: true,
          contractValue: true,
          standaloneBookkeeping: true,
          fundingStages: {
            orderBy: [{ sequence: "asc" }, { createdAt: "asc" }],
            select: {
              id: true,
              name: true,
              sequence: true,
              percent: true,
              plannedAmount: true,
            },
          },
          workItems: {
            select: { amount: true },
          },
        },
      }),
      getProjectAdvanceTotals(),
      prisma.transaction.groupBy({
        by: [
          "projectId",
          "type",
          "isOwnerPersonal",
          "isFeeTransfer",
          "isMandorExpense",
          "isMandorDisbursement",
        ],
        where: { projectId: { not: null }, ...excludeLpjOnlySplitWhere },
        _sum: { amount: true },
      }),
      prisma.transaction.groupBy({
        by: ["projectId"],
        where: {
          ...standaloneNotaWhere,
          project: { standaloneBookkeeping: true },
        },
        _sum: { amount: true },
      }),
      prisma.transaction.groupBy({
        by: ["projectId"],
        where: {
          ...standaloneNotaWhere,
          mandorAmount: { not: null },
          project: { standaloneBookkeeping: true },
        },
        _sum: { amount: true, mandorAmount: true },
      }),
      prisma.transaction.groupBy({
        by: ["fundingStageId"],
        where: { type: "INCOME", fundingStageId: { not: null } },
        _sum: { amount: true },
      }),
      getInclusivePpnPayments(),
    ]);

  type TxAgg = {
    income: number;
    ownerPersonalInjection: number;
    expense: number;
    ownerPersonalExpense: number;
    projectExpense: number;
    movement: number;
    disbursement: number;
  };
  const txByProject = new Map<string, TxAgg>();

  for (const g of txGroups) {
    if (!g.projectId) continue;
    const amount = g._sum.amount ?? 0;
    const agg = txByProject.get(g.projectId) ?? {
      income: 0,
      ownerPersonalInjection: 0,
      expense: 0,
      ownerPersonalExpense: 0,
      projectExpense: 0,
      movement: 0,
      disbursement: 0,
    };
    const tx = {
      type: g.type,
      isOwnerPersonal: g.isOwnerPersonal,
      isFeeTransfer: g.isFeeTransfer,
      isMandorExpense: g.isMandorExpense,
    };
    if (g.type === "INCOME" && !g.isOwnerPersonal) agg.income += amount;
    if (g.type === "INCOME" && g.isOwnerPersonal) {
      agg.ownerPersonalInjection += amount;
    }
    if (g.type === "EXPENSE" && !isOwnerPersonalDraw(tx)) {
      agg.expense += amount;
    }
    if (isOwnerPersonalDraw(tx)) agg.ownerPersonalExpense += amount;
    if (g.type === "EXPENSE" && !g.isOwnerPersonal && !g.isFeeTransfer && !g.isMandorExpense) {
      agg.projectExpense += amount;
    }
    if (!isOwnerPersonalDraw(tx) && !g.isMandorExpense) {
      agg.movement += signedAmount(g.type, amount);
    }
    if (g.type === "EXPENSE" && g.isMandorDisbursement && !g.isMandorExpense) {
      agg.disbursement += amount;
    }
    txByProject.set(g.projectId, agg);
  }

  const standaloneNotaByProject = new Map(
    standaloneNotaGroups
      .filter((g) => g.projectId)
      .map((g) => [g.projectId!, g._sum.amount ?? 0]),
  );
  // Nota dikoreksi untuk LPJ: kas proyek tetap memakai nominal upload Mandor.
  for (const g of standaloneNotaCorrections) {
    if (!g.projectId) continue;
    const diff = (g._sum.mandorAmount ?? 0) - (g._sum.amount ?? 0);
    standaloneNotaByProject.set(
      g.projectId,
      (standaloneNotaByProject.get(g.projectId) ?? 0) + diff,
    );
  }
  // Proyek mandiri: pencairan lama tidak memotong kas, nota asli Mandor yang memotong.
  for (const project of projects) {
    if (!project.standaloneBookkeeping) continue;
    const agg = txByProject.get(project.id);
    if (!agg) continue;
    const nota = standaloneNotaByProject.get(project.id) ?? 0;
    agg.movement += agg.disbursement - nota;
    agg.projectExpense += nota - agg.disbursement;
  }

  // PPN inklusif sudah ada di nota Mandor — bayar billing bersih 0 (Terima PPN).
  for (const [projectId, amount] of sumInclusivePpnByProject(
    inclusivePpnPayments,
  )) {
    const agg = txByProject.get(projectId);
    if (!agg) continue;
    agg.movement += amount;
    agg.expense -= amount;
    agg.projectExpense -= amount;
  }

  const stageReceived = new Map(
    stageIncomeGroups
      .filter((g) => g.fundingStageId)
      .map((g) => [g.fundingStageId!, g._sum.amount ?? 0]),
  );

  return projects.map((project) => {
    const agg = txByProject.get(project.id) ?? {
      income: 0,
      ownerPersonalInjection: 0,
      expense: 0,
      ownerPersonalExpense: 0,
      projectExpense: 0,
      movement: 0,
      disbursement: 0,
    };
    const contractorAdvances = advanceByProject.get(project.id) ?? 0;
    const balance = project.openingBalance + agg.movement - contractorAdvances;

    const stages: FundingProgress[] = project.fundingStages.map((stage) => {
      const receivedAmount = stageReceived.get(stage.id) ?? 0;
      const plannedAmount = stage.plannedAmount;
      const progressPercent =
        plannedAmount > 0
          ? Math.min(100, Math.round((receivedAmount / plannedAmount) * 100))
          : 0;
      return {
        stageId: stage.id,
        name: stage.name,
        sequence: stage.sequence,
        percent: stage.percent,
        plannedAmount,
        receivedAmount,
        remainingAmount: Math.max(0, plannedAmount - receivedAmount),
        progressPercent,
        status: calcStageStatus(receivedAmount, plannedAmount),
      };
    });

    const plannedFunding = stages.reduce((sum, s) => sum + s.plannedAmount, 0);
    const receivedFunding = stages.reduce((sum, s) => sum + s.receivedAmount, 0);
    const fundingBase =
      project.contractValue > 0 ? project.contractValue : plannedFunding;
    const fundingProgressPercent =
      fundingBase > 0
        ? Math.min(100, Math.round((receivedFunding / fundingBase) * 100))
        : 0;

    const workCompletedValue = project.workItems.reduce(
      (sum, item) => sum + item.amount,
      0,
    );
    const receivable = Math.max(0, workCompletedValue - agg.income);
    const workPaidPercent =
      workCompletedValue > 0
        ? Math.min(100, Math.round((agg.income / workCompletedValue) * 100))
        : 0;

    return {
      id: project.id,
      name: project.name,
      location: project.location,
      address: project.address,
      latitude: project.latitude,
      longitude: project.longitude,
      status: project.status,
      jenjang: project.jenjang,
      billingMode: project.billingMode,
      openingBalance: project.openingBalance,
      contractValue: project.contractValue,
      standaloneBookkeeping: project.standaloneBookkeeping,
      income: agg.income,
      expense: agg.expense,
      ownerPersonalExpense: agg.ownerPersonalExpense,
      ownerPersonalInjection: agg.ownerPersonalInjection,
      projectExpense: agg.projectExpense,
      contractorAdvances,
      balance,
      stages,
      plannedFunding,
      receivedFunding,
      fundingProgressPercent,
      workCompletedValue,
      receivable,
      workPaidPercent,
    };
  });
}

export async function getGlobalCashBreakdown(
  options?: {
    excludeTransactionId?: string;
    excludeAdvanceId?: string;
    excludeTransferId?: string;
  },
) {
  const konsultanCategoryIds = await getKonsultanCategoryIds();
  const [
    opening,
    sources,
    txGroups,
    advanceGroups,
    transfers,
    autoIncome,
    inclusivePpnPayments,
  ] = await Promise.all([
      prisma.project.aggregate({
        where: { standaloneBookkeeping: false },
        _sum: { openingBalance: true },
      }),
      prisma.cashSource.findMany({
        select: { id: true, type: true },
      }),
      prisma.transaction.groupBy({
        by: ["type", "isFromGlobalCash", "isMandorExpense", "cashSourceId"],
        where: {
          ...kasBesarTransactionWhere,
          AND: [
            excludeLpjOnlySplitWhere,
            ...(options?.excludeTransactionId
              ? [{ NOT: { id: options.excludeTransactionId } }]
              : []),
          ],
        },
        _sum: { amount: true },
      }),
      prisma.contractorAdvance.groupBy({
        by: ["cashSourceId"],
        where: options?.excludeAdvanceId
          ? { NOT: { id: options.excludeAdvanceId } }
          : undefined,
        _sum: { amount: true },
      }),
      prisma.cashTransfer.findMany({
        where: options?.excludeTransferId
          ? { NOT: { id: options.excludeTransferId } }
          : undefined,
        select: {
          amount: true,
          fromCashSource: { select: { type: true } },
          toCashSource: { select: { type: true } },
        },
      }),
      konsultanCategoryIds.length > 0
        ? prisma.transaction.aggregate({
            where: konsultanAutoIncomeWhere(konsultanCategoryIds, {
              excludeTransactionId: options?.excludeTransactionId,
            }),
            _sum: { amount: true },
          })
        : Promise.resolve({ _sum: { amount: 0 } }),
      getInclusivePpnPayments({
        excludeTransactionId: options?.excludeTransactionId,
      }),
    ]);

  const sourceType = new Map(sources.map((s) => [s.id, s.type]));

  // Saldo awal proyek belum punya sumber → dihitung ke Tunai
  let cash = opening._sum.openingBalance ?? 0;
  let bank = 0;
  // Jasa perencanaan/pengawasan yang dibayar dari Tunai/Bank pindah ke Kas Konsultan
  let konsultan = autoIncome._sum.amount ?? 0;

  const addToChannel = (type: string | undefined, signed: number) => {
    if (type && isKonsultanChannel(type)) konsultan += signed;
    else if (type && isBankChannel(type)) bank += signed;
    else cash += signed;
  };

  for (const g of txGroups) {
    // Pengeluaran "masuk kas besar": kas proyek turun, kas besar tetap
    if (g.type === "EXPENSE" && g.isFromGlobalCash) continue;
    // Bukti Mandor tidak potong kas lagi
    if (g.isMandorExpense) continue;
    const amount = g._sum.amount ?? 0;
    addToChannel(sourceType.get(g.cashSourceId), signedAmount(g.type, amount));
  }

  // Termin digabung ke Dana ke Mandor (sudah masuk Transaction)

  // PPN inklusif: "Terima PPN" mengimbangi bayar billing di saluran yang sama
  for (const p of inclusivePpnPayments) {
    if (p.standalone) continue;
    addToChannel(p.cashSourceType, p.amount);
  }

  // Transfer antar saluran: total tetap, saldo per saluran berpindah
  for (const transfer of transfers) {
    addToChannel(transfer.fromCashSource.type, -transfer.amount);
    addToChannel(transfer.toCashSource.type, transfer.amount);
  }

  return {
    cash,
    bank,
    konsultan,
    total: cash + bank + konsultan,
  };
}

export function isBankChannel(type: string) {
  return type === "BANK" || type === "CLIENT_TRANSFER";
}

export async function getGlobalCashBalance(
  options?: {
    excludeTransactionId?: string;
    excludeAdvanceId?: string;
    excludeTransferId?: string;
  },
) {
  const breakdown = await getGlobalCashBreakdown(options);
  return breakdown.total;
}

export async function getChannelCashBalance(
  cashSourceId: string,
  options?: {
    excludeTransactionId?: string;
    excludeAdvanceId?: string;
    excludeTransferId?: string;
  },
) {
  const source = await prisma.cashSource.findUnique({
    where: { id: cashSourceId },
    select: { type: true },
  });
  if (!source) return 0;
  const breakdown = await getGlobalCashBreakdown(options);
  if (isKonsultanChannel(source.type)) return breakdown.konsultan;
  return isBankChannel(source.type) ? breakdown.bank : breakdown.cash;
}

export async function getPeriodSummary(from?: Date, to?: Date) {
  const dateFilter =
    from || to
      ? {
          date: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          },
        }
      : {};

  const periodWhere = {
    ...kasBesarTransactionWhere,
    ...dateFilter,
    ...excludeLpjOnlySplitWhere,
  };

  const [txGroups, advanceSum, inclusivePpnPayments] = await Promise.all([
    prisma.transaction.groupBy({
      by: [
        "type",
        "isOwnerPersonal",
        "isFeeTransfer",
        "isFromGlobalCash",
        "isMandorExpense",
      ],
      where: periodWhere,
      _sum: { amount: true },
    }),
    prisma.contractorAdvance.aggregate({
      where: dateFilter,
      _sum: { amount: true },
    }),
    getInclusivePpnPayments(),
  ]);

  let income = 0;
  let ownerPersonalInjection = 0;
  let expense = 0;
  let ownerPersonalExpense = 0;
  let feeTransferExpense = 0;
  let cashAffectingExpense = 0;
  let mandorExpense = 0;

  for (const g of txGroups) {
    const amount = g._sum.amount ?? 0;
    const tx = {
      type: g.type,
      isOwnerPersonal: g.isOwnerPersonal,
      isFeeTransfer: g.isFeeTransfer,
    };
    if (g.type === "INCOME" && !g.isOwnerPersonal) income += amount;
    if (g.type === "INCOME" && g.isOwnerPersonal) {
      ownerPersonalInjection += amount;
    }
    if (g.type === "EXPENSE") expense += amount;
    if (isOwnerPersonalDraw(tx)) ownerPersonalExpense += amount;
    if (g.type === "EXPENSE" && g.isFeeTransfer) feeTransferExpense += amount;
    if (g.type === "EXPENSE" && g.isMandorExpense) mandorExpense += amount;
    if (
      g.type === "EXPENSE" &&
      !g.isFromGlobalCash &&
      !g.isMandorExpense
    ) {
      cashAffectingExpense += amount;
    }
  }

  // PPN inklusif: bayar billing bersih 0 (sudah ada di nota Mandor)
  for (const p of inclusivePpnPayments) {
    if (p.standalone) continue;
    if (from && p.date < from) continue;
    if (to && p.date > to) continue;
    expense -= p.amount;
    cashAffectingExpense -= p.amount;
  }

  // Termin digabung ke Dana ke Mandor — biaya masuk via isMandorDisbursement
  const contractorAdvances = 0;

  return {
    income,
    expense,
    ownerPersonalExpense,
    ownerPersonalInjection,
    contractorAdvances,
    projectExpense:
      expense - ownerPersonalExpense - feeTransferExpense - mandorExpense,
    net:
      income +
      ownerPersonalInjection -
      cashAffectingExpense,
  };
}
