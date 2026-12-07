import Link from "next/link";
import { notFound } from "next/navigation";
import { canAddAdminLpjNota, requireLpjAccess } from "@/lib/auth";
import { getExpenseCategories } from "@/lib/cached-categories";
import { prisma } from "@/lib/prisma";
import { isBankChannel } from "@/lib/balance";
import { computeVoucherTax } from "@/lib/lpj/tax-compliance";
import { renumberLaborWeeksByDate } from "@/lib/lpj/compact-labor-weeks";
import {
  AdminMandorNotaReview,
  type AdminNotaGroup,
} from "@/components/admin/AdminMandorNotaReview";
import { AdminAddLpjNotaForm } from "@/components/admin/AdminAddLpjNotaForm";
import { EmptyState, PageHeader } from "@/components/ui";
import { loadMaterialReference } from "@/lib/material-reference/store";
import { materialOptionsForProject } from "@/lib/material-nota-generator";

export default async function AdminLpjNotaPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const user = await requireLpjAccess(projectId);
  const canAddLpjNota = canAddAdminLpjNota(user);

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      status: true,
      standaloneBookkeeping: true,
    },
  });
  if (!project || project.status !== "ACTIVE") notFound();

  const isOwner = user.role === "OWNER";

  await renumberLaborWeeksByDate(projectId);

  const expenseLineSelect = {
    amount: true,
    description: true,
    kind: true,
    isMaterialAlam: true,
  } as const;

  const childSelect = {
    id: true,
    date: true,
    amount: true,
    description: true,
    splitIndex: true,
    breakdownStatus: true,
    breakdownNote: true,
    breakdownVendor: true,
    isMaterialAlam: true,
    priceIncludesPpn: true,
    taxBaseAmount: true,
    fakturPpnCode: true,
    inclusivePpnRatePct: true,
    inclusivePphRatePct: true,
    inclusivePphIncluded: true,
    isSiplah: true,
    laborPeriodStart: true,
    laborPeriodEnd: true,
    laborWeekIndex: true,
    _count: { select: { expenseLines: true } },
    expenseLines: { select: expenseLineSelect },
  } as const;

  const [notas, workers, categories, cashSources] = await Promise.all([
    prisma.transaction.findMany({
      where: {
        projectId,
        isMandorExpense: true,
        type: "EXPENSE",
        splitParentId: null,
      },
      orderBy: [{ date: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        date: true,
        amount: true,
        description: true,
        proofUrl: true,
        breakdownStatus: true,
        breakdownNote: true,
        breakdownNotifyMutedAt: true,
        breakdownVendor: true,
        isMaterialAlam: true,
        priceIncludesPpn: true,
        taxBaseAmount: true,
        fakturPpnCode: true,
        inclusivePpnRatePct: true,
        inclusivePphRatePct: true,
        inclusivePphIncluded: true,
        isSiplah: true,
        isAdminLpjNota: true,
        ownerApprovalPending: true,
        isSplitParent: true,
        laborPeriodStart: true,
        laborPeriodEnd: true,
        laborWeekIndex: true,
        _count: { select: { expenseLines: true } },
        expenseLines: { select: expenseLineSelect },
        createdBy: { select: { name: true } },
        category: { select: { name: true } },
        splitChildren: {
          orderBy: { splitIndex: "asc" },
          select: childSelect,
        },
      },
    }),
    prisma.worker.findMany({
      where: { projectId, active: true },
      orderBy: { name: "asc" },
      select: { name: true, role: true, dailyWage: true },
    }),
    getExpenseCategories(),
    (isOwner || canAddLpjNota)
      ? prisma.cashSource.findMany({
          where: { type: { not: "CONSULTANT" } },
          orderBy: { name: "asc" },
          select: { id: true, name: true, type: true },
        })
      : Promise.resolve([]),
  ]);

  const cashSourceOptions = cashSources.map((s) => ({
    id: s.id,
    name: s.name,
    isCash: !isBankChannel(s.type),
  }));

  const materialRef = await loadMaterialReference();
  const materials = materialOptionsForProject(materialRef.items, projectId);

  const knownWorkers = workers.map((w) => ({
    name: w.name,
    role: w.role,
    dailyWage: w.dailyWage,
  }));

  const groups: AdminNotaGroup[] = notas.map((n) => {
    const isSplit = n.isSplitParent && n.splitChildren.length > 0;
    type ExpenseLine = {
      amount: number;
      description: string;
      kind: string;
      isMaterialAlam: boolean | null;
    };
    type ChildTx = (typeof n.splitChildren)[number] & {
      expenseLines?: ExpenseLine[];
    };
    const mapLines = (lines: ExpenseLine[]) =>
      lines.map((l) => ({
        amount: l.amount,
        description: l.description,
        kind: l.kind,
        isMaterialAlam: Boolean(l.isMaterialAlam),
      }));

    const mapInclusive = (t: {
      priceIncludesPpn: boolean;
      taxBaseAmount: number | null;
      fakturPpnCode: string | null;
      inclusivePpnRatePct: unknown;
      inclusivePphRatePct: unknown;
      inclusivePphIncluded: boolean | null;
      isSiplah: boolean;
    }) => ({
      priceIncludesPpn: t.priceIncludesPpn,
      taxBaseAmount: t.taxBaseAmount,
      fakturPpnCode: t.fakturPpnCode,
      inclusivePpnRatePct:
        t.inclusivePpnRatePct != null ? Number(t.inclusivePpnRatePct) : null,
      inclusivePphRatePct:
        t.inclusivePphRatePct != null ? Number(t.inclusivePphRatePct) : null,
      inclusivePphIncluded: t.inclusivePphIncluded,
      isSiplah: t.isSiplah,
    });

    const bkks = isSplit
      ? n.splitChildren.map((c: ChildTx) => ({
          id: c.id,
          date: c.date,
          splitIndex: c.splitIndex,
          amount: c.amount,
          description: c.description,
          vendor: c.breakdownVendor,
          breakdownStatus: c.breakdownStatus,
          breakdownNote: c.breakdownNote,
          isMaterialAlam: Boolean(c.isMaterialAlam),
          ...mapInclusive(c),
          laborPeriodStart: c.laborPeriodStart,
          laborPeriodEnd: c.laborPeriodEnd,
          laborWeekIndex: c.laborWeekIndex,
          lineCount: c._count.expenseLines,
          expenseLines: mapLines(c.expenseLines ?? []),
        }))
      : [
          {
            id: n.id,
            date: n.date,
            splitIndex: null as number | null,
            amount: n.amount,
            description: n.description,
            vendor: n.breakdownVendor,
            breakdownStatus: n.breakdownStatus,
            breakdownNote: n.breakdownNote,
            isMaterialAlam: Boolean(n.isMaterialAlam),
            ...mapInclusive(n),
            laborPeriodStart: n.laborPeriodStart,
            laborPeriodEnd: n.laborPeriodEnd,
            laborWeekIndex: n.laborWeekIndex,
            lineCount: n._count.expenseLines,
            expenseLines: mapLines(n.expenseLines ?? []),
          },
        ];

    let taxAmount = 0;
    let taxLabel = "Belum dihitung";
    let overThreshold = false;
    for (const b of bkks) {
      const bkkMatAlam = b.isMaterialAlam ?? false;
      const tax = computeVoucherTax({
        amount: b.amount,
        description: b.description,
        categoryName: n.category.name,
        isMaterialAlam: bkkMatAlam,
        isMandorExpense: true,
        breakdownStatus: b.breakdownStatus,
        priceIncludesPpn: b.priceIncludesPpn,
        taxBaseAmount: b.taxBaseAmount,
        fakturPpnCode: b.fakturPpnCode,
        inclusivePpnRatePct: b.inclusivePpnRatePct,
        inclusivePphRatePct: b.inclusivePphRatePct,
        isSiplah: b.isSiplah,
        lines: b.expenseLines,
      });
      taxAmount += tax.totalTax;
      taxLabel = tax.label;
      if (tax.overThreshold) overThreshold = true;
    }

    const laborBkk = bkks.find(
      (b) => b.laborWeekIndex != null && b.laborWeekIndex > 0,
    );
    const minBkkDate =
      isSplit && bkks.length > 0
        ? bkks.reduce((min, b) => {
            const bt =
              typeof b.date === "string"
                ? new Date(b.date).getTime()
                : b.date.getTime();
            const mt =
              typeof min === "string"
                ? new Date(min).getTime()
                : min.getTime();
            return bt < mt ? b.date : min;
          }, bkks[0]!.date)
        : n.date;

    return {
      parentId: n.id,
      date: laborBkk?.date ?? minBkkDate,
      mandorTotal: n.amount,
      description: n.description,
      proofUrl: n.proofUrl,
      mandorName: n.createdBy.name,
      isAdminLpjNota: n.isAdminLpjNota,
      ownerApprovalPending: n.ownerApprovalPending,
      isSplit,
      parentStatus: n.breakdownStatus,
      parentNote: n.breakdownNote,
      notifyMuted: n.breakdownNotifyMutedAt != null,
      bkks,
      taxLabel,
      taxAmount,
      overThreshold,
    };
  });

  return (
    <div>
      <PageHeader
        title="Review Nota Mandor"
        description={`${project.name.trim().toUpperCase()} · Pecah isi nota Mandor`}
        actions={
          <Link
            href={`/admin/lpj/${project.id}`}
            className="rounded-lg border border-[var(--line-soft)] px-3 py-2 text-sm text-[var(--ink-muted)] hover:bg-[var(--paper-tint)]"
          >
            ← Menu proyek
          </Link>
        }
      />

      {canAddLpjNota ? (
        <AdminAddLpjNotaForm
          projectId={project.id}
          categories={categories}
          materials={materials}
          cashSourceOptions={cashSourceOptions}
        />
      ) : null}

      {groups.length === 0 ? (
        <EmptyState message="Belum ada nota Mandor / Admin LPJ untuk proyek ini." />
      ) : (
        <AdminMandorNotaReview
          groups={groups}
          knownWorkers={knownWorkers}
          projectId={projectId}
          canConvertToOwnerPay={canAddLpjNota && !isOwner}
        />
      )}
    </div>
  );
}
