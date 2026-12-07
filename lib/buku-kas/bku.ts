/**
 * Builder Buku Kas Umum — format resmi (pemasukan | pengeluaran berdampingan).
 * Pengeluaran mirip Excel: Status / Qty / Sat / Uraian + No. Bukti BKK.n + Jenis Biaya,
 * plus baris terima/bayar pajak di akhir bulan.
 */

import type { BankMonthBlock } from "@/lib/buku-kas/bank";
import { resolveExpenseLinesForCashBook } from "@/lib/buku-kas/labor-summary";
import {
  isDanaPengelolaanText,
  rewriteCashBookUraian,
} from "@/lib/lpj/jasa-labels";
import { computeVoucherTax } from "@/lib/lpj/tax-compliance";
import { bkuNoteFor } from "@/lib/lpj/bku-notes";
import type { TaxLineResult } from "@/lib/lpj/tax-compliance";
import {
  bookExpenseAmount,
  formatRatePctLabel,
  parseRatePct,
  ppnBookMode,
  scaleLineAmountToBook,
  shouldWriteBayarPpn,
  shouldWriteTerimaPph010,
  shouldWriteTerimaPpn,
  DEFAULT_INCLUSIVE_PPN_RATE_PCT,
  DEFAULT_INCLUSIVE_PPH_RATE_PCT,
} from "@/lib/lpj/faktur-ppn";
import {
  DANA_TALANGAN_PREFIX,
  calendarDayKey,
  danaTalanganDescription,
  isDanaTalanganIncome,
  isPengambilanIncome,
  mergePengembalianSlices,
  repayTalanganAmountSafe,
  sameDayTalanganRank,
  type CashLoanBookInput,
  type TalanganOutstanding,
} from "@/lib/buku-kas/dana-talangan";
import { expandRemainingLedgerToTalanganLookAheadEvents } from "@/lib/buku-kas/talangan-lookahead-events";

function uraian(text: string | null | undefined, fallback: string) {
  return rewriteCashBookUraian(text?.trim() || fallback);
}

/** Kode Jenis Biaya di kolom pengeluaran BKU. */
export type BkuCostType = "A" | "B" | "C" | "D" | "";

export type BkuExpenseLineInput = {
  description: string;
  quantity?: number | null;
  unit?: string | null;
  amount: number;
  kind?: "MATERIAL" | "LABOR" | string;
  isMaterialAlam?: boolean;
};

export type BkuLedgerTx = {
  id?: string;
  date: Date;
  description: string;
  type: "INCOME" | "EXPENSE";
  amount: number;
  /** Laporan Mandor — dipecah ke baris BKK; ikut potong saldo kas di BKU LPJ. */
  isMandorExpense?: boolean;
  /** PENDING/REJECTED disaring di loadLpjBooks; di sini hanya sisa guard pajak. */
  breakdownStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  /** Harga struk sudah termasuk PPN — DPP di taxBaseAmount. */
  priceIncludesPpn?: boolean;
  taxBaseAmount?: number | null;
  /** Kode e-Faktur PPN: "010" | "020". null + inklusif = legacy. */
  fakturPpnCode?: string | null;
  /** Tarif PPN/PPh % untuk mode 010. */
  inclusivePpnRatePct?: number | null;
  inclusivePphRatePct?: number | null;
  /** Mode 010: true = PPh include (tidak menambah total). */
  inclusivePphIncluded?: boolean | null;
  /** SIPLAH: PPh 0,5% include (Terima+Bayar netto 0). */
  isSiplah?: boolean | null;
  /** NEGERI | SWASTA — swasta tanpa PPh material di BKU. */
  schoolOwnership?: string | null;
  /** Pencairan ke Mandor — tidak ditampilkan di BKU (hindari dobel dengan nota). */
  isMandorDisbursement?: boolean;
  /** Pembayaran pajak (dari kewajiban) — baris isTaxRow, tanpa hitung ulang. */
  isTaxPayment?: boolean;
  isMaterialAlam?: boolean;
  /** Sumber kas CASH — BKU LPJ hanya mutasi tunai (sama BKT); Bank tidak potong sisa BKU. */
  cashSourceType?: string;
  categoryName: string;
  /** Nomor minggu gaji — untuk ringkas uraian LABOR di BKU. */
  laborWeekIndex?: number | null;
  laborPeriodStart?: Date | null;
  laborPeriodEnd?: Date | null;
  /** Nama toko / penerima (kolom Catatan BKU Format 2). */
  breakdownVendor?: string | null;
  expenseLines?: BkuExpenseLineInput[];
};

