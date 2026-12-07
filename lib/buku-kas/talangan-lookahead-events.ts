/**
 * Expand ledger tx → event kas untuk look-ahead pengembalian talangan.
 * Harus selaras dengan potongan kas nyata di BKU/BKT (DPP + Terima/Bayar pajak
 * saat immediateTaxCash), supaya partial repay tidak membuat akhir bulan minus.
 */

import {
  bookExpenseAmount,
  shouldWriteBayarPpn,
  shouldWriteTerimaPph010,
  shouldWriteTerimaPpn,
} from "@/lib/lpj/faktur-ppn";
import { computeVoucherTax } from "@/lib/lpj/tax-compliance";
import type { TalanganCashEvent } from "@/lib/buku-kas/dana-talangan";

export type TalanganLookAheadLedgerTx = {
  type: "INCOME" | "EXPENSE";
  amount: number;
  description?: string | null;
  isTaxPayment?: boolean;
  isMandorExpense?: boolean;
  breakdownStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  isMaterialAlam?: boolean;
  priceIncludesPpn?: boolean | null;
  taxBaseAmount?: number | null;
  fakturPpnCode?: string | null;
  inclusivePpnRatePct?: number | null;
  inclusivePphRatePct?: number | null;
  inclusivePphIncluded?: boolean | null;
  isSiplah?: boolean | null;
  schoolOwnership?: string | null;
  categoryName?: string | null;
  expenseLines?: Array<{
    amount: number;
    description?: string | null;
    kind?: string | null;
    isMaterialAlam?: boolean;
  }> | null;
};

/**
 * Satu tx ledger → 1..N event kas (body DPP + pajak immediate bila aktif).
 */
export function expandLedgerTxToTalanganLookAheadEvents(
  tx: TalanganLookAheadLedgerTx,
  opts?: { immediateTaxCash?: boolean },
): TalanganCashEvent[] {
  const immediateTaxCash = opts?.immediateTaxCash !== false;
  const amount = Math.round(Number(tx.amount) || 0);
  const description = tx.description ?? null;

  if (tx.type === "INCOME") {
    return [{ type: "INCOME", amount, description }];
  }

  // Transaksi bayar pajak terpisah (mode non-immediate). Di mode immediate
  // list builder sudah memfilter isTaxPayment kecuali dana talangan.
  if (tx.isTaxPayment) {
    return [{ type: "EXPENSE", amount, description }];
  }

  const priceIncludesPpn = tx.priceIncludesPpn ?? undefined;

  const bookAmt = bookExpenseAmount({
    amount,
    priceIncludesPpn,
    taxBaseAmount: tx.taxBaseAmount,
    fakturPpnCode: tx.fakturPpnCode,
  });

  const events: TalanganCashEvent[] = [
    { type: "EXPENSE", amount: bookAmt, description },
  ];

  if (!immediateTaxCash) return events;

  const tax = computeVoucherTax({
    amount,
    description: tx.description,
    categoryName: tx.categoryName,
    isMaterialAlam: tx.isMaterialAlam,
    isMandorExpense: tx.isMandorExpense,
    breakdownStatus: tx.breakdownStatus,
    priceIncludesPpn,
    taxBaseAmount: tx.taxBaseAmount,
    fakturPpnCode: tx.fakturPpnCode,
    inclusivePpnRatePct: tx.inclusivePpnRatePct,
    inclusivePphRatePct: tx.inclusivePphRatePct,
    isSiplah: tx.isSiplah,
    schoolOwnership: tx.schoolOwnership,
    lines: tx.expenseLines,
  });

  if (tax.totalTax <= 0) return events;

  // Terima (income) — selaras pushTaxReceiveRow / blok Terima BKU
  if (tax.kind === "PPH_21" && tax.pph > 0) {
    events.push({
      type: "INCOME",
      amount: tax.pph,
      description: "Terima PPh Pasal 21 (look-ahead)",
    });
  }

  if (
    tax.kind === "PPN_PPH" &&
    tax.ppn > 0 &&
    shouldWriteTerimaPpn({
      priceIncludesPpn,
      fakturPpnCode: tx.fakturPpnCode,
    })
  ) {
    events.push({
      type: "INCOME",
      amount: tax.ppn,
      description: "Terima PPN (look-ahead)",
    });
  }

  if (
    tax.kind === "PPN_PPH" &&
    tax.pph > 0 &&
    shouldWriteTerimaPph010({
      priceIncludesPpn,
      fakturPpnCode: tx.fakturPpnCode,
      inclusivePphIncluded: tx.inclusivePphIncluded,
      isSiplah: tx.isSiplah,
    })
  ) {
    events.push({
      type: "INCOME",
      amount: tax.pph,
      description: "Terima PPh include (look-ahead)",
    });
  }

  // Bayar (expense) — selaras pushTaxPayRows
  if (tax.kind === "PPH_21" && tax.pph > 0) {
    events.push({
      type: "EXPENSE",
      amount: tax.pph,
      description: "Bayar PPh Pasal 21 (look-ahead)",
    });
  }

  if (tax.kind === "PPN_PPH") {
    if (
      tax.ppn > 0 &&
      shouldWriteBayarPpn({
        priceIncludesPpn,
        fakturPpnCode: tx.fakturPpnCode,
      })
    ) {
      events.push({
        type: "EXPENSE",
        amount: tax.ppn,
        description: "Bayar Pajak PPN (look-ahead)",
      });
    }
    if (tax.pph > 0) {
      events.push({
        type: "EXPENSE",
        amount: tax.pph,
        description: "Bayar Pajak PPH (look-ahead)",
      });
    }
  }

  return events;
}

/** Expand sisa list setelah pengambilan menjadi event look-ahead. */
export function expandRemainingLedgerToTalanganLookAheadEvents(
  remaining: TalanganLookAheadLedgerTx[],
  opts?: { immediateTaxCash?: boolean },
): TalanganCashEvent[] {
  return remaining.flatMap((tx) =>
    expandLedgerTxToTalanganLookAheadEvents(tx, opts),
  );
}
