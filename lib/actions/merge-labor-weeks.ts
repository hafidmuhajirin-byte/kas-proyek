"use server";

import { revalidatePath } from "next/cache";
import { canBreakDownMandorExpense, requireSession } from "@/lib/auth";
import {
  attendanceAuditNote,
  calendarWeekAnchorKey,
  laborPayrollPeriodKey,
  laborWeekLabel,
  pickAttendanceDays,
} from "@/lib/labor-period";
import { normalizeWorkerName } from "@/lib/labor-roles";
import { renumberLaborWeeksByDate } from "@/lib/lpj/compact-labor-weeks";
import { prisma } from "@/lib/prisma";
import type { FormState } from "@/lib/actions/projects";

function revalidateAbsen(projectId: string) {
  revalidatePath(`/admin/lpj/${projectId}/absen`);
  revalidatePath(`/admin/lpj/${projectId}/nota`);
  revalidatePath(`/admin/lpj/${projectId}`);
  revalidatePath(`/projects/${projectId}`);
}

type LaborLine = {
  id: string;
  description: string;
  laborRole: string | null;
  workDays: number | null;
  quantity: number | null;
  dailyRate: number | null;
  unitPrice: number | null;
  amount: number;
  createdAt: Date;
};

type LaborTx = {
  id: string;
  date: Date;
  amount: number;
  breakdownStatus: string;
  laborWeekIndex: number;
  laborPeriodStart: Date;
  laborPeriodEnd: Date;
  expenseLines: LaborLine[];
};

/** Cocokkan baris pecahan → worker lama (urutan, amount/hari, nama). */
async function matchWorkerIdsToLines(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  projectId: string,
  sourceTx: LaborTx,
): Promise<(string | null)[]> {
  const periodKey = laborPayrollPeriodKey(sourceTx.laborWeekIndex);
  const payrolls = (await db.payrollHokLine.findMany({
    where: { projectId, periodMonth: periodKey },
    select: {
      workerId: true,
      days: true,
      amount: true,
      worker: { select: { name: true } },
    },
    orderBy: { createdAt: "asc" },
  })) as Array<{
    workerId: string;
    days: number;
    amount: number;
    worker: { name: string };
  }>;

  const used = new Set<string>();
  const out: (string | null)[] = [];

  for (const line of sourceTx.expenseLines) {
    const days = line.workDays ?? line.quantity ?? 0;
    const nameKey = normalizeWorkerName(line.description);

    let match =
      payrolls.find(
        (p) =>
          !used.has(p.workerId) &&
          p.amount === line.amount &&
          Math.abs(p.days - days) < 0.01 &&
          normalizeWorkerName(p.worker.name) === nameKey,
      ) ??
      payrolls.find(
        (p) =>
          !used.has(p.workerId) &&
          normalizeWorkerName(p.worker.name) === nameKey,
      ) ??
      payrolls.find((p) => !used.has(p.workerId) && p.amount === line.amount);

    if (match) {
      used.add(match.workerId);
      out.push(match.workerId);
    } else {
      out.push(null);
    }
  }

  return out;
}

