"use server";

import { revalidatePath } from "next/cache";
import { mkdir, writeFile } from "fs/promises";
import path from "path";
import { canAddAdminLpjNota, isOwner, requireLpjAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatRupiah, parseRupiahInput } from "@/lib/money";
import { matNotaDescription } from "@/lib/material-nota-generator";
import { syncProjectTaxObligations } from "@/lib/tax-obligations";
import type { FormState } from "@/lib/actions/projects";
import {
  createOwnerPaidDisbursement,
  resolveOwnerPayment,
  type OwnerPayment,
} from "@/lib/owner-paid-nota";
import { getPencairanOptionsForProject } from "@/lib/mandor-pencairan";
import { pickDefaultDisbursement } from "@/lib/mandor-pencairan-shared";
import { ymd } from "@/lib/lpj/physical-progress";
import {
  ADMIN_LPJ_PREFIX,
  NOTA_SUSULAN_PREFIX,
  awaitingOwnerPayUpdateData,
  canMarkNotaAwaitingOwnerPay,
  stripNotaPrefix,
} from "@/lib/lpj/awaiting-owner-pay";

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

/**
 * Admin menambahkan nota khusus LPJ (nilai penuh di BKU/BKT/pajak).
 * Di Owner tampil sebagai bukti tambahan Rp 0 — tidak menambah totalBukti / kas.
 * Tidak wajib tautan pencairan Mandor.
 */
