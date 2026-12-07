import type { Prisma } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { fundKindFromCategoryName } from "@/lib/project-funds";
import { excludeLpjOnlySplitWhere } from "@/lib/lpj-only-split";

export const KONSULTAN_SOURCE_NAME = "Kas Konsultan";
export const KONSULTAN_SOURCE_TYPE = "CONSULTANT";

export function isKonsultanChannel(type: string | null | undefined) {
  return type === KONSULTAN_SOURCE_TYPE;
}

export function cashChannelLabel(type: string) {
  if (isKonsultanChannel(type)) return "Kas Konsultan";
  return type === "BANK" || type === "CLIENT_TRANSFER" ? "Bank" : "Tunai";
}

/** Filter daftar sumber kas: Kas Konsultan hanya tampil untuk Owner. */
export function visibleCashSourceWhere(
  role: string | null | undefined,
): Prisma.CashSourceWhereInput {
  return role === "OWNER" ? {} : { type: { not: KONSULTAN_SOURCE_TYPE } };
}

/** Kas Konsultan hanya boleh dipakai Owner. */
export async function assertKonsultanSourceAllowed(
  role: string,
  cashSourceId: string | null | undefined,
): Promise<string | null> {
  if (role === "OWNER" || !cashSourceId) return null;
  const source = await prisma.cashSource.findUnique({
    where: { id: cashSourceId },
    select: { type: true },
  });
  return source && isKonsultanChannel(source.type)
    ? "Kas Konsultan hanya bisa dipakai Owner."
    : null;
}

export async function getKonsultanSourceId(): Promise<string | null> {
  const source = await prisma.cashSource.findFirst({
    where: { type: KONSULTAN_SOURCE_TYPE },
    orderBy: { createdAt: "asc" },
    select: { id: true },
  });
  return source?.id ?? null;
}

/** Kategori pengeluaran jasa perencanaan / pengawasan (termasuk nama lama). */
export async function getKonsultanCategoryIds(): Promise<string[]> {
  const categories = await prisma.category.findMany({
    where: { type: "EXPENSE" },
    select: { id: true, name: true },
  });
  return categories
    .filter((c) => {
      const kind = fundKindFromCategoryName(c.name);
      return kind === "PLANNING" || kind === "SUPERVISION";
    })
    .map((c) => c.id);
}

/**
 * Pembayaran jasa perencanaan/pengawasan dari kas Owner (Tunai/Bank) di proyek
 * non-mandiri — otomatis menjadi pemasukan Kas Konsultan.
 */
export function konsultanAutoIncomeWhere(
  categoryIds: string[],
  options?: { excludeTransactionId?: string },
): Prisma.TransactionWhereInput {
  return {
    type: "EXPENSE",
    categoryId: { in: categoryIds },
    project: { standaloneBookkeeping: false },
    cashSource: { type: { not: KONSULTAN_SOURCE_TYPE } },
    isMandorExpense: false,
    isFromGlobalCash: false,
    AND: [
      excludeLpjOnlySplitWhere,
      ...(options?.excludeTransactionId
        ? [{ NOT: { id: options.excludeTransactionId } }]
        : []),
    ],
  };
}

/** Pembayaran jasa di proyek mandiri — hanya catatan (kas bayangan). */
export function konsultanShadowWhere(
  categoryIds: string[],
): Prisma.TransactionWhereInput {
  return {
    type: "EXPENSE",
    categoryId: { in: categoryIds },
    project: { standaloneBookkeeping: true },
    isMandorExpense: false,
    AND: [excludeLpjOnlySplitWhere],
  };
}