async function rebuildPayrollForMergedTx(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  db: any,
  projectId: string,
  primary: LaborTx,
  sources: LaborTx[],
  targetWeek: number,
  periodStart: Date,
  periodEnd: Date,
) {
  const periodKey = laborPayrollPeriodKey(targetWeek);
  const primaryAudit = attendanceAuditNote(primary.id);

  const lineEntries: Array<{
    line: LaborLine;
    sourceTxId: string;
    oldWorkerId: string | null;
  }> = [];

  for (const source of sources) {
    const workerIds = await matchWorkerIdsToLines(db, projectId, source);
    source.expenseLines.forEach((line, i) => {
      lineEntries.push({
        line,
        sourceTxId: source.id,
        oldWorkerId: workerIds[i] ?? null,
      });
    });
  }

  const involvedWeeks = [...new Set(sources.map((t) => t.laborWeekIndex))];
  for (const w of involvedWeeks) {
    await db.payrollHokLine.deleteMany({
      where: { projectId, periodMonth: laborPayrollPeriodKey(w) },
    });
  }

  for (const { line, sourceTxId, oldWorkerId } of lineEntries) {
    const name = line.description.trim();
    const role = line.laborRole ?? "Pekerja";
    const days = line.workDays ?? line.quantity ?? 0;
    const wage = line.dailyRate ?? line.unitPrice ?? 0;
    const sourceAudit = attendanceAuditNote(sourceTxId);

    const created = await db.worker.create({
      data: {
        projectId,
        name,
        role,
        dailyWage: wage,
        active: true,
      },
      select: { id: true },
    });

    if (oldWorkerId) {
      const attendances = await db.workerAttendance.findMany({
        where: { workerId: oldWorkerId, auditNote: sourceAudit },
      });
      for (const a of attendances) {
        await db.workerAttendance.upsert({
          where: {
            workerId_date: { workerId: created.id, date: a.date },
          },
          create: {
            workerId: created.id,
            date: a.date,
            present: a.present,
            source: a.source,
            auditNote: primaryAudit,
          },
          update: {
            present: a.present,
            source: a.source,
            auditNote: primaryAudit,
          },
        });
      }
    }

    const existingMarks = await db.workerAttendance.count({
      where: { workerId: created.id, present: true },
    });
    if (existingMarks === 0 && days > 0) {
      const attendDates = pickAttendanceDays(periodStart, periodEnd, days);
      for (const d of attendDates) {
        await db.workerAttendance.upsert({
          where: {
            workerId_date: { workerId: created.id, date: d },
          },
          create: {
            workerId: created.id,
            date: d,
            present: true,
            source: "ADMIN",
            auditNote: primaryAudit,
          },
          update: {
            present: true,
            source: "ADMIN",
            auditNote: primaryAudit,
          },
        });
      }
    }

    await db.payrollHokLine.create({
      data: {
        projectId,
        workerId: created.id,
        periodMonth: periodKey,
        days,
        dailyWage: wage,
        amount: line.amount,
      },
    });
  }
}

/**
 * Gabungkan beberapa pecah nota Bayar pekerja dalam minggu kalender yang sama
 * menjadi satu nota (nomor minggu terkecil) dengan daftar pekerja ditumpuk.
 */
