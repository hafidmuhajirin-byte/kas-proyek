/**
 * Builder Buku Kas Tunai — format resmi (satu tabel ledger).
 * Kolom: Tanggal | No. Bukti | Uraian (Status/Qty/Sat/Keterangan/Harga) |
 * Jenis Transaksi (Penerimaan/Pengeluaran) | Saldo (Debet/Kredit)
 *
 * Pajak (sama aturan BKU): terima/bayar PPh Pasal 21 & bayar PPN/PPH
 * langsung setelah nota terkait.
 */

import {
  cashBookKindHint,
  cashBookLineStatus,
  formatBkuQty,
} from "@/lib/buku-kas/bku";
import type { BkuExpenseLineInput } from "@/lib/buku-kas/bku";
import { resolveExpenseLinesForCashBook } from "@/lib/buku-kas/labor-summary";
import { rewriteCashBookUraian } from "@/lib/lpj/jasa-labels";
import { computeVoucherTax } from "@/lib/lpj/tax-compliance";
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

export type BktLedgerTx = {
  id?: string;
  date: Date;
  description: string;
  type: "INCOME" | "EXPENSE";
  amount: number;
  isMandorExpense?: boolean;
  /** PENDING/REJECTED disaring di loadLpjBooks; di sini hanya sisa guard pajak. */
  breakdownStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  /** Harga struk sudah termasuk PPN — DPP di taxBaseAmount. */
  priceIncludesPpn?: boolean;
  taxBaseAmount?: number | null;
  /** Kode e-Faktur PPN: "010" | "020". null + inklusif = legacy. */
  fakturPpnCode?: string | null;
  inclusivePpnRatePct?: number | null;
  inclusivePphRatePct?: number | null;
  inclusivePphIncluded?: boolean | null;
  /** SIPLAH: PPh 0,5% include (Terima+Bayar netto 0). */
  isSiplah?: boolean | null;
  /** NEGERI | SWASTA — swasta tanpa PPh material di BKT. */
  schoolOwnership?: string | null;
  isMandorDisbursement?: boolean;
  /** Pembayaran pajak — baris isTaxRow tanpa No. BKK. */
  isTaxPayment?: boolean;
  isMaterialAlam?: boolean;
  categoryName: string;
  /** Sumber kas CASH — BKT hanya mutasi tunai. */
  cashSourceType?: string;
  laborWeekIndex?: number | null;
  expenseLines?: BkuExpenseLineInput[];
  unitPrice?: number | null;
};

export type BktRow = {
  date: Date | null;
  proofNo: string;
  status: string;
  quantity: number | null;
  unit: string | null;
  description: string;
  unitPrice: number | null;
  income: number;
  expense: number;
  saldoDebet: number;
  saldoKredit: number;
  /** Baris pajak — bukan item belanja. */
  isTaxRow?: boolean;
  /** ID transaksi pada baris pembuka BKK.n */
  txId?: string;
  /** Meta keterangan kuitansi (hanya baris pembuka BKK). */
  categoryName?: string;
  isMaterialAlam?: boolean;
  laborWeekIndex?: number | null;
  hasLaborLines?: boolean;
  hasMaterialLines?: boolean;
};

export type BktMonthBlock = {
  year: number;
  month: number;
  monthIndex: number;
  title: string;
  periodStart: Date;
  periodEnd: Date;
  rows: BktRow[];
  totalIncome: number;
  totalExpense: number;
  closingBalance: number;
};

function monthKey(d: Date) {
  return d.getFullYear() * 100 + (d.getMonth() + 1);
}

function monthTitle(year: number, month: number) {
  return new Date(year, month - 1, 1).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
}

function pushBalance(balance: number): Pick<BktRow, "saldoDebet" | "saldoKredit"> {
  return {
    saldoDebet: balance >= 0 ? balance : 0,
    saldoKredit: balance < 0 ? Math.abs(balance) : 0,
  };
}

type BktTotals = {
  balance: number;
  totalIncome: number;
  totalExpense: number;
};

