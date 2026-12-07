"use server";

import { revalidatePath } from "next/cache";
import {
  canBreakDownMandorExpense,
  requireSession,
} from "@/lib/auth";
import { parseRupiahInput } from "@/lib/money";
import { isLaborRole, normalizeWorkerName } from "@/lib/labor-roles";
import {
  attendanceAuditNote,
  laborPayrollPeriodKey,
  laborWeekLabel,
  parseDateInput,
  pickAttendanceDays,
} from "@/lib/labor-period";
import { prisma } from "@/lib/prisma";
import { renumberLaborWeeksByDate } from "@/lib/lpj/compact-labor-weeks";
import type { FormState } from "@/lib/actions/projects";
import { syncTaxObligationsForExpense } from "@/lib/tax-obligations";

type ExpenseLineDto = {
  id: string;
  kind: "MATERIAL" | "LABOR";
  description: string;
  laborRole?: string | null;
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  workDays: number | null;
  dailyRate: number | null;
  amount: number;
  isMaterialAlam?: boolean;
};

function mapExpenseLineRow(l: {
  id: string;
  kind: string;
  description: string;
  laborRole: string | null;
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  workDays: number | null;
  dailyRate: number | null;
  amount: number;
  isMaterialAlam: boolean | null;
}): ExpenseLineDto {
  return {
    id: l.id,
    kind: l.kind as "MATERIAL" | "LABOR",
    description: l.description,
    laborRole: l.laborRole,
    quantity: l.quantity,
    unit: l.unit,
    unitPrice: l.unitPrice,
    workDays: l.workDays,
    dailyRate: l.dailyRate,
    amount: l.amount,
    isMaterialAlam: Boolean(l.isMaterialAlam),
  };
}

/** Muat baris pecahan satu BKK saat form dibuka (lazy — halaman nota lebih ringan). */
export async function getMandorExpenseLinesAction(
  transactionId: string,
): Promise<{ lines: ExpenseLineDto[] } | { error: string }> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return { error: "Tidak diizinkan." };
  }
  if (!transactionId) return { error: "Nota tidak valid." };

  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: {
      id: true,
      isMandorExpense: true,
      isSplitParent: true,
      projectId: true,
      expenseLines: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          kind: true,
          description: true,
          laborRole: true,
          quantity: true,
          unit: true,
          unitPrice: true,
          workDays: true,
          dailyRate: true,
          amount: true,
          isMaterialAlam: true,
        },
      },
    },
  });
  if (!tx || !tx.isMandorExpense || tx.isSplitParent) {
    return { error: "Bukti tidak ditemukan." };
  }
  if (tx.projectId) {
    const { requireLpjAccess } = await import("@/lib/auth");
    await requireLpjAccess(tx.projectId);
  }

  return { lines: tx.expenseLines.map(mapExpenseLineRow) };
}

