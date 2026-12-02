import { buildBkuMonthBlocks } from "@/lib/buku-kas/bku";
import { buildBktMonthBlocks } from "@/lib/buku-kas/bkt";
import {
  DANA_TALANGAN_PREFIX,
  PENGEMBALIAN_DANA_TALANGAN,
} from "@/lib/buku-kas/dana-talangan";
import { loadLpjBooks } from "@/lib/lpj/load-lpj-books";
import { prisma } from "@/lib/prisma";

function assert(cond: boolean, msg: string) {
  if (!cond) throw new Error(msg);
}

async function main() {
  const txs = [
    {
      date: new Date(2026, 8, 1),
      description: "Belanja",
      type: "EXPENSE" as const,
      amount: 10_000_000,
      categoryName: "Operasional",
      cashSourceType: "CASH",
    },
    {
      date: new Date(2026, 8, 10),
      description: "Belanja 2",
      type: "EXPENSE" as const,
      amount: 5_000_000,
      categoryName: "Operasional",
      cashSourceType: "CASH",
    },
    {
      date: new Date(2026, 8, 24),
      description: "Pengambilan Ke-1",
      type: "INCOME" as const,
      amount: 8_000_000,
      categoryName: "Pemasukan",
      cashSourceType: "CASH",
    },
  ];
  const loans = [
    {
      id: "loan1",
      date: new Date(2026, 8, 1),
      amount: 15_000_000,
      agreementNo: "DT/202609/TEST",
    },
  ];

  const bku = buildBkuMonthBlocks(txs, {
    openingCashBalance: 0,
    cashLoans: loans,
    immediateTaxCash: false,
  });
  const talangan = bku.flatMap((b) =>
    b.incomes.filter((r) =>
      String(r.description).startsWith(DANA_TALANGAN_PREFIX),
    ),
  );
  const repay = bku.flatMap((b) =>
    b.expenses.filter((r) =>
      String(r.description).startsWith(PENGEMBALIAN_DANA_TALANGAN),
    ),
  );
  assert(talangan.reduce((s, r) => s + r.amount, 0) === 15_000_000, "talangan");
  assert(repay.reduce((s, r) => s + r.amount, 0) === 8_000_000, "repay partial");
  assert(bku.every((b) => b.cashBalance >= 0), "bku non-neg");

  const bkt = buildBktMonthBlocks(txs, {
    openingCashBalance: 0,
    cashLoans: loans,
    immediateTaxCash: false,
  });
  assert(bkt.every((b) => b.closingBalance >= 0), "bkt non-neg");

  const sample = await prisma.project.findFirst({
    where: { status: "ACTIVE", cashLoans: { none: {} } },
    select: { id: true, name: true },
  });
  assert(!!sample, "sample project without loan");
  const books = await loadLpjBooks(sample!.id);
  assert(!!books, "load books");
  const hasTalangan = books!.bkuBlocks.some((b) =>
    b.incomes.some((r) =>
      String(r.description).startsWith(DANA_TALANGAN_PREFIX),
    ),
  );
  assert(!hasTalangan, "no talangan without approved loan");

  console.log(
    JSON.stringify(
      {
        unitOk: true,
        sampleProject: sample!.name,
        sampleHasTalangan: hasTalangan,
        bkuCash: bku.map((b) => b.cashBalance),
      },
      null,
      2,
    ),
  );
  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
