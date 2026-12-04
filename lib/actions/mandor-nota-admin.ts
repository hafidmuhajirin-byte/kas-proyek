"use server";

import { revalidatePath } from "next/cache";
import {
  canBreakDownMandorExpense,
  requireOwner,
  requireSession,
} from "@/lib/auth";
import {
  attendanceAuditNote,
  laborPayrollPeriodKey,
} from "@/lib/labor-period";
import { formatRupiah, parseRupiahInput } from "@/lib/money";
import {
  applyOwnerDirectSettle,
  createOwnerPaidDisbursement,
  resolveOwnerCashSource,
  resolveOwnerPayment,
  type OwnerSettleMode,
} from "@/lib/owner-paid-nota";
import { prisma } from "@/lib/prisma";
import type { FormState } from "@/lib/actions/projects";

const ADMIN_LPJ_PREFIX = "[Admin LPJ]";

function revalidateMandorNota(projectId: string | null | undefined, txId: string) {
  revalidatePath("/transactions");
  revalidatePath("/transactions/project");
  revalidatePath("/mandor");
  revalidatePath("/admin/lpj");
  if (projectId) {
    revalidatePath(`/projects/${projectId}`);
    revalidatePath(`/admin/lpj/${projectId}`);
    revalidatePath(`/admin/lpj/${projectId}/nota`);
    revalidatePath(`/admin/lpj/${projectId}/pajak`);
    revalidatePath(`/admin/lpj/${projectId}/absen`);
    revalidatePath(`/admin/lpj/${projectId}/export`);
  }
  revalidatePath(`/transactions/${txId}/edit`);
}

type BkkRow = {
  id: string;
  amount: number;
  breakdownStatus: string;
  laborWeekIndex: number | null;
  lineTotal: number;
};

async function loadNotaGroup(parentId: string) {
  const parent = await prisma.transaction.findUnique({
    where: { id: parentId },
    select: {
      id: true,
      projectId: true,
      amount: true,
      date: true,
      description: true,
      breakdownStatus: true,
      breakdownNote: true,
      isMandorExpense: true,
      isAdminLpjNota: true,
      ownerApprovalPending: true,
      ownerApproval: true,
      linkedMandorDisbursementId: true,
      proofUrl: true,
      isSplitParent: true,
      splitParentId: true,
      splitChildren: {
        select: {
          id: true,
          amount: true,
          breakdownStatus: true,
          laborWeekIndex: true,
          isAdminLpjNota: true,
          description: true,
          expenseLines: { select: { amount: true } },
        },
      },
      laborWeekIndex: true,
      expenseLines: { select: { amount: true } },
    },
  });

  if (!parent || !parent.isMandorExpense || parent.splitParentId) {
    return null;
  }

  const bkks: BkkRow[] =
    parent.isSplitParent && parent.splitChildren.length > 0
      ? parent.splitChildren.map((c) => ({
          id: c.id,
          amount: c.amount,
          breakdownStatus: c.breakdownStatus,
          laborWeekIndex: c.laborWeekIndex,
          lineTotal: c.expenseLines.reduce((s, l) => s + l.amount, 0),
        }))
      : [
          {
            id: parent.id,
            amount: parent.amount,
            breakdownStatus: parent.breakdownStatus,
            laborWeekIndex: parent.laborWeekIndex,
            lineTotal: parent.expenseLines.reduce((s, l) => s + l.amount, 0),
          },
        ];

  return { parent, bkks };
}

function stripAdminLpjPrefix(description: string): string {
  const trimmed = description.trim();
  if (trimmed.startsWith(ADMIN_LPJ_PREFIX)) {
    return trimmed.slice(ADMIN_LPJ_PREFIX.length).trim() || trimmed;
  }
  return trimmed;
}

function hasApprovedStatus(
  parentStatus: string,
  bkks: BkkRow[],
): boolean {
  if (parentStatus === "APPROVED") return true;
  return bkks.some((b) => b.breakdownStatus === "APPROVED");
}