function revalidateExpense(projectId: string | null | undefined, txId: string) {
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

type LinePayload = {
  description: string;
  laborRole: string | null;
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  amount: number;
  isMaterialAlam?: boolean | null;
};

function parseLinesJson(raw: string): LinePayload[] | null {
  try {
    const data = JSON.parse(raw) as unknown;
    if (!Array.isArray(data)) return null;
    const lines: LinePayload[] = [];
    for (const row of data) {
      if (!row || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      const description = String(r.description ?? "").trim();
      const amount = Number(r.amount ?? 0);
      if (!description || !(amount > 0)) continue;
      const quantity =
        r.quantity == null || r.quantity === ""
          ? null
          : Number(r.quantity);
      const unit = String(r.unit ?? "").trim() || null;
      const unitPrice =
        r.unitPrice == null || r.unitPrice === ""
          ? null
          : Number(r.unitPrice);
      const laborRoleRaw = String(r.laborRole ?? "").trim() || null;
      const isMaterialAlamRaw = r.isMaterialAlam;
      const isMaterialAlam =
        typeof isMaterialAlamRaw === "boolean" ? isMaterialAlamRaw : null;
      if (quantity != null && Number.isNaN(quantity)) return null;
      if (unitPrice != null && (Number.isNaN(unitPrice) || unitPrice < 0))
        return null;
      lines.push({
        description,
        laborRole: laborRoleRaw,
        quantity,
        unit,
        unitPrice:
          unitPrice != null && !Number.isNaN(unitPrice)
            ? Math.round(unitPrice)
            : null,
        amount: Math.round(amount),
        isMaterialAlam,
      });
    }
    return lines;
  } catch {
    return null;
  }
}

async function nextLaborWeekIndex(
  projectId: string,
  excludeTxId: string,
): Promise<number> {
  const prior = await prisma.transaction.findMany({
    where: {
      projectId,
      isMandorExpense: true,
      id: { not: excludeTxId },
      laborWeekIndex: { not: null },
    },
    select: { laborWeekIndex: true },
    orderBy: { laborWeekIndex: "desc" },
    take: 1,
  });
  const max = prior[0]?.laborWeekIndex ?? 0;
  return max + 1;
}

/** Simpan ulang seluruh pecahan (tabel) untuk satu bukti. */
export async function saveMandorExpenseBreakdownAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return { error: "Hanya Admin atau Owner yang dapat memecah nota." };
  }

  const transactionId = String(formData.get("transactionId") ?? "");
  const kindRaw = String(formData.get("kind") ?? "").toUpperCase();
  const isMaterialAlamRaw = String(formData.get("isMaterialAlam") ?? "false").toLowerCase();
  const formMatAlam = isMaterialAlamRaw === "true" || isMaterialAlamRaw === "1" || isMaterialAlamRaw === "on";
  const vendor = String(formData.get("vendor") ?? "").trim() || null;
  const notaDateRaw = String(formData.get("notaDate") ?? "").trim();
  const periodStartRaw = String(formData.get("laborPeriodStart") ?? "");
  const periodEndRaw = String(formData.get("laborPeriodEnd") ?? "");
  const priceIncludesPpnRaw = String(
    formData.get("priceIncludesPpn") ?? "false",
  ).toLowerCase();
  const priceIncludesPpn =
    priceIncludesPpnRaw === "true" ||
    priceIncludesPpnRaw === "1" ||
    priceIncludesPpnRaw === "on";
  const taxBaseRaw = String(formData.get("taxBaseAmount") ?? "").trim();
  const taxBaseAmount = taxBaseRaw
    ? Math.round(parseRupiahInput(taxBaseRaw) || Number(taxBaseRaw) || 0)
    : null;
  const fakturPpnCodeRaw = String(formData.get("fakturPpnCode") ?? "").trim();
  const fakturPpnCode =
    fakturPpnCodeRaw === "010" || fakturPpnCodeRaw === "020"
      ? fakturPpnCodeRaw
      : null;
  const isSiplahRaw = String(formData.get("isSiplah") ?? "false").toLowerCase();
  const isSiplah =
    priceIncludesPpn &&
    (isSiplahRaw === "true" || isSiplahRaw === "1" || isSiplahRaw === "on");
  const inclusivePpnRateRaw = String(
    formData.get("inclusivePpnRatePct") ?? "",
  ).trim();
  const inclusivePphRateRaw = String(
    formData.get("inclusivePphRatePct") ?? "",
  ).trim();
  const inclusivePphIncludedRaw = String(
    formData.get("inclusivePphIncluded") ?? "",
  ).toLowerCase();
  const lines = parseLinesJson(String(formData.get("linesJson") ?? "[]"));

  if (!transactionId) return { error: "Nota tidak valid." };
  if (kindRaw !== "MATERIAL" && kindRaw !== "LABOR") {
    return { error: "Pilih jenis: bahan atau pekerja." };
  }
  if (!lines || lines.length === 0) {
    return { error: "Minimal satu baris pecahan." };
  }

  let notaDate: Date | null = null;
  if (notaDateRaw) {
    notaDate = parseDateInput(notaDateRaw);
    if (!notaDate) {
      return { error: "Format tanggal nota tidak valid." };
    }
  }

  let laborStart: Date | null = null;
  let laborEnd: Date | null = null;
  if (kindRaw === "LABOR") {
    for (const l of lines) {
      if (!l.laborRole || !isLaborRole(l.laborRole)) {
        return {
          error: `Pilih peran untuk "${l.description}": Tukang atau Pembantu tukang.`,
        };
      }
      if (l.quantity == null || !(l.quantity > 0)) {
        return {
          error: `Isi jumlah hari kerja untuk "${l.description}".`,
        };
      }
    }
    laborStart = parseDateInput(periodStartRaw);
    laborEnd = parseDateInput(periodEndRaw);
    if (!laborStart || !laborEnd) {
      return {
        error: "Isi tanggal awal dan tanggal akhir periode gaji.",
      };
    }
    if (laborEnd.getTime() < laborStart.getTime()) {
      return { error: "Tanggal akhir harus sama atau setelah tanggal awal." };
    }
  }

  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: {
      id: true,
      amount: true,
      projectId: true,
      isMandorExpense: true,
      isSplitParent: true,
      breakdownStatus: true,
      laborWeekIndex: true,
      description: true,
      splitParentId: true,
    },
  });
  if (!tx || !tx.isMandorExpense) {
    return { error: "Bukti Mandor tidak ditemukan." };
  }
  if (tx.isSplitParent) {
    return {
      error: "Upload sudah di-split — pecah isi di masing-masing BKK.",
    };
  }
  if (tx.breakdownStatus === "APPROVED") {
    return { error: "Nota sudah disetujui. Buka ulang dulu jika perlu ubah." };
  }

  const total = lines.reduce((s, l) => s + l.amount, 0);
  if (total > tx.amount) {
    return {
      error: `Total pecahan ${total.toLocaleString("id-ID")} melebihi nota ${tx.amount.toLocaleString("id-ID")}.`,
    };
  }

  // Nomor minggu dihitung di luar transaksi interaktif agar sederhana
  let weekIndex: number | null = null;
  if (kindRaw === "LABOR" && tx.projectId) {
    weekIndex =
      tx.laborWeekIndex && tx.laborWeekIndex > 0
        ? tx.laborWeekIndex
        : await nextLaborWeekIndex(tx.projectId, transactionId);
  }

  try {
  await prisma.$transaction(async (db) => {
    await db.mandorExpenseLine.deleteMany({ where: { transactionId } });
    const effectiveMatAlam = kindRaw === "MATERIAL" && formMatAlam;
    await db.mandorExpenseLine.createMany({
      data: lines.map((l) => ({
        kind: kindRaw as "MATERIAL" | "LABOR",
        description: l.description,
        laborRole: kindRaw === "LABOR" ? l.laborRole : null,
        quantity: l.quantity,
        unit: l.unit,
        unitPrice: l.unitPrice,
        workDays: kindRaw === "LABOR" ? l.quantity : null,
        dailyRate: kindRaw === "LABOR" ? l.unitPrice : null,
        amount: l.amount,
        isMaterialAlam:
          kindRaw === "MATERIAL"
            ? typeof l.isMaterialAlam === "boolean"
              ? l.isMaterialAlam
              : effectiveMatAlam
            : false,
        transactionId,
        createdById: user.id,
      })),
    });

    const weekDesc =
      kindRaw === "LABOR" && weekIndex ? laborWeekLabel(weekIndex) : null;

    const inclusiveActive =
      kindRaw === "MATERIAL" && !effectiveMatAlam && priceIncludesPpn;
    const inclusivePpnRatePct =
      inclusiveActive && inclusivePpnRateRaw
        ? Number(inclusivePpnRateRaw.replace(",", "."))
        : null;
    const inclusivePphRatePct = inclusiveActive
      ? isSiplah
        ? 0.5
        : inclusivePphRateRaw
          ? Number(inclusivePphRateRaw.replace(",", "."))
          : null
      : null;
    const inclusivePphIncluded = inclusiveActive
      ? isSiplah
        ? true
        : inclusivePphIncludedRaw === "true" ||
          inclusivePphIncludedRaw === "1"
      : null;

    await db.transaction.update({
      where: { id: transactionId },
      data: {
        breakdownVendor: kindRaw === "MATERIAL" ? vendor : null,
        breakdownStatus: "PENDING",
        breakdownNote: null,
        isMaterialAlam: kindRaw === "MATERIAL" ? effectiveMatAlam : false,
        priceIncludesPpn: inclusiveActive,
        taxBaseAmount:
          inclusiveActive && taxBaseAmount != null && taxBaseAmount > 0
            ? taxBaseAmount
            : null,
        fakturPpnCode: inclusiveActive ? fakturPpnCode : null,
        inclusivePpnRatePct:
          inclusiveActive &&
          inclusivePpnRatePct != null &&
          Number.isFinite(inclusivePpnRatePct)
            ? inclusivePpnRatePct
            : null,
        inclusivePphRatePct:
          inclusiveActive &&
          inclusivePphRatePct != null &&
          Number.isFinite(inclusivePphRatePct)
            ? inclusivePphRatePct
            : null,
        inclusivePphIncluded:
          inclusiveActive && inclusivePphIncluded != null
            ? inclusivePphIncluded
            : null,
        isSiplah: inclusiveActive && isSiplah,
        ...(notaDate ? { date: notaDate } : {}),
        laborPeriodStart: kindRaw === "LABOR" ? laborStart : null,
        laborPeriodEnd: kindRaw === "LABOR" ? laborEnd : null,
        laborWeekIndex: kindRaw === "LABOR" ? weekIndex : null,
        ...(weekDesc ? { description: weekDesc } : {}),
      },
    });

    if (notaDate && tx.splitParentId) {
      await db.transaction.update({
        where: { id: tx.splitParentId },
        data: { date: notaDate },
      });
    }

    const audit = attendanceAuditNote(transactionId);
    const oldLaborWorkerIds =
      kindRaw === "LABOR"
        ? (
            await db.workerAttendance.findMany({
              where: { auditNote: audit },
              select: { workerId: true },
              distinct: ["workerId"],
            })
          ).map((a) => a.workerId)
        : [];

    await db.workerAttendance.deleteMany({
      where: { auditNote: audit },
    });

    if (kindRaw === "MATERIAL" && tx.laborWeekIndex && tx.projectId) {
      await db.payrollHokLine.deleteMany({
        where: {
          projectId: tx.projectId,
          periodMonth: laborPayrollPeriodKey(tx.laborWeekIndex),
        },
      });
    }

    if (
      kindRaw === "LABOR" &&
      tx.projectId &&
      laborStart &&
      laborEnd &&
      weekIndex
    ) {
      const periodKey = laborPayrollPeriodKey(weekIndex);

      if (oldLaborWorkerIds.length > 0) {
        await db.payrollHokLine.deleteMany({
          where: {
            projectId: tx.projectId,
            workerId: { in: oldLaborWorkerIds },
            periodMonth: periodKey,
          },
        });
      }

      for (const l of lines) {
        const name = l.description.trim();
        const role = l.laborRole ?? "Pekerja";
        const days = l.quantity ?? 0;
        const wage = l.unitPrice ?? 0;

        const created = await db.worker.create({
          data: {
            projectId: tx.projectId,
            name,
            role,
            dailyWage: wage,
            active: true,
          },
          select: { id: true },
        });
        const workerId = created.id;

        const attendDates = pickAttendanceDays(laborStart, laborEnd, days);
        for (const d of attendDates) {
          await db.workerAttendance.upsert({
            where: {
              workerId_date: { workerId, date: d },
            },
            create: {
              workerId,
              date: d,
              present: true,
              source: "ADMIN",
              auditNote: audit,
            },
            update: {
              present: true,
              source: "ADMIN",
              auditNote: audit,
            },
          });
        }

        await db.payrollHokLine.upsert({
          where: {
            projectId_workerId_periodMonth: {
              projectId: tx.projectId,
              workerId,
              periodMonth: periodKey,
            },
          },
          create: {
            projectId: tx.projectId,
            workerId,
            periodMonth: periodKey,
            days,
            dailyWage: wage,
            amount: l.amount,
          },
          update: {
            days,
            dailyWage: wage,
            amount: l.amount,
          },
        });
      }
    }
  });
  } catch (err) {
    console.error("[saveMandorExpenseBreakdown]", err);
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes("45028") || msg.includes("pool timeout") || msg.includes("P2039")) {
      return {
        error:
          "Koneksi database sibuk. Tunggu beberapa detik lalu coba simpan lagi.",
      };
    }
    return {
      error: `Gagal menyimpan pecahan: ${msg.split("\n")[0]?.slice(0, 200) ?? "error tidak diketahui"}`,
    };
  }

  if (kindRaw === "LABOR" && tx.projectId) {
    await renumberLaborWeeksByDate(tx.projectId);
  }

  revalidateExpense(tx.projectId, transactionId);
  const match = total === tx.amount;
  return {
    success: match
      ? kindRaw === "LABOR"
        ? "Pecahan gaji tersimpan — absensi & rekap gaji dicatat. Anda bisa setujui."
        : "Pecahan tersimpan — total sesuai nota. Anda bisa setujui."
      : `Pecahan tersimpan. Total ${total.toLocaleString("id-ID")} belum sama dengan nota ${tx.amount.toLocaleString("id-ID")}.`,
  };
}