function pushTaxReceiveRow(
  rows: BktRow[],
  totals: BktTotals,
  p: {
    date: Date;
    buktiNo: string;
    tax: TaxLineResult;
    priceIncludesPpn?: boolean;
    fakturPpnCode?: string | null;
    inclusivePphRatePct?: number | null;
    inclusivePphIncluded?: boolean | null;
    isSiplah?: boolean | null;
  },
) {
  if (p.tax.kind === "PPH_21" && p.tax.pph > 0) {
    totals.balance += p.tax.pph;
    totals.totalIncome += p.tax.pph;
    rows.push({
      date: p.date,
      proofNo: "",
      status: "",
      quantity: null,
      unit: null,
      description: `Terima PPh Pasal 21 (5 %) ${p.buktiNo}`,
      unitPrice: null,
      income: p.tax.pph,
      expense: 0,
      isTaxRow: true,
      ...pushBalance(totals.balance),
    });
    return;
  }

  // Legacy inklusif saja: Terima PPN. Mode 020/010: tanpa Terima.
  if (
    p.tax.kind === "PPN_PPH" &&
    p.tax.ppn > 0 &&
    shouldWriteTerimaPpn({
      priceIncludesPpn: p.priceIncludesPpn,
      fakturPpnCode: p.fakturPpnCode,
    })
  ) {
    totals.balance += p.tax.ppn;
    totals.totalIncome += p.tax.ppn;
    rows.push({
      date: p.date,
      proofNo: "",
      status: "",
      quantity: null,
      unit: null,
      description: `Terima PPN ${p.buktiNo}`,
      unitPrice: null,
      income: p.tax.ppn,
      expense: 0,
      isTaxRow: true,
      ...pushBalance(totals.balance),
    });
  }

  // Include / SIPLAH: Terima PPh mengimbangi Bayar (tercatat, tidak menambah kas).
  if (
    p.tax.kind === "PPN_PPH" &&
    p.tax.pph > 0 &&
    shouldWriteTerimaPph010(p)
  ) {
    const pct = formatRatePctLabel(
      parseRatePct(
        p.inclusivePphRatePct,
        p.isSiplah ? 0.5 : DEFAULT_INCLUSIVE_PPH_RATE_PCT,
      ),
    );
    totals.balance += p.tax.pph;
    totals.totalIncome += p.tax.pph;
    rows.push({
      date: p.date,
      proofNo: "",
      status: "",
      quantity: null,
      unit: null,
      description: `Terima PPh (${pct}, include) ${p.buktiNo}`,
      unitPrice: null,
      income: p.tax.pph,
      expense: 0,
      isTaxRow: true,
      ...pushBalance(totals.balance),
    });
  }
}

function pushTaxPayRows(
  rows: BktRow[],
  totals: BktTotals,
  p: {
    date: Date;
    buktiNo: string;
    tax: TaxLineResult;
    priceIncludesPpn?: boolean;
    fakturPpnCode?: string | null;
    inclusivePpnRatePct?: number | null;
    inclusivePphRatePct?: number | null;
    inclusivePphIncluded?: boolean | null;
    isSiplah?: boolean | null;
  },
) {
  if (p.tax.kind === "PPH_21" && p.tax.pph > 0) {
    totals.balance -= p.tax.pph;
    totals.totalExpense += p.tax.pph;
    rows.push({
      date: p.date,
      proofNo: "",
      status: "Bayar",
      quantity: null,
      unit: null,
      description: `Bayar PPh Pasal 21 (5%) ${p.buktiNo}`,
      unitPrice: null,
      income: 0,
      expense: p.tax.pph,
      isTaxRow: true,
      ...pushBalance(totals.balance),
    });
    return;
  }

  if (p.tax.kind !== "PPN_PPH") return;

  const mode010 = ppnBookMode(p) === "010";
  const ppnLabel = mode010
    ? `Bayar Pajak PPN (${formatRatePctLabel(parseRatePct(p.inclusivePpnRatePct, DEFAULT_INCLUSIVE_PPN_RATE_PCT))}) ${p.buktiNo}`
    : `Bayar Pajak PPN (11%) ${p.buktiNo}`;
  const pphPct = formatRatePctLabel(
    parseRatePct(
      p.inclusivePphRatePct,
      p.isSiplah ? 0.5 : DEFAULT_INCLUSIVE_PPH_RATE_PCT,
    ),
  );
  const pphTag =
    p.isSiplah || p.inclusivePphIncluded === true ? ", include" : "";
  const pphLabel =
    p.isSiplah || mode010
      ? `Bayar Pajak PPH (${pphPct}${pphTag}) ${p.buktiNo}`
      : `Bayar Pajak PPH (1,5%) ${p.buktiNo}`;

  if (
    p.tax.ppn > 0 &&
    shouldWriteBayarPpn({
      priceIncludesPpn: p.priceIncludesPpn,
      fakturPpnCode: p.fakturPpnCode,
    })
  ) {
    totals.balance -= p.tax.ppn;
    totals.totalExpense += p.tax.ppn;
    rows.push({
      date: p.date,
      proofNo: "",
      status: "Bayar",
      quantity: null,
      unit: null,
      description: ppnLabel,
      unitPrice: null,
      income: 0,
      expense: p.tax.ppn,
      isTaxRow: true,
      ...pushBalance(totals.balance),
    });
  }
  if (p.tax.pph > 0) {
    totals.balance -= p.tax.pph;
    totals.totalExpense += p.tax.pph;
    rows.push({
      date: p.date,
      proofNo: "",
      status: "Bayar",
      quantity: null,
      unit: null,
      description: pphLabel,
      unitPrice: null,
      income: 0,
      expense: p.tax.pph,
      isTaxRow: true,
      ...pushBalance(totals.balance),
    });
  }
}

