import Link from "next/link";
import { redirect } from "next/navigation";
import {
  getAccessibleProjectIds,
  isAdmin,
  isOwner,
  isPengawas,
  requireSession,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseAngles } from "@/lib/photo-angles";
import { Card, EmptyState, PageHeader } from "@/components/ui";

export default async function PengawasPage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const user = await requireSession();
  if (!isPengawas(user) && !isOwner(user) && !isAdmin(user)) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const ids = await getAccessibleProjectIds(user);

  const projects = await prisma.project.findMany({
    where: {
      status: "ACTIVE",
      ...(ids === "all" ? {} : { id: { in: ids } }),
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true, location: true },
  });

  if (projects.length === 0) {
    return (
      <Card>
        <EmptyState message="Belum ada proyek yang ditugaskan. Hubungi AdminOK." />
      </Card>
    );
  }

  const activeId =
    params.projectId && projects.some((p) => p.id === params.projectId)
      ? params.projectId
      : projects[0]!.id;
  const activeProject = projects.find((p) => p.id === activeId)!;

  const works = await prisma.projectWork.findMany({
    where: { projectId: activeId },
    orderBy: { sortOrder: "asc" },
    include: {
      workMenu: { select: { name: true } },
      units: {
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        include: {
          photos: {
            where: { angle: { not: null } },
            select: { angle: true },
          },
        },
      },
    },
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title="Foto Pekerjaan"
        description={`${activeProject.name} · ${activeProject.location}`}
      />

      {projects.length > 1 ? (
        <Card>
          <p className="mb-2 text-sm font-medium text-[var(--ink)]/85">
            Pilih proyek
          </p>
          <div className="flex flex-wrap gap-2">
            {projects.map((project) => (
              <Link
                key={project.id}
                href={`/pengawas?projectId=${project.id}`}
                className={`min-h-11 rounded-lg border px-3 py-2 text-sm ${
                  project.id === activeId
                    ? "border-[var(--accent)] bg-[var(--accent)]/10 font-medium text-[var(--accent)]"
                    : "border-[var(--line-soft)] text-[var(--ink)]"
                }`}
              >
                {project.name}
              </Link>
            ))}
          </div>
        </Card>
      ) : null}

      {works.length === 0 ? (
        <Card>
          <EmptyState message="Belum ada pekerjaan diatur untuk proyek ini. Hubungi AdminOK." />
        </Card>
      ) : (
        works.map((work) => {
          const angles = parseAngles(work.angles);
          return (
            <Card key={work.id}>
              <h3 className="font-serif text-xl text-teal-950">
                {work.workMenu.name}
              </h3>

              {work.units.length === 0 ? (
                <p className="mt-2 text-sm text-[var(--ink-faint)]">
                  Belum ada unit. Hubungi AdminOK.
                </p>
              ) : (
                <ul className="mt-3 divide-y divide-teal-900/5 rounded-xl border border-[var(--line-soft)]">
                  {work.units.map((unit) => {
                    const covered = new Set(
                      unit.photos.map((p) => p.angle).filter(Boolean),
                    );
                    const done = angles.filter((a) => covered.has(a)).length;
                    const complete = done === angles.length;
                    return (
                      <li key={unit.id}>
                        <Link
                          href={`/pengawas/${unit.id}`}
                          className="flex min-h-14 items-center justify-between gap-3 px-3 py-3 text-sm"
                        >
                          <span className="min-w-0 truncate font-medium text-[var(--ink)]">
                            {unit.name}
                          </span>
                          <span
                            className={`shrink-0 rounded-full px-2.5 py-1 text-xs ${
                              complete
                                ? "bg-emerald-50 text-emerald-800"
                                : done === 0
                                  ? "bg-stone-100 text-stone-600"
                                  : "bg-amber-50 text-amber-800"
                            }`}
                          >
                            {done}/{angles.length} sudut
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Card>
          );
        })
      )}
    </div>
  );
}
