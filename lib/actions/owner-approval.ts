"use server";

import { revalidatePath } from "next/cache";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { isOwner, requireLpjAccess, requireSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseRupiahInput } from "@/lib/money";
import {
  approveKasBesar,
  approveMandor,
  createJasaPending,
  deleteOwnPending,
  rejectPending,
  updatePending,
  type ApprovalResult,
} from "@/lib/owner-approval-core";
import type { FormState } from "@/lib/actions/projects";

async function saveProof(file: File | null): Promise<string | null> {
  if (!file || file.size === 0) return null;
  if (file.size > 5 * 1024 * 1024) {
    throw new Error("Ukuran bukti maksimal 5 MB.");
  }
  const allowed = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
  if (!allowed.includes(file.type)) {
    throw new Error("Bukti harus berupa JPG, PNG, WEBP, atau PDF.");
  }
  const uploadsDir = path.join(process.cwd(), "public", "uploads");
  await mkdir(uploadsDir, { recursive: true });
  const ext =
    file.type === "application/pdf"
      ? ".pdf"
      : file.type === "image/png"
        ? ".png"
        : file.type === "image/webp"
          ? ".webp"
          : ".jpg";
  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
  await writeFile(
    path.join(uploadsDir, filename),
    Buffer.from(await file.arrayBuffer()),
  );
  return `/uploads/${filename}`;
}

function finish(res: ApprovalResult): FormState {
  if (res.projectIds?.length) {
    revalidatePath("/transactions");
    revalidatePath("/transactions/project");
    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath("/mandor");
    revalidatePath("/admin/lpj");
    for (const id of res.projectIds) {
      revalidatePath(`/admin/lpj/${id}`);
      revalidatePath(`/admin/lpj/${id}/nota`);
      revalidatePath(`/admin/lpj/${id}/pajak`);
      revalidatePath(`/projects/${id}`);
    }
  }
  return res.error ? { error: res.error } : { success: res.success };
}

export async function createJasaPendingAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const projectId = String(formData.get("projectId") ?? "");
  const user = await requireLpjAccess(projectId);
  const dateRaw = String(formData.get("date") ?? "");
  if (!dateRaw) return { error: "Tanggal wajib diisi." };

  let proofUrl: string | null = null;
  try {
    proofUrl = await saveProof(formData.get("proof") as File | null);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Gagal unggah bukti." };
  }

  return finish(
    await createJasaPending(user, {
      projectId,
      categoryId: String(formData.get("categoryId") ?? ""),
      date: new Date(dateRaw),
      amount: parseRupiahInput(String(formData.get("amount") ?? "0")),
      description: String(formData.get("description") ?? "").trim(),
      proofUrl,
    }),
  );
}

export async function updatePendingAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await requireSession();
  const dateRaw = String(formData.get("date") ?? "");
  if (!dateRaw) return { error: "Tanggal wajib diisi." };
  return finish(
    await updatePending(user, {
      id: String(formData.get("id") ?? ""),
      amount: parseRupiahInput(String(formData.get("amount") ?? "0")),
      date: new Date(dateRaw),
      categoryId: String(formData.get("categoryId") ?? ""),
      description: String(formData.get("description") ?? "").trim(),
    }),
  );
}

export async function deleteOwnPendingAction(id: string): Promise<FormState> {
  return finish(await deleteOwnPending(await requireSession(), id));
}

export async function rejectPendingAction(id: string, reason: string): Promise<FormState> {
  return finish(await rejectPending(await requireSession(), id, reason));
}

export async function approveKasBesarAction(input: {
  ids: string[];
  cashSourceId: string;
  mandorId?: string;
  settleMode?: "MANDOR" | "OWNER_DIRECT";
}): Promise<FormState> {
  return finish(await approveKasBesar(await requireSession(), input));
}

export async function approveMandorAction(input: {
  ids: string[];
  disbursementId?: string;
}): Promise<FormState> {
  return finish(await approveMandor(await requireSession(), input));
}

/** AdminOK: tandai pemberitahuan penolakan sudah dibaca. */
export async function dismissRejectionAction(id: string): Promise<FormState> {
  const user = await requireSession();
  const row = await prisma.ownerApprovalRejection.findUnique({
    where: { id },
    select: { id: true, createdById: true, projectId: true },
  });
  if (!row) return { error: "Data tidak ditemukan." };
  if (!isOwner(user) && row.createdById !== user.id) return { error: "Tidak berwenang." };
  await prisma.ownerApprovalRejection.update({
    where: { id },
    data: { dismissedAt: new Date() },
  });
  revalidatePath(`/admin/lpj/${row.projectId}`);
  return { success: "Ditandai sudah dibaca." };
}
