import {
  buildBankMonthBlocks,
  buildBankMutationsFromProject,
  normalizeBankName,
  type BankMonthBlock,
} from "@/lib/buku-kas/bank";
import {
  buildBkuMonthBlocks,
  type BkuMonthBlock,
} from "@/lib/buku-kas/bku";
import {
  buildBktMonthBlocks,
  type BktMonthBlock,
} from "@/lib/buku-kas/bkt";
import {
  buildCashBookRows,
  type CashBookLine,
} from "@/lib/project-cash-book";
import {
  computeVoucherTax,
  getTaxCeilingStatus,
  isMandorLpjBookEligible,
  type TaxCeilingStatus,
  type TaxLineResult,
} from "@/lib/lpj/tax-compliance";
import { getNotaGroups, lpjCategoryName } from "@/lib/lpj/nota-group-store";
import {
  collectOwnerPengambilan,
  lpjIncomeAmount,
} from "@/lib/lpj/owner-pengambilan";
import { prisma } from "@/lib/prisma";
import { lpjBookCashSourceType } from "@/lib/lpj/lpj-book-cash-source";

export type LpjTaxRow = {
  id: string;
  date: Date;
  description: string;
  amount: number;
  isMaterialAlam: boolean;
  tax: TaxLineResult;
};

export type LpjBooksPayload = {
  project: {
    id: string;
    name: string;
    location: string;
    address: string | null;
    bankName: string;
    lpjBankAccountNo: string | null;
    lpjBankAccountName: string | null;
    contractValue: number;
    openingBalance: number;
    schoolOwnership: string | null;
    lpjKepalaNama: string | null;
    lpjKepalaNip: string | null;
    lpjKetuaNama: string | null;
    lpjKetuaNip: string | null;
    lpjBendaharaNama: string | null;
    lpjBendaharaNip: string | null;
    lpjKabKota: string | null;
    lpjProvinsi: string | null;
    lpjKepalaTtdUrl: string | null;
    lpjKetuaTtdUrl: string | null;
    lpjBendaharaTtdUrl: string | null;
    lpjStempelUrl: string | null;
  };
  bankBlocks: BankMonthBlock[];
  bkuBlocks: BkuMonthBlock[];
  bktBlocks: BktMonthBlock[];
  /** @deprecated pakai bkuBlocks; tetap diisi untuk kompatibilitas singkat */
  bkuRows: CashBookLine[];
  /** @deprecated pakai bktBlocks */
  bktRows: CashBookLine[];
  taxRows: LpjTaxRow[];
  taxTotals: {
    totalTax: number;
    totalPpn: number;
    totalPph: number;
  };
  taxCeiling: TaxCeilingStatus;
  trancheSummary: {
    phase70Received: number;
    phase30Received: number;
    totalPengambilan: number;
    pengambilanCount: number;
    firstPengambilanDate: Date | null;
  };
};

