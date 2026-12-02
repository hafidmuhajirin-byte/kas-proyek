"use server";

import { revalidatePath } from "next/cache";
import { requireLpjEditor } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import type { FormState } from "@/lib/actions/projects";
import {
  cashBalanceBeforeMonth,
  listTalanganMonthSuggestions,
  suggestTalanganAmount,
} from "@/lib/buku-kas/dana-talangan";
import { loadCashEventsForTalangan } from "@/lib/lpj/load-dana-talangan-suggestions";

function parseIntSafe(v: unknown): number | null {
  const n = Number(String(v ?? "").replace(/\D/g, ""));
  return Number.isFinite(n) && n >= 0 ? Math.round(n) : null;
}

function parseDateLocal(iso: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return new Date(y, mo - 1, d, 12, 0, 0, 0);
}

function defaultAgreementNo(year: number, month: number, projectName: string): string {
  const short = projectName
    .replace(/[^A-Za-z0-9]+/g, "")
    .slice(0, 8)
    .toUpperCase() || "PRJ";
  return `DT/${year}${String(month).padStart(2, "0")}/${short}`;
}

/** Saran nominal untuk form (tahun/bulan) — ikut pinjaman tersimpan sebelumnya. */
export async function suggestDanaTalanganAmountAction(
  projectId: string,
  year: number,
  month: number,
): Promise<{ amount: number; openingBefore: number } | { error: string }> {
  await requireLpjEditor(projectId);
  if (year < 2000 || year > 2100 || month < 1 || month > 12) {
    return { error: "Bulan tidak valid." };
  }
  const data = await loadCashEventsForTalangan(projectId);
  if (!data) return { error: "Proyek tidak ditemukan." };
  const loans = await prisma.projectCashLoan.findMany({
    where: { projectId },
    select: {
      id: true,
      year: true,
      month: true,
      date: true,
      amount: true,
      agreementNo: true,
      status: true,
    },
  });
  const rows = listTalanganMonthSuggestions({
    openingCash: data.openingCash,
    events: data.events,
    existingLoans: loans,
  });
  const row = rows.find((r) => r.year === year && r.month === month);
  if (row) return { amount: row.suggestedAmount, openingBefore: row.openingBefore };

  const openingBefore = cashBalanceBeforeMonth(
    data.openingCash,
    data.events,
    year,
    month,
  );
  const amount = suggestTalanganAmount({
    openingCash: data.openingCash,
    cashEvents: data.events,
    year,
    month,
  });
  return { amount, openingBefore };
}

export async function saveDanaTalanganDraftAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const projectId = String(formData.get("projectId") || "");
  if (!projectId) return { error: "Proyek tidak valid." };
  const user = await requireLpjEditor(projectId);

  const year = Number(formData.get("year"));
  const month = Number(formData.get("month"));
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return { error: "Bulan pembukuan tidak valid." };
  }

  const date = parseDateLocal(String(formData.get("date") || ""));
  if (!date) return { error: "Tanggal perjanjian tidak valid." };
  if (date.getFullYear() !== year || date.getMonth() + 1 !== month) {
    return { error: "Tanggal harus dalam bulan pembukuan yang dipilih." };
  }

  const amount = parseIntSafe(formData.get("amount"));
  if (amount == null || amount <= 0) return { error: "Nominal harus lebih dari 0." };

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      name: true,
      lpjKetuaNama: true,
      lpjKetuaNip: true,
      lpjKepalaNama: true,
      lpjKepalaNip: true,
    },
  });
  if (!project) return { error: "Proyek tidak ditemukan." };

  const lenderName =
    String(formData.get("lenderName") || "").trim() ||
    project.lpjKetuaNama?.trim() ||
    "";
  const borrowerName =
    String(formData.get("borrowerName") || "").trim() ||
    project.lpjKepalaNama?.trim() ||
    "";
  if (!lenderName) return { error: "Nama Ketua P2SP (penalang) wajib diisi." };
  if (!borrowerName) return { error: "Nama Kepala Sekolah wajib diisi." };

  const lenderNip =
    String(formData.get("lenderNip") || "").trim() ||
    project.lpjKetuaNip?.trim() ||
    null;
  const borrowerNip =
    String(formData.get("borrowerNip") || "").trim() ||
    project.lpjKepalaNip?.trim() ||
    null;

  let agreementNo = String(formData.get("agreementNo") || "").trim();
  if (!agreementNo) {
    agreementNo = defaultAgreementNo(year, month, project.name);
  }
  agreementNo = agreementNo.slice(0, 64);
  const notes = String(formData.get("notes") || "").trim().slice(0, 2000) || null;

  const existing = await prisma.projectCashLoan.findUnique({
    where: { projectId_year_month: { projectId, year, month } },
  });
  if (existing?.status === "APPROVED") {
    return {
      error:
        "Pinjaman bulan ini sudah disetujui. Cabut persetujuan dulu jika ingin mengubah draft.",
    };
  }

  await prisma.projectCashLoan.upsert({
    where: { projectId_year_month: { projectId, year, month } },
    create: {
      projectId,
      year,
      month,
      date,
      amount,
      agreementNo,
      lenderName: lenderName.slice(0, 150),
      lenderNip: lenderNip?.slice(0, 64) || null,
      borrowerName: borrowerName.slice(0, 150),
      borrowerNip: borrowerNip?.slice(0, 64) || null,
      notes,
      status: "DRAFT",
    },
    update: {
      date,
      amount,
      agreementNo,
      lenderName: lenderName.slice(0, 150),
      lenderNip: lenderNip?.slice(0, 64) || null,
      borrowerName: borrowerName.slice(0, 150),
      borrowerNip: borrowerNip?.slice(0, 64) || null,
      notes,
      status: "DRAFT",
      approvedAt: null,
      approvedById: null,
    },
  });

  void user;
  revalidatePath(`/admin/lpj/${projectId}`, "layout");
  return { success: "Draft dana talangan tersimpan." };
}

export async function setDanaTalanganApprovalAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const projectId = String(formData.get("projectId") || "");
  const loanId = String(formData.get("loanId") || "");
  const approve = String(formData.get("approve") || "") === "1";
  if (!projectId || !loanId) return { error: "Data tidak valid." };
  const user = await requireLpjEditor(projectId);

  const loan = await prisma.projectCashLoan.findFirst({
    where: { id: loanId, projectId },
  });
  if (!loan) return { error: "Pinjaman tidak ditemukan." };

  if (approve) {
    if (loan.amount <= 0) return { error: "Nominal pinjaman belum valid." };
    if (!loan.lenderName.trim() || !loan.borrowerName.trim()) {
      return { error: "Lengkapi nama Ketua P2SP dan Kepala Sekolah." };
    }
    await prisma.projectCashLoan.update({
      where: { id: loan.id },
      data: {
        status: "APPROVED",
        approvedAt: new Date(),
        approvedById: user.id,
      },
    });
    revalidatePath(`/admin/lpj/${projectId}`, "layout");
    return {
      success:
        "Persetujuan dicentang — Dana talangan aktif di BKU & BKT.",
    };
  }

  await prisma.projectCashLoan.update({
    where: { id: loan.id },
    data: {
      status: "DRAFT",
      approvedAt: null,
      approvedById: null,
    },
  });
  revalidatePath(`/admin/lpj/${projectId}`, "layout");
  return { success: "Persetujuan dicabut — tidak lagi muncul di BKU & BKT." };
}

export async function deleteDanaTalanganAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const projectId = String(formData.get("projectId") || "");
  const loanId = String(formData.get("loanId") || "");
  if (!projectId || !loanId) return { error: "Data tidak valid." };
  await requireLpjEditor(projectId);

  const loan = await prisma.projectCashLoan.findFirst({
    where: { id: loanId, projectId },
  });
  if (!loan) return { error: "Pinjaman tidak ditemukan." };
  if (loan.status === "APPROVED") {
    return { error: "Cabut persetujuan dulu sebelum menghapus." };
  }

  await prisma.projectCashLoan.delete({ where: { id: loan.id } });
  revalidatePath(`/admin/lpj/${projectId}`, "layout");
  return { success: "Draft dihapus." };
}

/** Hapus semua draft (DRAFT) proyek — untuk kasus dana talangan tidak jadi dipakai. */
export async function resetAllDanaTalanganDraftsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const projectId = String(formData.get("projectId") || "");
  if (!projectId) return { error: "Proyek tidak valid." };
  await requireLpjEditor(projectId);

  const result = await prisma.projectCashLoan.deleteMany({
    where: { projectId, status: "DRAFT" },
  });
  revalidatePath(`/admin/lpj/${projectId}`, "layout");
  if (result.count === 0) {
    return { success: "Tidak ada draft yang direset." };
  }
  return {
    success: `${result.count} draft dana talangan direset (tidak jadi dipakai).`,
  };
}
