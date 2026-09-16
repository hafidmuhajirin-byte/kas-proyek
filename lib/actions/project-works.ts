"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireOwnerOrAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { FormState } from "@/lib/actions/projects";
import {
  anglesFromFormData,
  MIN_ANGLES,
  serializeAngles,
} from "@/lib/photo-angles";

/** Batas aman generate unit sekaligus. */
const MAX_UNITS_PER_GENERATE = 50;

function revalidateProjectWork(projectId: string) {
  revalidatePath(`/admin/pekerjaan/${projectId}`);
  revalidatePath("/admin/pekerjaan");
  revalidatePath("/pengawas");
  revalidatePath("/foto-proyek");
}

async function loadProjectWork(id: string) {
  return prisma.projectWork.findUnique({
    where: { id },
    select: { id: true, projectId: true, angles: true },
  });
}

/** Tambah satu menu pekerjaan ke proyek (menyalin sudut default masternya). */
export async function addProjectWorkAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireOwnerOrAdmin();
  const projectId = String(formData.get("projectId") ?? "");
  const workMenuId = String(formData.get("workMenuId") ?? "");
  if (!projectId || !workMenuId) {
    return { error: "Proyek dan pekerjaan wajib dipilih." };
  }

  const menu = await prisma.workMenu.findUnique({
    where: { id: workMenuId },
    select: { defaultAngles: true, sortOrder: true },
  });
  if (!menu) return { error: "Pekerjaan tidak ditemukan." };

  try {
    await prisma.projectWork.create({
      data: {
        projectId,
        workMenuId,
        angles: menu.defaultAngles,
        sortOrder: menu.sortOrder,
      },
    });
  } catch {
    return { error: "Pekerjaan itu sudah ada di proyek ini." };
  }

  revalidateProjectWork(projectId);
  return { success: "Pekerjaan ditambahkan ke proyek." };
}

/** Ubah daftar sudut wajib khusus proyek ini. */
export async function updateProjectWorkAnglesAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireOwnerOrAdmin();
  const id = String(formData.get("id") ?? "");
  const angles = anglesFromFormData(formData);
  if (!id) return { error: "Data pekerjaan tidak lengkap." };
  if (angles.length < MIN_ANGLES) {
    return { error: `Pilih minimal ${MIN_ANGLES} sudut pengambilan foto.` };
  }

  const work = await loadProjectWork(id);
  if (!work) return { error: "Pekerjaan tidak ditemukan." };

  await prisma.projectWork.update({
    where: { id },
    data: { angles: serializeAngles(angles) },
  });

  revalidateProjectWork(work.projectId);
  return { success: "Sudut foto diperbarui." };
}

export async function removeProjectWorkAction(formData: FormData) {
  await requireOwnerOrAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const work = await loadProjectWork(id);
  if (!work) return;

  const photos = await prisma.projectSitePhoto.count({
    where: { workUnit: { projectWorkId: id } },
  });
  if (photos > 0) {
    redirect(
      `/admin/pekerjaan/${work.projectId}?error=${encodeURIComponent(
        `Pekerjaan ini tidak bisa dihapus karena sudah punya ${photos} foto.`,
      )}`,
    );
  }

  await prisma.projectWork.delete({ where: { id } });
  revalidateProjectWork(work.projectId);
  redirect(`/admin/pekerjaan/${work.projectId}`);
}

/** Buat unit massal: prefix + 1..jumlah, mis. "Ruang Kelas 1".."Ruang Kelas 10". */
export async function generateProjectWorkUnitsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireOwnerOrAdmin();
  const projectWorkId = String(formData.get("projectWorkId") ?? "");
  const prefix = String(formData.get("prefix") ?? "").trim();
  const from = Number(formData.get("from") ?? 1);
  const to = Number(formData.get("to") ?? 0);

  if (!projectWorkId || !prefix) {
    return { error: "Sebutan unit wajib diisi." };
  }
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) {
    return { error: "Rentang nomor tidak valid." };
  }
  if (to - from + 1 > MAX_UNITS_PER_GENERATE) {
    return { error: `Maksimal ${MAX_UNITS_PER_GENERATE} unit sekali buat.` };
  }

  const work = await loadProjectWork(projectWorkId);
  if (!work) return { error: "Pekerjaan tidak ditemukan." };

  const existing = await prisma.projectWorkUnit.findMany({
    where: { projectWorkId },
    select: { name: true },
  });
  const taken = new Set(existing.map((u) => u.name));

  const rows = [];
  for (let n = from; n <= to; n += 1) {
    const name = `${prefix} ${n}`;
    if (taken.has(name)) continue;
    rows.push({ projectWorkId, name, sortOrder: n });
  }

  if (rows.length === 0) {
    return { error: "Semua unit pada rentang itu sudah ada." };
  }

  await prisma.projectWorkUnit.createMany({ data: rows });
  revalidateProjectWork(work.projectId);
  return { success: `${rows.length} unit berhasil dibuat.` };
}

export async function addProjectWorkUnitAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireOwnerOrAdmin();
  const projectWorkId = String(formData.get("projectWorkId") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!projectWorkId || !name) return { error: "Nama unit wajib diisi." };

  const work = await loadProjectWork(projectWorkId);
  if (!work) return { error: "Pekerjaan tidak ditemukan." };

  const last = await prisma.projectWorkUnit.findFirst({
    where: { projectWorkId },
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  try {
    await prisma.projectWorkUnit.create({
      data: { projectWorkId, name, sortOrder: (last?.sortOrder ?? 0) + 1 },
    });
  } catch {
    return { error: "Unit dengan nama itu sudah ada." };
  }

  revalidateProjectWork(work.projectId);
  return { success: "Unit ditambahkan." };
}

export async function renameProjectWorkUnitAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireOwnerOrAdmin();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  if (!id || !name) return { error: "Nama unit wajib diisi." };

  const unit = await prisma.projectWorkUnit.findUnique({
    where: { id },
    select: { projectWork: { select: { projectId: true } } },
  });
  if (!unit) return { error: "Unit tidak ditemukan." };

  try {
    await prisma.projectWorkUnit.update({ where: { id }, data: { name } });
  } catch {
    return { error: "Unit dengan nama itu sudah ada." };
  }

  revalidateProjectWork(unit.projectWork.projectId);
  return { success: "Nama unit diperbarui." };
}

export async function deleteProjectWorkUnitAction(formData: FormData) {
  await requireOwnerOrAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const unit = await prisma.projectWorkUnit.findUnique({
    where: { id },
    select: {
      name: true,
      projectWork: { select: { projectId: true } },
      _count: { select: { photos: true } },
    },
  });
  if (!unit) return;

  const projectId = unit.projectWork.projectId;
  if (unit._count.photos > 0) {
    redirect(
      `/admin/pekerjaan/${projectId}?error=${encodeURIComponent(
        `Unit "${unit.name}" tidak bisa dihapus karena sudah punya ${unit._count.photos} foto.`,
      )}`,
    );
  }

  await prisma.projectWorkUnit.delete({ where: { id } });
  revalidateProjectWork(projectId);
  redirect(`/admin/pekerjaan/${projectId}`);
}