/** Simpan pecahan lalu setujui jika total = nominal nota. */
export async function saveAndApproveMandorExpenseBreakdownAction(
  prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const saved = await saveMandorExpenseBreakdownAction(prev, formData);
  if (saved.error) return saved;
  if (saved.success?.includes("belum sama")) {
    return { error: saved.success };
  }
  await approveMandorExpenseBreakdownAction(formData);
  return { success: "Pecahan tersimpan dan disetujui." };
}

export async function approveMandorExpenseBreakdownAction(
  formData: FormData,
): Promise<void> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) return;

  const transactionId = String(formData.get("transactionId") ?? "");
  if (!transactionId) return;

  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: {
      id: true,
      amount: true,
      projectId: true,
      isMandorExpense: true,
      isSplitParent: true,
      splitParentId: true,
      expenseLines: { select: { amount: true } },
    },
  });
  if (!tx || !tx.isMandorExpense || tx.isSplitParent) return;

  const total = tx.expenseLines.reduce((s, l) => s + l.amount, 0);
  if (tx.expenseLines.length === 0 || total !== tx.amount) return;

  // Jika bagian split: jumlah semua BKK harus = total upload Mandor
  if (tx.splitParentId) {
    const parent = await prisma.transaction.findUnique({
      where: { id: tx.splitParentId },
      select: { amount: true },
    });
    const siblings = await prisma.transaction.findMany({
      where: { splitParentId: tx.splitParentId },
      select: { amount: true },
    });
    const sumParts = siblings.reduce((s, c) => s + c.amount, 0);
    if (!parent || sumParts !== parent.amount) return;
  }

  await prisma.transaction.update({
    where: { id: transactionId },
    data: {
      breakdownStatus: "APPROVED",
      breakdownNote: null,
      breakdownNotifyMutedAt: null,
    },
  });

  // Jika semua BKK anak sudah approved, tandai parent shell juga
  if (tx.splitParentId) {
    const siblings = await prisma.transaction.findMany({
      where: { splitParentId: tx.splitParentId },
      select: { breakdownStatus: true },
    });
    if (siblings.every((s) => s.breakdownStatus === "APPROVED")) {
      await prisma.transaction.update({
        where: { id: tx.splitParentId },
        data: {
          breakdownStatus: "APPROVED",
          breakdownNote: null,
          breakdownNotifyMutedAt: null,
        },
      });
    }
  }

  // Pajak jadi terhutang setelah APPROVED
  if (tx.projectId) {
    const full = await prisma.transaction.findUnique({
      where: { id: transactionId },
      select: {
        id: true,
        projectId: true,
        date: true,
        amount: true,
        description: true,
        isMaterialAlam: true,
        isMandorExpense: true,
        breakdownStatus: true,
        priceIncludesPpn: true,
        taxBaseAmount: true,
        fakturPpnCode: true,
        inclusivePpnRatePct: true,
        inclusivePphRatePct: true,
        inclusivePphIncluded: true,
        isSiplah: true,
        isSplitParent: true,
        isTaxPayment: true,
        isMandorDisbursement: true,
        isFeeTransfer: true,
        isOwnerPersonal: true,
        category: { select: { name: true } },
        project: { select: { schoolOwnership: true } },
        expenseLines: {
          select: {
            amount: true,
            description: true,
            kind: true,
            isMaterialAlam: true,
          },
        },
      },
    });
    if (full?.projectId) {
      await syncTaxObligationsForExpense({
        id: full.id,
        projectId: full.projectId,
        date: full.date,
        amount: full.amount,
        description: full.description,
        categoryName: full.category.name,
        isMaterialAlam: full.isMaterialAlam,
        isMandorExpense: full.isMandorExpense,
        breakdownStatus: full.breakdownStatus,
        priceIncludesPpn: full.priceIncludesPpn,
        taxBaseAmount: full.taxBaseAmount,
        fakturPpnCode: full.fakturPpnCode,
        inclusivePpnRatePct: full.inclusivePpnRatePct,
        inclusivePphRatePct: full.inclusivePphRatePct,
        inclusivePphIncluded: full.inclusivePphIncluded,
        isSiplah: full.isSiplah,
        schoolOwnership: full.project?.schoolOwnership,
        isSplitParent: full.isSplitParent,
        isTaxPayment: full.isTaxPayment,
        isMandorDisbursement: full.isMandorDisbursement,
        isFeeTransfer: full.isFeeTransfer,
        isOwnerPersonal: full.isOwnerPersonal,
        lines: full.expenseLines,
      });
    }
  }

  revalidateExpense(tx.projectId, transactionId);
}

export async function rejectMandorExpenseBreakdownAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return { error: "Tidak diizinkan." };
  }

  const transactionId = String(formData.get("transactionId") ?? "");
  const note = String(formData.get("note") ?? "").trim();
  if (!transactionId) return { error: "Nota tidak valid." };
  if (!note) {
    return {
      error: "Tulis alasan tolak agar Mandor tahu foto/nota yang perlu diganti.",
    };
  }

  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: {
      id: true,
      projectId: true,
      isMandorExpense: true,
      isSplitParent: true,
      splitParentId: true,
    },
  });
  if (!tx || !tx.isMandorExpense) return { error: "Bukti tidak ditemukan." };

  // Tolak upload Mandor (parent) + semua BKK agar notifikasi sampai ke Mandor
  const rootId = tx.isSplitParent
    ? tx.id
    : (tx.splitParentId ?? tx.id);

  await prisma.$transaction([
    prisma.transaction.update({
      where: { id: rootId },
      data: {
        breakdownStatus: "REJECTED",
        breakdownNote: note,
        breakdownNotifyMutedAt: null,
      },
    }),
    prisma.transaction.updateMany({
      where: { splitParentId: rootId },
      data: {
        breakdownStatus: "REJECTED",
        breakdownNote: note,
        breakdownNotifyMutedAt: null,
      },
    }),
  ]);

  revalidateExpense(tx.projectId, transactionId);
  return {
    success:
      "Nota ditolak. Mandor akan melihat permintaan ganti bukti nota agar sesuai.",
  };
}

