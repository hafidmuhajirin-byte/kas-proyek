import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/money";
import { isKonsultanChannel } from "@/lib/konsultan";
import { getChannelCashBalance } from "@/lib/balance";
import { getPencairanOptionsForProject } from "@/lib/mandor-pencairan";
import { pickDisbursementForAmount } from "@/lib/mandor-pencairan-shared";
import { ymd } from "@/lib/lpj/physical-progress";
import { clearNotaGroups } from "@/lib/lpj/nota-group-store";
import { syncProjectTaxObligations } from "@/lib/tax-obligations";
import {
  isJasaCategoryName,
  ownerApprovalLockReason,
} from "@/lib/transaction-guards";
import {
  createOwnerPaidDisbursement,
  resolveOwnerPayment,
  type OwnerPayment,
} from "@/lib/owner-paid-nota";
import type { SessionUser } from "@/lib/auth";

export type ApprovalResult = { error?: string; success?: string; projectIds?: string[] };

const pendingSelect = {
  id: true,
  date: true,
  amount: true,
  description: true,
  proofUrl: true,
  projectId: true,
  createdById: true,
  ownerApproval: true,
  ownerApprovalPending: true,
  category: { select: { name: true } },
  createdBy: { select: { name: true } },
  project: { select: { id: true, name: true } },
  taxWithholdingLines: { where: { status: "PAID" as const }, select: { id: true } },
} as const;

async function loadPending(ids: string[]) {
  const rows = await prisma.transaction.findMany({
    where: { id: { in: ids }, ownerApprovalPending: true },
    select: pendingSelect,
  });
  return rows.length === ids.length ? rows : null;
}

function parseIds(raw: string[]): string[] {
  return [...new Set(raw.map((s) => s.trim()).filter(Boolean))];
}

function projectIdsOf(rows: { projectId: string | null }[]): string[] {
  return [...new Set(rows.map((r) => r.projectId).filter((x): x is string => !!x))];
}

/** AdminOK: catat bayar jasa di proyek biasa — masuk LPJ, menunggu persetujuan Owner. */
export async function createJasaPending(
  user: SessionUser,
  input: {
    projectId: string;
    categoryId: string;
    date: Date;
    amount: number;
    description: string;
    proofUrl: string | null;
  },
): Promise<ApprovalResult & { id?: string }> {
  if (user.role !== "ADMIN") {
    return { error: "Hanya AdminOK yang mencatat bayar jasa lewat persetujuan Owner." };
  }
  if (!input.projectId || !input.categoryId || input.amount <= 0) {
    return { error: "Kategori, tanggal, dan nominal wajib diisi." };
  }
  if (Number.isNaN(input.date.getTime())) return { error: "Tanggal tidak valid." };

  const [project, category, cashSource] = await Promise.all([
    prisma.project.findUnique({
      where: { id: input.projectId },
      select: { id: true, status: true, standaloneBookkeeping: true },
    }),
    prisma.category.findFirst({
      where: { id: input.categoryId, type: "EXPENSE" },
      select: { id: true, name: true },
    }),
    prisma.cashSource.findFirst({ where: { type: "CASH" }, select: { id: true } }),
  ]);
  if (!project || project.status !== "ACTIVE") {
    return { error: "Proyek tidak ditemukan atau tidak aktif." };
  }
  if (project.standaloneBookkeeping) {
    return { error: "Proyek mandiri dicatat langsung di kas proyek." };
  }
  if (!category || !isJasaCategoryName(category.name)) {
    return { error: "Pilih kategori jasa (perencanaan, pengawasan, atau pengelolaan)." };
  }
  if (!cashSource) return { error: "Sumber Kas Tunai belum ada." };

  const duplicate = await prisma.transaction.findFirst({
    where: {
      projectId: project.id,
      categoryId: category.id,
      amount: input.amount,
      ownerApprovalPending: true,
      createdAt: { gte: new Date(Date.now() - 15 * 60 * 1000) },
    },
    select: { id: true },
  });
  if (duplicate) {
    return { error: "Catatan ini sudah tersimpan (duplikat) — periksa daftar menunggu Owner." };
  }

  const tx = await prisma.transaction.create({
    data: {
      date: input.date,
      type: "EXPENSE",
      amount: input.amount,
      description: input.description || category.name,
      proofUrl: input.proofUrl,
      projectId: project.id,
      cashSourceId: cashSource.id,
      categoryId: category.id,
      createdById: user.id,
      isMandorExpense: true,
      isAdminLpjNota: true,
      isFromGlobalCash: false,
      breakdownStatus: "APPROVED",
      ownerApproval: "JASA",
      ownerApprovalPending: true,
    },
    select: { id: true },
  });
  await syncProjectTaxObligations(project.id);

  return {
    id: tx.id,
    success: "Tercatat di LPJ — menunggu persetujuan Owner.",
    projectIds: [project.id],
  };
}