export type BkuSideRow = {
  date: Date | null;
  description: string;
  amount: number;
  proofNo?: string;
  costType?: BkuCostType;
  /** Beli | Bayar Ongkos | Jasa | … */
  status?: string;
  quantity?: number | null;
  unit?: string | null;
  /** Baris pajak / ringkasan — bukan item belanja. */
  isTaxRow?: boolean;
  /** Material alam — dipakai ringkasan BKU Template. */
  isMaterialAlam?: boolean;
  /** Kolom Catatan (baris No. Bukti): nama toko / keterangan kuitansi / surat tugas. */
  note?: string;
  /** Transaksi sumber baris No. Bukti (untuk ubah Catatan). */
  txId?: string;
};

export type BkuMonthBlock = {
  year: number;
  month: number;
  /** Urutan bulan pembukuan (1-based). */
  monthIndex: number;
  title: string;
  periodStart: Date;
  periodEnd: Date;
  incomes: BkuSideRow[];
  expenses: BkuSideRow[];
  totalIncome: number;
  totalExpense: number;
  /** Saldo Bank di akhir bulan (dari Buku Bank). */
  bankBalance: number;
  /** Saldo Kas Tunai di akhir bulan. */
  cashBalance: number;
  /** bankBalance + cashBalance */
  totalBalance: number;
};

export const BKU_COST_TYPE_NOTES: Array<{ code: BkuCostType; label: string }> =
  [
    { code: "A", label: 'Kelompok "Upah"' },
    { code: "B", label: 'Kelompok "Bahan/Material"' },
    { code: "C", label: 'Kelompok "Alat"' },
    { code: "D", label: 'Kelompok "Biaya Operasional/Admin"' },
  ];

/** Petakan nama kategori / kind baris → kode Jenis Biaya A–D. */
export function mapExpenseCostType(
  categoryName: string,
  kind?: string | null,
): BkuCostType {
  if (isDanaPengelolaanText(categoryName)) return "D";
  if (kind === "LABOR") return "A";
  if (kind === "MATERIAL") return "B";
  const n = categoryName.trim().toLowerCase();
  if (!n) return "D";
  if (/upah|tenaga|labor|gaji|hok|pekerja|wages|pengawasan/.test(n)) return "A";
  if (/material|bahan/.test(n)) return "B";
  if (/alat|equipment|sewa\s*alat/.test(n)) return "C";
  if (/belanja\s*mandor/.test(n)) return "B";
  return "D";
}

/** Nota tanpa pecah isi: tebak upah dari teks, kecuali Dana Pengelolaan (selalu kode D). */
export function cashBookKindHint(
  categoryName: string | null | undefined,
  description: string,
): "LABOR" | undefined {
  if (isDanaPengelolaanText(categoryName ?? "")) return undefined;
  return /upah|pekerja|gaji/i.test(`${categoryName ?? ""} ${description}`)
    ? "LABOR"
    : undefined;
}

export function formatBkuQty(qty: number | null | undefined) {
  if (qty == null || Number.isNaN(qty)) return "";
  return new Intl.NumberFormat("id-ID", {
    maximumFractionDigits: 0,
  }).format(Math.round(qty));
}

/** Status kolom pengeluaran BKU/BKT. */
export function cashBookLineStatus(
  kind: string | undefined,
  description: string,
  categoryName?: string | null,
): string {
  if (kind === "LABOR") return "Bayar Ongkos";
  const blob = `${description} ${categoryName ?? ""}`.trim();
  // Dana pengelolaan / ke sekolah
  if (isDanaPengelolaanText(blob)) return "Pengeluaran";
  // Jasa perencana / Pengawas → status khusus (sebelum aturan "Bayar" umum)
  if (/perencana|pengawas/i.test(blob) && !/pengelolaan/i.test(blob)) {
    return "Bayar jasa";
  }
  if (/^bayar\b/i.test(blob)) return "Bayar";
  if (/^jasa\b/i.test(blob)) return "Jasa";
  return "Beli";
}

function monthKey(d: Date) {
  return d.getFullYear() * 100 + (d.getMonth() + 1);
}

function monthTitle(year: number, month: number) {
  return new Date(year, month - 1, 1).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
}