export async function createAdminLpjNotaAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const projectId = String(formData.get("projectId") ?? "");
  const user = await requireLpjAccess(projectId);
  if (!canAddAdminLpjNota(user)) {
    return { error: "Hanya Owner atau AdminOK yang dapat menambah nota LPJ." };
  }

  const descriptionRaw = String(formData.get("description") ?? "").trim();
  const dateRaw = String(formData.get("date") ?? "");
  const amount = parseRupiahInput(String(formData.get("amount") ?? "0"));
  const categoryId = String(formData.get("categoryId") ?? "");
  const isMaterialAlam = formData.get("isMaterialAlam") === "on";
  const proofUrlField = String(formData.get("proofUrl") ?? "").trim();

  if (!projectId || !descriptionRaw || !dateRaw || amount <= 0) {
    return { error: "Proyek, tanggal, nominal, dan uraian wajib diisi." };
  }
  if (!categoryId) {
    return { error: "Kategori belanja wajib dipilih." };
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, status: true, standaloneBookkeeping: true },
  });
  if (!project || project.status !== "ACTIVE") {
    return { error: "Proyek tidak ditemukan atau tidak aktif." };
  }

  const date = new Date(dateRaw);
  if (Number.isNaN(date.getTime())) return { error: "Tanggal tidak valid." };

  const isRealNota = formData.get("isRealNota") === "on";
  const paidByOwner =
    isRealNota &&
    !project.standaloneBookkeeping &&
    formData.get("payer") === "OWNER";

  // AdminOK: "Dibayar Owner" menunggu persetujuan Owner — belum memotong kas.
  const awaitingOwner = paidByOwner && !isOwner(user);

  let linkedMandorDisbursementId: string | null = null;
  let ownerPay: OwnerPayment | null = null;
  if (paidByOwner && !awaitingOwner) {
    const resolved = await resolveOwnerPayment({
      projectId,
      mandorId: String(formData.get("payMandorId") ?? ""),
      cashSourceId: String(formData.get("payCashSourceId") ?? ""),
      amount,
    });
    if ("error" in resolved) return resolved;
    ownerPay = resolved;
  } else if (isRealNota && !project.standaloneBookkeeping && !paidByOwner) {
    let disbursementId = String(formData.get("linkedMandorDisbursementId") ?? "");
    if (!disbursementId) {
      const options = (await getPencairanOptionsForProject(projectId))
        .filter((o) => o.kind === "disbursement")
        .map((o) => ({ id: o.id, date: ymd(o.date), remaining: o.remaining }));
      disbursementId = pickDefaultDisbursement(options, dateRaw.slice(0, 10))?.id ?? "";
      if (!disbursementId) {
        return { error: "Belum ada pencairan Mandor di proyek ini — pilih \"Dibayar Owner\"." };
      }
    }
    const disbursement = await prisma.mandorDisbursement.findFirst({
      where: { id: disbursementId, projectId },
      select: { id: true },
    });
    if (!disbursement) return { error: "Pencairan Mandor tidak valid." };
    linkedMandorDisbursementId = disbursement.id;
  }

  const category = await prisma.category.findFirst({
    where: { id: categoryId, type: "EXPENSE" },
    select: { id: true },
  });
  if (!category) {
    return { error: "Kategori belanja tidak valid." };
  }

  let proofUrl: string | null = null;
  try {
    proofUrl = await saveProof(formData.get("proof") as File | null);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Gagal unggah bukti." };
  }
  if (!proofUrl && proofUrlField) {
    if (!/^https?:\/\//i.test(proofUrlField) && !proofUrlField.startsWith("/")) {
      return { error: "URL bukti tidak valid." };
    }
    proofUrl = proofUrlField;
  }
  const cashSource =
    (await prisma.cashSource.findFirst({ where: { type: "CASH" } })) ??
    (await prisma.cashSource.findFirst());
  if (!cashSource) return { error: "Sumber kas belum ada." };

  const prefix = isRealNota ? NOTA_SUSULAN_PREFIX : ADMIN_LPJ_PREFIX;
  const description = paidByOwner
    ? stripNotaPrefix(descriptionRaw)
    : descriptionRaw.startsWith(prefix)
      ? descriptionRaw
      : `${prefix} ${stripNotaPrefix(descriptionRaw)}`;

  if (isRealNota) {
    const dayStart = new Date(date);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(date);
    dayEnd.setHours(23, 59, 59, 999);
    const duplicate = await prisma.transaction.findFirst({
      where: {
        projectId,
        isMandorExpense: true,
        amount,
        description,
        date: { gte: dayStart, lte: dayEnd },
        createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
      },
      select: { id: true },
    });
    if (duplicate) {
      return {
        error: "Nota ini sudah tersimpan (duplikat). Periksa daftar nota — jangan simpan ulang.",
      };
    }
  }

  const notaData = {
    date,
    type: "EXPENSE" as const,
    amount,
    description,
    proofUrl,
    projectId,
    cashSourceId: cashSource.id,
    categoryId: category.id,
    createdById: user.id,
    isMandorExpense: true,
    isAdminLpjNota: !isRealNota || awaitingOwner,
    isMaterialAlam,
    isFromGlobalCash: false,
    linkedContractorAdvanceId: null,
    ...(awaitingOwner
      ? { ownerApproval: "NOTA_OWNER" as const, ownerApprovalPending: true }
      : {}),
  };

  if (ownerPay) {
    const pay = ownerPay;
    await prisma.$transaction(async (db) => {
      const disbursementId = await createOwnerPaidDisbursement(db, {
        date,
        amount,
        description,
        proofUrl,
        projectId,
        createdById: user.id,
        pay,
      });
      await db.transaction.create({
        data: { ...notaData, linkedMandorDisbursementId: disbursementId },
      });
    });
    revalidateNotaPaths(projectId);
    return {
      success: `Nota tersimpan — kas Owner terpotong ${formatRupiah(amount)} (dibayar langsung untuk ${pay.mandorName}).`,
    };
  }

  await prisma.transaction.create({
    data: { ...notaData, linkedMandorDisbursementId },
  });

  revalidateNotaPaths(projectId);

  if (awaitingOwner) return { success: "Tercatat di LPJ — menunggu persetujuan Owner." };
  if (!isRealNota) return { success: "Nota Admin LPJ berhasil ditambahkan." };
  return {
    success: project.standaloneBookkeeping
      ? "Nota asli tersimpan — memotong saldo kas proyek."
      : "Nota asli tersimpan — memotong sisa dana Mandor.",
  };
}

function revalidateNotaPaths(projectId: string) {
  revalidatePath(`/admin/lpj/${projectId}/nota`);
  revalidatePath(`/admin/lpj/${projectId}`);
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/admin-proyek");
  revalidatePath("/mandor");
  revalidatePath("/dashboard");
  revalidatePath("/transactions");
  revalidatePath("/transactions/project");
}

/**
 * Proyek mandiri: jadikan nota Admin LPJ sebagai nota asli (potong kas), atau
 * batalkan. Hanya nota berawalan [Nota susulan] yang bisa dikembalikan.
 */