/**
 * Centang / batal: sengaja tidak approve — hilangkan dari badge & pemberitahuan
 * "perlu ditinjau". Status tetap PENDING (tidak masuk LPJ).
 */
export async function setMandorNotaNotifyMutedAction(
  parentId: string,
  muted: boolean,
): Promise<FormState> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return { error: "Tidak diizinkan." };
  }
  if (!parentId) return { error: "Nota tidak valid." };

  const tx = await prisma.transaction.findUnique({
    where: { id: parentId },
    select: {
      id: true,
      projectId: true,
      isMandorExpense: true,
      splitParentId: true,
      breakdownStatus: true,
    },
  });
  if (!tx || !tx.isMandorExpense || tx.splitParentId) {
    return { error: "Nota tidak ditemukan." };
  }
  if (tx.breakdownStatus === "APPROVED") {
    return { error: "Nota sudah disetujui." };
  }
  // Hanya PENDING (sengaja tidak approve). REJECTED tetap pemberitahuan Mandor.
  if (muted && tx.breakdownStatus !== "PENDING") {
    return { error: "Hanya nota PENDING yang bisa diabaikan dari pemberitahuan." };
  }

  const at = muted ? new Date() : null;
  await prisma.$transaction([
    prisma.transaction.update({
      where: { id: parentId },
      data: { breakdownNotifyMutedAt: at },
    }),
    prisma.transaction.updateMany({
      where: { splitParentId: parentId },
      data: { breakdownNotifyMutedAt: at },
    }),
  ]);

  revalidateExpense(tx.projectId, parentId);
  return {
    success: muted
      ? "Pemberitahuan dimatikan. Nota tetap PENDING (belum masuk LPJ)."
      : "Pemberitahuan diaktifkan lagi.",
  };
}