function bankBalanceAtMonth(
  bankBlocks: BankMonthBlock[],
  year: number,
  month: number,
): number {
  if (bankBlocks.length === 0) return 0;
  const key = year * 100 + month;
  let last = 0;
  for (const b of bankBlocks) {
    const bk = b.year * 100 + b.month;
    if (bk > key) break;
    last = b.closingBalance;
    if (bk === key) break;
  }
  const firstKey = bankBlocks[0].year * 100 + bankBlocks[0].month;
  if (key < firstKey) return 0;
  return last;
}

type PendingTax = {
  date: Date;
  buktiNo: string;
  tax: TaxLineResult;
  priceIncludesPpn?: boolean;
  fakturPpnCode?: string | null;
  inclusivePpnRatePct?: number | null;
  inclusivePphRatePct?: number | null;
  inclusivePphIncluded?: boolean | null;
  isSiplah?: boolean | null;
};

function ppnPayLabel(p: PendingTax): string {
  if (ppnBookMode(p) === "010") {
    const pct = formatRatePctLabel(
      parseRatePct(p.inclusivePpnRatePct, DEFAULT_INCLUSIVE_PPN_RATE_PCT),
    );
    return `Bayar Pajak PPN (${pct}) ${p.buktiNo}`;
  }
  return `Bayar Pajak PPN (11%) ${p.buktiNo}`;
}

function pphPayLabel(p: PendingTax): string {
  if (p.isSiplah) {
    const pct = formatRatePctLabel(
      parseRatePct(p.inclusivePphRatePct, 0.5),
    );
    return `Bayar Pajak PPH (${pct}, include) ${p.buktiNo}`;
  }
  if (ppnBookMode(p) === "010") {
    const pct = formatRatePctLabel(
      parseRatePct(p.inclusivePphRatePct, DEFAULT_INCLUSIVE_PPH_RATE_PCT),
    );
    const tag = p.inclusivePphIncluded === true ? ", include" : "";
    return `Bayar Pajak PPH (${pct}${tag}) ${p.buktiNo}`;
  }
  return `Bayar Pajak PPH (1,5%) ${p.buktiNo}`;
}

function emptyBkuRow(): BkuSideRow {
  return { date: null, description: "", amount: 0 };
}

function padSide(rows: BkuSideRow[], len: number) {
  while (rows.length < len) rows.push(emptyBkuRow());
}

/** Baris bayar pajak di sisi pengeluaran (setelah nota). */
function pushTaxPayRows(
  p: PendingTax,
  expenses: BkuSideRow[],
  totals: { totalExpense: number; monthCashDelta: number },
) {
  if (p.tax.kind === "PPH_21") {
    expenses.push({
      date: p.date,
      description: `Bayar PPh Pasal 21 (5%) ${p.buktiNo}`,
      amount: p.tax.pph,
      proofNo: "",
      costType: "",
      status: "",
      isTaxRow: true,
    });
    totals.totalExpense += p.tax.pph;
    totals.monthCashDelta -= p.tax.pph;
    return;
  }

  if (p.tax.kind === "PPN_PPH") {
    if (
      p.tax.ppn > 0 &&
      shouldWriteBayarPpn({
        priceIncludesPpn: p.priceIncludesPpn,
        fakturPpnCode: p.fakturPpnCode,
      })
    ) {
      expenses.push({
        date: p.date,
        description: ppnPayLabel(p),
        amount: p.tax.ppn,
        proofNo: "",
        costType: "",
        status: "",
        isTaxRow: true,
      });
      totals.totalExpense += p.tax.ppn;
      totals.monthCashDelta -= p.tax.ppn;
    }
    if (p.tax.pph > 0) {
      expenses.push({
        date: p.date,
        description: pphPayLabel(p),
        amount: p.tax.pph,
        proofNo: "",
        costType: "",
        status: "",
        isTaxRow: true,
      });
      totals.totalExpense += p.tax.pph;
      totals.monthCashDelta -= p.tax.pph;
    }
  }
}

/**
 * Susun BKU per bulan dari transaksi ledger + saldo bank (opsional).
 * - Nota Mandor dipecah per baris bahan/upah (No. Bukti BKK.n berkelompok).
 * - Pajak: terima PPh Pasal 21 di pemasukan; PPN inklusif (pemungut) juga Terima PPN;
 *   bayar PPN/PPH/PPh 21 di pengeluaran. Tanpa include → langsung Bayar PPN+PPh.
 */
