"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import {
  isOwner,
  isPengawas,
  requireProjectAccess,
  requireSession,
  type SessionUser,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { normalizeSourceName } from "@/lib/site-photo-name";
import { saveSitePhoto, unlinkUpload } from "@/lib/site-photo-store";
import {
  reassignReferenceAfterDelete,
  setReferencePhoto,
} from "@/lib/site-photo-reference";
import { isPhotoAngle, parseAngles, photoAngleLabels } from "@/lib/photo-angles";
import type { FormState } from "@/lib/actions/projects";

/** Pengawas mengunggah, Owner/AdminOK boleh membantu memperbaiki. */
function canManageWorkPhoto(user: SessionUser): boolean {
  return isPengawas(user) || isOwner(user) || user.role === "ADMIN";
}

function parseOptionalFloat(raw: FormDataEntryValue | null): number | null {
  if (raw == null || raw === "") return null;
  const n = Number(String(raw));
  return Number.isFinite(n) ? n : null;
}

function revalidateUnit(unitId: string, projectId: string) {
  revalidatePath("/pengawas");
  revalidatePath(`/pengawas/${unitId}`);
  revalidatePath("/foto-proyek");
  revalidatePath(`/projects/${projectId}`);
}

async function loadUnit(unitId: string) {
  return prisma.projectWorkUnit.findUnique({
    where: { id: unitId },
    select: {
      id: true,
      name: true,
      projectWork: {
        select: {
          angles: true,
          projectId: true,
          project: { select: { latitude: true, longitude: true } },
        },
      },
    },
  });
}

/** Unggah satu foto pekerjaan pada sudut tertentu. */
export async function uploadWorkPhotoAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  if (!canManageWorkPhoto(user)) {
    return { error: "Hanya Pengawas yang dapat mengunggah foto pekerjaan." };
  }

  const unitId = String(formData.get("unitId") ?? "");
  const angleRaw = String(formData.get("angle") ?? "").toUpperCase();
  const caption = String(formData.get("caption") ?? "").trim() || null;
  const file = formData.get("photo");

  if (!unitId || !isPhotoAngle(angleRaw)) {
    return { error: "Unit dan sudut foto wajib dipilih." };
  }
  if (!(file instanceof File) || file.size === 0) {
    return { error: "Foto belum diambil." };
  }

  const unit = await loadUnit(unitId);
  if (!unit) return { error: "Unit pekerjaan tidak ditemukan." };

  const projectId = unit.projectWork.projectId;
  await requireProjectAccess(user, projectId);

  if (!parseAngles(unit.projectWork.angles).includes(angleRaw)) {
    return {
      error: `Sudut ${photoAngleLabels[angleRaw]} tidak dipakai pada pekerjaan ini.`,
    };
  }

  let latitude = parseOptionalFloat(formData.get("latitude"));
  let longitude = parseOptionalFloat(formData.get("longitude"));
  if (latitude != null && (latitude < -90 || latitude > 90)) latitude = null;
  if (longitude != null && (longitude < -180 || longitude > 180)) {
    longitude = null;
  }
  if (latitude == null || longitude == null) {
    // GPS HP gagal — pakai titik map proyek sebagai cadangan.
    latitude = unit.projectWork.project.latitude ?? null;
    longitude = unit.projectWork.project.longitude ?? null;
  }

  let headingDeg = parseOptionalFloat(formData.get("headingDeg"));
  if (headingDeg != null) {
    headingDeg = ((headingDeg % 360) + 360) % 360;
  }

  const takenAt = new Date();
  const sourceName =
    normalizeSourceName(String(formData.get("sourceName") ?? "")) ||
    `pengawas-${unitId}-${angleRaw}-${takenAt.getTime()}.jpg`;

  const duplicate = await prisma.projectSitePhoto.findFirst({
    where: { projectId, sourceName },
    select: { id: true },
  });
  if (duplicate) {
    return { error: "Foto ini sudah pernah diunggah." };
  }

  // Foto pertama pada sudut ini otomatis menjadi acuan ghost overlay.
  const hasReference = await prisma.projectSitePhoto.findFirst({
    where: { workUnitId: unitId, angle: angleRaw, isReference: true },
    select: { id: true },
  });

  let photoUrl: string;
  try {
    photoUrl = await saveSitePhoto(file, "pengawas");
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Gagal menyimpan foto." };
  }

  try {
    await prisma.projectSitePhoto.create({
      data: {
        projectId,
        createdById: user.id,
        workUnitId: unitId,
        angle: angleRaw,
        isReference: !hasReference,
        headingDeg,
        takenAt,
        caption,
        photoUrl,
        sourceName,
        latitude,
        longitude,
      },
    });
  } catch {
    await unlinkUpload(photoUrl);
    return { error: "Gagal menyimpan data foto." };
  }

  revalidateUnit(unitId, projectId);
  return {
    success: hasReference
      ? `Foto ${photoAngleLabels[angleRaw]} tersimpan.`
      : `Foto ${photoAngleLabels[angleRaw]} tersimpan dan dijadikan acuan.`,
  };
}

/** Pindahkan status acuan ke foto lain pada sudut yang sama. */
export async function setReferencePhotoAction(
  formData: FormData,
): Promise<void> {
  const user = await requireSession();
  if (!canManageWorkPhoto(user)) redirect("/pengawas");

  const photoId = String(formData.get("photoId") ?? "");
  if (!photoId) redirect("/pengawas");

  const photo = await prisma.projectSitePhoto.findUnique({
    where: { id: photoId },
    select: {
      id: true,
      projectId: true,
      workUnitId: true,
      angle: true,
    },
  });
  if (!photo?.workUnitId || !photo.angle) redirect("/pengawas");

  await requireProjectAccess(user, photo.projectId);
  await setReferencePhoto(photo.id, photo.workUnitId, photo.angle);

  revalidateUnit(photo.workUnitId, photo.projectId);
  redirect(`/pengawas/${photo.workUnitId}`);
}

/** Hapus foto pekerjaan; acuan berpindah otomatis ke foto tersisa terlama. */
export async function deleteWorkPhotoAction(formData: FormData): Promise<void> {
  const user = await requireSession();
  if (!canManageWorkPhoto(user)) redirect("/pengawas");

  const photoId = String(formData.get("photoId") ?? "");
  if (!photoId) redirect("/pengawas");

  const photo = await prisma.projectSitePhoto.findUnique({
    where: { id: photoId },
    select: {
      id: true,
      photoUrl: true,
      projectId: true,
      workUnitId: true,
      angle: true,
    },
  });
  if (!photo?.workUnitId) redirect("/pengawas");

  await requireProjectAccess(user, photo.projectId);

  await prisma.projectSitePhoto.delete({ where: { id: photo.id } });
  await unlinkUpload(photo.photoUrl);
  await reassignReferenceAfterDelete(photo.workUnitId, photo.angle);

  revalidateUnit(photo.workUnitId, photo.projectId);
  redirect(`/pengawas/${photo.workUnitId}`);
}
