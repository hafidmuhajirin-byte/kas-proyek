import type { PhotoAngle } from "@/lib/generated/prisma/client";
import { prisma } from "@/lib/prisma";

/**
 * Jadikan satu foto sebagai acuan (ghost overlay) untuk kombinasi
 * unit + sudut, dan lepas penanda acuan dari foto lain di sudut yang sama.
 */
export async function setReferencePhoto(
  photoId: string,
  workUnitId: string,
  angle: PhotoAngle,
): Promise<void> {
  await prisma.$transaction([
    prisma.projectSitePhoto.updateMany({
      where: { workUnitId, angle, isReference: true, id: { not: photoId } },
      data: { isReference: false },
    }),
    prisma.projectSitePhoto.update({
      where: { id: photoId },
      data: { isReference: true },
    }),
  ]);
}

/**
 * Setelah foto acuan dihapus, pindahkan status acuan ke foto tersisa yang
 * paling lama pada sudut itu. Tanpa sisa foto, sudut kembali kosong dan
 * foto berikutnya otomatis menjadi acuan baru.
 */
export async function reassignReferenceAfterDelete(
  workUnitId: string | null,
  angle: PhotoAngle | null,
): Promise<void> {
  if (!workUnitId || !angle) return;

  const stillHasReference = await prisma.projectSitePhoto.findFirst({
    where: { workUnitId, angle, isReference: true },
    select: { id: true },
  });
  if (stillHasReference) return;

  const oldest = await prisma.projectSitePhoto.findFirst({
    where: { workUnitId, angle },
    orderBy: [{ takenAt: "asc" }, { createdAt: "asc" }],
    select: { id: true },
  });
  if (!oldest) return;

  await prisma.projectSitePhoto.update({
    where: { id: oldest.id },
    data: { isReference: true },
  });
}