/** Koreksi total upload Mandor yang salah diketik. */
export async function updateMandorNotaAmountAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return { error: "Tidak diizinkan." };
  }

  const parentId = String(formData.get("parentId") ?? "");
  const newAmount = parseRupiahInput(String(formData.get("amount") ?? "0"));
  const adminNote = String(formData.get("note") ?? "").trim();

  if (!parentId) return { error: "Nota tidak valid." };
  if (newAmount <= 0) return { error: "Nominal harus lebih dari 0." };

  const group = await loadNotaGroup(parentId);
  if (!group) return { error: "Upload Mandor tidak ditemukan." };

  const { parent, bkks } = group;
  if (hasApprovedStatus(parent.breakdownStatus, bkks)) {
    return { error: "Nota sudah disetujui. Buka ulang dulu jika perlu ubah nominal." };
  }

  const childrenSum = bkks.reduce((s, b) => s + b.amount, 0);
  if (parent.isSplitParent && newAmount < childrenSum) {
    return {
      error: `Nominal baru (${formatRupiah(newAmount)}) lebih kecil dari total BKK (${formatRupiah(childrenSum)}).`,
    };
  }

  for (const bkk of bkks) {
    if (bkk.lineTotal > bkk.amount) {
      return {
        error: `Pecahan isi melebihi nominal BKK (${formatRupiah(bkk.lineTotal)} > ${formatRupiah(bkk.amount)}). Sesuaikan pecahan dulu.`,
      };
    }
  }

  const oldAmount = parent.amount;
  if (newAmount === oldAmount) {
    return { success: "Nominal tidak berubah." };
  }

  const correction = `Koreksi nominal admin: ${formatRupiah(oldAmount)} → ${formatRupiah(newAmount)}`;
  const breakdownNote = [parent.breakdownNote, adminNote || correction]
    .filter(Boolean)
    .join("\n");

  await prisma.transaction.update({
    where: { id: parent.id },
    data: { amount: newAmount, breakdownNote },
  });

  revalidateMandorNota(parent.projectId, parent.id);
  return {
    success: `Nominal nota diubah menjadi ${formatRupiah(newAmount)}.`,
  };
}

/** Hapus upload Mandor beserta semua BKK anak dan data terkait. */
export async function deleteMandorNotaAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return { error: "Tidak diizinkan." };
  }

  const parentId = String(formData.get("parentId") ?? "");
  const confirmText = String(formData.get("confirmText") ?? "").trim();

  if (!parentId) return { error: "Nota tidak valid." };
  if (confirmText !== "HAPUS") {
    return { error: 'Ketik "HAPUS" untuk mengonfirmasi penghapusan.' };
  }

  const group = await loadNotaGroup(parentId);
  if (!group) return { error: "Upload Mandor tidak ditemukan." };

  const { parent, bkks } = group;
  if (hasApprovedStatus(parent.breakdownStatus, bkks)) {
    return { error: "Nota sudah disetujui. Buka ulang dulu jika perlu hapus." };
  }

  const txIds = [parent.id, ...bkks.map((b) => b.id)];

  const paidTax = await prisma.taxWithholdingLine.findFirst({
    where: { transactionId: { in: txIds }, status: "PAID" },
    select: { id: true },
  });
  if (paidTax) {
    return {
      error: "Nota tidak bisa dihapus — ada kewajiban pajak yang sudah lunas.",
    };
  }

  await prisma.$transaction(async (db) => {
    for (const bkk of bkks) {
      if (bkk.laborWeekIndex && parent.projectId) {
        await db.workerAttendance.deleteMany({
          where: { auditNote: attendanceAuditNote(bkk.id) },
        });
        await db.payrollHokLine.deleteMany({
          where: {
            projectId: parent.projectId,
            periodMonth: laborPayrollPeriodKey(bkk.laborWeekIndex),
          },
        });
      }
    }

    await db.taxWithholdingLine.deleteMany({
      where: { transactionId: { in: txIds }, status: "UNPAID" },
    });

    for (const child of bkks) {
      if (child.id !== parent.id) {
        await db.transaction.delete({ where: { id: child.id } });
      }
    }

    await db.transaction.delete({ where: { id: parent.id } });
  });

  revalidateMandorNota(parent.projectId, parent.id);
  return { success: "Nota Mandor dihapus." };
}

/**
 * Owner bayar nota Admin LPJ / menunggu NOTA_OWNER dari kas sendiri.
 * - MANDOR: pencairan N + bukti Mandor N (sisa Mandor net-zero)
 * - OWNER_DIRECT: jadikan pengeluaran proyek (potong kas, Mandor tidak berubah)
 */
export async function ownerPayAdminLpjAsMandorAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOwner();

  const parentId = String(formData.get("parentId") ?? "");
  const mandorId = String(formData.get("mandorId") ?? "");
  const cashSourceId = String(formData.get("cashSourceId") ?? "");
  const settleModeRaw = String(formData.get("settleMode") ?? "MANDOR");
  const settleMode: OwnerSettleMode =
    settleModeRaw === "OWNER_DIRECT" ? "OWNER_DIRECT" : "MANDOR";

  if (!parentId || !cashSourceId) {
    return { error: "Nota dan sumber kas wajib." };
  }
  if (settleMode === "MANDOR" && !mandorId) {
    return { error: "Pilih Mandor untuk mode Lewat Mandor." };
  }

  const group = await loadNotaGroup(parentId);
  if (!group) return { error: "Nota tidak ditemukan." };

  const { parent, bkks } = group;
  const pendingNotaOwner =
    parent.ownerApprovalPending && parent.ownerApproval === "NOTA_OWNER";
  if (!parent.isAdminLpjNota && !pendingNotaOwner) {
    return {
      error:
        "Hanya nota Admin LPJ atau yang menunggu persetujuan Owner yang bisa dibayar lewat aksi ini.",
    };
  }
  if (parent.linkedMandorDisbursementId) {
    return { error: "Nota sudah tertaut pencairan Mandor." };
  }
  if (!parent.projectId) {
    return { error: "Nota tidak terhubung ke proyek." };
  }

  const projectId = parent.projectId;
  const amount = parent.amount;
  if (amount <= 0) return { error: "Nominal nota tidak valid." };

  const idsToConvert = [
    parent.id,
    ...bkks.map((b) => b.id).filter((id) => id !== parent.id),
  ];
  const cleanDesc = stripAdminLpjPrefix(parent.description);
  const descriptions: Record<string, string> = {};
  for (const id of idsToConvert) {
    const row =
      id === parent.id
        ? parent
        : parent.splitChildren.find((c) => c.id === id);
    descriptions[id] = row
      ? stripAdminLpjPrefix(row.description)
      : cleanDesc;
  }

  try {
    if (settleMode === "OWNER_DIRECT") {
      const cash = await resolveOwnerCashSource({ cashSourceId, amount });
      if ("error" in cash) return cash;

      await prisma.$transaction(async (db) => {
        await applyOwnerDirectSettle(db, {
          txIds: idsToConvert,
          cashSourceId: cash.cashSourceId,
          ownerId: user.id,
          descriptions,
        });
      });

      revalidateMandorNota(projectId, parent.id);
      revalidatePath("/dashboard");
      revalidatePath("/admin-proyek");
      revalidatePath("/transactions");
      return {
        success: `Kas Owner dipotong ${formatRupiah(amount)} sebagai belanja material Owner (pengeluaran Mandor tidak berubah).`,
      };
    }

    const resolved = await resolveOwnerPayment({
      projectId,
      mandorId,
      cashSourceId,
      amount,
    });
    if ("error" in resolved) return resolved;

    const date = parent.date;

    await prisma.$transaction(async (db) => {
      const disbursementId = await createOwnerPaidDisbursement(db, {
        date,
        amount,
        description: cleanDesc,
        proofUrl: parent.proofUrl,
        projectId,
        createdById: user.id,
        pay: resolved,
      });

      for (const id of idsToConvert) {
        await db.transaction.update({
          where: { id },
          data: {
            isAdminLpjNota: false,
            linkedMandorDisbursementId: disbursementId,
            description: descriptions[id] ?? cleanDesc,
            ownerApprovalPending: false,
            ownerApprovedVia: "KAS_BESAR",
            ownerApprovedById: user.id,
            ownerApprovedAt: new Date(),
          },
        });
      }
    });
  } catch (e) {
    return {
      error:
        e instanceof Error
          ? `Gagal koreksi Owner bayar: ${e.message}`
          : "Gagal koreksi Owner bayar.",
    };
  }

  revalidateMandorNota(projectId, parent.id);
  revalidatePath("/dashboard");
  revalidatePath("/admin-proyek");
  revalidatePath("/transactions");
  return {
    success: `Kas Owner dipotong ${formatRupiah(amount)}; pengeluaran Mandor bertambah (sisa dana Mandor tidak berubah).`,
  };
}