/** Muat data pratinjau semua buku LPJ untuk satu proyek. */
export async function loadLpjBooks(
  projectId: string,
  opts?: {
    /** Pengeluaran yang disembunyikan sementara dari cetak BKU/BKT. */
    hideTxIds?: ReadonlySet<string>;
  },
): Promise<LpjBooksPayload | null> {
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      location: true,
      address: true,
      contractValue: true,
      openingBalance: true,
      status: true,
      lpjKepalaNama: true,
      lpjKepalaNip: true,
      lpjKetuaNama: true,
      lpjKetuaNip: true,
      lpjBendaharaNama: true,
      lpjBendaharaNip: true,
      lpjKabKota: true,
      lpjProvinsi: true,
      lpjKepalaTtdUrl: true,
      lpjKetuaTtdUrl: true,
      lpjBendaharaTtdUrl: true,
      lpjStempelUrl: true,
      lpjBankAccountNo: true,
      lpjBankAccountName: true,
      schoolOwnership: true,
      bankTranches: true,
      transactions: {
        orderBy: [{ date: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          date: true,
          type: true,
          amount: true,
          lpjAmount: true,
          susulanOfId: true,
          description: true,
          isMandorExpense: true,
          breakdownStatus: true,
          isOwnerPersonal: true,
          isFeeTransfer: true,
          isSchoolCarry: true,
          isMandorDisbursement: true,
          isTaxPayment: true,
          ownerApproval: true,
          isMaterialAlam: true,
          priceIncludesPpn: true,
          taxBaseAmount: true,
          fakturPpnCode: true,
          inclusivePpnRatePct: true,
          inclusivePphRatePct: true,
          inclusivePphIncluded: true,
          isSiplah: true,
          isSplitParent: true,
          splitParentId: true,
          splitIndex: true,
          laborWeekIndex: true,
          laborPeriodStart: true,
          laborPeriodEnd: true,
          breakdownVendor: true,
          category: { select: { name: true } },
          cashSource: { select: { name: true, type: true } },
          expenseLines: {
            orderBy: { createdAt: "asc" },
            select: {
              id: true,
              kind: true,
              description: true,
              quantity: true,
              unit: true,
              workDays: true,
              amount: true,
              isMaterialAlam: true,
            },
          },
        },
      },
    },
  });
  if (!project || project.status !== "ACTIVE") return null;
  const notaGroups = await getNotaGroups();

  // Shell upload (isSplitParent) tidak masuk buku — pakai BKK anak.
  // Penyerahan susulan sudah terhitung di pengambilan asal (nilai penuh bank).
  const bookTx = project.transactions
    .filter((tx) => !tx.isSplitParent && !tx.susulanOfId)
    .map((tx) =>
      tx.type === "INCOME" ? { ...tx, amount: lpjIncomeAmount(tx) } : tx,
    );

  const t70 = project.bankTranches.find((t) => t.phase === "PHASE_70");
  const t30 = project.bankTranches.find((t) => t.phase === "PHASE_30");

  // Pengambilan = dana User → Owner → Kredit Buku Bank + pemasukan BKU
  const ownerPengambilan = collectOwnerPengambilan(
    bookTx.map((tx) => ({
      ...tx,
      categoryName: tx.category.name,
    })),
  );

  const { mutations, totalPengambilan } = buildBankMutationsFromProject({
    tranches: project.bankTranches.map((t) => ({
      phase: t.phase,
      receivedAmount: t.receivedAmount,
      receivedAt: t.receivedAt,
      percent: t.percent,
      bankName: t.bankName,
    })),
    ownerReceipts: ownerPengambilan.map((tx) => ({
      date: tx.date,
      amount: tx.amount,
      description: tx.description,
    })),
  });
  const bankBlocks = buildBankMonthBlocks(mutations);

  const pengambilanById = new Map(
    ownerPengambilan.map((tx) => [tx.id, tx] as const),
  );

  const hideTxIds = opts?.hideTxIds;
  const ledgerTx = bookTx.filter(
    (tx) =>
      !tx.isOwnerPersonal &&
      !tx.isFeeTransfer &&
      !tx.isSchoolCarry &&
      !(tx.type === "EXPENSE" && hideTxIds?.has(tx.id)) &&
      // Review Nota Mandor: belum APPROVED → tidak di LPJ, tidak menambah total
      isMandorLpjBookEligible({
        isMandorExpense: tx.isMandorExpense,
        breakdownStatus: tx.breakdownStatus,
      }),
  );

  const approvedLoans = await prisma.projectCashLoan.findMany({
    where: { projectId, status: "APPROVED" },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      date: true,
      amount: true,
      agreementNo: true,
    },
  });
  const cashLoans = approvedLoans.map((l) => ({
    id: l.id,
    date: l.date,
    amount: l.amount,
    agreementNo: l.agreementNo,
  }));

  const bkuRows = buildCashBookRows(
    ledgerTx.map((tx) => {
      const p = pengambilanById.get(tx.id);
      return {
        date: tx.date,
        description: p?.pengambilanLabel ?? tx.description,
        type: tx.type,
        amount: tx.amount,
        isMandorExpense: tx.isMandorExpense,
        categoryName: lpjCategoryName(tx.id, tx.category.name, notaGroups),
        cashSourceName: tx.cashSource.name,
      };
    }),
    project.openingBalance,
  );

  const bkuBlocks = buildBkuMonthBlocks(
    ledgerTx.map((tx) => {
      const p = pengambilanById.get(tx.id);
      return {
        id: tx.id,
        date: tx.date,
        description: p?.pengambilanLabel ?? tx.description,
        type: tx.type,
        amount: tx.amount,
        isMandorExpense: tx.isMandorExpense,
        breakdownStatus: tx.breakdownStatus,
        isMandorDisbursement: tx.isMandorDisbursement,
        isTaxPayment: tx.isTaxPayment,
        isMaterialAlam: tx.isMaterialAlam,
        priceIncludesPpn: tx.priceIncludesPpn,
        taxBaseAmount: tx.taxBaseAmount,
        fakturPpnCode: tx.fakturPpnCode,
        inclusivePpnRatePct:
          tx.inclusivePpnRatePct != null
            ? Number(tx.inclusivePpnRatePct)
            : null,
        inclusivePphRatePct:
          tx.inclusivePphRatePct != null
            ? Number(tx.inclusivePphRatePct)
            : null,
        inclusivePphIncluded: tx.inclusivePphIncluded,
        isSiplah: tx.isSiplah,
        schoolOwnership: project.schoolOwnership,
        categoryName: lpjCategoryName(tx.id, tx.category.name, notaGroups),
        // Mandor/tax/income/jasa Owner = CASH; pengeluaran Bank biasa tidak potong sisa BKU
        cashSourceType: lpjBookCashSourceType({
          type: tx.type,
          isMandorExpense: tx.isMandorExpense,
          isTaxPayment: tx.isTaxPayment,
          ownerApproval: tx.ownerApproval,
          cashSourceType: tx.cashSource.type,
        }),
        laborWeekIndex: tx.laborWeekIndex,
        laborPeriodStart: tx.laborPeriodStart,
        laborPeriodEnd: tx.laborPeriodEnd,
        breakdownVendor: tx.breakdownVendor,
        expenseLines: tx.expenseLines.map((l) => ({
          description: l.description,
          quantity: l.quantity ?? l.workDays,
          unit: l.unit ?? (l.kind === "LABOR" ? "hari" : null),
          amount: l.amount,
          kind: l.kind,
          isMaterialAlam: l.isMaterialAlam,
        })),
      };
    }),
    {
      openingCashBalance: project.openingBalance,
      bankBlocks,
      cashLoans,
    },
  );

  const cashTx = ledgerTx.filter((tx) => tx.cashSource.type === "CASH");
  const bktRows = buildCashBookRows(
    cashTx.map((tx) => {
      const p = pengambilanById.get(tx.id);
      return {
        date: tx.date,
        description: p?.pengambilanLabel ?? tx.description,
        type: tx.type,
        amount: tx.amount,
        isMandorExpense: tx.isMandorExpense,
        categoryName: lpjCategoryName(tx.id, tx.category.name, notaGroups),
        cashSourceName: tx.cashSource.name,
      };
    }),
    project.openingBalance,
  );

  // BKT formal: pengambilan + pengeluaran (nota/tunai), format ledger tunggal
  const bktBlocks = buildBktMonthBlocks(
    ledgerTx.map((tx) => {
      const p = pengambilanById.get(tx.id);
      return {
        id: tx.id,
        date: tx.date,
        description: p?.pengambilanLabel ?? tx.description,
        type: tx.type,
        amount: tx.amount,
        isMandorExpense: tx.isMandorExpense,
        breakdownStatus: tx.breakdownStatus,
        isMandorDisbursement: tx.isMandorDisbursement,
        isTaxPayment: tx.isTaxPayment,
        isMaterialAlam: tx.isMaterialAlam,
        priceIncludesPpn: tx.priceIncludesPpn,
        taxBaseAmount: tx.taxBaseAmount,
        fakturPpnCode: tx.fakturPpnCode,
        inclusivePpnRatePct:
          tx.inclusivePpnRatePct != null
            ? Number(tx.inclusivePpnRatePct)
            : null,
        inclusivePphRatePct:
          tx.inclusivePphRatePct != null
            ? Number(tx.inclusivePphRatePct)
            : null,
        inclusivePphIncluded: tx.inclusivePphIncluded,
        isSiplah: tx.isSiplah,
        schoolOwnership: project.schoolOwnership,
        categoryName: lpjCategoryName(tx.id, tx.category.name, notaGroups),
        cashSourceType: lpjBookCashSourceType({
          type: tx.type,
          isMandorExpense: tx.isMandorExpense,
          isTaxPayment: tx.isTaxPayment,
          ownerApproval: tx.ownerApproval,
          cashSourceType: tx.cashSource.type,
        }),
        laborWeekIndex: tx.laborWeekIndex,
        expenseLines: tx.expenseLines.map((l) => ({
          description: l.description,
          quantity: l.quantity ?? l.workDays,
          unit: l.unit ?? (l.kind === "LABOR" ? "hari" : null),
          amount: l.amount,
          kind: l.kind,
          isMaterialAlam: l.isMaterialAlam,
        })),
      };
    }),
    { openingCashBalance: 0, cashLoans },
  );

  const expenseForTax = ledgerTx.filter(
    (tx) =>
      tx.type === "EXPENSE" &&
      !tx.isMandorDisbursement &&
      !tx.isFeeTransfer &&
      !tx.isSchoolCarry,
  );
  const taxRows: LpjTaxRow[] = expenseForTax.map((tx) => ({
    id: tx.id,
    date: tx.date,
    description: tx.description,
    amount: tx.amount,
    isMaterialAlam: tx.isMaterialAlam,
    tax: computeVoucherTax({
      amount: tx.amount,
      description: tx.description,
      categoryName: lpjCategoryName(tx.id, tx.category.name, notaGroups),
      isMaterialAlam: tx.isMaterialAlam,
      isMandorExpense: tx.isMandorExpense,
      breakdownStatus: tx.breakdownStatus,
      schoolOwnership: project.schoolOwnership,
      priceIncludesPpn: tx.priceIncludesPpn,
      taxBaseAmount: tx.taxBaseAmount,
      lines: tx.expenseLines.map((l) => ({
        amount: l.amount,
        description: l.description,
        kind: l.kind,
        isMaterialAlam: l.isMaterialAlam,
      })),
    }),
  }));

  let totalTax = 0;
  let totalPpn = 0;
  let totalPph = 0;
  for (const row of taxRows) {
    totalTax += row.tax.totalTax;
    totalPpn += row.tax.ppn;
    totalPph += row.tax.pph;
  }

  return {
    project: {
      id: project.id,
      name: project.name,
      location: project.location,
      address: project.address,
      bankName: normalizeBankName(t70?.bankName),
      lpjBankAccountNo: project.lpjBankAccountNo,
      lpjBankAccountName: project.lpjBankAccountName,
      contractValue: project.contractValue,
      openingBalance: project.openingBalance,
      schoolOwnership: project.schoolOwnership,
      lpjKepalaNama: project.lpjKepalaNama,
      lpjKepalaNip: project.lpjKepalaNip,
      lpjKetuaNama: project.lpjKetuaNama,
      lpjKetuaNip: project.lpjKetuaNip,
      lpjBendaharaNama: project.lpjBendaharaNama,
      lpjBendaharaNip: project.lpjBendaharaNip,
      lpjKabKota: project.lpjKabKota,
      lpjProvinsi: project.lpjProvinsi,
      lpjKepalaTtdUrl: project.lpjKepalaTtdUrl,
      lpjKetuaTtdUrl: project.lpjKetuaTtdUrl,
      lpjBendaharaTtdUrl: project.lpjBendaharaTtdUrl,
      lpjStempelUrl: project.lpjStempelUrl,
    },
    bankBlocks,
    bkuBlocks,
    bktBlocks,
    bkuRows,
    bktRows,
    taxRows,
    taxTotals: { totalTax, totalPpn, totalPph },
    taxCeiling: getTaxCeilingStatus(totalTax, project.contractValue),
    trancheSummary: {
      phase70Received: t70?.receivedAmount ?? 0,
      phase30Received: t30?.receivedAmount ?? 0,
      totalPengambilan,
      pengambilanCount: ownerPengambilan.length,
      firstPengambilanDate: ownerPengambilan[0]?.date ?? null,
    },
  };
}
