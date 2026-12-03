/**
 * Dana talangan LPJ — baris virtual BKU/BKT dari ProjectCashLoan APPROVED.
 * Posisi: mutasi pertama di bulan pinjaman. Pengembalian adaptif setelah
 * Pengambilan Ke-N hanya jika sisa bulan tidak minus lagi (boleh parsial).
 */

export const DANA_TALANGAN_PREFIX = "Dana talangan";
export const PENGEMBALIAN_DANA_TALANGAN = "Pengembalian dana talangan";

export type CashLoanBookInput = {
  id: string;
  date: Date;
  amount: number;
  agreementNo: string;
};

export type TalanganOutstanding = {
  loanId: string;
  agreementNo: string;
  remaining: number;
};

export function isPengambilanIncome(description: string | null | undefined): boolean {
  return /^Pengambilan Ke-\d+/i.test(String(description ?? "").trim());
}

export function isDanaTalanganIncome(description: string | null | undefined): boolean {
  return String(description ?? "").startsWith(DANA_TALANGAN_PREFIX);
}

export function danaTalanganDescription(agreementNo: string): string {
  const no = agreementNo.trim() || "-";
  return `${DANA_TALANGAN_PREFIX} (${no})`;
}

export function pengembalianDescription(agreementNo: string): string {
  const no = agreementNo.trim() || "-";
  return `${PENGEMBALIAN_DANA_TALANGAN} (${no})`;
}

/**
 * Gabung beberapa slice pengembalian (multi pinjaman outstanding) jadi 1 baris tampilan.
 * State outstanding tetap diubah per slice di repayTalanganAmount; ini hanya untuk uraian BKU/BKT.
 */
export function mergePengembalianSlices(
  slices: Array<{ loanId: string; agreementNo: string; amount: number }>,
): { amount: number; description: string } | null {
  if (slices.length === 0) return null;
  const amount = slices.reduce((s, x) => s + Math.round(x.amount), 0);
  if (amount <= 0) return null;
  if (slices.length === 1) {
    return {
      amount,
      description: pengembalianDescription(slices[0].agreementNo),
    };
  }
  return {
    amount,
    description: `${PENGEMBALIAN_DANA_TALANGAN} (gabungan)`,
  };
}

/** Kunci hari kalender lokal (abaikan jam) untuk sort BKU/BKT. */
export function calendarDayKey(d: Date): number {
  return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
}

/**
 * Urutan dalam hari yang sama: Dana talangan dulu, lalu penerimaan lain, lalu pengeluaran.
 */
export function sameDayTalanganRank(opts: {
  type: "INCOME" | "EXPENSE";
  description?: string | null;
}): number {
  if (opts.type === "INCOME" && isDanaTalanganIncome(opts.description)) return 0;
  if (opts.type === "INCOME") return 1;
  return 2;
}

export type TalanganCashEvent = {
  type: "INCOME" | "EXPENSE";
  amount: number;
  description?: string | null;
};

const JUTA = 1_000_000;

export function floorToJuta(n: number): number {
  return Math.max(0, Math.floor(Math.round(n) / JUTA) * JUTA);
}

/**
 * Batas pengembalian aman: jika repay R sekarang, semua saldo sisa bulan turun R.
 * Agar tidak minus lagi, R ≤ min saldo sepanjang sisa bulan (tanpa repay).
 */
export function maxSafeRepayBudget(
  balanceAfterPengambilan: number,
  remainingEvents: TalanganCashEvent[],
): number {
  let bal = Math.round(balanceAfterPengambilan);
  let minBal = bal;
  for (const ev of remainingEvents) {
    const amt = Math.round(ev.amount);
    bal += ev.type === "INCOME" ? amt : -amt;
    if (bal < minBal) minBal = bal;
  }
  return Math.max(0, Math.min(Math.round(balanceAfterPengambilan), Math.floor(minBal)));
}

