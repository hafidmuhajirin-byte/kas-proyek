import { loadDanaTalanganMonthSuggestions } from "@/lib/lpj/load-dana-talangan-suggestions";
import { listTalanganMonthSuggestions } from "@/lib/buku-kas/dana-talangan";
import { prisma } from "@/lib/prisma";

async function main() {
  const projectId = "cms49g8z80004l4uokkznrjts";
  const rows = await loadDanaTalanganMonthSuggestions(projectId);
  console.log(
    "Tarbiyatul months:",
    rows.map((r) => ({
      m: `${r.year}-${String(r.month).padStart(2, "0")}`,
      rekomendasi: r.suggestedAmount,
      tersimpan: r.existingAmount,
    })),
  );

  // Chain: with a fake prior loan, later month suggestion should drop
  const base = rows.find((r) => r.year === 2026 && r.month === 9);
  const withChain = listTalanganMonthSuggestions({
    openingCash: 0,
    events: [
      { date: new Date(2026, 7, 1), type: "EXPENSE", amount: 20_000_000, description: "a" },
      { date: new Date(2026, 7, 20), type: "INCOME", amount: 5_000_000, description: "Pengambilan Ke-1" },
      { date: new Date(2026, 8, 1), type: "EXPENSE", amount: 30_000_000, description: "b" },
    ],
    existingLoans: [
      {
        year: 2026,
        month: 8,
        date: new Date(2026, 7, 1),
        amount: 20_000_000,
        agreementNo: "X",
        status: "DRAFT",
        id: "1",
      },
    ],
    now: new Date(2026, 8, 15),
  });
  const aug = withChain.find((r) => r.month === 8);
  const sep = withChain.find((r) => r.month === 9);
  console.log(
    JSON.stringify(
      {
        unitChain: {
          augSuggest: aug?.suggestedAmount,
          augExisting: aug?.existingAmount,
          sepSuggest: sep?.suggestedAmount,
        },
        tarbiyatulSep: base?.suggestedAmount ?? null,
        alwaysNumber: rows.every((r) => typeof r.suggestedAmount === "number"),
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
