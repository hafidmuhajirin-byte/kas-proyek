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

function revalidateWorkMenus() {
  revalidatePath("/admin/pekerjaan");
  revalidatePath("/pengawas");
}

export async function createWorkMenuAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireOwnerOrAdmin();
  const name = String(formData.get("name") ?? "").trim();
  const unitLabel = String(formData.get("unitLabel") ?? "").trim();
  const angles = anglesFromFormData(formData);

  if (!name) return { error: "Nama pekerjaan wajib diisi." };
  if (angles.length < MIN_ANGLES) {
    return { error: `Pilih minimal ${MIN_ANGLES} sudut pengambilan foto.` };
  }

  const last = await prisma.workMenu.findFirst({
    orderBy: { sortOrder: "desc" },
    select: { sortOrder: true },
  });

  try {
    await prisma.workMenu.create({
      data: {
        name,
        unitLabel: unitLabel || null,
        defaultAngles: serializeAngles(angles),
        sortOrder: (last?.sortOrder ?? 0) + 1,
      },
    });
  } catch {
    return { error: "Pekerjaan dengan nama itu sudah ada." };
  }

  revalidateWorkMenus();
  return { success: "Menu pekerjaan berhasil ditambahkan." };
}

export async function updateWorkMenuAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireOwnerOrAdmin();
  const id = String(formData.get("id") ?? "");
  const name = String(formData.get("name") ?? "").trim();
  const unitLabel = String(formData.get("unitLabel") ?? "").trim();
  const sortOrder = Number(formData.get("sortOrder") ?? 0);
  const active = formData.get("active") === "on";
  const angles = anglesFromFormData(formData);

  if (!id || !name) return { error: "Data pekerjaan tidak lengkap." };
  if (angles.length < MIN_ANGLES) {
    return { error: `Pilih minimal ${MIN_ANGLES} sudut pengambilan foto.` };
  }

  try {
    await prisma.workMenu.update({
      where: { id },
      data: {
        name,
        unitLabel: unitLabel || null,
        defaultAngles: serializeAngles(angles),
        sortOrder: Number.isFinite(sortOrder) ? sortOrder : 0,
        active,
      },
    });
  } catch {
    return { error: "Gagal memperbarui (mungkin nama sudah dipakai)." };
  }

  revalidateWorkMenus();
  return { success: "Menu pekerjaan berhasil diperbarui." };
}

export async function deleteWorkMenuAction(formData: FormData) {
  await requireOwnerOrAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) return;

  const used = await prisma.projectWork.count({ where: { workMenuId: id } });
  if (used > 0) {
    redirect(
      `/admin/pekerjaan?error=${encodeURIComponent(
        `Pekerjaan ini masih dipakai ${used} proyek. Nonaktifkan saja agar riwayat foto tetap utuh.`,
      )}`,
    );
  }

  await prisma.workMenu.delete({ where: { id } });
  revalidateWorkMenus();
  redirect("/admin/pekerjaan");
}