/** Owner, atau AdminOK untuk catatannya sendiri: koreksi catatan yang masih menunggu. */
export async function updatePending(
  user: SessionUser,
  input: {
    id: string;
    amount: number;
    date: Date;
    categoryId: string;
    description: string;
  },
): Promise<ApprovalResult> {
  if (user.role !== "OWNER" && user.role !== "ADMIN") return { error: "Tidak berwenang." };
  const tx = (await loadPending([input.id]))?.[0];
  if (!tx || !tx.projectId) return { error: "Catatan menunggu tidak ditemukan." };
  const lock = ownerApprovalLockReason(user, tx);
  if (lock) return { error: lock };

  if (input.amount <= 0 || !input.description) {
    return { error: "Nominal, tanggal, dan keterangan wajib diisi." };
  }
  if (Number.isNaN(input.date.getTime())) return { error: "Tanggal tidak valid." };

  let newCategoryId: string | undefined;
  if (input.categoryId) {
    const category = await prisma.category.findFirst({
      where: { id: input.categoryId, type: "EXPENSE" },
      select: { id: true, name: true },
    });
    if (!category) return { error: "Kategori tidak valid." };
    if (tx.ownerApproval === "JASA" && !isJasaCategoryName(category.name)) {
      return { error: "Bayar jasa hanya untuk kategori perencanaan, pengawasan, atau pengelolaan." };
    }
    newCategoryId = category.id;
  }

  await prisma.transaction.update({
    where: { id: tx.id },
    data: {
      amount: input.amount,
      date: input.date,
      description: input.description,
      ...(newCategoryId ? { categoryId: newCategoryId } : {}),
    },
  });
  await syncProjectTaxObligations(tx.projectId);
  return { success: "Catatan diperbarui.", projectIds: [tx.projectId] };
}

async function deletePendingTx(id: string) {
  await prisma.$transaction(async (db) => {
    await db.taxWithholdingLine.deleteMany({
      where: { transactionId: id, status: "UNPAID" },
    });
    await db.transaction.delete({ where: { id } });
  });
  await clearNotaGroups([id]);
}

/** AdminOK: hapus catatannya sendiri yang masih menunggu (Owner memakai Tolak). */
export async function deleteOwnPending(user: SessionUser, id: string): Promise<ApprovalResult> {
  if (user.role !== "OWNER" && user.role !== "ADMIN") return { error: "Tidak berwenang." };
  const tx = (await loadPending([id]))?.[0];
  if (!tx || !tx.projectId) return { error: "Catatan menunggu tidak ditemukan." };
  const lock = ownerApprovalLockReason(user, tx);
  if (lock) return { error: lock };
  if (tx.taxWithholdingLines.length) {
    return { error: "Ada pajak yang sudah lunas — tidak bisa dihapus." };
  }
  await deletePendingTx(tx.id);
  return { success: "Catatan dihapus.", projectIds: [tx.projectId] };
}

