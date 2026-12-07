import { prisma } from "@/lib/prisma";
import {
  calendarWeekAnchorKey,
  calendarWeekLabel,
  laborPayrollPeriodKey,
  laborWeekLabel,
  sundayThroughSaturdayWeek,
} from "@/lib/labor-period";
import { golFromRole, type LaborGol } from "@/lib/labor-golongan";
import { normalizeWorkerName } from "@/lib/labor-roles";

export type AbsenWeekSummary = {
  weekIndex: number;
  label: string;
  periodStart: Date;
  periodEnd: Date;
  paymentDate: Date;
  totalAmount: number;
  workerCount: number;
  transactionId: string;
  transactionIds: string[];
};

export type LaborMergeCandidate = {
  calendarWeekKey: string;
  calendarLabel: string;
  transactions: Array<{
    id: string;
    weekIndex: number;
    label: string;
    paymentDate: Date;
    totalAmount: number;
    workerCount: number;
  }>;
};

export type AbsenDayCol = {
  date: Date;
  /** M / S / S / R / K / J / S — selalu Minggu→Sabtu */
  dayLetter: string;
  /** Tanggal termasuk periode gaji yang dipecah */
  inPeriod: boolean;
};

export type AbsenWorkerRow = {
  workerId: string;
  name: string;
  role: string;
  gol: LaborGol;
  /** present keyed by yyyy-mm-dd UTC */
  presentByDate: Record<string, boolean>;
  workDays: number;
  overtimeHours: number;
  /** Hari lembur (UI absen LPJ); 0 bila belum dihitung dari pecahan. */
  overtimeDays: number;
  dailyWage: number;
  overtimeWage: number;
  totalWage: number;
};

export type AbsenWeekDetail = AbsenWeekSummary & {
  dayCols: AbsenDayCol[];
  workers: AbsenWorkerRow[];
};

type LaborTx = {
  id: string;
  date: Date;
  amount: number;
  laborWeekIndex: number | null;
  laborPeriodStart: Date | null;
  laborPeriodEnd: Date | null;
  expenseLines: Array<{
    description: string;
    laborRole: string | null;
    quantity: number | null;
    workDays: number | null;
    unitPrice: number | null;
    dailyRate: number | null;
    amount: number;
  }>;
};

function utcKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function summarizeLaborTxs(txs: LaborTx[]): Omit<
  AbsenWeekSummary,
  "weekIndex" | "label"
> {
  const allLines = txs.flatMap((t) => t.expenseLines);
  const totalAmount =
    allLines.length > 0
      ? allLines.reduce((s, l) => s + l.amount, 0)
      : txs.reduce((s, t) => s + t.amount, 0);
  const periodStart = txs.reduce(
    (min, t) =>
      t.laborPeriodStart!.getTime() < min.getTime()
        ? t.laborPeriodStart!
        : min,
    txs[0]!.laborPeriodStart!,
  );
  const periodEnd = txs.reduce(
    (max, t) =>
      t.laborPeriodEnd!.getTime() > max.getTime() ? t.laborPeriodEnd! : max,
    txs[0]!.laborPeriodEnd!,
  );
  const paymentDate = txs.reduce(
    (latest, t) => (t.date.getTime() > latest.getTime() ? t.date : latest),
    txs[0]!.date,
  );
  return {
    periodStart,
    periodEnd,
    paymentDate,
    totalAmount,
    workerCount: allLines.length,
    transactionId: txs[0]!.id,
    transactionIds: txs.map((t) => t.id),
  };
}

function buildMergeCandidates(laborTxs: LaborTx[]): LaborMergeCandidate[] {
  const byCalWeek = new Map<string, LaborTx[]>();
  for (const tx of laborTxs) {
    const key = calendarWeekAnchorKey(tx.laborPeriodStart!);
    const list = byCalWeek.get(key) ?? [];
    list.push(tx);
    byCalWeek.set(key, list);
  }

  const out: LaborMergeCandidate[] = [];
  for (const [calendarWeekKey, txs] of byCalWeek) {
    if (txs.length < 2) continue;

    out.push({
      calendarWeekKey,
      calendarLabel: calendarWeekLabel(txs[0]!.laborPeriodStart!),
      transactions: txs.map((tx) => {
        const lines = tx.expenseLines;
        return {
          id: tx.id,
          weekIndex: tx.laborWeekIndex!,
          label: laborWeekLabel(tx.laborWeekIndex!),
          paymentDate: tx.date,
          totalAmount:
            lines.length > 0
              ? lines.reduce((s, l) => s + l.amount, 0)
              : tx.amount,
          workerCount: lines.length,
        };
      }),
    });
  }

  return out.sort((a, b) =>
    a.calendarWeekKey.localeCompare(b.calendarWeekKey),
  );
}

