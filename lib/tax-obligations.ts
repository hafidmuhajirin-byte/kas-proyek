/**
 * Kewajiban pajak (terhutang → lunas).
 * Dipakai Admin Proyek (Kas Proyek) dan AdminOK (halaman Pajak) bersama.
 */

import { prisma } from "@/lib/prisma";
import {
  computeVoucherTax,
  type TaxLineResult,
} from "@/lib/lpj/tax-compliance";
import {
  isInclusivePphCashNeutral,
  shouldAutoSettleFakturObligation,
} from "@/lib/lpj/faktur-ppn";
import { buildBkkProofMap, parseBkkProofNo } from "@/lib/lpj/bkk-proof-map";
import type { TaxKind, TaxObligationStatus } from "@/lib/generated/prisma/enums";

export type TaxObligationKind = TaxKind;

function monthKeyFromDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function kindLabel(kind: TaxKind): string {
  if (kind === "PPN_11") return "PPN 11%";
  if (kind === "PPH_15") return "PPh 1,5%";
  if (kind === "PPH_21") return "PPh Pasal 21 (5%)";
  return String(kind);
}

/** Pecah hasil hitung pajak jadi baris kewajiban per jenis. */
export function taxResultToObligationLines(
  tax: TaxLineResult,
  baseAmount: number,
  options?: { bkkProofNo?: string | null },
): Array<{ kind: TaxKind; taxAmount: number; baseAmount: number; label: string }> {
  const bkk = options?.bkkProofNo?.trim();
  const bkkSuffix = bkk ? ` ${bkk}` : "";
  const lines: Array<{
    kind: TaxKind;
    taxAmount: number;
    baseAmount: number;
    label: string;
  }> = [];
  if (tax.kind === "PPN_PPH") {
    if (tax.ppn > 0) {
      lines.push({
        kind: "PPN_11",
        taxAmount: tax.ppn,
        baseAmount,
        label: `Bayar Pajak PPN (11%)${bkkSuffix}`,
      });
    }
    if (tax.pph > 0) {
      lines.push({
        kind: "PPH_15",
        taxAmount: tax.pph,
        baseAmount,
        label: `Bayar Pajak PPH (1,5%)${bkkSuffix}`,
      });
    }
  } else if (
    (tax.kind === "PPH_21" || tax.kind === "PPH_FINAL") &&
    tax.pph > 0
  ) {
    lines.push({
      kind: "PPH_21",
      taxAmount: tax.pph,
      baseAmount,
      label: `Bayar PPh Pasal 21 (5%)${bkkSuffix}`,
    });
  }
  return lines;
}

export type SyncExpenseInput = {
  id: string;
  projectId: string;
  date: Date;
  amount: number;
  description: string;
  categoryName: string;
  isMaterialAlam?: boolean;
  isMandorExpense?: boolean;
  breakdownStatus?: "PENDING" | "APPROVED" | "REJECTED" | null;
  isSplitParent?: boolean;
  isTaxPayment?: boolean;
  isMandorDisbursement?: boolean;
  isFeeTransfer?: boolean;
  isSchoolCarry?: boolean;
  isOwnerPersonal?: boolean;
  priceIncludesPpn?: boolean | null;
  taxBaseAmount?: number | null;
  fakturPpnCode?: string | null;
  inclusivePpnRatePct?: unknown;
  inclusivePphRatePct?: unknown;
  inclusivePphIncluded?: boolean | null;
  isSiplah?: boolean | null;
  schoolOwnership?: string | null;
  lines?: Array<{
    amount: number;
    description?: string | null;
    kind?: string | null;
    isMaterialAlam?: boolean;
  }> | null;
  bkkProofNo?: string | null;
};

/** Hapus kewajiban UNPAID tanpa nota sumber (yatim). */
export async function purgeOrphanUnpaidTaxObligations(
  projectId: string,
): Promise<number> {
  const result = await prisma.taxWithholdingLine.deleteMany({
    where: {
      projectId,
      status: "UNPAID",
      transactionId: null,
    },
  });
  return result.count;
}

/** Hapus kewajiban UNPAID untuk satu transaksi (mis. parent shell setelah split). */
export async function clearUnpaidTaxObligationsForTransaction(
  transactionId: string,
): Promise<void> {
  await prisma.taxWithholdingLine.deleteMany({
    where: { transactionId, status: "UNPAID" },
  });
}

const syncExpenseSelect = {
  id: true,
  projectId: true,
  date: true,
  amount: true,
  description: true,
  isMaterialAlam: true,
  isMandorExpense: true,
  breakdownStatus: true,
  isSplitParent: true,
  isTaxPayment: true,
  isMandorDisbursement: true,
  isFeeTransfer: true,
  isSchoolCarry: true,
  isOwnerPersonal: true,
  category: { select: { name: true } },
  expenseLines: {
    select: {
      amount: true,
      description: true,
      kind: true,
      isMaterialAlam: true,
    },
  },
} as const;