/** Owner: tolak dengan alasan — catatan dihapus dari LPJ, AdminOK melihat alasannya. */
export async function rejectPending(
  user: SessionUser,
  id: string,
  reason: string,
): Promise<ApprovalResult> {
  if (user.role !== "OWNER") return { error: "Hanya Owner yang bisa menolak." };
  const why = reason.trim();
  if (!why) return { error: "Alasan penolakan wajib diisi." };

  const tx = (await loadPending([id]))?.[0];
  if (!tx || !tx.projectId || !tx.project || !tx.ownerApproval) {
    return { error: "Catatan menunggu tidak ditemukan." };
  }
  if (tx.taxWithholdingLines.length) {
    return { error: "Ada pajak yang sudah lunas — tidak bisa ditolak." };
  }

  await prisma.ownerApprovalRejection.create({
    data: {
      projectId: tx.projectId,
      projectName: tx.project.name,
      kind: tx.ownerApproval,
      date: tx.date,
      amount: tx.amount,
      description: tx.description,
      categoryName: tx.category.name,
      createdById: tx.createdById,
      createdByName: tx.createdBy.name,
      rejectedById: user.id,
      rejectedByName: user.name,
      reason: why,
    },
  });
  await deletePendingTx(tx.id);
  return { success: "Catatan ditolak dan dihapus dari LPJ.", projectIds: [tx.projectId] };
}

/**
 * Owner: setujui dari Kas Besar (Tunai/Bank).
 * Jasa → pengeluaran langsung (Kas Konsultan bertambah otomatis).
 * Nota MANDOR → pencairan "Dibayar Owner" ke Mandor + nota tertaut.
 * Nota OWNER_DIRECT → pengeluaran proyek Owner (tanpa Mandor).
 */
export async function approveKasBesar(
  user: SessionUser,
  input: {
    ids: string[];
    cashSourceId: string;
    mandorId?: string;
    settleMode?: "MANDOR" | "OWNER_DIRECT";
  },
): Promise<ApprovalResult> {
  if (user.role !== "OWNER") return { error: "Hanya Owner yang bisa menyetujui." };
  const ids = parseIds(input.ids);
  if (ids.length === 0) return { error: "Pilih minimal satu catatan." };

  const rows = await loadPending(ids);
  if (!rows) return { error: "Ada catatan yang sudah diputuskan — muat ulang halaman." };

  const source = await prisma.cashSource.findUnique({
    where: { id: input.cashSourceId },
    select: { id: true, type: true, name: true },
  });
  if (!source || isKonsultanChannel(source.type) || !["CASH", "BANK"].includes(source.type)) {
    return { error: "Pilih Kas Tunai atau Bank." };
  }

  const total = rows.reduce((s, r) => s + r.amount, 0);
  const balance = await getChannelCashBalance(source.id);
  if (total > balance) {
    return {
      error: `Saldo ${source.name} tidak cukup: perlu ${formatRupiah(total)}, tersedia ${formatRupiah(balance)}.`,
    };
  }

  const hasNota = rows.some((r) => r.ownerApproval === "NOTA_OWNER");
  // Default OWNER_DIRECT agar belanja material Owner tidak wajib Mandor.
  const notaSettle: "MANDOR" | "OWNER_DIRECT" =
    input.settleMode === "MANDOR" ? "MANDOR" : "OWNER_DIRECT";

  const notaPays = new Map<string, OwnerPayment>();
  if (notaSettle === "MANDOR") {
    for (const r of rows) {
      if (r.ownerApproval !== "NOTA_OWNER" || !r.projectId) continue;
      const pay = await resolveOwnerPayment({
        projectId: r.projectId,
        mandorId: rows.length === 1 ? (input.mandorId ?? "") : "",
        cashSourceId: source.id,
        amount: 0,
      });
      if ("error" in pay) return { error: `${r.project?.name ?? "Proyek"}: ${pay.error}` };
      notaPays.set(r.id, pay);
    }
  }

  const now = new Date();
  await prisma.$transaction(
    async (db) => {
      for (const r of rows) {
        const approved = {
          ownerApprovalPending: false,
          ownerApprovedById: user.id,
          ownerApprovedAt: now,
          ownerApprovedVia: "KAS_BESAR" as const,
        };
        if (r.ownerApproval === "JASA" || (r.ownerApproval === "NOTA_OWNER" && notaSettle === "OWNER_DIRECT")) {
          await db.transaction.update({
            where: { id: r.id },
            data: {
              ...approved,
              isMandorExpense: false,
              isAdminLpjNota: false,
              isFromGlobalCash: false,
              cashSourceId: source.id,
              linkedMandorDisbursementId: null,
            },
          });
          continue;
        }
        const pay = notaPays.get(r.id);
        if (!pay || !r.projectId) throw new Error("Data pembayaran tidak lengkap.");
        const disbursementId = await createOwnerPaidDisbursement(db, {
          date: r.date,
          amount: r.amount,
          description: r.description,
          proofUrl: r.proofUrl,
          projectId: r.projectId,
          createdById: user.id,
          pay,
        });
        await db.transaction.update({
          where: { id: r.id },
          data: { ...approved, isAdminLpjNota: false, linkedMandorDisbursementId: disbursementId },
        });
      }
    },
    { timeout: 30_000 },
  );

  const projectIds = projectIdsOf(rows);
  for (const pid of projectIds) await syncProjectTaxObligations(pid);
  const notaHint =
    hasNota && notaSettle === "OWNER_DIRECT"
      ? " (nota = belanja material Owner, tanpa Mandor)"
      : hasNota
        ? " (nota = pencairan Dibayar Owner ke Mandor)"
        : "";
  return {
    success: `${rows.length} catatan disetujui — ${source.name} berkurang ${formatRupiah(total)}${notaHint}.`,
    projectIds,
  };
}

