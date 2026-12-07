import Link from "next/link";
import { redirect } from "next/navigation";
import {
  getAccessibleProjectIds,
  isAdmin,
  isAdminProyek,
  isLpjViewer,
  isOwner,
  requireLpjAccess,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/money";
import { EmptyState, PageHeader } from "@/components/ui";
import { ListSearchFilter } from "@/components/lpj/ListSearchFilter";
import { computeLpjFundStatus, type LpjFundStatus } from "@/lib/lpj/fund-status";
import { formatPercent } from "@/lib/lpj/physical-progress";
import { FundAlertBadges } from "@/components/lpj/FundAlertList";
import { getJasaStatusForProjects, JASA_KINDS } from "@/lib/lpj/jasa-status";
import { lpjActiveProjectWhere } from "@/lib/lpj/lpj-project-where";
import { countPendingMandorNotasByProject } from "@/lib/lpj/pending-mandor-notas";
import { pengelolaanSplitGap } from "@/components/lpj/JasaFundCard";
import { ProjectJenjangSections } from "@/components/ProjectJenjangSections";
import { SwastaPphNotice } from "@/components/admin/SwastaPphNotice";

type JasaFlags = { unpaid: number; splitGap: number };

export default async function AdminLpjProjectListPage({
  searchParams,
}: {
  searchParams: Promise<{ perlu?: string }>;
}) {
  const user = await requireLpjAccess();
  const onlyAction = (await searchParams).perlu === "1";
  const accessible = await getAccessibleProjectIds(user);

  // Admin Proyek / LPJ Proyek: langsung ke menu LPJ proyeknya (1 proyek)
  if (isAdminProyek(user) || isLpjViewer(user)) {
    if (accessible === "all" || accessible.length === 0) {
      return (
        <div>
          <PageHeader
            title="Proyek LPJ"
            description="Belum ada proyek yang ditugaskan."
          />
          <EmptyState message="Hubungi Owner untuk menugaskan Anda ke satu proyek." />
        </div>
      );
    }
    redirect(`/admin/lpj/${accessible[0]}`);
  }

  const projects = await prisma.project.findMany({
    where: lpjActiveProjectWhere(
      accessible === "all" ? undefined : { id: { in: accessible } },
    ),
    orderBy: { name: "asc" },
    select: {
      id: true,
      name: true,
      location: true,
      contractValue: true,
      jenjang: true,
    },
  });

  const showJasa = isOwner(user) || isAdmin(user);
  const jasaFlags = new Map<string, JasaFlags>();
  if (showJasa) {
    const statuses = await getJasaStatusForProjects(projects.map((p) => p.id));
    for (const [id, st] of statuses) {
      const unpaid = JASA_KINDS.reduce((s, k) => s + Math.max(0, st[k].unpaid ?? 0), 0);
      jasaFlags.set(id, { unpaid, splitGap: Math.max(0, pengelolaanSplitGap(st)) });
    }
  }

  const pendingNotaRows = await countPendingMandorNotasByProject(
    projects.map((p) => p.id),
  );
  const pendingNotaByProject = new Map(
    pendingNotaRows.map((r) => [r.projectId, r.count]),
  );
  const pendingNotaList = pendingNotaRows
    .map((r) => {
      const p = projects.find((x) => x.id === r.projectId);
      return p ? { id: p.id, name: p.name, count: r.count } : null;
    })
    .filter((x): x is { id: string; name: string; count: number } => Boolean(x));
  const totalPendingNotas = pendingNotaList.reduce((s, r) => s + r.count, 0);

  const needsAction = (id: string) => {
    const f = jasaFlags.get(id);
    const jasaNeed = !!f && (f.unpaid > 0 || f.splitGap > 0);
    const notaNeed = (pendingNotaByProject.get(id) ?? 0) > 0;
    return jasaNeed || notaNeed;
  };
  const visibleProjects = onlyAction ? projects.filter((p) => needsAction(p.id)) : projects;
  const totalUnpaid = [...jasaFlags.values()].reduce((s, f) => s + f.unpaid, 0);

  const funds = new Map<string, LpjFundStatus | null>();
  for (const p of visibleProjects) {
    funds.set(p.id, await computeLpjFundStatus(p.id).catch(() => null));
  }

  return (
    <div>
      <PageHeader
        title="Proyek LPJ"
        description="Pilih proyek aktif untuk membuka menu LPJ Swakelola."
      />

      {isAdmin(user) ? <SwastaPphNotice /> : null}

      {pendingNotaList.length > 0 ? (
        <div className="mb-3 rounded-lg border border-amber-200/90 bg-amber-50/80 px-3 py-2.5">
          <p className="text-sm font-medium text-amber-950">
            {totalPendingNotas} nota Mandor menunggu tinjau ({pendingNotaList.length}{" "}
            proyek) — klik untuk membuka Review Nota
          </p>
          <ul className="mt-2 space-y-1">
            {pendingNotaList.map((row) => (
              <li key={row.id}>
                <Link
                  href={`/admin/lpj/${row.id}/nota`}
                  className="flex items-center justify-between gap-3 rounded-md px-2 py-1.5 text-sm text-amber-950 hover:bg-amber-100/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50"
                >
                  <span className="min-w-0 truncate font-medium">
                    {row.name.trim().toUpperCase()}
                  </span>
                  <span className="shrink-0 tabular-nums text-xs text-amber-900/80">
                    {row.count} nota →
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {showJasa && projects.length > 0 ? (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--line-soft)] bg-[var(--surface)] px-3 py-2 text-sm">
          <span className="text-[var(--ink-muted)]">
            Jasa belum dibayar (semua proyek):{" "}
            <span className="font-medium tabular-nums text-[var(--ink)]">{formatRupiah(totalUnpaid)}</span>
          </span>
          <Link
            href={onlyAction ? "/admin/lpj" : "/admin/lpj?perlu=1"}
            className="text-xs text-[var(--accent)] underline"
          >
            {onlyAction ? "Tampilkan semua proyek" : "Hanya yang perlu tindakan"}
          </Link>
        </div>
      ) : null}

      {visibleProjects.length === 0 ? (
        <EmptyState
          message={
            onlyAction
              ? "Tidak ada proyek yang perlu tindakan (jasa / nota Mandor)."
              : "Belum ada proyek aktif."
          }
        />
      ) : (
        <ListSearchFilter placeholder="Cari proyek…">
          <ProjectJenjangSections
            items={visibleProjects}
            renderItem={(p) => {
              const fund = funds.get(p.id) ?? null;
              return (
              <li
                key={p.id}
                data-search={`${p.name} ${p.location}`.toLowerCase()}
                className="flex flex-col gap-1.5 px-3 py-2.5"
              >
                <Link
                  href={`/admin/lpj/${p.id}`}
                  className="flex min-w-0 items-start justify-between gap-3 rounded-md hover:text-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/30"
                >
                  <span className="min-w-0 line-clamp-2 text-sm font-medium text-[var(--ink)]">
                    {p.name.trim().toUpperCase()}
                  </span>
                  <span className="shrink-0 pt-0.5 text-xs tabular-nums text-[var(--ink-muted)]">
                    {formatRupiah(p.contractValue ?? 0)}
                  </span>
                </Link>
                <div className="flex flex-wrap items-center gap-1">
                  <NotaPendingBadge
                    projectId={p.id}
                    count={pendingNotaByProject.get(p.id) ?? 0}
                  />
                  <JasaBadges projectId={p.id} flags={jasaFlags.get(p.id)} />
                  {fund && !fund.excluded ? (
                    <>
                      <FundAlertBadges alerts={fund.alerts} />
                      <Link
                        href={`/admin/lpj/${p.id}/progres`}
                        className="rounded-md px-1 py-0.5 text-[11px] tabular-nums text-[var(--ink-muted)] hover:bg-[var(--paper-tint)]/60 hover:text-[var(--ink)]"
                      >
                        Fisik {fund.latest ? formatPercent(fund.latest.fisik) : "-"} ·
                        Keuangan {formatPercent(fund.keuanganNow)}
                      </Link>
                    </>
                  ) : null}
                </div>
              </li>
              );
            }}
          />
        </ListSearchFilter>
      )}
    </div>
  );
}

function NotaPendingBadge({
  projectId,
  count,
}: {
  projectId: string;
  count: number;
}) {
  if (count <= 0) return null;
  return (
    <Link
      href={`/admin/lpj/${projectId}/nota`}
      className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] text-amber-900 hover:bg-amber-200/80"
    >
      {count} nota menunggu
    </Link>
  );
}

function JasaBadges({ projectId, flags }: { projectId: string; flags?: JasaFlags }) {
  if (!flags || (flags.unpaid <= 0 && flags.splitGap <= 0)) return null;
  return (
    <Link
      href={`/admin/lpj/${projectId}#dana-jasa`}
      className="flex flex-wrap gap-1 text-[11px]"
    >
      {flags.unpaid > 0 ? (
        <span
          title={`Jasa belum dibayar ${formatRupiah(flags.unpaid)}`}
          className="rounded bg-amber-100 px-1.5 py-0.5 text-amber-900"
        >
          Jasa belum dibayar
        </span>
      ) : null}
      {flags.splitGap > 0 ? (
        <span className="rounded bg-sky-100 px-1.5 py-0.5 text-sky-900">
          Pengelolaan belum dipecah
        </span>
      ) : null}
    </Link>
  );
}