/** Sisa pinjaman FIFO. */
export function repayTalanganAmount(
  outstanding: TalanganOutstanding[],
  balanceAfterIncome: number,
): { repayTotal: number; slices: Array<{ loanId: string; agreementNo: string; amount: number }> } {
  let budget = Math.max(0, Math.floor(balanceAfterIncome));
  let repayTotal = 0;
  const slices: Array<{ loanId: string; agreementNo: string; amount: number }> = [];
  for (const row of outstanding) {
    if (budget <= 0) break;
    if (row.remaining <= 0) continue;
    const take = Math.min(row.remaining, budget);
    if (take <= 0) continue;
    row.remaining -= take;
    budget -= take;
    repayTotal += take;
    slices.push({ loanId: row.loanId, agreementNo: row.agreementNo, amount: take });
  }
  // drop fully repaid from front
  while (outstanding.length > 0 && outstanding[0].remaining <= 0) {
    outstanding.shift();
  }
  return { repayTotal, slices };
}

/**
 * Budget pengembalian: aman untuk sisa bulan; partial dibagi rata per sisa
 * Pengambilan. **Selalu** kelipatan jutaan (1× maupun gabungan, semua proyek).
 * Sisa debu < 1 jt tidak dibuatkan baris pengembalian (dihapus di repayTalanganAmountSafe).
 */
export function computeSafeRepayBudget(
  outstandingTotal: number,
  balanceAfterPengambilan: number,
  remainingEvents: TalanganCashEvent[],
): number {
  const safe = maxSafeRepayBudget(balanceAfterPengambilan, remainingEvents);
  const owed = Math.max(0, Math.round(outstandingTotal));
  if (safe <= 0 || owed <= 0) return 0;

  let raw: number;
  if (safe >= owed) {
    raw = owed;
  } else {
    const futurePeng = remainingEvents.filter(
      (e) => e.type === "INCOME" && isPengambilanIncome(e.description),
    ).length;
    const nSlots = Math.max(2, 1 + futurePeng);
    let share = floorToJuta(owed / nSlots);
    if (share <= 0) share = floorToJuta(safe);
    raw = Math.min(safe, share, owed);
  }

  // Hanya kelipatan jutaan — tidak ada pengembalian pecahan.
  return Math.min(floorToJuta(raw), floorToJuta(owed), floorToJuta(safe));
}

/** Hapus sisa outstanding < 1 jt agar tidak muncul baris pengembalian pecahan. */
export function writeOffSubJutaDust(outstanding: TalanganOutstanding[]): void {
  for (const row of outstanding) {
    if (row.remaining > 0 && row.remaining < JUTA) row.remaining = 0;
  }
  while (outstanding.length > 0 && outstanding[0]!.remaining <= 0) {
    outstanding.shift();
  }
}

/**
 * Pengembalian adaptif; budget selalu bulat jutaan (berlaku semua proyek).
 */
export function repayTalanganAmountSafe(
  outstanding: TalanganOutstanding[],
  balanceAfterPengambilan: number,
  remainingEvents: TalanganCashEvent[],
): { repayTotal: number; slices: Array<{ loanId: string; agreementNo: string; amount: number }> } {
  writeOffSubJutaDust(outstanding);
  const outstandingTotal = outstanding.reduce(
    (s, r) => s + Math.max(0, Math.round(r.remaining)),
    0,
  );
  const budget = computeSafeRepayBudget(
    outstandingTotal,
    balanceAfterPengambilan,
    remainingEvents,
  );
  if (budget <= 0 || outstanding.length === 0) {
    writeOffSubJutaDust(outstanding);
    return { repayTotal: 0, slices: [] };
  }
  const result = repayTalanganAmount(outstanding, budget);
  writeOffSubJutaDust(outstanding);
  // Pertahanan: slice hanya kelipatan jutaan
  const slices = result.slices
    .map((s) => ({ ...s, amount: floorToJuta(s.amount) }))
    .filter((s) => s.amount > 0);
  const repayTotal = slices.reduce((s, x) => s + x.amount, 0);
  return { repayTotal, slices };
}

/**
 * Perkiraan nominal talangan: peak defisit kas (CASH, tanpa pencairan Mandor)
 * dari awal bulan sampai sebelum pengambilan berikutnya / akhir bulan.
 */