export function buildBkuMonthBlocks(
  txs: BkuLedgerTx[],
  options?: {
    openingCashBalance?: number;
    bankBlocks?: BankMonthBlock[];
    /**
     * true/default = baris pajak virtual langsung setelah nota (potong kas BKU).
     * false = hanya lewat isTaxPayment (uji alur bayar terpisah).
     */
    immediateTaxCash?: boolean;
    /** Pinjaman APPROVED — baris Dana talangan + pengembalian setelah Pengambilan. */
    cashLoans?: CashLoanBookInput[];
  },
): BkuMonthBlock[] {
  const openingCash = options?.openingCashBalance ?? 0;
  const bankBlocks = options?.bankBlocks ?? [];
  const immediateTaxCash = options?.immediateTaxCash !== false;
  const cashLoans = options?.cashLoans ?? [];

  const loanTxs: BkuLedgerTx[] = cashLoans
    .filter((l) => l.amount > 0)
    .map((l) => ({
      id: l.id,
      date: l.date,
      description: danaTalanganDescription(l.agreementNo),
      type: "INCOME" as const,
      amount: Math.round(l.amount),
      categoryName: "Dana talangan",
      cashSourceType: "CASH",
      isTaxPayment: true,
    }));

  const sorted = [...txs, ...loanTxs]
    .filter((tx) => !tx.isMandorDisbursement)
    // Hindari dobel: bukti bayar pajak tidak masuk BKU jika pajak virtual sudah potong kas
    // Kecuali baris dana talangan (isTaxPayment + prefix) yang sengaja di-inject.
    .filter((tx) => {
      if (immediateTaxCash && tx.isTaxPayment) {
        return String(tx.description ?? "").startsWith(DANA_TALANGAN_PREFIX);
      }
      return true;
    })
    .filter((tx) => {
      // Prefer sumber CASH; jika flag tidak ada, ikutkan (data uji / legacy)
      if (!tx.cashSourceType) return true;
      return tx.cashSourceType === "CASH";
    })
    .sort((a, b) => {
      const dk = calendarDayKey(a.date) - calendarDayKey(b.date);
      if (dk !== 0) return dk;
      return (
        sameDayTalanganRank({ type: a.type, description: a.description }) -
        sameDayTalanganRank({ type: b.type, description: b.description })
      );
    });

  const months = new Map<number, BkuLedgerTx[]>();
  for (const tx of sorted) {
    const k = monthKey(tx.date);
    const list = months.get(k) ?? [];
    list.push(tx);
    months.set(k, list);
  }

  const keys = [...months.keys()].sort((a, b) => a - b);
  if (keys.length === 0) {
    if (!openingCash && bankBlocks.length === 0) return [];
    if (bankBlocks.length > 0) {
      keys.push(bankBlocks[0].year * 100 + bankBlocks[0].month);
    } else {
      const now = new Date();
      keys.push(now.getFullYear() * 100 + (now.getMonth() + 1));
    }
  }

  let cashCarry = openingCash;
  let bkkSeq = 0;
  const blocks: BkuMonthBlock[] = [];
  const talanganOut: TalanganOutstanding[] = [];

  for (const key of keys) {
    const year = Math.floor(key / 100);
    const month = key % 100;
    const periodStart = new Date(year, month - 1, 1);
    const periodEnd = new Date(year, month, 0);
    const list = months.get(key) ?? [];

    const incomes: BkuSideRow[] = [];
    const expenses: BkuSideRow[] = [];

    if (blocks.length > 0 || cashCarry !== 0) {
      incomes.push({
        date: periodStart,
        description: "Sisa Dana Bulan Lalu",
        amount: cashCarry,
      });
    }

    const totals = {
      totalIncome: incomes.reduce((s, r) => s + r.amount, 0),
      totalExpense: 0,
      monthCashDelta: 0,
    };

    for (let ti = 0; ti < list.length; ti++) {
      const tx = list[ti];
      const amount = Math.round(tx.amount);

      if (tx.type === "INCOME") {
        const desc = String(tx.description ?? "");
        const isTalangan = isDanaTalanganIncome(desc);
        incomes.push({
          date: tx.date,
          description: isTalangan ? desc : uraian(tx.description, "Penerimaan"),
          amount,
          isTaxRow: Boolean(tx.isTaxPayment) || isTalangan,
        });
        totals.totalIncome += amount;
        totals.monthCashDelta += amount;
        padSide(expenses, incomes.length);

        if (isTalangan) {
          const m = /\(([^)]+)\)\s*$/.exec(desc);
          talanganOut.push({
            loanId: tx.id ?? desc,
            agreementNo: m?.[1]?.trim() || "-",
            remaining: amount,
          });
        }

        if (isPengambilanIncome(desc) && talanganOut.length > 0) {
          const bal = cashCarry + totals.monthCashDelta;
          // Look-ahead = kas nyata sisa bulan (DPP + Terima/Bayar pajak),
          // supaya pengembalian parsial dan akhir bulan tidak minus.
          const remainingEvents = expandRemainingLedgerToTalanganLookAheadEvents(
            list.slice(ti + 1),
            { immediateTaxCash },
          );
          const { slices } = repayTalanganAmountSafe(
            talanganOut,
            bal,
            remainingEvents,
          );
          const merged = mergePengembalianSlices(slices);
          if (merged) {
            expenses.push({
              date: tx.date,
              description: merged.description,
              amount: merged.amount,
              proofNo: "",
              costType: "",
              status: "Bayar",
              isTaxRow: true,
            });
            totals.totalExpense += merged.amount;
            totals.monthCashDelta -= merged.amount;
            padSide(incomes, expenses.length);
          }
        }
        continue;
      }

      // Pembayaran pajak: tanpa No. BKK / tanpa hitung pajak ulang
      if (tx.isTaxPayment) {
        expenses.push({
          date: tx.date,
          description: uraian(tx.description, "Bayar pajak"),
          amount,
          proofNo: "",
          costType: "",
          status: "Bayar",
          isTaxRow: true,
        });
        totals.totalExpense += amount;
        totals.monthCashDelta -= amount;
        padSide(incomes, expenses.length);
        continue;
      }

      bkkSeq += 1;
      const buktiNo = `BKK.${bkkSeq}`;
      const note = bkuNoteFor({
        description: tx.description,
        categoryName: tx.categoryName,
        breakdownVendor: tx.breakdownVendor ?? null,
        laborWeekIndex: tx.laborWeekIndex ?? null,
        laborPeriodStart: tx.laborPeriodStart ?? null,
        laborPeriodEnd: tx.laborPeriodEnd ?? null,
        lineKinds: (tx.expenseLines ?? []).map((l) => String(l.kind ?? "")),
      });
      const lines = resolveExpenseLinesForCashBook({
        description: tx.description,
        laborWeekIndex: tx.laborWeekIndex,
        expenseLines: tx.expenseLines,
      });

      const tax = computeVoucherTax({
        amount,
        description: tx.description,
        categoryName: tx.categoryName,
        isMaterialAlam: tx.isMaterialAlam,
        isMandorExpense: tx.isMandorExpense,
        breakdownStatus: tx.breakdownStatus,
        priceIncludesPpn: tx.priceIncludesPpn,
        taxBaseAmount: tx.taxBaseAmount,
        fakturPpnCode: tx.fakturPpnCode,
        inclusivePpnRatePct: tx.inclusivePpnRatePct,
        inclusivePphRatePct: tx.inclusivePphRatePct,
        isSiplah: tx.isSiplah,
        schoolOwnership: tx.schoolOwnership,
        lines: tx.expenseLines,
      });

      // Samakan tinggi kolom agar "Terima PPh" sejajar dengan baris BKK
      const bkkRowIndex = expenses.length;
      padSide(incomes, bkkRowIndex);

      if (immediateTaxCash && tax.kind === "PPH_21" && tax.pph > 0) {
        incomes.push({
          date: tx.date,
          description: `Terima PPh Pasal 21 (5 %) ${buktiNo}`,
          amount: tax.pph,
          isTaxRow: true,
        });
        totals.totalIncome += tax.pph;
        totals.monthCashDelta += tax.pph;
      }

      // Legacy inklusif saja: Terima PPN lalu Bayar (netto 0). Mode 020/010: tanpa Terima.
      if (
        immediateTaxCash &&
        tax.kind === "PPN_PPH" &&
        tax.ppn > 0 &&
        shouldWriteTerimaPpn(tx)
      ) {
        incomes.push({
          date: tx.date,
          description: `Terima PPN ${buktiNo}`,
          amount: tax.ppn,
          isTaxRow: true,
        });
        totals.totalIncome += tax.ppn;
        totals.monthCashDelta += tax.ppn;
      }

      // Include / SIPLAH: Terima PPh mengimbangi Bayar PPh (tercatat, tidak menambah kas).
      if (
        immediateTaxCash &&
        tax.kind === "PPN_PPH" &&
        tax.pph > 0 &&
        shouldWriteTerimaPph010(tx)
      ) {
        const pct = formatRatePctLabel(
          parseRatePct(
            tx.inclusivePphRatePct,
            tx.isSiplah ? 0.5 : DEFAULT_INCLUSIVE_PPH_RATE_PCT,
          ),
        );
        incomes.push({
          date: tx.date,
          description: `Terima PPh (${pct}, include) ${buktiNo}`,
          amount: tax.pph,
          isTaxRow: true,
        });
        totals.totalIncome += tax.pph;
        totals.monthCashDelta += tax.pph;
      }

      const bookTx = {
        amount,
        priceIncludesPpn: tx.priceIncludesPpn,
        taxBaseAmount: tx.taxBaseAmount,
        fakturPpnCode: tx.fakturPpnCode,
      };

      if (lines) {
        const lineTotal = lines.reduce(
          (s, l) => s + Math.max(0, Math.round(l.amount || 0)),
          0,
        );
        lines.forEach((line, idx) => {
          const lineAmt = scaleLineAmountToBook(
            Math.round(line.amount),
            bookTx,
            lineTotal,
          );
          expenses.push({
            date: idx === 0 ? tx.date : null,
            description: uraian(line.description || tx.description, "Pengeluaran"),
            amount: lineAmt,
            proofNo: idx === 0 ? buktiNo : "",
            note: idx === 0 ? note : undefined,
            txId: idx === 0 ? tx.id : undefined,
            costType: mapExpenseCostType(tx.categoryName, line.kind),
            status: cashBookLineStatus(
              line.kind,
              line.description || tx.description,
              tx.categoryName,
            ),
            quantity: line.quantity ?? null,
            unit: line.unit ?? (line.kind === "LABOR" ? "hari" : null),
            isMaterialAlam: Boolean(line.isMaterialAlam ?? tx.isMaterialAlam),
          });
          totals.totalExpense += lineAmt;
          totals.monthCashDelta -= lineAmt;
          padSide(incomes, expenses.length);
        });
      } else {
        const bookAmt = bookExpenseAmount(bookTx);
        const kindHint = cashBookKindHint(tx.categoryName, tx.description);
        expenses.push({
          date: tx.date,
          description: uraian(tx.description, "Pengeluaran"),
          amount: bookAmt,
          proofNo: buktiNo,
          note,
          txId: tx.id,
          costType: mapExpenseCostType(tx.categoryName, kindHint),
          status: cashBookLineStatus(kindHint, tx.description, tx.categoryName),
          quantity: null,
          unit: null,
          isMaterialAlam: Boolean(tx.isMaterialAlam),
        });
        totals.totalExpense += bookAmt;
        totals.monthCashDelta -= bookAmt;
        padSide(incomes, expenses.length);
      }

      // Mode lama / uji: bayar pajak virtual langsung setelah nota
      if (immediateTaxCash && tax.totalTax > 0) {
        pushTaxPayRows(
          {
            date: tx.date,
            buktiNo,
            tax,
            priceIncludesPpn: tx.priceIncludesPpn,
            fakturPpnCode: tx.fakturPpnCode,
            inclusivePpnRatePct: tx.inclusivePpnRatePct,
            inclusivePphRatePct: tx.inclusivePphRatePct,
            inclusivePphIncluded: tx.inclusivePphIncluded,
            isSiplah: tx.isSiplah,
          },
          expenses,
          totals,
        );
        padSide(incomes, expenses.length);
      }
    }

    const cashBalance = cashCarry + totals.monthCashDelta;
    const bankBalance = bankBalanceAtMonth(bankBlocks, year, month);

    blocks.push({
      year,
      month,
      monthIndex: blocks.length + 1,
      title: monthTitle(year, month),
      periodStart,
      periodEnd,
      incomes,
      expenses,
      totalIncome: totals.totalIncome,
      totalExpense: totals.totalExpense,
      bankBalance,
      cashBalance,
      totalBalance: bankBalance + cashBalance,
    });

    cashCarry = cashBalance;
  }

  return blocks;
}
