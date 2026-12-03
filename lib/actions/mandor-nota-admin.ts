"use server";

import { revalidatePath } from "next/cache";
import {
  canBreakDownMandorExpense,
  requireOwner,
  requireSession,
} from "@/lib/auth";
import {
  getChannelCashBalance,
  getGlobalCashBalance,
  getProjectCashBalance,
} from "@/lib/balance";
import {
  attendanceAuditNote,
  laborPayrollPeriodKey,
} from "@/lib/labor-period";
import { formatRupiah, parseRupiahInput } from "@/lib/money";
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
      linkedMandorDisbursementId: true,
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
 * Owner bayar nota Admin LPJ dari kas sendiri:
 * buat pencairan N + jadikan bukti Mandor N → kas Owner −N, pengeluaran Mandor +N,
 * sisa dana Mandor tidak berubah. Tanpa approval / buka ulang.
 */
export async function ownerPayAdminLpjAsMandorAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireOwner();

  const parentId = String(formData.get("parentId") ?? "");
  const mandorId = String(formData.get("mandorId") ?? "");
  const cashSourceId = String(formData.get("cashSourceId") ?? "");
  let fromGlobal = formData.get("isFromGlobalCash") === "on";

  if (!parentId || !mandorId || !cashSourceId) {
    return { error: "Nota, mandor, dan sumber kas wajib." };
  }

  const group = await loadNotaGroup(parentId);
  if (!group) return { error: "Nota tidak ditemukan." };

  const { parent, bkks } = group;
  if (!parent.isAdminLpjNota) {
    return { error: "Hanya nota Admin LPJ yang bisa dikoreksi lewat aksi ini." };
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

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { standaloneBookkeeping: true, name: true },
  });
  if (!project) return { error: "Proyek tidak ditemukan." };
  if (project.standaloneBookkeeping) {
    fromGlobal = false;
  }

  const assignment = await prisma.projectAssignment.findUnique({
    where: { userId_projectId: { userId: mandorId, projectId } },
  });
  if (!assignment) {
    return { error: "Mandor belum ditugaskan ke proyek ini." };
  }

  const mandor = await prisma.user.findFirst({
    where: { id: mandorId, role: { in: ["MANDOR", "PELAKSANA"] } },
  });
  if (!mandor) return { error: "User bukan Mandor / Pelaksana." };

  const source = await prisma.cashSource.findUnique({
    where: { id: cashSourceId },
  });
  if (!source) return { error: "Sumber kas tidak ditemukan." };

  const category = await prisma.category.findFirst({
    where: { name: "Pencairan ke Mandor", type: "EXPENSE" },
  });
  if (!category) {
    return { error: "Kategori 'Pencairan ke Mandor' belum ada. Jalankan seed." };
  }

  if (project.standaloneBookkeeping) {
    const projectCash = await getProjectCashBalance(projectId);
    if (amount > Math.max(0, projectCash)) {
      return {
        error: `Kas proyek mandiri tidak cukup (tersedia ${formatRupiah(Math.max(0, projectCash))}).`,
      };
    }
  } else if (fromGlobal) {
    const global = await getGlobalCashBalance();
    if (amount > global) {
      return {
        error: `Kas besar tidak cukup (tersedia ${formatRupiah(global)}).`,
      };
    }
  } else {
    const channel = await getChannelCashBalance(cashSourceId);
    if (amount > channel) {
      return {
        error: `Saldo sumber tidak cukup (tersedia ${formatRupiah(channel)}).`,
      };
    }
  }

  const last = await prisma.mandorDisbursement.findFirst({
    where: { projectId, mandorId },
    orderBy: { sequence: "desc" },
  });
  const sequence = (last?.sequence ?? 0) + 1;
  const cleanDesc = stripAdminLpjPrefix(parent.description);
  const label = `Koreksi Owner bayar — ${cleanDesc}`.slice(0, 120);
  const date = parent.date;

  try {
    await prisma.$transaction(async (db) => {
      const cairTx = await db.transaction.create({
        data: {
          date,
          type: "EXPENSE",
          amount,
          description: `Pencairan ${label} ke ${mandor.name}`,
          projectId,
          cashSourceId,
          categoryId: category.id,
          createdById: user.id,
          isFromGlobalCash: fromGlobal,
          isMandorDisbursement: true,
        },
      });

      const disbursement = await db.mandorDisbursement.create({
        data: {
          date,
          label,
          sequence,
          amount,
          description: `Owner bayar nota Admin LPJ: ${cleanDesc}`,
          projectId,
          mandorId,
          cashSourceId,
          transactionId: cairTx.id,
        },
      });

      const idsToConvert = [
        parent.id,
        ...bkks.map((b) => b.id).filter((id) => id !== parent.id),
      ];

      for (const id of idsToConvert) {
        const row =
          id === parent.id
            ? parent
            : parent.splitChildren.find((c) => c.id === id);
        const nextDesc = row
          ? stripAdminLpjPrefix(row.description)
          : cleanDesc;
        await db.transaction.update({
          where: { id },
          data: {
            isAdminLpjNota: false,
            linkedMandorDisbursementId: disbursement.id,
            description: nextDesc,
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
  return {
    success: `Kas Owner dipotong ${formatRupiah(amount)}; pengeluaran Mandor bertambah (sisa dana Mandor tidak berubah).`,
  };
}