export async function loadAbsenProject(projectId: string) {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      notes: true,
      location: true,
      address: true,
      schoolOwnership: true,
      status: true,
      lpjKabKota: true,
      lpjProvinsi: true,
      lpjKepalaNama: true,
      lpjKepalaNip: true,
      lpjKetuaNama: true,
      lpjKetuaNip: true,
      lpjBendaharaNama: true,
      lpjBendaharaNip: true,
      lpjKepalaTtdUrl: true,
      lpjKetuaTtdUrl: true,
      lpjBendaharaTtdUrl: true,
      lpjStempelUrl: true,
    },
  });
  if (!project) return null;

  const laborTxs = await prisma.transaction.findMany({
    where: {
      projectId,
      isMandorExpense: true,
      breakdownStatus: "APPROVED",
      laborWeekIndex: { not: null },
      laborPeriodStart: { not: null },
      laborPeriodEnd: { not: null },
      isSplitParent: false,
    },
    orderBy: [{ laborWeekIndex: "asc" }, { date: "asc" }],
    select: {
      id: true,
      date: true,
      amount: true,
      laborWeekIndex: true,
      laborPeriodStart: true,
      laborPeriodEnd: true,
      expenseLines: {
        where: { kind: "LABOR" },
        orderBy: { createdAt: "asc" },
        select: {
          description: true,
          laborRole: true,
          quantity: true,
          workDays: true,
          unitPrice: true,
          dailyRate: true,
          amount: true,
        },
      },
    },
  });

  const txsByWeek = new Map<number, LaborTx[]>();
  for (const tx of laborTxs) {
    const w = tx.laborWeekIndex!;
    const list = txsByWeek.get(w) ?? [];
    list.push(tx);
    txsByWeek.set(w, list);
  }

  const weeks: AbsenWeekSummary[] = [...txsByWeek.entries()]
    .sort(([a], [b]) => a - b)
    .map(([weekIndex, txs]) => ({
      weekIndex,
      label: laborWeekLabel(weekIndex),
      ...summarizeLaborTxs(txs),
    }));

  const mergeCandidates = buildMergeCandidates(laborTxs);

  return { project, weeks, laborTxByWeek: txsByWeek, mergeCandidates };
}

export async function loadAbsenWeekDetail(
  projectId: string,
  weekIndex: number,
): Promise<AbsenWeekDetail | null> {
  const loaded = await loadAbsenProject(projectId);
  if (!loaded) return null;
  const summary = loaded.weeks.find((w) => w.weekIndex === weekIndex);
  const txs = loaded.laborTxByWeek.get(weekIndex);
  if (!summary || !txs || txs.length === 0) return null;

  const allExpenseLines = txs.flatMap((t) => t.expenseLines);

  const periodStart = summary.periodStart;
  const periodEnd = summary.periodEnd;
  const dayCols: AbsenDayCol[] = sundayThroughSaturdayWeek(periodStart).map(
    (d) => ({
      ...d,
      inPeriod: d.date.getUTCDay() !== 0,
    }),
  );

  const weekStart = dayCols[0]!.date;
  const weekEnd = dayCols[6]!.date;
  const periodKey = laborPayrollPeriodKey(weekIndex);
  const workersDb = await prisma.worker.findMany({
    where: { projectId, active: true },
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      role: true,
      dailyWage: true,
      attendances: {
        where: {
          present: true,
          date: { gte: weekStart, lte: weekEnd },
        },
        select: { date: true },
      },
      payrollLines: {
        where: { periodMonth: periodKey },
        select: { days: true, dailyWage: true, amount: true },
        take: 1,
      },
    },
  });

  const payrollPool = workersDb
    .filter((w) => w.payrollLines.length > 0)
    .map((w) => ({ worker: w, payroll: w.payrollLines[0]! }));

  const usedWorkerIds = new Set<string>();
  const workers: AbsenWorkerRow[] = [];

  for (const line of allExpenseLines) {
    const name = line.description.trim();
    const role = line.laborRole || "Pekerja";
    const lineDays = line.workDays ?? line.quantity ?? 0;
    const lineAmount = line.amount;
    const dailyWageFromLine =
      line.dailyRate ?? line.unitPrice ?? 0;

    let picked =
      payrollPool.find(
        ({ worker, payroll }) =>
          !usedWorkerIds.has(worker.id) &&
          payroll.amount === lineAmount &&
          Math.abs(payroll.days - lineDays) < 0.01,
      ) ??
      payrollPool.find(
        ({ worker, payroll }) =>
          !usedWorkerIds.has(worker.id) &&
          normalizeWorkerName(worker.name) === normalizeWorkerName(name) &&
          payroll.amount === lineAmount,
      ) ??
      payrollPool.find(
        ({ worker }) =>
          !usedWorkerIds.has(worker.id) &&
          normalizeWorkerName(worker.name) === normalizeWorkerName(name),
      );

    if (!picked) {
      const fallback = workersDb.find(
        (w) =>
          !usedWorkerIds.has(w.id) &&
          normalizeWorkerName(w.name) === normalizeWorkerName(name),
      );
      if (fallback) {
        picked = {
          worker: fallback,
          payroll: fallback.payrollLines[0] ?? {
            days: lineDays,
            dailyWage: dailyWageFromLine,
            amount: lineAmount,
          },
        };
      }
    }

    if (!picked) continue;

    usedWorkerIds.add(picked.worker.id);
    const presentByDate: Record<string, boolean> = {};
    for (const a of picked.worker.attendances) {
      presentByDate[utcKey(a.date)] = true;
    }
    const presentCount = picked.worker.attendances.length;
    const workDays =
      presentCount > 0 ? presentCount : (picked.payroll.days ?? lineDays);
    const dailyWage =
      picked.payroll.dailyWage ?? dailyWageFromLine ?? picked.worker.dailyWage;
    const totalWage =
      picked.payroll.amount ??
      (lineAmount > 0 ? lineAmount : Math.round(workDays * dailyWage));

    workers.push({
      workerId: picked.worker.id,
      name,
      role,
      gol: golFromRole(role),
      presentByDate,
      workDays,
      overtimeHours: 0,
      overtimeDays: 0,
      dailyWage,
      overtimeWage: 0,
      totalWage,
    });
  }

  return {
    ...summary,
    dayCols,
    workers,
  };
}
