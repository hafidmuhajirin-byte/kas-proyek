import { prisma } from "@/lib/prisma";
import { getProjectCashBalance } from "@/lib/balance";
import { mandorWorkEstimateMax } from "@/lib/contractor";
import {
  computeMandorFund,
  namesMatch,
  type MandorFundSummary,
} from "@/lib/mandor-fund-math";
import { mandorNotaAmount } from "@/lib/standalone-cash";

export type { MandorFundSummary };
export { computeMandorFund, namesMatch } from "@/lib/mandor-fund-math";

/**
 * Filter nota/bukti yang diatribusikan ke Mandor:
 * dibuat Mandor sendiri, atau ditautkan ke pencairan Mandor.
 * Nominal dana memakai mandorNotaAmount (mandorAmount ?? amount).
 */
export function mandorAttributedProofWhere(mandorId: string) {
  return {
    OR: [
      { createdById: mandorId },
      { linkedMandorDisbursement: { is: { mandorId } } },
    ],
  };
}

function pairKey(projectId: string, mandorId: string) {
  return `${projectId}::${mandorId}`;
}

export async function getMandorFundSummary(
  projectId: string,
  mandorId: string,
): Promise<MandorFundSummary> {
  const map = await getMandorFundSummariesFor([{ projectId, mandorId }]);
  return (
    map.get(pairKey(projectId, mandorId)) ?? {
      projectId,
      mandorId,
      totalCair: 0,
      totalBukti: 0,
      sisa: 0,
    }
  );
}

/** Batch ringkasan dana Mandor per pasangan proyek–mandor. */
export async function getMandorFundSummariesFor(
  pairs: Array<{ projectId: string; mandorId: string }>,
): Promise<Map<string, MandorFundSummary>> {
  const map = new Map<string, MandorFundSummary>();
  if (pairs.length === 0) return map;

  const projectIds = [...new Set(pairs.map((p) => p.projectId))];
  const mandorIds = [...new Set(pairs.map((p) => p.mandorId))];

  const [disbursements, proofs] = await Promise.all([
    prisma.mandorDisbursement.findMany({
      where: { projectId: { in: projectIds }, mandorId: { in: mandorIds } },
      select: {
        id: true,
        projectId: true,
        mandorId: true,
        amount: true,
        transactionId: true,
      },
    }),
    prisma.transaction.findMany({
      where: {
        projectId: { in: projectIds },
        type: "EXPENSE",
        isMandorExpense: true,
        // Nota Admin LPJ tidak masuk Ringkasan dana Owner / totalBukti Mandor
        isAdminLpjNota: false,
        // BKK hasil split tidak dihitung — dana Mandor dari upload asli saja
        splitParentId: null,
      },
      select: {
        amount: true,
        // INVARIANT: koreksi Admin LPJ di `amount` tidak boleh mengerek totalBukti
        mandorAmount: true,
        projectId: true,
        createdById: true,
        linkedMandorDisbursementId: true,
        linkedContractorAdvanceId: true,
      },
    }),
  ]);

  // Pakai nilai upload Mandor, bukan nominal LPJ hasil koreksi Admin.
  const proofsForFund = proofs.map(({ mandorAmount, ...rest }) => ({
    ...rest,
    amount: mandorNotaAmount({ amount: rest.amount, mandorAmount }),
  }));

  for (const p of pairs) {
    const summary = computeMandorFund({
      projectId: p.projectId,
      mandorId: p.mandorId,
      disbursements,
      proofs: proofsForFund,
    });
    map.set(pairKey(p.projectId, p.mandorId), summary);
  }

  return map;
}

export async function getOverspendAlarms() {
  // Proyek mandiri tidak pakai model “dana cair Mandor Owner” — jangan alarm.
  const assignments = await prisma.projectAssignment.findMany({
    where: {
      user: { role: { in: ["MANDOR", "PELAKSANA"] } },
      project: { standaloneBookkeeping: false },
    },
    select: { projectId: true, userId: true },
  });

  const summaries = await getMandorFundSummariesFor(
    assignments.map((a) => ({
      projectId: a.projectId,
      mandorId: a.userId,
    })),
  );

  const overspendPairs = [...summaries.values()].filter((s) => s.sisa < 0);
  if (overspendPairs.length === 0) return [];

  const projectIds = [...new Set(overspendPairs.map((p) => p.projectId))];
  const mandorIds = [...new Set(overspendPairs.map((p) => p.mandorId))];

  const [projects, mandors] = await Promise.all([
    prisma.project.findMany({
      where: { id: { in: projectIds } },
      select: { id: true, name: true },
    }),
    prisma.user.findMany({
      where: { id: { in: mandorIds } },
      select: { id: true, name: true },
    }),
  ]);

  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const mandorName = new Map(mandors.map((m) => [m.id, m.name]));

  return overspendPairs.map((p) => ({
    projectId: p.projectId,
    projectName: projectName.get(p.projectId) ?? "Proyek",
    mandorId: p.mandorId,
    mandorName: mandorName.get(p.mandorId) ?? "Mandor",
    totalCair: p.totalCair,
    totalBukti: p.totalBukti,
    overspend: -p.sisa,
  }));
}