/** Muat transaksi dari DB lalu sinkron kewajiban pajaknya. */
export async function syncTaxObligationsForTransactionById(
  transactionId: string,
  bkkProofNo?: string | null,
): Promise<void> {
  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: syncExpenseSelect,
  });
  if (!tx?.projectId) return;
  await syncTaxObligationsForExpense({
    id: tx.id,
    projectId: tx.projectId,
    date: tx.date,
    amount: tx.amount,
    description: tx.description,
    categoryName: tx.category.name,
    isMaterialAlam: tx.isMaterialAlam,
    isMandorExpense: tx.isMandorExpense,
    breakdownStatus: tx.breakdownStatus,
    isSplitParent: tx.isSplitParent,
    isTaxPayment: tx.isTaxPayment,
    isMandorDisbursement: tx.isMandorDisbursement,
    isFeeTransfer: tx.isFeeTransfer,
    isSchoolCarry: tx.isSchoolCarry,
    isOwnerPersonal: tx.isOwnerPersonal,
    lines: tx.expenseLines,
    bkkProofNo,
  });
}

/** Sinkron kewajiban untuk satu nota/pengeluaran. */
export async function syncTaxObligationsForExpense(
  tx: SyncExpenseInput,
): Promise<void> {
  if (
    !tx.projectId ||
    tx.isTaxPayment ||
    tx.isMandorDisbursement ||
    tx.isFeeTransfer ||
    tx.isSchoolCarry ||
    tx.isOwnerPersonal ||
    tx.isSplitParent
  ) {
    return;
  }

  const tax = computeVoucherTax({
    amount: tx.amount,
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
    lines: tx.lines,
  });

  const desired = taxResultToObligationLines(tax, Math.round(tx.amount), {
    bkkProofNo: tx.bkkProofNo,
  });
  const desiredKinds = new Set(desired.map((d) => d.kind));
  const monthKey = monthKeyFromDate(
    tx.date instanceof Date ? tx.date : new Date(tx.date),
  );
  const autoSettle =
    shouldAutoSettleFakturObligation({
      priceIncludesPpn: tx.priceIncludesPpn,
      fakturPpnCode: tx.fakturPpnCode,
    }) ||
    isInclusivePphCashNeutral({
      priceIncludesPpn: tx.priceIncludesPpn,
      fakturPpnCode: tx.fakturPpnCode,
      inclusivePphIncluded: tx.inclusivePphIncluded,
      isSiplah: tx.isSiplah,
    });

  const existing = await prisma.taxWithholdingLine.findMany({
    where: { transactionId: tx.id },
  });

  for (const row of existing) {
    if (desiredKinds.has(row.kind)) continue;
    // Jangan hapus yang sudah dibayar
    if (row.status === "PAID") continue;
    await prisma.taxWithholdingLine.delete({ where: { id: row.id } });
  }

  for (const line of desired) {
    const prev = existing.find((e) => e.kind === line.kind);
    const settlePphInclude =
      autoSettle ||
      (line.kind === "PPH_15" &&
        isInclusivePphCashNeutral({
          priceIncludesPpn: tx.priceIncludesPpn,
          fakturPpnCode: tx.fakturPpnCode,
          inclusivePphIncluded: tx.inclusivePphIncluded,
          isSiplah: tx.isSiplah,
        }));
    const status: TaxObligationStatus = settlePphInclude ? "PAID" : "UNPAID";
    const pphLabel =
      line.kind === "PPH_15" && tx.isSiplah
        ? `Bayar Pajak PPH (0,5%, include)${tx.bkkProofNo?.trim() ? ` ${tx.bkkProofNo.trim()}` : ""}`
        : line.label;
    if (prev) {
      if (prev.status === "PAID") continue;
      await prisma.taxWithholdingLine.update({
        where: { id: prev.id },
        data: {
          baseAmount: line.baseAmount,
          taxAmount: line.taxAmount,
          label: pphLabel,
          monthKey,
          status,
        },
      });
    } else {
      await prisma.taxWithholdingLine.create({
        data: {
          projectId: tx.projectId,
          transactionId: tx.id,
          kind: line.kind,
          baseAmount: line.baseAmount,
          taxAmount: line.taxAmount,
          label: pphLabel,
          monthKey,
          status,
        },
      });
    }
  }
}

