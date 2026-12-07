/**
 * Progres fisik vs progres keuangan (LPJ). Fungsi murni — tanpa DB.
 * Aturan: progres fisik harus ≤ progres keuangan (belanja BKU ÷ nilai SPK).
 */
import {
  addDays,
  differenceInCalendarDays,
  format,
  isValid,
  parseISO,
  startOfDay,
} from "date-fns";
import { id as localeId } from "date-fns/locale";
import type { BkuMonthBlock } from "@/lib/buku-kas/bku";
import type { ProgressWeekEntry } from "@/lib/lpj/physical-progress-store";

/** Tenggang Owner meminta dana ke User sampai dana diterima. */
export const LEAD_DAYS = 7;
/** Tanggal mulai boleh mundur sampai 7 hari setelah Pengambilan Ke-1 tanpa tanda. */
export const START_GRACE_DAYS = 7;
/** Sisa rekening User di bawah 5% SPK → dana 70% hampir habis. */
export const LOW_BANK_RATIO = 0.05;
const MAX_WEEKS = 104;

const round2 = (n: number) => Math.round(n * 100) / 100;
export const ceilThousand = (n: number) => Math.ceil(n / 1000) * 1000;

export function ymd(d: Date): string {
  return format(d, "yyyy-MM-dd");
}

export function parseYmd(s: string | null | undefined): Date | null {
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = parseISO(s);
  return isValid(d) ? startOfDay(d) : null;
}

export function shortDate(d: Date): string {
  return format(d, "d MMM", { locale: localeId });
}

export function formatPercent(n: number | null | undefined): string {
  if (n == null) return "-";
  return `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 2 }).format(n)}%`;
}

/** "10,55" / "10.55" / "10%" → 10.55; kosong → null; salah / di luar 0–100 → "invalid". */
export function parsePercent(raw: unknown): number | null | "invalid" {
  const s = String(raw ?? "")
    .trim()
    .replace(/%$/, "")
    .trim()
    .replace(",", ".");
  if (!s) return null;
  if (!/^\d+(\.\d+)?$/.test(s)) return "invalid";
  const n = round2(Number(s));
  if (!Number.isFinite(n) || n < 0 || n > 100) return "invalid";
  return n;
}

// ---------- Realisasi keuangan ----------

export type SpendPoint = { date: Date; amount: number };

/**
 * Titik pengeluaran BKU per tanggal. Baris lanjutan tanpa tanggal ikut tanggal di atasnya.
 * Selisih terhadap totalExpense blok (bila ada) dicatat di akhir periode agar total selalu sama.
 */
export function spendPointsFromBku(blocks: BkuMonthBlock[]): SpendPoint[] {
  const points: SpendPoint[] = [];
  for (const b of blocks) {
    let last = b.periodStart;
    let sum = 0;
    for (const r of b.expenses) {
      if (r.date) last = r.date;
      if (r.amount) {
        points.push({ date: startOfDay(last), amount: r.amount });
        sum += r.amount;
      }
    }
    const diff = b.totalExpense - sum;
    if (diff !== 0) points.push({ date: startOfDay(b.periodEnd), amount: diff });
  }
  return points.sort((a, b) => a.date.getTime() - b.date.getTime());
}

export function spentUpTo(points: SpendPoint[], end: Date): number {
  const t = startOfDay(end).getTime();
  let total = 0;
  for (const p of points) if (p.date.getTime() <= t) total += p.amount;
  return total;
}

// ---------- Tanggal mulai / selesai & minggu ----------

export type StartDateCheck = "OK" | "TERLAMBAT" | "SEBELUM_PENGAMBILAN" | "TANPA_PENGAMBILAN";

export function validateStartDate(manual: Date, firstPengambilan: Date | null): StartDateCheck {
  if (!firstPengambilan) return "TANPA_PENGAMBILAN";
  const diff = differenceInCalendarDays(manual, firstPengambilan);
  if (diff < 0) return "SEBELUM_PENGAMBILAN";
  if (diff > START_GRACE_DAYS) return "TERLAMBAT";
  return "OK";
}

export type ResolvedStart = {
  date: Date | null;
  source: "MANUAL" | "AUTO" | null;
  firstPengambilan: Date | null;
  check: StartDateCheck | null;
  /** Hari setelah Pengambilan Ke-1 (manual). */
  daysAfterPengambilan: number | null;
};

