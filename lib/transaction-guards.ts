import {
  assertStandaloneManager,
  canManageStandalone,
  type SessionUser,
} from "@/lib/auth";
import { fundKindFromCategoryName } from "@/lib/project-funds";
import type { OwnerApprovalKind } from "@/lib/generated/prisma/enums";

/** Kategori bayar jasa: perencanaan, pengawasan, atau dana pengelolaan. */
export function isJasaCategoryName(name: string): boolean {
  const kind = fundKindFromCategoryName(name);
  return kind === "PLANNING" || kind === "SUPERVISION" || kind === "MANAGEMENT";
}

type ApprovalGuarded = {
  ownerApproval: OwnerApprovalKind | null;
  ownerApprovalPending: boolean;
  createdById: string;
};

/**
 * Pengeluaran AdminOK yang butuh persetujuan Owner: AdminOK hanya boleh mengubah
 * catatannya sendiri selama masih menunggu.
 */
export function ownerApprovalLockReason(
  user: SessionUser,
  tx: ApprovalGuarded,
): string | null {
  if (user.role === "OWNER" || !tx.ownerApproval) return null;
  if (!tx.ownerApprovalPending) {
    return "Sudah diputuskan Owner — hanya Owner yang bisa mengubah.";
  }
  if (tx.createdById !== user.id) {
    return "Hanya pencatat yang bisa mengubah catatan yang menunggu Owner.";
  }
  return null;
}

type GuardedTransaction = {
  projectId: string | null;
  isOwnerPersonal: boolean;
  isFeeTransfer: boolean;
  isMandorDisbursement: boolean;
  isMandorExpense: boolean;
  isTaxPayment: boolean;
  isAdminLpjNota: boolean;
  isSplitParent: boolean;
  splitParentId: string | null;
};

/** Transaksi yang punya alur sendiri — tidak diedit lewat form kas oleh non-Owner. */
export function isSpecialTransaction(tx: GuardedTransaction): boolean {
  return (
    tx.isOwnerPersonal ||
    tx.isFeeTransfer ||
    tx.isMandorDisbursement ||
    tx.isMandorExpense ||
    tx.isTaxPayment ||
    tx.isAdminLpjNota ||
    tx.isSplitParent ||
    Boolean(tx.splitParentId)
  );
}

/** Owner bebas; Admin Proyek / AdminOK hanya transaksi biasa di proyek mandiri kelolaannya. */
export async function assertCanMutateTransaction(
  user: SessionUser,
  tx: GuardedTransaction,
): Promise<string | null> {
  if (user.role === "OWNER") return null;
  if (!canManageStandalone(user)) return "Tidak berwenang.";
  if (isSpecialTransaction(tx)) {
    return "Transaksi ini dikelola lewat alurnya sendiri (nota / pencairan / pajak).";
  }
  return assertStandaloneManager(user, tx.projectId);
}
