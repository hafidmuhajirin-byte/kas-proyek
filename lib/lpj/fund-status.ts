import { startOfDay } from "date-fns";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/money";
import { computePlannedEnd } from "@/lib/project-schedule";
import { loadLpjBooks } from "@/lib/lpj/load-lpj-books";
import { collectOwnerPengambilan } from "@/lib/lpj/owner-pengambilan";
import {
  getProjectProgress,
  type ProjectProgressData,
} from "@/lib/lpj/physical-progress-store";
import {
  buildProgressRows,
  buildWeeks,
  earlyFundNeed,
  fillReminder,
  fundAlerts,
  latestFilledRow,
  notaSuggestions,
  parseYmd,
  resolveStartDate,
  shortDate,
  spendPointsFromBku,
  targetCompleteness,
  weekIndexForDate,
  weekIndexOf,
  type EarlyFundNeed,
  type FundAlert,
  type NotaSuggestion,
  type ProgressRow,
  type ResolvedStart,
} from "@/lib/lpj/physical-progress";

export type LpjFundStatus = {
  projectId: string;
  projectName: string;
  contractValue: number;
  standalone: boolean;
  excluded: boolean;
  data: ProjectProgressData;
  start: ResolvedStart;
  end: Date | null;
  endSource: "MANUAL" | "AUTO" | null;
  lastWeekIndex: number;
  rows: ProgressRow[];
  latest: ProgressRow | null;
  current: ProgressRow | null;
  totalSpend: number;
  keuanganNow: number | null;
  totalPengambilan: number;
  pengambilanCount: number;
  bankReceivedTotal: number;
  phase70Received: number;
  phase30Received: number;
  phase30Done: boolean;
  cashBalance: number;
  bankBalance: number;
  early: EarlyFundNeed | null;
  suggestions: NotaSuggestion[];
  notaShortfall: number;
  alerts: FundAlert[];
};

export async function computeLpjFundStatus(
  projectId: string,
  today: Date = new Date(),
): Promise<LpjFundStatus | null> {
  const [books, data, meta] = await Promise.all([
    loadLpjBooks(projectId),
    getProjectProgress(projectId),
    prisma.project.findUnique({
      where: { id: projectId },
      select: { standaloneBookkeeping: true },
    }),
  ]);
  if (!books) return null;

  const t = startOfDay(today);
  const contractValue = books.project.contractValue;
  const ts = books.trancheSummary;
  const first = ts.firstPengambilanDate ? startOfDay(ts.firstPengambilanDate) : null;
  const start = resolveStartDate(data.startDate, first);

  const manualEnd = parseYmd(data.endDate);
  const end = manualEnd ?? (start.date ? startOfDay(computePlannedEnd(start.date, contractValue).plannedEnd) : null);
  const endSource = manualEnd ? "MANUAL" : end ? "AUTO" : null;

  const points = spendPointsFromBku(books.bkuBlocks);
  const totalSpend = points.reduce((s, p) => s + p.amount, 0);
  const lastBlock = books.bkuBlocks[books.bkuBlocks.length - 1];
  const cashBalance = lastBlock?.cashBalance ?? 0;
  const bankBalance = lastBlock?.bankBalance ?? 0;
  const bankReceivedTotal = ts.phase70Received + ts.phase30Received;
  const phase30Done = ts.phase30Received > 0;

  let rows: ProgressRow[] = [];
  let lastWeekIndex = 0;
  if (start.date && end && start.date.getTime() <= t.getTime()) {
    const weeks = buildWeeks(start.date, end, t);
    lastWeekIndex = weekIndexOf(weeks, end) ?? weeks.length;
    rows = buildProgressRows({
      weeks,
      points,
      contractValue,
      entries: data.weeks,
      lastWeekIndex,
    });
  } else if (start.date && end) {
    const weeks = buildWeeks(start.date, end, start.date).map((w) => ({
      ...w,
      isCurrent: false,
      isFuture: true,
    }));
    lastWeekIndex = weekIndexOf(weeks, end) ?? weeks.length;
    rows = buildProgressRows({ weeks, points, contractValue, entries: data.weeks, lastWeekIndex });
  }

  const latest = latestFilledRow(rows);
  const current = rows.find((r) => r.isCurrent) ?? null;
  const keuanganNow = contractValue > 0 ? Math.round((totalSpend / contractValue) * 10000) / 100 : null;
  const suggestions = notaSuggestions(rows, contractValue, t);
  const notaShortfall = suggestions.reduce((s, x) => s + x.amount, 0);
  const early = rows.length
    ? earlyFundNeed({
        rows,
        today: t,
        contractValue,
        totalPengambilan: ts.totalPengambilan,
        bankReceivedTotal,
      })
    : null;
  const excluded = !!data.excluded;
  const standalone = !!meta?.standaloneBookkeeping;

  const alerts = fundAlerts({
    excluded,
    standalone,
    contractValue,
    cashBalance,
    bankBalance,
    bankReceivedTotal,
    phase30Received: phase30Done,
    totalSpend,
    latest,
    early,
    notaShortfall,
    targets: rows.length ? targetCompleteness(rows, lastWeekIndex) : null,
    fillReminder: fillReminder(rows, t),
    start,
    formatRp: formatRupiah,
  });

  return {
    projectId,
    projectName: books.project.name,
    contractValue,
    standalone,
    excluded,
    data,
    start,
    end,
    endSource,
    lastWeekIndex,
    rows,
    latest,
    current,
    totalSpend,
    keuanganNow,
    totalPengambilan: ts.totalPengambilan,
    pengambilanCount: ts.pengambilanCount,
    bankReceivedTotal,
    phase70Received: ts.phase70Received,
    phase30Received: ts.phase30Received,
    phase30Done,
    cashBalance,
    bankBalance,
    early,
    suggestions,
    notaShortfall,
    alerts,
  };
}

