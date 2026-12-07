import { formatRupiah } from "@/lib/money";
import {
  fundKindFromCategoryName,
  projectFundLabels,
  type ProjectFundKind,
} from "@/lib/project-funds";

export const JASA_KINDS = ["PERENCANAAN", "PENGAWASAN", "PENGELOLAAN"] as const;
export type JasaKind = (typeof JASA_KINDS)[number];

const FUND_TO_JASA: Partial<Record<ProjectFundKind, JasaKind>> = {
  PLANNING: "PERENCANAAN",
  SUPERVISION: "PENGAWASAN",
  MANAGEMENT: "PENGELOLAAN",
};

export const JASA_LABELS: Record<JasaKind, string> = {
  PERENCANAAN: "Perencanaan",
  PENGAWASAN: "Pengawasan",
  PENGELOLAAN: "Pengelolaan",
};

export const JASA_CATEGORY_LABELS: Record<JasaKind, string> = {
  PERENCANAAN: projectFundLabels.PLANNING,
  PENGAWASAN: projectFundLabels.SUPERVISION,
  PENGELOLAAN: projectFundLabels.MANAGEMENT,
};

export function jasaKindFromCategoryName(name: string): JasaKind | null {
  const fund = fundKindFromCategoryName(name);
  return fund ? (FUND_TO_JASA[fund] ?? null) : null;
}

export type JasaPayment = {
  id: string;
  date: Date;
  amount: number;
  pending: boolean;
};

export type JasaLine = {
  kind: JasaKind;
  /** null = SPK jasa ini belum diisi. */
  spk: number | null;
  /** Uang yang benar-benar keluar (Kas Besar / kas proyek / dana Mandor). */
  paid: number;
  /** Menunggu persetujuan Owner. */
  pending: number;
  /** SPK − dibayar − menunggu; null bila SPK belum diisi. Negatif = lebih bayar. */
  unpaid: number | null;
  payments: JasaPayment[];
  /** Pengelolaan saja: total pecahan di LPJ dan pembayaran yang belum di-split. */
  lpjSplitTotal: number;
  unsplitAmount: number;
  unsplitCount: number;
};

export type JasaStatus = Record<JasaKind, JasaLine>;

/**
 * Peringatan (tidak memblokir) saat mencatat / menyetujui bayar jasa.
 * `excludeId` = catatan itu sendiri (tidak dihitung sebagai pembayaran lain).
 */
export function jasaWarnings(
  line: JasaLine,
  amount: number,
  excludeId?: string,
): string[] {
  const others = line.payments.filter((p) => p.id !== excludeId);
  const used = others.reduce((s, p) => s + p.amount, 0);
  const warnings: string[] = [];
  if (line.spk == null) {
    warnings.push(`SPK ${JASA_LABELS[line.kind].toLowerCase()} belum diisi.`);
  } else {
    const sisa = line.spk - used;
    if (amount > sisa) {
      warnings.push(
        `Melebihi sisa SPK (${formatRupiah(Math.max(0, sisa))} dari ${formatRupiah(line.spk)}).`,
      );
    } else if (line.kind !== "PENGELOLAAN" && amount < sisa) {
      warnings.push(
        `Kurang dari sisa SPK ${formatRupiah(sisa)} — ${JASA_LABELS[line.kind].toLowerCase()} biasanya dibayar sekaligus.`,
      );
    }
  }
  if (others.some((p) => p.amount === amount)) {
    warnings.push(`Sudah ada pembayaran ${JASA_LABELS[line.kind].toLowerCase()} dengan nominal sama.`);
  }
  return warnings;
}
