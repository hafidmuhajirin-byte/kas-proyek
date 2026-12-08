import { prisma } from "@/lib/prisma";
import { getPencairanOptionsForProject } from "@/lib/mandor-pencairan";
import { formatPencairanLabel } from "@/lib/mandor-pencairan-shared";
import {
  getJasaStatusForProjects,
  jasaKindFromCategoryName,
  jasaWarnings,
  type JasaLine,
} from "@/lib/lpj/jasa-status";
import type { OwnerApprovalKind } from "@/lib/generated/prisma/enums";

export type PendingApprovalRow = {
  id: string;
  kind: OwnerApprovalKind;
  projectId: string;
  projectName: string;
  categoryId: string;
  categoryName: string;
  /** yyyy-MM-dd */
  date: string;
  amount: number;
  description: string;
  proofUrl: string | null;
  createdById: string;
  createdByName: string;
  /** Info SPK (jasa saja), mis. "SPK 12.000.000 · sudah dibayar 0". */
  spkInfo: string | null;
  warnings: string[];
};

export type ProjectApprovalOptions = {
  mandors: { id: string; name: string }[];
  disbursements: {
    id: string;
    label: string;
    remaining: number;
    /** yyyy-MM-dd */
    date: string;
  }[];
};

function ymdLocal(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function spkInfo(line: JasaLine, excludeId: string): string {
  const fmt = (n: number) => new Intl.NumberFormat("id-ID").format(n);
  const others = line.payments.filter((p) => p.id !== excludeId);
  const paid = others.filter((p) => !p.pending).reduce((s, p) => s + p.amount, 0);
  const waiting = others.filter((p) => p.pending).reduce((s, p) => s + p.amount, 0);
  if (line.spk == null) return "SPK belum diisi";
  return [
    `SPK ${fmt(line.spk)}`,
    `sudah dibayar ${fmt(paid)}`,
    waiting ? `menunggu lain ${fmt(waiting)}` : null,
  ]
    .filter(Boolean)
    .join(" · ");
}

/** Catatan AdminOK yang menunggu persetujuan Owner (opsional: satu proyek / satu pencatat). */
export async function listPendingApprovals(filter?: {
  projectId?: string;
  createdById?: string;
}): Promise<PendingApprovalRow[]> {
  const rows = await prisma.transaction.findMany({
    where: {
      ownerApprovalPending: true,
      ...(filter?.projectId ? { projectId: filter.projectId } : {}),
      ...(filter?.createdById ? { createdById: filter.createdById } : {}),
    },
    orderBy: [{ date: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      ownerApproval: true,
      projectId: true,
      date: true,
      amount: true,
      description: true,
      proofUrl: true,
      createdById: true,
      categoryId: true,
      category: { select: { name: true } },
      createdBy: { select: { name: true } },
      project: { select: { name: true } },
    },
  });

  const projectIds = [...new Set(rows.map((r) => r.projectId).filter((x): x is string => !!x))];
  const status = await getJasaStatusForProjects(projectIds);

  return rows
    .filter((r) => r.projectId && r.ownerApproval)
    .map((r) => {
      const jasaKind = r.ownerApproval === "JASA" ? jasaKindFromCategoryName(r.category.name) : null;
      const line = jasaKind ? status.get(r.projectId!)?.[jasaKind] : undefined;
      return {
        id: r.id,
        kind: r.ownerApproval!,
        projectId: r.projectId!,
        projectName: r.project?.name.trim() ?? "",
        categoryId: r.categoryId,
        categoryName: r.category.name,
        date: ymdLocal(r.date),
        amount: r.amount,
        description: r.description,
        proofUrl: r.proofUrl,
        createdById: r.createdById,
        createdByName: r.createdBy.name,
        spkInfo: line ? spkInfo(line, r.id) : null,
        warnings: line ? jasaWarnings(line, r.amount, r.id) : [],
      };
    });
}

export async function countPendingApprovals(): Promise<{ count: number; total: number }> {
  const agg = await prisma.transaction.aggregate({
    where: { ownerApprovalPending: true },
    _count: { _all: true },
    _sum: { amount: true },
  });
  return { count: agg._count._all, total: agg._sum.amount ?? 0 };
}

/** Pilihan Mandor & pencairan per proyek untuk panel persetujuan Owner. */
export async function approvalOptionsForProjects(
  projectIds: string[],
): Promise<Record<string, ProjectApprovalOptions>> {
  const out: Record<string, ProjectApprovalOptions> = {};
  const assignments = await prisma.projectAssignment.findMany({
    where: {
      projectId: { in: projectIds },
      user: { role: { in: ["MANDOR", "PELAKSANA"] } },
    },
    select: { projectId: true, user: { select: { id: true, name: true } } },
  });
  for (const pid of projectIds) {
    const options = await getPencairanOptionsForProject(pid);
    out[pid] = {
      mandors: assignments.filter((a) => a.projectId === pid).map((a) => a.user),
      disbursements: options
        .filter((o) => o.kind === "disbursement")
        .map((o) => ({
          id: o.id,
          label: formatPencairanLabel(o),
          remaining: o.remaining,
          date: ymdLocal(o.date),
        })),
    };
  }
  return out;
}

export type RejectionNotice = {
  id: string;
  projectId: string;
  kind: OwnerApprovalKind;
  date: string;
  amount: number;
  description: string;
  categoryName: string;
  reason: string;
  rejectedByName: string;
  rejectedAt: string;
};

export async function listRejectionNotices(filter: {
  projectId: string;
  createdById?: string;
}): Promise<RejectionNotice[]> {
  const rows = await prisma.ownerApprovalRejection.findMany({
    where: {
      projectId: filter.projectId,
      dismissedAt: null,
      ...(filter.createdById ? { createdById: filter.createdById } : {}),
    },
    orderBy: { rejectedAt: "desc" },
  });
  return rows.map((r) => ({
    id: r.id,
    projectId: r.projectId,
    kind: r.kind,
    date: ymdLocal(r.date),
    amount: r.amount,
    description: r.description,
    categoryName: r.categoryName,
    reason: r.reason,
    rejectedByName: r.rejectedByName,
    rejectedAt: ymdLocal(r.rejectedAt),
  }));
}
