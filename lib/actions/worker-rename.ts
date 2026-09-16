"use server";

import { revalidatePath } from "next/cache";
import { canBreakDownMandorExpense, requireSession } from "@/lib/auth";
import { laborPayrollPeriodKey } from "@/lib/labor-period";
import { normalizeWorkerName } from "@/lib/labor-roles";
import { pickCanonicalWorker } from "@/lib/labor-worker-utils";
import { prisma } from "@/lib/prisma";
import type { FormState } from "@/lib/actions/projects";

function revalidateWorkerPaths(projectId: string) {
  revalidatePath(`/admin/lpj/${projectId}/absen`);
  revalidatePath(`/admin/lpj/${projectId}/nota`);
  revalidatePath(`/admin/lpj/${projectId}`);
  revalidatePath(`/projects/${projectId}`);
}

/**
 * Ubah nama pekerja di daftar hadir — sinkron ke Worker, payroll, dan baris pecah nota minggu ini.
 */
export async function renameAbsenWorkerAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  if (!canBreakDownMandorExpense(user)) {
    return { error: "Tidak diizinkan mengubah nama pekerja." };
  }

  const workerId = String(formData.get("workerId") ?? "");
  const projectId = String(formData.get("projectId") ?? "");
  const weekIndex = Number(formData.get("weekIndex") ?? 0);
  const newName = String(formData.get("newName") ?? "").trim();

  if (!workerId || !projectId || !(weekIndex > 0)) {
    return { error: "Data pekerja tidak lengkap." };
  }
  if (!newName) return { error: "Nama pekerja wajib diisi." };

  const worker = await prisma.worker.findFirst({
    where: { id: workerId, projectId },
    select: { id: true, name: true, role: true, dailyWage: true },
  });
  if (!worker) return { error: "Pekerja tidak ditemukan." };

  const oldKey = normalizeWorkerName(worker.name);
  const newKey = normalizeWorkerName(newName);
  if (oldKey === newKey && worker.name.trim() === newName) {
    return { success: "Nama tidak berubah." };
  }

  const laborTxs = await prisma.transaction.findMany({
    where: {
      projectId,
      laborWeekIndex: weekIndex,
      isMandorExpense: true,
      isSplitParent: false,
    },
    select: { id: true },
  });
  const txIds = laborTxs.map((t) => t.id);
  const periodKey = laborPayrollPeriodKey(weekIndex);

  await prisma.$transaction(async (db) => {
    const allWorkers = await db.worker.findMany({
      where: { projectId },
      select: { id: true, name: true },
    });

    const sameNameWorkers = allWorkers.filter(
      (w) => normalizeWorkerName(w.name) === newKey,
    );
    const canonical = pickCanonicalWorker(
      sameNameWorkers.length > 0
        ? sameNameWorkers
        : [{ id: worker.id, name: newName }],
      newName,
    )!;

    let targetId = canonical.id;

    if (targetId !== worker.id) {
      // Gabung ke pekerja yang sudah ada dengan nama sama
      const attendances = await db.workerAttendance.findMany({
        where: { workerId: worker.id },
        select: { id: true, date: true, present: true, source: true, auditNote: true },
      });
      for (const a of attendances) {
        await db.workerAttendance.upsert({
          where: {
            workerId_date: { workerId: targetId, date: a.date },
          },
          create: {
            workerId: targetId,
            date: a.date,
            present: a.present,
            source: a.source,
            auditNote: a.auditNote,
          },
          update: { present: true },
        });
      }
      await db.workerAttendance.deleteMany({ where: { workerId: worker.id } });

      const srcPayroll = await db.payrollHokLine.findUnique({
        where: {
          projectId_workerId_periodMonth: {
            projectId,
            workerId: worker.id,
            periodMonth: periodKey,
          },
        },
      });
      const dstPayroll = await db.payrollHokLine.findUnique({
        where: {
          projectId_workerId_periodMonth: {
            projectId,
            workerId: targetId,
            periodMonth: periodKey,
          },
        },
      });
      if (srcPayroll) {
        if (dstPayroll) {
          const days = dstPayroll.days + srcPayroll.days;
          const amount = dstPayroll.amount + srcPayroll.amount;
          await db.payrollHokLine.update({
            where: { id: dstPayroll.id },
            data: { days, amount },
          });
          await db.payrollHokLine.delete({ where: { id: srcPayroll.id } });
        } else {
          await db.payrollHokLine.update({
            where: { id: srcPayroll.id },
            data: { workerId: targetId },
          });
        }
      }

      await db.worker.delete({ where: { id: worker.id } });
    } else {
      await db.worker.update({
        where: { id: worker.id },
        data: { name: newName },
      });
      targetId = worker.id;
    }

    // Sinkron baris pecah nota LABOR minggu ini (semua nota terkait)
    if (txIds.length > 0) {
      const lines = await db.mandorExpenseLine.findMany({
        where: {
          transactionId: { in: txIds },
          kind: "LABOR",
        },
        select: { id: true, description: true },
      });
      for (const line of lines) {
        if (normalizeWorkerName(line.description) === oldKey) {
          await db.mandorExpenseLine.update({
            where: { id: line.id },
            data: { description: newName },
          });
        }
      }
    }

    await db.worker.update({
      where: { id: targetId },
      data: { name: newName, active: true },
    });
  });

  revalidateWorkerPaths(projectId);
  return { success: `Nama pekerja diperbarui menjadi "${newName}" (sinkron ke Review Nota).` };
}