export async function setNotaSusulanAction(
  transactionId: string,
  on: boolean,
): Promise<FormState> {
  const tx = await prisma.transaction.findUnique({
    where: { id: transactionId },
    select: {
      id: true,
      type: true,
      projectId: true,
      description: true,
      isMandorExpense: true,
      isAdminLpjNota: true,
      isSplitParent: true,
      splitParentId: true,
      project: { select: { standaloneBookkeeping: true } },
    },
  });
  if (!tx || !tx.projectId || tx.type !== "EXPENSE" || !tx.isMandorExpense) {
    return { error: "Nota tidak ditemukan." };
  }
  const user = await requireLpjAccess(tx.projectId);
  if (!canAddAdminLpjNota(user)) {
    return { error: "Hanya Owner atau AdminOK yang dapat mengubah nota LPJ." };
  }
  if (!tx.project?.standaloneBookkeeping) {
    return { error: "Hanya untuk proyek mandiri." };
  }
  if (tx.isSplitParent || tx.splitParentId) {
    return { error: "Nota yang sudah di-split tidak bisa diubah — batalkan split dulu." };
  }

  if (on) {
    if (!tx.isAdminLpjNota) return { error: "Nota ini sudah memotong kas." };
    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        isAdminLpjNota: false,
        description: `${NOTA_SUSULAN_PREFIX} ${stripNotaPrefix(tx.description)}`,
      },
    });
  } else {
    if (tx.isAdminLpjNota || !tx.description.startsWith(NOTA_SUSULAN_PREFIX)) {
      return { error: "Hanya nota susulan yang bisa dibatalkan." };
    }
    await prisma.transaction.update({
      where: { id: tx.id },
      data: {
        isAdminLpjNota: true,
        description: `${ADMIN_LPJ_PREFIX} ${stripNotaPrefix(tx.description)}`,
      },
    });
  }

  revalidateNotaPaths(tx.projectId);
  return {
    success: on ? "Nota memotong kas proyek." : "Nota kembali hanya untuk LPJ.",
  };
}

type BatchItem = { label: string; qty: number; unit: string; price: number; alam: boolean };
type BatchNota = {
  date: Date;
  recipient: string;
  categoryId: string;
  description: string;
  items: BatchItem[];
};

const MAX_BATCH_NOTAS = 100;
const MAX_ITEMS_PER_NOTA = 50;

function parseBatchNota(raw: unknown, idx: number): BatchNota | string {
  const n = (raw ?? {}) as Record<string, unknown>;
  const label = `Nota ${idx + 1}`;
  const date = new Date(String(n.date ?? ""));
  if (Number.isNaN(date.getTime())) return `${label}: tanggal tidak valid.`;
  const categoryId = String(n.categoryId ?? "");
  if (!categoryId) return `${label}: kategori wajib dipilih.`;
  const rawItems = Array.isArray(n.items) ? n.items : [];
  if (rawItems.length === 0) return `${label}: minimal 1 item.`;
  if (rawItems.length > MAX_ITEMS_PER_NOTA) return `${label}: maksimal ${MAX_ITEMS_PER_NOTA} item.`;
  const items: BatchItem[] = [];
  for (const [i, r] of rawItems.entries()) {
    const it = (r ?? {}) as Record<string, unknown>;
    const name = String(it.label ?? "").trim().slice(0, 500);
    const qty = Number(it.qty);
    const price = Math.round(Number(it.price));
    if (!name) return `${label}, item ${i + 1}: uraian wajib diisi.`;
    if (!(qty > 0) || !Number.isFinite(qty)) return `${label}, item ${i + 1}: volume harus > 0.`;
    if (!(price > 0)) return `${label}, item ${i + 1}: harga harus > 0.`;
    items.push({
      label: name,
      qty,
      unit: String(it.unit ?? "").trim().slice(0, 50),
      price,
      alam: it.alam === true,
    });
  }
  const recipient = String(n.recipient ?? "").trim().slice(0, 190);
  const description =
    String(n.description ?? "").trim() || matNotaDescription({ recipient, items: items.map((it) => ({ ...it, key: "" })) });
  return { date, recipient, categoryId, description, items };
}

