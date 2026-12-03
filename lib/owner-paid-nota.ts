import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/money";
import { getChannelCashBalance } from "@/lib/balance";
import type { Prisma } from "@/lib/generated/prisma/client";

export const OWNER_PAID_LABEL = "Dibayar Owner";

export type OwnerPayment = {
  mandorId: string;
  mandorName: string;
  cashSourceId: string;
  categoryId: string;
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

/**
 * Nota dibayar Owner: validasi mandor + sumber kas (bukan Kas Konsultan).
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

  const source = input.cashSourceId
    ? await prisma.cashSource.findUnique({
        where: { id: input.cashSourceId },
        select: { id: true, type: true },
      })
    : null;
  if (!source || isKonsultanChannel(source.type)) {
    return { error: "Pilih sumber kas Owner yang membayar." };
  }

  const category = await prisma.category.findFirst({
    where: { name: "Pencairan ke Mandor", type: "EXPENSE" },
    select: { id: true },
  });
  if (!category) return { error: "Kategori 'Pencairan ke Mandor' belum ada." };

  const balance = await getChannelCashBalance(source.id);
  if (input.amount + (input.reserved ?? 0) > balance) {
    return {
      error: `Saldo sumber kas tidak cukup (tersedia ${formatRupiah(balance)}).`,
    };
  }

  return {
    mandorId: mandor.id,
    mandorName: mandor.name,
    cashSourceId: source.id,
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