export type MandorFundMonitorRow = {
  projectId: string;
  projectName: string;
  mandorId: string;
  mandorName: string;
  /** Nilai kontrak / SPK — per proyek. */
  nilaiSpk: number;
  /**
   * Maks. borongan Mandor dari rumus SPK 70% (0 jika pagu manajemen belum lengkap).
   */
  maksBoronganMandor: number;
  /** Total pembayaran klien (INCOME, bukan setoran pribadi) — per proyek. */
  bayarKlien: number;
  /** Sisa saldo kas proyek (dana Owner di proyek) — per proyek. */
  sisaSaldoOwner: number;
  totalCair: number;
  totalBukti: number;
  sisa: number;
};

/** Pantauan Owner: Cair / Bukti / Sisa per Mandor yang punya aktivitas. */
export async function getMandorFundMonitorRows(): Promise<
  MandorFundMonitorRow[]
> {
  const assignments = await prisma.projectAssignment.findMany({
    where: { user: { role: { in: ["MANDOR", "PELAKSANA"] } } },
    select: { projectId: true, userId: true },
  });

  const summaries = await getMandorFundSummariesFor(
    assignments.map((a) => ({
      projectId: a.projectId,
      mandorId: a.userId,
    })),
  );

  const active = [...summaries.values()].filter(
    (s) => s.totalCair > 0 || s.totalBukti > 0,
  );
  if (active.length === 0) return [];

  const projectIds = [...new Set(active.map((p) => p.projectId))];
  const mandorIds = [...new Set(active.map((p) => p.mandorId))];

  const [projects, mandors] = await Promise.all([
    prisma.project.findMany({
      where: {
        id: { in: projectIds },
        // Proyek mandiri tidak pakai dana Mandor Owner — jangan tampil.
        standaloneBookkeeping: false,
      },
      select: {
        id: true,
        name: true,
        contractValue: true,
        spkBudgetLines: {
          where: {
            category: { in: ["PERENCANAAN", "PENGAWASAN", "PENGELOLAAN"] },
          },
          select: { category: true, amount: true },
        },
      },
    }),
    prisma.user.findMany({
      where: { id: { in: mandorIds } },
      select: { id: true, name: true },
    }),
  ]);

  const allowedIds = new Set(projects.map((p) => p.id));
  const filtered = active.filter((p) => allowedIds.has(p.projectId));
  if (filtered.length === 0) return [];

  const allowedProjectIds = [...allowedIds];
  const [projectBalances, clientIncomeGroups] = await Promise.all([
    Promise.all(
      allowedProjectIds.map(async (id) => ({
        id,
        balance: await getProjectCashBalance(id),
      })),
    ),
    prisma.transaction.groupBy({
      by: ["projectId"],
      where: {
        projectId: { in: allowedProjectIds },
        type: "INCOME",
        isOwnerPersonal: false,
      },
      _sum: { amount: true },
    }),
  ]);

  const projectName = new Map(projects.map((p) => [p.id, p.name]));
  const nilaiSpkByProject = new Map(
    projects.map((p) => [p.id, p.contractValue]),
  );
  const maksBoronganByProject = new Map(
    projects.map((p) => {
      const byCat = new Map(p.spkBudgetLines.map((l) => [l.category, l.amount]));
      const estimate = mandorWorkEstimateMax({
        contractValue: p.contractValue,
        perencanaan: byCat.get("PERENCANAAN") ?? 0,
        pengawasan: byCat.get("PENGAWASAN") ?? 0,
        pengelolaan: byCat.get("PENGELOLAAN") ?? 0,
      });
      return [p.id, estimate.amount] as const;
    }),
  );
  const mandorName = new Map(mandors.map((m) => [m.id, m.name]));
  const saldoOwnerByProject = new Map(
    projectBalances.map((p) => [p.id, p.balance]),
  );
  const bayarKlienByProject = new Map(
    clientIncomeGroups
      .filter((g) => g.projectId != null)
      .map((g) => [g.projectId!, g._sum.amount ?? 0]),
  );

  return filtered
    .map((p) => ({
      projectId: p.projectId,
      projectName: projectName.get(p.projectId) ?? "Proyek",
      mandorId: p.mandorId,
      mandorName: mandorName.get(p.mandorId) ?? "Mandor",
      nilaiSpk: nilaiSpkByProject.get(p.projectId) ?? 0,
      maksBoronganMandor: maksBoronganByProject.get(p.projectId) ?? 0,
      bayarKlien: bayarKlienByProject.get(p.projectId) ?? 0,
      sisaSaldoOwner: saldoOwnerByProject.get(p.projectId) ?? 0,
      totalCair: p.totalCair,
      totalBukti: p.totalBukti,
      sisa: p.sisa,
    }))
    .sort((a, b) => {
      if (a.sisa !== b.sisa) return a.sisa - b.sisa;
      return a.projectName.localeCompare(b.projectName, "id");
    });
}