/** Owner: setujui dari dana Mandor (potong sisa pencairan). */
export async function approveMandor(
  user: SessionUser,
  input: { ids: string[]; disbursementId?: string },
): Promise<ApprovalResult> {
  if (user.role !== "OWNER") return { error: "Hanya Owner yang bisa menyetujui." };
  const ids = parseIds(input.ids);
  if (ids.length === 0) return { error: "Pilih minimal satu catatan." };

  const rows = await loadPending(ids);
  if (!rows) return { error: "Ada catatan yang sudah diputuskan — muat ulang halaman." };

  const optionsByProject = new Map<
    string,
    { id: string; date: string; remaining: number; label: string }[]
  >();
  const links = new Map<string, string>();
  for (const r of [...rows].sort((a, b) => a.date.getTime() - b.date.getTime())) {
    if (!r.projectId) return { error: "Catatan tanpa proyek." };
    let options = optionsByProject.get(r.projectId);
    if (!options) {
      options = (await getPencairanOptionsForProject(r.projectId))
        .filter((o) => o.kind === "disbursement")
        .map((o) => ({ id: o.id, date: ymd(o.date), remaining: o.remaining, label: o.label }));
      optionsByProject.set(r.projectId, options);
    }
    const useManual = rows.length === 1 && !!input.disbursementId;
    const picked = useManual
      ? options.find((o) => o.id === input.disbursementId)
      : pickDisbursementForAmount(options, ymd(r.date), r.amount);
    if (!picked) {
      if (useManual) {
        return {
          error: `${r.project?.name ?? "Proyek"}: pencairan tidak ditemukan.`,
        };
      }
      if (options.length === 0) {
        return {
          error: `${r.project?.name ?? "Proyek"}: belum ada pencairan Mandor.`,
        };
      }
      return {
        error: `${r.project?.name ?? "Proyek"}: tidak ada pencairan Mandor dengan sisa ≥ ${formatRupiah(r.amount)}.`,
      };
    }
    if (picked.remaining < r.amount) {
      return {
        error: `${r.project?.name ?? "Proyek"}: sisa pencairan ${picked.label} hanya ${formatRupiah(Math.max(0, picked.remaining))}, perlu ${formatRupiah(r.amount)}.`,
      };
    }
    picked.remaining -= r.amount;
    links.set(r.id, picked.id);
  }

  const now = new Date();
  await prisma.$transaction(async (db) => {
    for (const r of rows) {
      await db.transaction.update({
        where: { id: r.id },
        data: {
          isAdminLpjNota: false,
          linkedMandorDisbursementId: links.get(r.id)!,
          ownerApprovalPending: false,
          ownerApprovedById: user.id,
          ownerApprovedAt: now,
          ownerApprovedVia: "MANDOR",
        },
      });
    }
  });

  const projectIds = projectIdsOf(rows);
  for (const pid of projectIds) await syncProjectTaxObligations(pid);
  const total = rows.reduce((s, r) => s + r.amount, 0);
  return {
    success: `${rows.length} catatan disetujui dari dana Mandor (${formatRupiah(total)}).`,
    projectIds,
  };
}
