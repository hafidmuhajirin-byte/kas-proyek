import { format } from "date-fns";
import { id as localeId } from "date-fns/locale";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import {
  assertProjectAccess,
  isAdmin,
  isOwner,
  isPengawas,
  requireSession,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseAngles, photoAngleLabels } from "@/lib/photo-angles";
import {
  deleteWorkPhotoAction,
  setReferencePhotoAction,
} from "@/lib/actions/pengawas-foto";
import {
  PengawasUnitAngles,
  type AngleSlot,
} from "@/components/PengawasUnitAngles";
import { btnDangerClass, btnSecondaryClass, Card, PageHeader } from "@/components/ui";

export default async function PengawasUnitPage({
  params,
}: {
  params: Promise<{ unitId: string }>;
}) {
  const user = await requireSession();
  if (!isPengawas(user) && !isOwner(user) && !isAdmin(user)) {
    redirect("/dashboard");
  }

  const { unitId } = await params;

  const unit = await prisma.projectWorkUnit.findUnique({
    where: { id: unitId },
    select: {
      id: true,
      name: true,
      projectWork: {
        select: {
          angles: true,
          projectId: true,
          workMenu: { select: { name: true } },
          project: { select: { name: true } },
        },
      },
      photos: {
        orderBy: { takenAt: "desc" },
        select: {
          id: true,
          photoUrl: true,
          takenAt: true,
          angle: true,
          isReference: true,
          headingDeg: true,
          createdBy: { select: { name: true } },
        },
      },
    },
  });
  if (!unit) notFound();

  const projectId = unit.projectWork.projectId;
  if (!(await assertProjectAccess(user, projectId))) redirect("/pengawas");

  const angles = parseAngles(unit.projectWork.angles);

  const slots: AngleSlot[] = angles.map((angle) => {
    const photos = unit.photos.filter((p) => p.angle === angle);
    const reference = photos.find((p) => p.isReference) ?? null;
    const latest = photos[0] ?? null;
    return {
      angle,
      label: photoAngleLabels[angle],
      referenceUrl: reference?.photoUrl ?? null,
      referenceHeading: reference?.headingDeg ?? null,
      latestUrl: latest?.photoUrl ?? null,
      latestAt: latest
        ? format(latest.takenAt, "d MMM yyyy", { locale: localeId })
        : null,
      total: photos.length,
    };
  });

  return (
    <div className="space-y-4">
      <PageHeader
        title={unit.name}
        description={`${unit.projectWork.workMenu.name} · ${unit.projectWork.project.name}`}
      />

      <div>
        <Link href="/pengawas" className="text-sm text-[var(--accent)]">
          ← Kembali ke daftar unit
        </Link>
      </div>

      <PengawasUnitAngles
        unitId={unit.id}
        unitName={unit.name}
        slots={slots}
      />

      {unit.photos.length > 0 ? (
        <Card>
          <h3 className="font-serif text-xl text-slate-950">Riwayat foto</h3>
          <ul className="mt-3 space-y-2">
            {unit.photos.map((photo) => (
              <li
                key={photo.id}
                className="flex items-center gap-3 rounded-xl border border-[var(--line-soft)] p-2"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.photoUrl}
                  alt={photo.angle ? photoAngleLabels[photo.angle] : "Foto"}
                  className="h-16 w-16 shrink-0 rounded-lg object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">
                    {photo.angle ? photoAngleLabels[photo.angle] : "Tanpa sudut"}
                    {photo.isReference ? (
                      <span className="ml-2 rounded-full bg-slate-50 px-2 py-0.5 text-xs font-normal text-slate-800">
                        acuan
                      </span>
                    ) : null}
                  </p>
                  <p className="truncate text-xs text-[var(--ink-faint)]">
                    {format(photo.takenAt, "d MMM yyyy HH:mm", {
                      locale: localeId,
                    })}{" "}
                    · {photo.createdBy.name}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-1">
                  {!photo.isReference ? (
                    <form action={setReferencePhotoAction}>
                      <input type="hidden" name="photoId" value={photo.id} />
                      <button type="submit" className={btnSecondaryClass}>
                        Jadikan acuan
                      </button>
                    </form>
                  ) : null}
                  <form action={deleteWorkPhotoAction}>
                    <input type="hidden" name="photoId" value={photo.id} />
                    <button type="submit" className={btnDangerClass}>
                      Hapus
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
