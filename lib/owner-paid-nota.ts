import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/money";
import { getChannelCashBalance } from "@/lib/balance";
import type { Prisma } from "@/lib/generated/prisma/client";

export const OWNER_PAID_LABEL = "Dibayar Owner";

/** Lewat Mandor = cair+bukti (net-zero). OWNER_DIRECT = potong kas saja. */
export type OwnerSettleMode = "MANDOR" | "OWNER_DIRECT";

export type OwnerPayment = {
  mandorId: string;
  mandorName: string;
  cashSourceId: string;
  categoryId: string;
};

export type OwnerCashSource = {
  cashSourceId: string;
};

function isKonsultanChannel(type: string | null | undefined) {
  return type === "CONSULTANT";
}

/** Mandor proyek: pilihan eksplisit, atau otomatis kalau hanya satu yang ditugaskan. */
export async function resolveProjectMandor(
  projectId: string,
  mandorIdRaw: string,
): Promise<{ id: string; name: string } | { error: string }> {
  const assigned = await prisma.projectAssignment.findMany({
    where: { projectId, user: { role: { in: ["MANDOR", "PELAKSANA"] } } },
    select: { user: { select: { id: true, name: true } } },
  });
  const mandor = mandorIdRaw
    ? assigned.find((a) => a.user.id === mandorIdRaw)?.user
    : assigned.length === 1
      ? assigned[0]!.user
      : undefined;
  if (!mandor) {
    return {
      error:
        assigned.length === 0
          ? "Belum ada Mandor yang ditugaskan ke proyek ini."
          : "Pilih Mandor yang menerima belanja ini.",
    };
  }
  return mandor;
}

/** Validasi sumber kas Owner (bukan Kas Konsultan) + saldo. */
export async function resolveOwnerCashSource(input: {
  cashSourceId: string;
  amount: number;
  reserved?: number;
}): Promise<OwnerCashSource | { error: string }> {
  const source = input.cashSourceId
    ? await prisma.cashSource.findUnique({
        where: { id: input.cashSourceId },
        select: { id: true, type: true },
      })
    : null;
  if (!source || isKonsultanChannel(source.type)) {
    return { error: "Pilih sumber kas Owner yang membayar." };
  }

  const balance = await getChannelCashBalance(source.id);
  if (input.amount + (input.reserved ?? 0) > balance) {
    return {
      error: `Saldo sumber kas tidak cukup (tersedia ${formatRupiah(balance)}).`,
    };
  }

  return { cashSourceId: source.id };
}

/**
 * Nota dibayar Owner lewat Mandor: validasi mandor + sumber kas.
 */
export async function resolveOwnerPayment(input: {
  projectId: string;
  mandorId: string;
  cashSourceId: string;
  amount: number;
  reserved?: number;
}): Promise<OwnerPayment | { error: string }> {
  const mandor = await resolveProjectMandor(input.projectId, input.mandorId);
  if ("error" in mandor) return mandor;

  const cash = await resolveOwnerCashSource({
    cashSourceId: input.cashSourceId,
    amount: input.amount,
    reserved: input.reserved,
  });
  if ("error" in cash) return cash;

  const category = await prisma.category.findFirst({
    where: { name: "Pencairan ke Mandor", type: "EXPENSE" },
    select: { id: true },
  });
  if (!category) return { error: "Kategori 'Pencairan ke Mandor' belum ada." };

  return {
    mandorId: mandor.id,
    mandorName: mandor.name,
    cashSourceId: cash.cashSourceId,
    categoryId: category.id,
  };
}

/** Buat transaksi pembayaran Owner + pencairan "Dibayar Owner"; kembalikan id pencairan. */
export async function createOwnerPaidDisbursement(
  db: Prisma.TransactionClient,
  input: {
    date: Date;
    amount: number;
    description: string;
    proofUrl?: string | null;
    projectId: string;
    createdById: string;
    pay: OwnerPayment;
  },
): Promise<string> {
  const { pay } = input;
  const payTx = await db.transaction.create({
    data: {
      date: input.date,
      type: "EXPENSE",
      amount: input.amount,
      description: `${OWNER_PAID_LABEL}: ${input.description} (${pay.mandorName})`,
      proofUrl: input.proofUrl ?? null,
      projectId: input.projectId,
      cashSourceId: pay.cashSourceId,
      categoryId: pay.categoryId,
      createdById: input.createdById,
      isFromGlobalCash: false,
      isMandorDisbursement: true,
    },
  });
  const last = await db.mandorDisbursement.findFirst({
    where: { projectId: input.projectId, mandorId: pay.mandorId },
    orderBy: { sequence: "desc" },
    select: { sequence: true },
  });
  const disbursement = await db.mandorDisbursement.create({
    data: {
      date: input.date,
      label: OWNER_PAID_LABEL,
      sequence: (last?.sequence ?? 0) + 1,
      amount: input.amount,
      description: input.description,
      proofUrl: input.proofUrl ?? null,
      projectId: input.projectId,
      mandorId: pay.mandorId,
      cashSourceId: pay.cashSourceId,
      transactionId: payTx.id,
    },
  });
  return disbursement.id;
}

/**
 * Belanja Owner (material): jadikan nota pengeluaran proyek langsung.
 * Potong kas Owner; tidak buat pencairan/bukti Mandor.
 */
export async function applyOwnerDirectSettle(
  db: Prisma.TransactionClient,
  input: {
    txIds: string[];
    cashSourceId: string;
    ownerId: string;
    descriptions?: Record<string, string>;
  },
): Promise<void> {
  const now = new Date();
  for (const id of input.txIds) {
    await db.transaction.update({
      where: { id },
      data: {
        isMandorExpense: false,
        isAdminLpjNota: false,
        isFromGlobalCash: false,
        cashSourceId: input.cashSourceId,
        linkedMandorDisbursementId: null,
        ownerApprovalPending: false,
        ownerApprovedVia: "KAS_BESAR",
        ownerApprovedById: input.ownerId,
        ownerApprovedAt: now,
        ...(input.descriptions?.[id]
          ? { description: input.descriptions[id] }
          : {}),
      },
    });
  }
}