/** Sinkron semua nota aktif di proyek (idempotent). */
export async function syncProjectTaxObligations(
  projectId: string,
): Promise<{ synced: number; purgedOrphans: number }> {
  const purgedOrphans = await purgeOrphanUnpaidTaxObligations(projectId);

  const ledgerForBkk = await prisma.transaction.findMany({
    where: {
      projectId,
      isOwnerPersonal: false,
      isFeeTransfer: false,
      isSchoolCarry: false,
      isSplitParent: false,
    },
    select: {
      id: true,
      date: true,
      type: true,
      isMandorDisbursement: true,
      isTaxPayment: true,
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
  });

  const bkkMap = buildBkkProofMap(
    ledgerForBkk.map((tx) => ({
      id: tx.id,
      date: tx.date,
      type: tx.type,
      isMandorDisbursement: tx.isMandorDisbursement,
      isTaxPayment: tx.isTaxPayment,
    })),
  );

  const expenses = await prisma.transaction.findMany({
    where: {
      projectId,
      type: "EXPENSE",
      isOwnerPersonal: false,
      isFeeTransfer: false,
      isSchoolCarry: false,
      isMandorDisbursement: false,
      isSplitParent: false,
      isTaxPayment: false,
    },
    select: {
      id: true,
      projectId: true,
      date: true,
      amount: true,
      description: true,
      isMaterialAlam: true,
      isMandorExpense: true,
      breakdownStatus: true,
      isSplitParent: true,
      isTaxPayment: true,
      isMandorDisbursement: true,
      isFeeTransfer: true,
      isSchoolCarry: true,
      isOwnerPersonal: true,
      category: { select: { name: true } },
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

  for (const e of expenses) {
    if (!e.projectId) continue;
    await syncTaxObligationsForExpense({
      id: e.id,
      projectId: e.projectId,
      date: e.date,
      amount: e.amount,
      description: e.description,
      categoryName: e.category.name,
      isMaterialAlam: e.isMaterialAlam,
      isMandorExpense: e.isMandorExpense,
      breakdownStatus: e.breakdownStatus,
      isSplitParent: e.isSplitParent,
      isTaxPayment: e.isTaxPayment,
      isMandorDisbursement: e.isMandorDisbursement,
      isFeeTransfer: e.isFeeTransfer,
      isSchoolCarry: e.isSchoolCarry,
      isOwnerPersonal: e.isOwnerPersonal,
      lines: e.expenseLines,
      bkkProofNo: bkkMap.get(e.id) ?? null,
    });
  }

  return { synced: expenses.length, purgedOrphans };
}

export type TaxObligationListItem = {
  id: string;
  kind: TaxKind;
  kindLabel: string;
  taxAmount: number;
  baseAmount: number;
  label: string;
  status: TaxObligationStatus;
  monthKey: string;
  billingId: string | null;
  proofUrl: string | null;
  paidAt: Date | null;
  sourceTransactionId: string | null;
  sourceDescription: string | null;
  sourceDate: Date | null;
  bkkProofNo: string | null;
  /** Nota sumber masih antrian Dibayar Owner — bayar pajak ditunda. */
  awaitingOwner?: boolean;
};

export async function listTaxObligations(
  projectId: string,
  status?: TaxObligationStatus,
): Promise<TaxObligationListItem[]> {
  const rows = await prisma.taxWithholdingLine.findMany({
    where: {
      projectId,
      ...(status ? { status } : {}),
    },
    orderBy: [{ monthKey: "asc" }, { createdAt: "asc" }],
    include: {
      transaction: {
        select: {
          id: true,
          description: true,
          date: true,
          ownerApprovalPending: true,
        },
      },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    kindLabel: kindLabel(r.kind),
    taxAmount: r.taxAmount,
    baseAmount: r.baseAmount,
    label: r.label,
    status: r.status,
    monthKey: r.monthKey,
    billingId: r.billingId,
    proofUrl: r.proofUrl,
    paidAt: r.paidAt,
    sourceTransactionId: r.transactionId,
    sourceDescription: r.transaction?.description ?? null,
    sourceDate: r.transaction?.date ?? null,
    bkkProofNo: parseBkkProofNo(r.label),
    awaitingOwner: Boolean(r.transaction?.ownerApprovalPending),
  }));
}

export async function sumTaxObligations(
  projectId: string,
  status: TaxObligationStatus,
): Promise<number> {
  const agg = await prisma.taxWithholdingLine.aggregate({
    where: { projectId, status },
    _sum: { taxAmount: true },
  });
  return agg._sum.taxAmount ?? 0;
}

/** ID nota sumber yang pajaknya sudah lunas — untuk BKU/BKT. */
export async function paidTaxSourceIds(
  projectId: string,
): Promise<Set<string>> {
  const rows = await prisma.taxWithholdingLine.findMany({
    where: {
      projectId,
      status: "PAID",
      transactionId: { not: null },
    },
    select: { transactionId: true },
  });
  const set = new Set<string>();
  for (const r of rows) {
    if (r.transactionId) set.add(r.transactionId);
  }
  return set;
}

export function formatTaxKindShort(kind: TaxKind): string {
  return kindLabel(kind);
}