export async function mergeLaborWeeksAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return {
      error:
        "Hanya Owner, AdminOK, atau Admin Proyek yang dapat menggabung absensi.",
    };
  }

  const projectId = String(formData.get("projectId") ?? "");
  let txIds: string[] = [];
  try {
    txIds = JSON.parse(String(formData.get("transactionIds") ?? "[]"));
  } catch {
    return { error: "Data transaksi tidak valid." };
  }
  txIds = [...new Set(txIds.filter((id) => typeof id === "string" && id))];
  if (txIds.length < 2) {
    return { error: "Pilih minimal 2 absensi pekerja untuk digabung." };
  }

  const txsRaw = await prisma.transaction.findMany({
    where: {
      id: { in: txIds },
      projectId,
      isMandorExpense: true,
      laborWeekIndex: { not: null },
      laborPeriodStart: { not: null },
      laborPeriodEnd: { not: null },
      isSplitParent: false,
    },
    include: {
      expenseLines: {
        where: { kind: "LABOR" },
        orderBy: { createdAt: "asc" },
      },
    },
  });

  if (txsRaw.length < 2) {
    return { error: "Transaksi tidak ditemukan atau bukan pecah gaji pekerja." };
  }

  const txs: LaborTx[] = txsRaw.map((t) => ({
    id: t.id,
    date: t.date,
    amount: t.amount,
    breakdownStatus: t.breakdownStatus,
    laborWeekIndex: t.laborWeekIndex!,
    laborPeriodStart: t.laborPeriodStart!,
    laborPeriodEnd: t.laborPeriodEnd!,
    expenseLines: t.expenseLines,
  }));

  if (txs.some((t) => t.breakdownStatus === "APPROVED")) {
    return {
      error: "Ada nota yang sudah disetujui. Buka ulang dulu sebelum digabung.",
    };
  }

  const calKeys = new Set(
    txs.map((t) => calendarWeekAnchorKey(t.laborPeriodStart)),
  );
  if (calKeys.size > 1) {
    return {
      error:
        "Hanya absensi dalam minggu kalender yang sama yang bisa digabung. Periksa tanggal periode gaji.",
    };
  }

  const sorted = [...txs].sort((a, b) => {
    if (a.laborWeekIndex !== b.laborWeekIndex) {
      return a.laborWeekIndex - b.laborWeekIndex;
    }
    return a.date.getTime() - b.date.getTime();
  });
  const primary = sorted[0]!;
  const secondaries = sorted.slice(1);
  const targetWeek = primary.laborWeekIndex;
  const periodStart = txs.reduce(
    (min, t) =>
      t.laborPeriodStart.getTime() < min.getTime()
        ? t.laborPeriodStart
        : min,
    txs[0]!.laborPeriodStart,
  );
  const periodEnd = txs.reduce(
    (max, t) =>
      t.laborPeriodEnd.getTime() > max.getTime() ? t.laborPeriodEnd : max,
    txs[0]!.laborPeriodEnd,
  );
  const paymentDate = txs.reduce(
    (latest, t) => (t.date.getTime() > latest.getTime() ? t.date : latest),
    txs[0]!.date,
  );
  const weekDesc = laborWeekLabel(targetWeek);
  const mergedAmount = txs.reduce((s, t) => s + t.amount, 0);
  const workerCount = txs.reduce((s, t) => s + t.expenseLines.length, 0);

  await prisma.$transaction(async (db) => {
    for (const sec of secondaries) {
      for (const line of sec.expenseLines) {
        await db.mandorExpenseLine.update({
          where: { id: line.id },
          data: { transactionId: primary.id },
        });
      }
    }

    await db.transaction.update({
      where: { id: primary.id },
      data: {
        amount: mergedAmount,
        laborWeekIndex: targetWeek,
        laborPeriodStart: periodStart,
        laborPeriodEnd: periodEnd,
        date: paymentDate,
        description: weekDesc,
      },
    });

    await rebuildPayrollForMergedTx(
      db,
      projectId,
      primary,
      sorted,
      targetWeek,
      periodStart,
      periodEnd,
    );

    for (const sec of secondaries) {
      await db.workerAttendance.deleteMany({
        where: { auditNote: attendanceAuditNote(sec.id) },
      });
      await db.taxWithholdingLine.deleteMany({
        where: { transactionId: sec.id, status: "UNPAID" },
      });
      await db.transaction.delete({ where: { id: sec.id } });
    }

    await renumberLaborWeeksByDate(projectId, db);
  });

  revalidateAbsen(projectId);
  return {
    success: `${txs.length} absensi digabung ke ${weekDesc} — ${workerCount} pekerja dalam satu nota. Nomor minggu gaji diurutkan menurut tanggal nota.`,
  };
}

/** Rapikan nomor minggu gaji menurut urutan tanggal nota (terlama = Minggu 1). */
export async function compactLaborWeeksAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return { error: "Tidak diizinkan." };
  }

  const projectId = String(formData.get("projectId") ?? "");
  if (!projectId) return { error: "Proyek tidak valid." };

  const { renumbered } = await renumberLaborWeeksByDate(projectId);
  revalidateAbsen(projectId);

  if (renumbered === 0) {
    return {
      success:
        "Nomor minggu gaji sudah sesuai tanggal nota — tidak ada yang diubah.",
    };
  }
  return {
    success: `Nomor minggu gaji dirapikan menurut tanggal (${renumbered} nota diubah) — terlama = Minggu 1.`,
  };
}
