"use server";

import { revalidatePath } from "next/cache";
import { canBreakDownMandorExpense, requireSession } from "@/lib/auth";
import {
  attendanceAuditNote,
  laborPayrollPeriodKey,
} from "@/lib/labor-period";
import { formatRupiah, parseRupiahInput } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import type { FormState } from "@/lib/actions/projects";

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
      mandorAmount: true,
      breakdownStatus: true,
      breakdownNote: true,
      isMandorExpense: true,
      isSplitParent: true,
      splitParentId: true,
      splitChildren: {
        select: {
          id: true,
          amount: true,
          breakdownStatus: true,
          laborWeekIndex: true,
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
    data: {
      amount: newAmount,
      breakdownNote,
      // Simpan nominal upload Mandor sekali; ringkasan dana pakai mandorAmount ?? amount.
      ...(parent.mandorAmount == null ? { mandorAmount: oldAmount } : {}),
    },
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