export function resolveStartDate(
  savedManual: string | undefined,
  firstPengambilan: Date | null,
): ResolvedStart {
  const first = firstPengambilan ? startOfDay(firstPengambilan) : null;
  const manual = parseYmd(savedManual);
  if (manual) {
    return {
      date: manual,
      source: "MANUAL",
      firstPengambilan: first,
      check: validateStartDate(manual, first),
      daysAfterPengambilan: first ? differenceInCalendarDays(manual, first) : null,
    };
  }
  return {
    date: first,
    source: first ? "AUTO" : null,
    firstPengambilan: first,
    check: null,
    daysAfterPengambilan: null,
  };
}

export type ProgressWeek = {
  index: number;
  start: Date;
  end: Date;
  isCurrent: boolean;
  isFuture: boolean;
};

/** Akhir minggu ke-1: Sabtu pertama pada/sesudah tanggal mulai. */
function firstWeekEnd(start: Date): Date {
  const s = startOfDay(start);
  return addDays(s, (6 - s.getDay() + 7) % 7);
}

/** Nomor minggu progres untuk suatu tanggal (0 bila sebelum tanggal mulai). */
export function weekIndexForDate(start: Date, date: Date): number {
  const s = startOfDay(start);
  const d = startOfDay(date);
  if (d.getTime() < s.getTime()) return 0;
  const after = differenceInCalendarDays(d, firstWeekEnd(s));
  return after <= 0 ? 1 : 1 + Math.ceil(after / 7);
}

/**
 * Periode progres berakhir tiap hari Sabtu: minggu ke-1 = tanggal mulai s.d.
 * Sabtu pertama (bisa kurang dari 7 hari), berikutnya Minggu s.d. Sabtu;
 * berlanjut sampai minggu yang memuat max(selesai, hari ini).
 */
export function buildWeeks(start: Date, plannedEnd: Date, today: Date): ProgressWeek[] {
  const s = startOfDay(start);
  const t = startOfDay(today);
  const last = plannedEnd.getTime() > t.getTime() ? startOfDay(plannedEnd) : t;
  const firstEnd = firstWeekEnd(s);
  const n = Math.min(MAX_WEEKS, Math.max(1, weekIndexForDate(s, last)));
  const weeks: ProgressWeek[] = [];
  for (let i = 0; i < n; i++) {
    const we = addDays(firstEnd, i * 7);
    const ws = i === 0 ? s : addDays(we, -6);
    weeks.push({
      index: i + 1,
      start: ws,
      end: we,
      isCurrent: ws.getTime() <= t.getTime() && t.getTime() <= we.getTime(),
      isFuture: ws.getTime() > t.getTime(),
    });
  }
  return weeks;
}

export function weekIndexOf(weeks: ProgressWeek[], d: Date): number | null {
  const t = startOfDay(d).getTime();
  const w = weeks.find((x) => x.start.getTime() <= t && t <= x.end.getTime());
  return w?.index ?? null;
}

// ---------- Deviasi ----------

export type DeviationCategory = "KRITIS" | "TERLAMBAT" | "SESUAI" | "LEBIH_CEPAT";

export const DEVIATION_LABEL: Record<DeviationCategory, string> = {
  KRITIS: "Kritis",
  TERLAMBAT: "Terlambat",
  SESUAI: "Sesuai",
  LEBIH_CEPAT: "Lebih cepat",
};

/** Kritis: target 0–70% & terlambat > 10%, atau target > 70% & terlambat > 5%. */
export function deviationCategory(target: number, fisik: number) {
  const deviation = round2(fisik - target);
  let category: DeviationCategory;
  if (deviation > 0) category = "LEBIH_CEPAT";
  else if (deviation === 0) category = "SESUAI";
  else {
    const late = -deviation;
    category = (target <= 70 ? late > 10 : late > 5) ? "KRITIS" : "TERLAMBAT";
  }
  return { deviation, category };
}

// ---------- Baris tabel ----------

export type ProgressRowStatus = "OK" | "MELEBIHI" | "TURUN" | "KOSONG";