export function suggestTalanganAmount(opts: {
  openingCash: number;
  /** Mutasi tunai kronologis (sudah difilter CASH / skip mandor disbursement). */
  cashEvents: Array<{ date: Date; type: "INCOME" | "EXPENSE"; amount: number; description?: string }>;
  year: number;
  month: number;
}): number {
  const { openingCash, cashEvents, year, month } = opts;
  const monthStart = new Date(year, month - 1, 1).getTime();
  const monthEnd = new Date(year, month, 0, 23, 59, 59, 999).getTime();

  let bal = openingCash;
  // Apply events before this month
  for (const ev of cashEvents) {
    const t = ev.date.getTime();
    if (t >= monthStart) break;
    const amt = Math.round(ev.amount);
    bal += ev.type === "INCOME" ? amt : -amt;
  }

  let peakNeed = bal < 0 ? -bal : 0;
  for (const ev of cashEvents) {
    const t = ev.date.getTime();
    if (t < monthStart) continue;
    if (t > monthEnd) break;
    const amt = Math.round(ev.amount);
    if (ev.type === "INCOME") {
      bal += amt;
      if (isPengambilanIncome(ev.description)) {
        // Stop di pengambilan pertama bulan ini (1 saran / bulan).
        break;
      }
    } else {
      bal -= amt;
      if (bal < 0) peakNeed = Math.max(peakNeed, -bal);
    }
  }

  return Math.max(0, Math.round(peakNeed));
}

/** Saldo kas sebelum bulan `year/month` dari event CASH. */
export function cashBalanceBeforeMonth(
  openingCash: number,
  cashEvents: Array<{ date: Date; type: "INCOME" | "EXPENSE"; amount: number }>,
  year: number,
  month: number,
): number {
  const monthStart = new Date(year, month - 1, 1).getTime();
  let bal = openingCash;
  for (const ev of cashEvents) {
    if (ev.date.getTime() >= monthStart) break;
    const amt = Math.round(ev.amount);
    bal += ev.type === "INCOME" ? amt : -amt;
  }
  return bal;
}

export type CashFlowEvent = {
  date: Date;
  type: "INCOME" | "EXPENSE";
  amount: number;
  description?: string;
};

export type ExistingLoanForSuggest = {
  year: number;
  month: number;
  date: Date;
  amount: number;
  agreementNo?: string;
  id?: string;
};

export type MonthTalanganSuggestion = {
  year: number;
  month: number;
  openingBefore: number;
  /** Selalu diisi angka (boleh 0). */
  suggestedAmount: number;
  existingAmount: number | null;
  existingDate: string | null;
  existingStatus: "DRAFT" | "APPROVED" | null;
  existingLoanId: string | null;
};

function ymKey(year: number, month: number) {
  return year * 100 + month;
}

function monthRangeFromEvents(
  events: CashFlowEvent[],
  now = new Date(),
): Array<{ year: number; month: number }> {
  if (events.length === 0) {
    return [{ year: now.getFullYear(), month: now.getMonth() + 1 }];
  }
  const first = events[0].date;
  const last = events[events.length - 1].date;
  let y = first.getFullYear();
  let m = first.getMonth() + 1;
  const endKey = Math.max(
    ymKey(last.getFullYear(), last.getMonth() + 1),
    ymKey(now.getFullYear(), now.getMonth() + 1),
  );

  const out: Array<{ year: number; month: number }> = [];
  while (ymKey(y, m) <= endKey) {
    out.push({ year: y, month: m });
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  }
  return out;
}

type WalkEvent = CashFlowEvent & { _loan?: boolean };