export async function reopenMandorExpenseBreakdownAction(
  formData: FormData,
): Promise<void> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) return;

  const transactionId = String(formData.get("transactionId") ?? "");
  if (!transactionId) return;

  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: { id: true, projectId: true, isMandorExpense: true },
  });
  if (!tx || !tx.isMandorExpense) return;

  await prisma.transaction.update({
    where: { id: transactionId },
    data: {
      breakdownStatus: "PENDING",
      breakdownNote: null,
      breakdownNotifyMutedAt: null,
    },
  });

  revalidateExpense(tx.projectId, transactionId);
}

/** @deprecated — gunakan saveMandorExpenseBreakdownAction */
export async function createMandorExpenseLineAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  // Adapt single-line add into save flow for compatibility
  const transactionId = String(formData.get("transactionId") ?? "");
  const kind = String(formData.get("kind") ?? "MATERIAL");
  const description = String(formData.get("description") ?? "").trim();
  const amount = parseRupiahInput(String(formData.get("amount") ?? "0"));
  const quantityRaw = String(formData.get("quantity") ?? "").trim();
  const unit = String(formData.get("unit") ?? "").trim();
  const unitPrice = parseRupiahInput(String(formData.get("unitPrice") ?? "0"));
  const workDaysRaw = String(formData.get("workDays") ?? "").trim();
  const dailyRate = parseRupiahInput(String(formData.get("dailyRate") ?? "0"));

  const qty = quantityRaw
    ? Number(quantityRaw)
    : workDaysRaw
      ? Number(workDaysRaw)
      : null;
  const price =
    unitPrice > 0 ? unitPrice : dailyRate > 0 ? dailyRate : null;

  const existing = await prisma.mandorExpenseLine.findMany({
    where: { transactionId },
    select: {
      description: true,
      quantity: true,
      unit: true,
      unitPrice: true,
      amount: true,
      kind: true,
    },
  });

  const lines = [
    ...existing.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      unitPrice: l.unitPrice,
      amount: l.amount,
    })),
    {
      description,
      quantity: qty != null && !Number.isNaN(qty) ? qty : null,
      unit: unit || (kind === "LABOR" ? "hari" : null),
      unitPrice: price,
      amount,
    },
  ];

  const fd = new FormData();
  fd.set("transactionId", transactionId);
  fd.set("kind", existing[0]?.kind ?? kind);
  fd.set("vendor", String(formData.get("vendor") ?? ""));
  fd.set("linesJson", JSON.stringify(lines));
  return saveMandorExpenseBreakdownAction({}, fd);
}

export async function deleteMandorExpenseLineAction(
  formData: FormData,
): Promise<void> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) return;

  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const line = await prisma.mandorExpenseLine.findUnique({
    where: { id },
    select: {
      id: true,
      transactionId: true,
      transaction: {
        select: { projectId: true, breakdownStatus: true },
      },
    },
  });
  if (!line) return;
  if (line.transaction.breakdownStatus === "APPROVED") return;

  await prisma.mandorExpenseLine.delete({ where: { id } });

  const remaining = await prisma.mandorExpenseLine.count({
    where: { transactionId: line.transactionId },
  });
  if (remaining === 0) {
    await prisma.transaction.update({
      where: { id: line.transactionId },
      data: { breakdownStatus: "PENDING", breakdownNote: null },
    });
  }

  revalidateExpense(line.transaction.projectId, line.transactionId);
}