export type ProgressRow = ProgressWeek & {
  target: number | null;
  fisik: number | null;
  spent: number | null;
  keuangan: number | null;
  deviation: number | null;
  category: DeviationCategory | null;
  status: ProgressRowStatus;
  melebihi: boolean;
  turun: boolean;
  /** Kekurangan nota LPJ minggu ini (Rp, dibulatkan ke atas per ribuan). */
  kurangRp: number;
  isLastWeek: boolean;
};

export function buildProgressRows(input: {
  weeks: ProgressWeek[];
  points: SpendPoint[];
  contractValue: number;
  entries: Record<string, ProgressWeekEntry>;
  lastWeekIndex: number;
}): ProgressRow[] {
  const { weeks, points, contractValue, entries, lastWeekIndex } = input;
  let prevFisik: number | null = null;
  return weeks.map((w) => {
    const e = entries[String(w.index)] ?? {};
    const target = typeof e.target === "number" ? e.target : null;
    const fisik = !w.isFuture && typeof e.fisik === "number" ? e.fisik : null;
    const spent = w.isFuture ? null : spentUpTo(points, w.end);
    const keuangan =
      spent != null && contractValue > 0 ? round2((spent / contractValue) * 100) : null;
    const dev = target != null && fisik != null ? deviationCategory(target, fisik) : null;
    const melebihi =
      fisik != null && spent != null && contractValue > 0 && (fisik / 100) * contractValue > spent;
    const turun = fisik != null && prevFisik != null && fisik < prevFisik;
    if (fisik != null) prevFisik = fisik;
    const kurangRp =
      melebihi && spent != null ? ceilThousand((fisik! / 100) * contractValue - spent) : 0;
    return {
      ...w,
      target,
      fisik,
      spent,
      keuangan,
      deviation: dev?.deviation ?? null,
      category: dev?.category ?? null,
      status: fisik == null ? "KOSONG" : melebihi ? "MELEBIHI" : turun ? "TURUN" : "OK",
      melebihi,
      turun,
      kurangRp,
      isLastWeek: w.index === lastWeekIndex,
    };
  });
}

/** Baris terakhir (bukan minggu mendatang) yang Fisik-nya terisi. */
export function latestFilledRow(rows: ProgressRow[]): ProgressRow | null {
  for (let i = rows.length - 1; i >= 0; i--) {
    if (rows[i]!.fisik != null) return rows[i]!;
  }
  return null;
}

// ---------- Acuan nota LPJ ----------

export type NotaSuggestion = {
  weekIndex: number;
  start: Date;
  end: Date;
  date: Date;
  amount: number;
};

/** Saran nota LPJ per minggu; nota di minggu k ikut menaikkan keuangan minggu sesudahnya. */
export function notaSuggestions(
  rows: ProgressRow[],
  contractValue: number,
  today: Date,
): NotaSuggestion[] {
  if (!(contractValue > 0)) return [];
  const out: NotaSuggestion[] = [];
  let added = 0;
  for (const r of rows) {
    if (r.isFuture || r.fisik == null || r.spent == null) continue;
    const need = (r.fisik / 100) * contractValue - r.spent - added;
    if (need <= 0) continue;
    const amount = ceilThousand(need);
    added += amount;
    const t = startOfDay(today);
    out.push({
      weekIndex: r.index,
      start: r.start,
      end: r.end,
      date: r.isCurrent && t.getTime() < r.end.getTime() ? t : r.end,
      amount,
    });
  }
  return out;
}

// ---------- Kelengkapan target & pengingat ----------

export function targetCompleteness(rows: ProgressRow[], lastWeekIndex: number) {
  const scope = rows.filter((r) => r.index <= lastWeekIndex);
  const missing = scope.filter((r) => r.target == null).map((r) => r.index);
  const last = scope[scope.length - 1];
  return {
    hasAny: rows.some((r) => r.target != null),
    missing,
    lastIs100: last?.target === 100,
    lastWeekIndex,
  };
}

/** Jumat/Sabtu (dua hari terakhir periode) dan Fisik minggu berjalan masih kosong. */
export function fillReminder(rows: ProgressRow[], today: Date): boolean {
  const day = today.getDay();
  if (day !== 5 && day !== 6) return false;
  const cur = rows.find((r) => r.isCurrent);
  return !!cur && cur.fisik == null;
}

// ---------- Peringatan dini dana ----------

export type EarlyFundNeed = {
  weekIndex: number;
  weekStart: Date;
  target: number;
  deviation: number;
  perkiraanFisik: number;
  danaDibutuhkan: number;
  danaTarget: number;
  kurang: number;
  perlu30: boolean;
};