function walkMonthWithRepay(opts: {
  openingBal: number;
  outstanding: TalanganOutstanding[];
  events: WalkEvent[];
  trackPeak: boolean;
  /** Abaikan baris loan saat hitung peak (saran), tapi tetap bisa di-apply di pass lain. */
  ignoreLoanForPeak?: boolean;
  /**
   * Untuk rekomendasi berantai: pinjaman menambah kas tanpa auto-pengembalian
   * di pengambilan, supaya surplus terbawa ke bulan berikutnya.
   * BKU/BKT tetap memakai repay (flag ini false / default).
   */
  skipRepay?: boolean;
}): { bal: number; outstanding: TalanganOutstanding[]; peakNeed: number } {
  let bal = opts.openingBal;
  const outstanding = opts.outstanding.map((o) => ({ ...o }));
  let peakNeed = bal < 0 ? -bal : 0;

  const sorted = [...opts.events].sort((a, b) => {
    const dt = a.date.getTime() - b.date.getTime();
    if (dt !== 0) return dt;
    const rank = (e: WalkEvent) => {
      if (e.type === "INCOME" && e._loan) return 0;
      if (e.type === "INCOME") return 1;
      return 2;
    };
    return rank(a) - rank(b);
  });

  for (const ev of sorted) {
    const amt = Math.round(ev.amount);
    if (ev.type === "INCOME") {
      if (ev._loan && opts.ignoreLoanForPeak) {
        // lewati loan di pass saran
        continue;
      }
      bal += amt;
      if (ev._loan) {
        outstanding.push({
          loanId: String(ev.description ?? "loan"),
          agreementNo: String(ev.description ?? "-"),
          remaining: amt,
        });
      } else if (
        !opts.skipRepay &&
        isPengambilanIncome(ev.description) &&
        outstanding.length > 0
      ) {
        const { slices } = repayTalanganAmount(outstanding, bal);
        for (const s of slices) bal -= s.amount;
      }
    } else {
      bal -= amt;
      if (opts.trackPeak && bal < 0) peakNeed = Math.max(peakNeed, -bal);
    }
  }

  return { bal, outstanding, peakNeed: Math.max(0, Math.round(peakNeed)) };
}

/**
 * Rekomendasi per bulan berjalan. Nilai suggestedAmount selalu diisi.
 * Pinjaman tersimpan di bulan sebelumnya ikut disimulasikan (berantai).
 */
export function listTalanganMonthSuggestions(opts: {
  openingCash: number;
  events: CashFlowEvent[];
  existingLoans: Array<
    ExistingLoanForSuggest & {
      status?: "DRAFT" | "APPROVED";
      id?: string;
    }
  >;
  now?: Date;
}): MonthTalanganSuggestion[] {
  const now = opts.now ?? new Date();
  const events = [...opts.events].sort(
    (a, b) => a.date.getTime() - b.date.getTime(),
  );
  const months = monthRangeFromEvents(events, now);
  const loanByYm = new Map(
    opts.existingLoans.map((l) => [ymKey(l.year, l.month), l] as const),
  );

  let bal = opts.openingCash;
  let outstanding: TalanganOutstanding[] = [];
  const results: MonthTalanganSuggestion[] = [];

  for (const { year, month } of months) {
    const monthStart = new Date(year, month - 1, 1).getTime();
    const monthEnd = new Date(year, month, 0, 23, 59, 59, 999).getTime();
    const monthEvents: WalkEvent[] = events
      .filter((e) => {
        const t = e.date.getTime();
        return t >= monthStart && t <= monthEnd;
      })
      .map((e) => ({ ...e }));

    const existing = loanByYm.get(ymKey(year, month));
    if (existing && existing.amount > 0) {
      monthEvents.push({
        date: existing.date,
        type: "INCOME",
        amount: existing.amount,
        description: existing.agreementNo ?? `loan-${year}-${month}`,
        _loan: true,
      });
    }

    const openingBefore = bal;

    // Saran: peak tanpa loan bulan ini; pinjaman sebelumnya tetap di kas (tanpa repay)
    const suggestWalk = walkMonthWithRepay({
      openingBal: bal,
      outstanding,
      events: monthEvents,
      trackPeak: true,
      ignoreLoanForPeak: true,
      skipRepay: true,
    });

    // State lanjut: pakai loan bulan ini jika ada; surplus terbawa ke bulan berikutnya
    const chainWalk = walkMonthWithRepay({
      openingBal: bal,
      outstanding,
      events: monthEvents,
      trackPeak: false,
      ignoreLoanForPeak: false,
      skipRepay: true,
    });

    results.push({
      year,
      month,
      openingBefore,
      suggestedAmount: suggestWalk.peakNeed,
      existingAmount: existing ? existing.amount : null,
      existingDate: existing
        ? `${existing.date.getFullYear()}-${String(existing.date.getMonth() + 1).padStart(2, "0")}-${String(existing.date.getDate()).padStart(2, "0")}`
        : null,
      existingStatus: existing?.status ?? null,
      existingLoanId: existing?.id ?? null,
    });

    bal = chainWalk.bal;
    outstanding = chainWalk.outstanding;
  }

  return results;
}
