import { prisma } from "@/lib/prisma";
import { getChannelCashBalance } from "@/lib/balance";
import { projectFundCategoryNames } from "@/lib/project-funds";
import { jasaKindFromCategoryName } from "@/lib/lpj/jasa-status";
import {
  approvalOptionsForProjects,
  listPendingApprovals,
} from "@/lib/owner-approval";

/** Data panel "Menunggu persetujuan Owner" di Kas Besar. */
export async function loadOwnerApprovalPanel() {
  const rows = await listPendingApprovals();
  if (rows.length === 0) {
    return { rows, options: {}, cashSources: [], jasaCategories: [], expenseCategories: [] };
  }
  const projectIds = [...new Set(rows.map((r) => r.projectId))];
  const [options, sources, categories] = await Promise.all([
    approvalOptionsForProjects(projectIds),
    prisma.cashSource.findMany({
      where: { type: { in: ["CASH", "BANK"] } },
      orderBy: { name: "asc" },
      select: { id: true, name: true, type: true },
    }),
    prisma.category.findMany({
      where: { type: "EXPENSE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ]);
  const cashSources = await Promise.all(
    [...sources]
      .sort((a, b) => (a.type === b.type ? 0 : a.type === "CASH" ? -1 : 1))
      .map(async (s) => ({ id: s.id, name: s.name, balance: await getChannelCashBalance(s.id) })),
  );
  const canonical = new Set([
    projectFundCategoryNames.PLANNING,
    projectFundCategoryNames.SUPERVISION,
    projectFundCategoryNames.MANAGEMENT,
  ]);
  const jasaCategories = categories.filter(
    (c) => canonical.has(c.name) && jasaKindFromCategoryName(c.name),
  );
  return { rows, options, cashSources, jasaCategories, expenseCategories: categories };
}