export function earlyFundNeed(input: {
  rows: ProgressRow[];
  today: Date;
  contractValue: number;
  totalPengambilan: number;
  bankReceivedTotal: number;
  leadDays?: number;
}): EarlyFundNeed | null {
  const { rows, today, contractValue, totalPengambilan, bankReceivedTotal } = input;
  if (!(contractValue > 0) || rows.length === 0) return null;
  const at = startOfDay(addDays(today, input.leadDays ?? LEAD_DAYS)).getTime();
  let idx = rows.findIndex((r) => r.start.getTime() <= at && at <= r.end.getTime());
  if (idx < 0) idx = at > rows[rows.length - 1]!.end.getTime() ? rows.length - 1 : 0;
  let target: number | null = null;
  for (let i = idx; i >= 0; i--) {
    if (rows[i]!.target != null) {
      target = rows[i]!.target;
      break;
    }
  }
  if (target == null) return null;
  const latest = latestFilledRow(rows);
  const deviation = latest?.deviation ?? 0;
  const fisikTerakhir = latest?.fisik ?? 0;
  const perkiraanFisik = round2(Math.min(100, Math.max(fisikTerakhir, target + deviation)));
  const danaDibutuhkan = Math.round((perkiraanFisik / 100) * contractValue);
  const danaTarget = Math.round((target / 100) * contractValue);
  return {
    weekIndex: rows[idx]!.index,
    weekStart: rows[idx]!.start,
    target,
    deviation,
    perkiraanFisik,
    danaDibutuhkan,
    danaTarget,
    kurang: Math.max(0, ceilThousand(danaDibutuhkan - totalPengambilan)),
    perlu30: danaDibutuhkan > bankReceivedTotal,
  };
}

// ---------- Tanda / peringatan ----------

export type AlertLevel = "red" | "orange" | "yellow" | "blue";
export type FundAlert = {
  level: AlertLevel;
  code: string;
  text: string;
  /** Halaman tujuan di menu proyek LPJ. */
  href: "bank" | "progres" | "nota" | null;
};

const LEVEL_ORDER: Record<AlertLevel, number> = { red: 0, orange: 1, yellow: 2, blue: 3 };