/**
 * Banyak nota Admin LPJ sekaligus (hasil generate dari referensi material).
 * Tiap nota = satu transaksi isAdminLpjNota + rincian MandorExpenseLine MATERIAL.
 * Bukti opsional (satu bukti untuk semua nota bila diunggah).
 */
export async function createAdminLpjNotasBatchAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const projectId = String(formData.get("projectId") ?? "");
  const user = await requireLpjAccess(projectId);
  if (!canAddAdminLpjNota(user)) {
    return { error: "Hanya Owner atau AdminOK yang dapat menambah nota LPJ." };
  }

  let rawNotas: unknown;
  try {
    rawNotas = JSON.parse(String(formData.get("notas") ?? "[]"));
  } catch {
    return { error: "Data nota tidak valid." };
  }
  if (!Array.isArray(rawNotas) || rawNotas.length === 0) {
    return { error: "Belum ada nota dengan item yang lengkap." };
  }
  if (rawNotas.length > MAX_BATCH_NOTAS) {
    return { error: `Maksimal ${MAX_BATCH_NOTAS} nota sekali simpan.` };
  }
  const notas: BatchNota[] = [];
  for (const [i, raw] of rawNotas.entries()) {
    const parsed = parseBatchNota(raw, i);
    if (typeof parsed === "string") return { error: parsed };
    notas.push(parsed);
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, status: true },
  });
  if (!project || project.status !== "ACTIVE") {
    return { error: "Proyek tidak ditemukan atau tidak aktif." };
  }

  const categoryIds = [...new Set(notas.map((n) => n.categoryId))];
  const validCategories = await prisma.category.findMany({
    where: { id: { in: categoryIds }, type: "EXPENSE" },
    select: { id: true },
  });
  if (validCategories.length !== categoryIds.length) {
    return { error: "Ada kategori belanja yang tidak valid." };
  }

  let proofUrl: string | null = null;
  try {
    proofUrl = await saveProof(formData.get("proof") as File | null);
  } catch (e) {
    return { error: e instanceof Error ? e.message : "Gagal unggah bukti." };
  }

  const cashSource =
    (await prisma.cashSource.findFirst({ where: { type: "CASH" } })) ??
    (await prisma.cashSource.findFirst());
  if (!cashSource) return { error: "Sumber kas belum ada." };

  const names = [...new Set(notas.flatMap((n) => n.items.map((it) => it.label)))];
  const masters = await prisma.materialMaster.findMany({
    where: { name: { in: names } },
    select: { id: true, name: true },
  });
  const masterId = new Map(masters.map((m) => [m.name.trim().toLowerCase(), m.id]));

  await prisma.$transaction(
    async (tx) => {
      for (const n of notas) {
        const amount = n.items.reduce((s, it) => s + Math.round(it.qty * it.price), 0);
        await tx.transaction.create({
          data: {
            date: n.date,
            type: "EXPENSE",
            amount,
            description: n.description.startsWith(ADMIN_LPJ_PREFIX)
              ? n.description
              : `${ADMIN_LPJ_PREFIX} ${n.description}`,
            proofUrl,
            projectId,
            cashSourceId: cashSource.id,
            categoryId: n.categoryId,
            createdById: user.id,
            isMandorExpense: true,
            isAdminLpjNota: true,
            isMaterialAlam: n.items.every((it) => it.alam),
            breakdownStatus: "APPROVED",
            breakdownVendor: n.recipient || null,
            isFromGlobalCash: false,
            linkedMandorDisbursementId: null,
            linkedContractorAdvanceId: null,
            expenseLines: {
              create: n.items.map((it) => ({
                kind: "MATERIAL" as const,
                description: it.label,
                quantity: it.qty,
                unit: it.unit || null,
                unitPrice: it.price,
                amount: Math.round(it.qty * it.price),
                isMaterialAlam: it.alam,
                createdById: user.id,
                materialMasterId: masterId.get(it.label.trim().toLowerCase()) ?? null,
              })),
            },
          },
        });
      }
    },
    { timeout: 30_000 },
  );

  await syncProjectTaxObligations(projectId);

  revalidatePath(`/admin/lpj/${projectId}/nota`);
  revalidatePath(`/admin/lpj/${projectId}`);
  revalidatePath(`/projects/${projectId}`);
  revalidatePath("/dashboard");
  revalidatePath("/transactions");
  revalidatePath("/transactions/project");

  const total = notas.reduce(
    (s, n) => s + n.items.reduce((a, it) => a + Math.round(it.qty * it.price), 0),
    0,
  );
  const itemCount = notas.reduce((s, n) => s + n.items.length, 0);
  return {
    success: `${notas.length} nota Admin LPJ · ${itemCount} item tersimpan · total ${formatRupiah(total)}.`,
  };
}