/** Login LPJ Proyek hanya diberi tahu untuk segera mengambil dana bank. */
export function alertsForLpjViewer(fund: LpjFundStatus): FundAlert[] {
  if (fund.excluded) return [];
  const early = fund.early && fund.early.kurang > 0 ? fund.early : null;
  const minus = fund.cashBalance < 0 ? -fund.cashBalance : 0;
  if (!early && !minus) return [];
  const amount = Math.max(early?.kurang ?? 0, minus);
  const when = early ? ` sebelum ${shortDate(early.weekStart)}` : "";
  return [
    {
      level: "red",
      code: "AMBIL_DANA_BANK",
      text: `Segera lakukan pengambilan dana bank ± ${formatRupiah(amount)}${when}.`,
      href: "bank",
    },
  ];
}

/** Tanggal Pengambilan Ke-1 tanpa memuat seluruh buku LPJ. */
export async function firstPengambilanDate(projectId: string): Promise<Date | null> {
  const txs = await prisma.transaction.findMany({
    where: { projectId, type: "INCOME", isSplitParent: false },
    select: {
      date: true,
      type: true,
      amount: true,
      lpjAmount: true,
      susulanOfId: true,
      description: true,
      isOwnerPersonal: true,
      isFeeTransfer: true,
      category: { select: { name: true } },
    },
  });
  const list = collectOwnerPengambilan(
    txs.map((tx) => ({ ...tx, categoryName: tx.category?.name ?? null })),
  );
  return list[0]?.date ?? null;
}

export type CurrentPhysicalProgress = {
  weekIndex: number;
  fisik: number;
  target: number | null;
};

/** Progres fisik terakhir yang terisi (tanpa angka uang) — untuk beranda Mandor / Pengawas. */
export async function currentPhysicalProgress(
  projectId: string,
  today: Date = new Date(),
): Promise<CurrentPhysicalProgress | null> {
  const data = await getProjectProgress(projectId);
  if (data.excluded) return null;
  const filled = Object.entries(data.weeks)
    .map(([k, v]) => ({ index: Number(k), ...v }))
    .filter((w) => Number.isFinite(w.index) && typeof w.fisik === "number")
    .sort((a, b) => a.index - b.index);
  if (filled.length === 0) return null;
  const first = await firstPengambilanDate(projectId);
  const start = resolveStartDate(data.startDate, first).date;
  const t = startOfDay(today);
  let allowed = filled;
  if (start) {
    const curIdx = weekIndexForDate(start, t);
    allowed = filled.filter((w) => w.index <= curIdx);
  }
  const last = allowed[allowed.length - 1];
  if (!last) return null;
  return { weekIndex: last.index, fisik: last.fisik!, target: last.target ?? null };
}