/**
 * Susun BKT per bulan dari mutasi tunai + pengambilan.
 * Pencairan Mandor tidak ditampilkan (hindari dobel dengan nota).
 * Pajak potong kas: default lewat transaksi isTaxPayment; mode immediateTaxCash untuk uji format lama.
 */
export function buildBktMonthBlocks(
  txs: BktLedgerTx[],
  options?: {
    openingCashBalance?: number;
    immediateTaxCash?: boolean;
    cashLoans?: CashLoanBookInput[];
  },
): BktMonthBlock[] {
  const opening = options?.openingCashBalance ?? 0;
  const immediateTaxCash = options?.immediateTaxCash !== false;
  const cashLoans = options?.cashLoans ?? [];

  const loanTxs: BktLedgerTx[] = cashLoans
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
    .filter((tx) => {
      if (immediateTaxCash && tx.isTaxPayment) {
        return String(tx.description ?? "").startsWith(DANA_TALANGAN_PREFIX);
      }
      return true;
    })
    .filter((tx) => {
      // Prefer sumber CASH; jika flag tidak ada, ikutkan (data LPJ)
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

  const months = new Map<number, BktLedgerTx[]>();
  for (const tx of sorted) {
    const k = monthKey(tx.date);
    const list = months.get(k) ?? [];
    list.push(tx);
    months.set(k, list);
  }

  const keys = [...months.keys()].sort((a, b) => a - b);
  if (keys.length === 0) {
    if (!opening) return [];
    const now = new Date();
    keys.push(now.getFullYear() * 100 + (now.getMonth() + 1));
  }

  let cashCarry = opening;
  let bkkSeq = 0;
  const blocks: BktMonthBlock[] = [];
  const talanganOut: TalanganOutstanding[] = [];

  for (const key of keys) {
    const year = Math.floor(key / 100);
    const month = key % 100;
    const periodStart = new Date(year, month - 1, 1);
    const periodEnd = new Date(year, month, 0);
    const list = months.get(key) ?? [];

    const rows: BktRow[] = [];
    const totals: BktTotals = {
      balance: cashCarry,
      totalIncome: 0,
      totalExpense: 0,
    };

    if (blocks.length > 0 || cashCarry !== 0) {
      // Sisa kas bulan lalu sebagai penerimaan awal (opsional di template sering berupa pengambilan)
      // Di BKT resmi biasanya dimulai dari Pengambilan; sisa hanya jika carry ≠ 0 antar bulan
      if (blocks.length > 0) {
        rows.push({
          date: periodStart,
          proofNo: "",
          status: "",
          quantity: null,
          unit: null,
          description: "Sisa Saldo Bulan Lalu",
          unitPrice: null,
          income: cashCarry > 0 ? cashCarry : 0,
          expense: cashCarry < 0 ? Math.abs(cashCarry) : 0,
          ...pushBalance(totals.balance),
        });
        if (cashCarry > 0) totals.totalIncome += cashCarry;
        else totals.totalExpense += Math.abs(cashCarry);
      }
    }

    for (let ti = 0; ti < list.length; ti++) {
      const tx = list[ti];
      const amount = Math.round(tx.amount);

      if (tx.type === "INCOME") {
        const desc = String(tx.description ?? "");
        const isTalangan = isDanaTalanganIncome(desc);
        totals.balance += amount;
        totals.totalIncome += amount;
        rows.push({
          date: tx.date,
          proofNo: "",
          status: "",
          quantity: null,
          unit: null,
          description: isTalangan ? desc : uraian(tx.description, "Penerimaan"),
          unitPrice: null,
          income: amount,
          expense: 0,
          isTaxRow: Boolean(tx.isTaxPayment) || isTalangan,
          ...pushBalance(totals.balance),
        });

        if (isTalangan) {
          const m = /\(([^)]+)\)\s*$/.exec(desc);
          talanganOut.push({
            loanId: tx.id ?? desc,
            agreementNo: m?.[1]?.trim() || "-",
            remaining: amount,
          });
        }

        if (isPengambilanIncome(desc) && talanganOut.length > 0) {
          // Look-ahead = kas nyata sisa bulan (DPP + Terima/Bayar pajak),
          // supaya pengembalian parsial dan akhir bulan tidak minus.
          const remainingEvents = expandRemainingLedgerToTalanganLookAheadEvents(
            list.slice(ti + 1),
            { immediateTaxCash },
          );
          const { slices } = repayTalanganAmountSafe(
            talanganOut,
            totals.balance,
            remainingEvents,
          );
          const merged = mergePengembalianSlices(slices);
          if (merged) {
            totals.balance -= merged.amount;
            totals.totalExpense += merged.amount;
            rows.push({
              date: tx.date,
              proofNo: "",
              status: "Bayar",
              quantity: null,
              unit: null,
              description: merged.description,
              unitPrice: null,
              income: 0,
              expense: merged.amount,
              isTaxRow: true,
              ...pushBalance(totals.balance),
            });
          }
        }
        continue;
      }

      if (tx.isTaxPayment) {
        totals.balance -= amount;
        totals.totalExpense += amount;
        rows.push({
          date: tx.date,
          proofNo: "",
          status: "Bayar",
          quantity: null,
          unit: null,
          description: uraian(tx.description, "Bayar pajak"),
          unitPrice: null,
          income: 0,
          expense: amount,
          isTaxRow: true,
          ...pushBalance(totals.balance),
        });
        continue;
      }

      bkkSeq += 1;
      const buktiNo = `BKK.${bkkSeq}`;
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

      const hasLaborLines = Boolean(
        lines?.some((l) => l.kind === "LABOR") || tx.laborWeekIndex != null,
      );
      const hasMaterialLines = Boolean(
        lines?.some((l) => l.kind === "MATERIAL") ||
          (!hasLaborLines && !lines),
      );
      const purposeMeta =
        {
          categoryName: tx.categoryName,
          isMaterialAlam: Boolean(tx.isMaterialAlam),
          laborWeekIndex: tx.laborWeekIndex ?? null,
          hasLaborLines,
          hasMaterialLines,
        } as const;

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
          totals.balance -= lineAmt;
          totals.totalExpense += lineAmt;
          const qty = line.quantity ?? null;
          const unitPrice =
            qty && qty > 0 ? Math.round(lineAmt / qty) : null;
          rows.push({
            date: idx === 0 ? tx.date : null,
            proofNo: idx === 0 ? buktiNo : "",
            txId: idx === 0 ? tx.id : undefined,
            status: cashBookLineStatus(
              line.kind,
              line.description || tx.description,
              tx.categoryName,
            ),
            quantity: qty,
            unit: line.unit ?? (line.kind === "LABOR" ? "hari" : null),
            description: uraian(line.description || tx.description, "Pengeluaran"),
            unitPrice,
            income: 0,
            expense: lineAmt,
            ...(idx === 0 ? purposeMeta : {}),
            ...pushBalance(totals.balance),
          });
        });
      } else {
        const bookAmt = bookExpenseAmount(bookTx);
        totals.balance -= bookAmt;
        totals.totalExpense += bookAmt;
        const kindHint = cashBookKindHint(tx.categoryName, tx.description);
        rows.push({
          date: tx.date,
          proofNo: buktiNo,
          txId: tx.id,
          status: cashBookLineStatus(kindHint, tx.description, tx.categoryName),
          quantity: null,
          unit: null,
          description: uraian(tx.description, "Pengeluaran"),
          unitPrice: null,
          income: 0,
          expense: bookAmt,
          ...purposeMeta,
          ...pushBalance(totals.balance),
        });
      }

      if (immediateTaxCash && tax.totalTax > 0) {
        pushTaxReceiveRow(rows, totals, {
          date: tx.date,
          buktiNo,
          tax,
          priceIncludesPpn: tx.priceIncludesPpn,
          fakturPpnCode: tx.fakturPpnCode,
          inclusivePphRatePct: tx.inclusivePphRatePct,
          inclusivePphIncluded: tx.inclusivePphIncluded,
          isSiplah: tx.isSiplah,
        });
        pushTaxPayRows(rows, totals, {
          date: tx.date,
          buktiNo,
          tax,
          priceIncludesPpn: tx.priceIncludesPpn,
          fakturPpnCode: tx.fakturPpnCode,
          inclusivePpnRatePct: tx.inclusivePpnRatePct,
          inclusivePphRatePct: tx.inclusivePphRatePct,
          inclusivePphIncluded: tx.inclusivePphIncluded,
          isSiplah: tx.isSiplah,
        });
      }
    }

    blocks.push({
      year,
      month,
      monthIndex: blocks.length + 1,
      title: monthTitle(year, month),
      periodStart,
      periodEnd,
      rows,
      totalIncome: totals.totalIncome,
      totalExpense: totals.totalExpense,
      closingBalance: totals.balance,
    });
    cashCarry = totals.balance;
  }

  return blocks;
}

export { formatBkuQty as formatBktQty };