/**
 * AdminOK: ubah nota PENDING (termasuk Nota Susulan) menjadi antrian Dibayar Owner.
 * Tidak memotong kas — Owner bayar nanti. Lepas tautan pencairan Mandor.
 */
export async function markNotaAwaitingOwnerPayAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const parentId = String(formData.get("parentId") ?? "").trim();
  if (!parentId) return { error: "Nota tidak valid." };

  const parent = await prisma.transaction.findUnique({
    where: { id: parentId },
    select: {
      id: true,
      type: true,
      projectId: true,
      description: true,
      isMandorExpense: true,
      isAdminLpjNota: true,
      isSplitParent: true,
      splitParentId: true,
      breakdownStatus: true,
      ownerApproval: true,
      ownerApprovalPending: true,
      ownerApprovedAt: true,
      linkedMandorDisbursementId: true,
      project: { select: { standaloneBookkeeping: true, status: true } },
      splitChildren: {
        select: {
          id: true,
          description: true,
          breakdownStatus: true,
        },
      },
    },
  });

  if (
    !parent ||
    !parent.projectId ||
    parent.type !== "EXPENSE" ||
    !parent.isMandorExpense
  ) {
    return { error: "Nota tidak ditemukan." };
  }
  if (parent.splitParentId) {
    return { error: "Ubah dari nota induk, bukan pecahan BKK." };
  }

  const user = await requireLpjAccess(parent.projectId);
  if (!canAddAdminLpjNota(user)) {
    return { error: "Hanya AdminOK yang dapat mengubah ke Dibayar Owner." };
  }
  if (isOwner(user)) {
    return {
      error:
        "Owner bayar lewat panel Bayar dari kas Owner, bukan lewat aksi ini.",
    };
  }
  if (!parent.project || parent.project.status !== "ACTIVE") {
    return { error: "Proyek tidak aktif." };
  }
  if (
    !canMarkNotaAwaitingOwnerPay({
      ownerApprovalPending: parent.ownerApprovalPending,
      ownerApproval: parent.ownerApproval,
      ownerApprovedAt: parent.ownerApprovedAt,
      breakdownStatus: parent.breakdownStatus,
      childStatuses: parent.splitChildren.map((c) => c.breakdownStatus),
      standaloneBookkeeping: parent.project.standaloneBookkeeping,
    })
  ) {
    if (parent.project.standaloneBookkeeping) {
      return {
        error:
          "Proyek mandiri memakai alur Nota Susulan / potong kas proyek, bukan Dibayar Owner.",
      };
    }
    if (
      parent.ownerApprovalPending &&
      parent.ownerApproval === "NOTA_OWNER"
    ) {
      return { error: "Nota ini sudah menunggu persetujuan Owner." };
    }
    if (parent.ownerApprovedAt) {
      return { error: "Nota ini sudah dibayar / disetujui Owner." };
    }
    if (
      parent.breakdownStatus !== "PENDING" ||
      parent.splitChildren.some((c) => c.breakdownStatus !== "PENDING")
    ) {
      return {
        error:
          "Hanya nota PENDING (semua pecahan) yang bisa diubah ke Dibayar Owner.",
      };
    }
    return { error: "Nota tidak memenuhi syarat Dibayar Owner." };
  }

  const ids = [parent.id, ...parent.splitChildren.map((c) => c.id)];
  const descById = new Map<string, string>([
    [parent.id, parent.description],
    ...parent.splitChildren.map(
      (c) => [c.id, c.description] as [string, string],
    ),
  ]);

  await prisma.$transaction(
    ids.map((id) =>
      prisma.transaction.update({
        where: { id },
        data: awaitingOwnerPayUpdateData(descById.get(id) ?? ""),
      }),
    ),
  );

  revalidateNotaPaths(parent.projectId);
  return { success: "Tercatat di LPJ — menunggu persetujuan Owner." };
}