export function fundAlerts(input: {
  excluded: boolean;
  standalone: boolean;
  contractValue: number;
  cashBalance: number;
  bankBalance: number;
  bankReceivedTotal: number;
  phase30Received: boolean;
  totalSpend: number;
  latest: ProgressRow | null;
  early: EarlyFundNeed | null;
  notaShortfall: number;
  targets: ReturnType<typeof targetCompleteness> | null;
  fillReminder: boolean;
  start: ResolvedStart;
  formatRp: (n: number) => string;
}): FundAlert[] {
  const a = input;
  if (a.excluded) return [];
  const rp = a.formatRp;
  const who = a.standalone ? "Owner / Admin Proyek perlu meminta dana ke User" : "Owner minta dana ke User";
  const out: FundAlert[] = [];
  const fisik = a.latest?.fisik ?? null;

  if (a.cashBalance < 0) {
    out.push({
      level: "red",
      code: "KAS_MINUS",
      text: `Kas LPJ minus ${rp(-a.cashBalance)} — ${who} (sisa di rekening User ${rp(Math.max(0, a.bankBalance))}).`,
      href: "bank",
    });
    if (-a.cashBalance > a.bankBalance && !a.phase30Received) {
      out.push({
        level: "red",
        code: "BANK_KURANG",
        text: "Sisa dana 70% tidak cukup — perlu pencairan 30% (BA progres 50%).",
        href: "bank",
      });
    }
  }

  if (a.early && a.early.kurang > 0) {
    const e = a.early;
    const devNote =
      e.deviation !== 0
        ? ` Deviasi ${e.deviation > 0 ? "+" : ""}${formatPercent(e.deviation)}: perkiraan fisik ${formatPercent(e.perkiraanFisik)} → ${rp(e.danaDibutuhkan)} (sesuai target ${formatPercent(e.target)} → ${rp(e.danaTarget)}).`
        : "";
    const need30 = e.perlu30 && !a.phase30Received ? " Melebihi dana 70% — siapkan BA 50% / pencairan 30%." : "";
    out.push({
      level: "red",
      code: "DANA_DINI",
      text: `${a.standalone ? "Owner / Admin Proyek: minta" : "Minta"} dana ke User ${rp(e.kurang)} sebelum ${shortDate(e.weekStart)} — target fisik ${formatPercent(e.perkiraanFisik)} minggu ke-${e.weekIndex} butuh dana ${rp(e.danaDibutuhkan)}, tenggang ${LEAD_DAYS} hari.${devNote}${need30}`,
      href: "bank",
    });
  }

  if (a.start.check === "SEBELUM_PENGAMBILAN") {
    out.push({
      level: "red",
      code: "MULAI_SEBELUM_AMBIL",
      text: "Tanggal mulai pekerjaan sebelum Pengambilan Ke-1 — perbaiki di Progres Fisik.",
      href: "progres",
    });
  }

  if (a.latest?.category === "KRITIS") {
    out.push({
      level: "red",
      code: "KRITIS",
      text: `Deviasi ${formatPercent(a.latest.deviation)} (kritis) minggu ke-${a.latest.index}.`,
      href: "progres",
    });
  }

  if (a.notaShortfall > 0) {
    out.push({
      level: "orange",
      code: "NOTA_LPJ",
      text: `Fisik melebihi keuangan — tambah nota LPJ ± ${rp(a.notaShortfall)}.`,
      href: "nota",
    });
  }

  if (fisik != null && fisik >= 100 && a.contractValue > 0 && a.totalSpend < a.contractValue) {
    const keu = round2((a.totalSpend / a.contractValue) * 100);
    out.push({
      level: "orange",
      code: "SISA_SPK",
      text: `Fisik 100% tetapi keuangan ${formatPercent(keu)} — sisa SPK ${rp(a.contractValue - a.totalSpend)} harus dinotakan.`,
      href: "nota",
    });
  }

  if (
    !a.phase30Received &&
    a.bankReceivedTotal > 0 &&
    a.contractValue > 0 &&
    a.bankBalance < a.contractValue * LOW_BANK_RATIO
  ) {
    out.push({
      level: "yellow",
      code: "BANK_HAMPIR_HABIS",
      text: `Dana 70% hampir habis (sisa di rekening User ${rp(Math.max(0, a.bankBalance))})${fisik == null || fisik < 50 ? " — kejar progres fisik 50%" : ""}.`,
      href: "progres",
    });
  }

  if (a.start.check === "TERLAMBAT") {
    out.push({
      level: "yellow",
      code: "MULAI_TERLAMBAT",
      text: `Mulai ${a.start.daysAfterPengambilan} hari setelah Pengambilan Ke-1.`,
      href: "progres",
    });
  }

  if (a.start.date) {
    if (a.fillReminder) {
      out.push({ level: "yellow", code: "ISI_PROGRES", text: "Progres minggu ini belum diisi.", href: "progres" });
    }
    if (a.targets && !a.targets.hasAny) {
      out.push({
        level: "yellow",
        code: "TARGET_KOSONG",
        text: "Isi target fisik agar peringatan dana aktif.",
        href: "progres",
      });
    } else if (a.targets && a.targets.missing.length > 0) {
      out.push({
        level: "yellow",
        code: "TARGET_BELUM_LENGKAP",
        text: `Target belum lengkap s.d. minggu ke-${a.targets.lastWeekIndex} (${a.targets.missing.length} minggu kosong).`,
        href: "progres",
      });
    } else if (a.targets && !a.targets.lastIs100) {
      out.push({
        level: "yellow",
        code: "TARGET_AKHIR",
        text: "Target minggu terakhir belum 100%.",
        href: "progres",
      });
    }
  }

  if (fisik != null && fisik >= 100) {
    out.push({
      level: "blue",
      code: "BA_SERAH_TERIMA",
      text: "Fisik 100% — buat BA serah terima / LPJ akhir.",
      href: "progres",
    });
  } else if (fisik != null && fisik >= 50 && !a.phase30Received) {
    out.push({
      level: "blue",
      code: "SIAP_BA50",
      text: "Fisik 50% tercapai — AdminOK buat Berita Acara 50% untuk mencairkan 30%.",
      href: "progres",
    });
  }

  return out.sort((x, y) => LEVEL_ORDER[x.level] - LEVEL_ORDER[y.level]);
}
