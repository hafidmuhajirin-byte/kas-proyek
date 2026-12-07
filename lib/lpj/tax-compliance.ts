/**
 * Mesin kepatuhan pajak LPJ Swakelola (bukan alat evasi).
 *
 * Aturan:
 * - Nota Mandor / Admin-LPJ (isMandorExpense): masuk buku LPJ + pajak hanya setelah
 *   verifikasi AdminOK (breakdownStatus === APPROVED); PENDING/REJECTED tidak di laporan
 * - Material alam → 0 pajak
 * - Gaji / upah pekerja → 0 pajak
 * - Dana perencanaan & pengawasan → PPh Pasal 21 (5% × 50% honor)
 * - Dana pengelolaan / ke sekolah → 0 pajak
 * - Pembelian manufaktur > Rp 2 jt → PPN 11% + PPh 1,5%
 *   (dibayar setelah nota pembelian)
 */

import { isDanaPengelolaanText } from "@/lib/lpj/jasa-labels";
import {
  computeInclusiveFromRates,
  DEFAULT_INCLUSIVE_PPH_RATE_PCT,
  DEFAULT_INCLUSIVE_PPN_RATE_PCT,
  normalizeFakturPpnCode,
  parseRatePct,
  SIPLAH_PPH_RATE_PCT,
} from "@/lib/lpj/faktur-ppn";

export type MandorBreakdownStatus = "PENDING" | "APPROVED" | "REJECTED";

/** Pajak voucher Mandor hanya setelah AdminOK menyetujui pecahan. */
export function isMandorVoucherTaxEligible(input: {
  isMandorExpense?: boolean;
  breakdownStatus?: MandorBreakdownStatus | null;
}): boolean {
  if (!input.isMandorExpense) return true;
  return input.breakdownStatus === "APPROVED";
}

/**
 * Nota Mandor masuk buku/laporan LPJ (BKU/BKT/BKK, total belanja, progres keuangan)
 * hanya setelah Review Nota disetujui. PENDING/REJECTED tidak muncul dan tidak menambah apa pun.
 * Nota non-Mandor (INCOME, jasa Admin, dll.) selalu lolos.
 */
export function isMandorLpjBookEligible(input: {
  isMandorExpense?: boolean | null;
  breakdownStatus?: MandorBreakdownStatus | string | null;
}): boolean {
  if (!input.isMandorExpense) return true;
  return input.breakdownStatus === "APPROVED";
}

/**
 * Cek apakah voucher Material Alam — PASTI bebas pajak tanpa perlu APPROVED.
 * Digunakan untuk tampilan label (UI) sebelum nota disetujui agar user
 * tidak bingung melihat "menunggu verifikasi" padahal jelas Material Alam.
 */
function isDefinitelyExempt(input: {
  isMaterialAlam?: boolean;
  lines?: Array<{ amount: number; isMaterialAlam?: boolean; kind?: string | null }> | null;
}): { exempt: boolean; isMatAlam: boolean; isLabor: boolean } {
  // Voucher-level flag ada → langsung consider Material Alam
  if (input.isMaterialAlam) return { exempt: true, isMatAlam: true, isLabor: false };

  const lines = input.lines ?? [];
  if (lines.length === 0) return { exempt: false, isMatAlam: false, isLabor: false };

  // Cek semua line: 100% Material Alam → exempt
  const allMatAlam = lines.every(
    (l) => l.isMaterialAlam && l.amount > 0,
  );
  if (allMatAlam) return { exempt: true, isMatAlam: true, isLabor: false };

  // Cek semua line: 100% LABOR → juga sudah pasti bebas (upah/gaji)
  const allLabor = lines.every(
    (l) => l.kind === "LABOR" && l.amount > 0,
  );
  if (allLabor) return { exempt: true, isMatAlam: false, isLabor: true };

  return { exempt: false, isMatAlam: false, isLabor: false };
}

export const TAX_THRESHOLD = 2_000_000;

/** Batas maksimal pecahan Split Nota per upload Mandor.
 *  Semua check backend (mandor-nota-split) dan UI button
 *  (MandorNotaSplitButton) pakai constant ini sebagai single source of truth.
 */
export const MAX_BKK_PARTS = 5;
export const PPN_RATE = 0.11;
export const PPH_RATE = 0.015;
/** Tarif PPh Pasal 21 atas jasa perencana/pengawas. */
export const PPH21_RATE = 0.05;
/** Dasar bersih Pasal 21 = 50% dari honor. */
export const PPH21_NET_BASE = 0.5;
/** @deprecated pakai PPH21_* — alias efektif 2,5% (5% × 50%). */
export const PPH_FINAL_RATE = PPH21_RATE * PPH21_NET_BASE;
/** Plafon monitoring akumulasi pajak vs nilai SPK */
export const TAX_CEILING_OF_SPK = 0.035;

export type TaxLineInput = {
  amount: number;
  description?: string | null;
  /** Code uraian Excel (GaJ / MoP) — opsional */
  code?: string | null;
  isMaterialAlam?: boolean;
  /** Nama kategori transaksi (mis. Bayar jasa Pengawas, Upah) */
  categoryName?: string | null;
  /** MATERIAL | LABOR | … */
  lineKind?: string | null;
};

export type TaxLineResult = {
  ppn: number;
  pph: number;
  totalTax: number;
  kind:
    | "NONE"
    | "PPN_PPH"
    | "PPH_FINAL"
    | "PPH_21"
    | "EXEMPT_ALAM"
    | "EXEMPT_LABOR"
    | "EXEMPT_MANAGEMENT"
    | "EXEMPT_CODE";
  label: string;
  overThreshold: boolean;
};

/** True jika PPN (selisih nota−DPP) menyimpang >2% dari PPN_RATE × DPP. */
export function ppnDiffersFromRate(dpp: number, ppn: number): boolean {
  const expected = Math.round(Math.max(0, dpp) * PPN_RATE);
  if (expected <= 0) return ppn > 0;
  return Math.abs(ppn - expected) / expected > 0.02;
}

/**
 * Hasil pajak material bila harga sudah termasuk PPN (DPP diisi AdminOK).
 * Mode 020/legacy: PPN = selisih nota−DPP, PPh = 1,5% × DPP.
 */
export function computeInclusiveMaterialTax(
  grossAmount: number,
  dpp: number,
  /** Tarif PPh sebagai pecahan (default 1,5%). SIPLAH: 0.005. */
  pphRate: number = PPH_RATE,
): TaxLineResult {
  const gross = Math.max(0, Math.round(grossAmount || 0));
  const base = Math.max(0, Math.round(dpp || 0));
  const rate =
    Number.isFinite(pphRate) && pphRate >= 0 ? pphRate : PPH_RATE;
  const overThreshold = base > TAX_THRESHOLD;
  if (!overThreshold || base <= 0 || base >= gross) {
    return {
      ppn: 0,
      pph: 0,
      totalTax: 0,
      kind: "NONE",
      label:
        base >= gross && gross > 0
          ? "DPP tidak valid (harus lebih kecil dari nota)"
          : "Di bawah ambang Rp 2.000.000 (DPP)",
      overThreshold: false,
    };
  }
  const ppn = gross - base;
  const pph = Math.round(base * rate);
  const pctLabel = Number.isInteger(rate * 100)
    ? `${rate * 100}`
    : String(Math.round(rate * 1000) / 10).replace(".", ",");
  return {
    ppn,
    pph,
    totalTax: ppn + pph,
    kind: "PPN_PPH",
    label: `Bayar Pajak PPN (selisih nota−DPP) + PPH (${pctLabel} % dari DPP)`,
    overThreshold: true,
  };
}

/**
 * Mode 010: PPN/PPh dari persen × DPP; total invoice = DPP+PPN+PPh.
 */
export function computeInclusiveMaterialTaxFromRates(
  dpp: number,
  ppnRatePct: number,
  pphRatePct: number,
): TaxLineResult {
  const r = computeInclusiveFromRates(dpp, ppnRatePct, pphRatePct);
  if (!r.overThreshold || r.dpp <= 0) {
    return {
      ppn: 0,
      pph: 0,
      totalTax: 0,
      kind: "NONE",
      label: "Di bawah ambang Rp 2.000.000 (DPP)",
      overThreshold: false,
    };
  }
  const ppnLabel = Number.isInteger(r.ppnRatePct)
    ? `${r.ppnRatePct}%`
    : `${String(r.ppnRatePct).replace(".", ",")}%`;
  const pphLabel = Number.isInteger(r.pphRatePct)
    ? `${r.pphRatePct}%`
    : `${String(r.pphRatePct).replace(".", ",")}%`;
  return {
    ppn: r.ppn,
    pph: r.pph,
    totalTax: r.ppn + r.pph,
    kind: "PPN_PPH",
    label: `Bayar Pajak PPN (${ppnLabel}) + PPH (${pphLabel}) termasuk invoice`,
    overThreshold: true,
  };
}

function startsWithCi(value: string | null | undefined, prefix: string) {
  if (!value) return false;
  return value.slice(0, prefix.length).toLowerCase() === prefix.toLowerCase();
}

function combinedText(input: TaxLineInput) {
  return `${input.categoryName ?? ""} ${input.description ?? ""}`.trim();
}

function codeHead(code: string | null | undefined) {
  if (!code) return "";
  return code.slice(0, 3).toLowerCase();
}

/** Kode Excel GaJ = gaji; MoP = bebas khusus. */
function codeExempt(code: string | null | undefined) {
  const head = codeHead(code);
  return head === "mop" || head === "gaj";
}

/** Gaji / upah pekerja — tidak kena pajak. */
export function isLaborWageExempt(input: TaxLineInput): boolean {
  if (input.lineKind === "LABOR") return true;
  if (codeHead(input.code) === "gaj") return true;

  const text = combinedText(input).toLowerCase();
  if (!text) return false;

  // Jangan salah anggap perencanaan/pengawasan sebagai gaji
  if (isPlanningOrSupervision(input)) return false;

  return (
    /\b(upah|gaji|hok)\b/.test(text) ||
    /pekerja/.test(text) ||
    /tenaga\s*kerja/.test(text) ||
    /bayar\s*ongkos/.test(text) ||
    /pembayaran\s*pekerja/.test(text) ||
    startsWithCi(input.categoryName, "Upah")
  );
}

/** Hanya perencanaan & pengawasan yang dipungut PPh Final 3,5%. */
export function isPlanningOrSupervision(input: TaxLineInput): boolean {
  const text = combinedText(input).toLowerCase();
  if (!text) return false;
  if (isDanaPengelolaanText(text)) return false;
  // Cocok "perencana"/"Pengawas" dan bentuk lama perencanaan/pengawasan
  return /perencana|pengawas/.test(text);
}

/** Dana pengelolaan / diberikan ke sekolah — tidak kena pajak. */
export function isManagementFundExempt(input: TaxLineInput): boolean {
  return isDanaPengelolaanText(combinedText(input));
}

/** Hitung pajak satu baris belanja (jumlah N). */
export function computeLineTax(input: TaxLineInput): TaxLineResult {
  const amount = Math.max(0, Math.round(input.amount || 0));
  const overThreshold = amount > TAX_THRESHOLD;

  if (input.isMaterialAlam) {
    return {
      ppn: 0,
      pph: 0,
      totalTax: 0,
      kind: "EXEMPT_ALAM",
      label: "Bebas pajak — material alam",
      overThreshold,
    };
  }

  if (isLaborWageExempt(input)) {
    return {
      ppn: 0,
      pph: 0,
      totalTax: 0,
      kind: "EXEMPT_LABOR",
      label: "Bebas pajak — gaji/upah pekerja",
      overThreshold,
    };
  }

  if (isManagementFundExempt(input)) {
    return {
      ppn: 0,
      pph: 0,
      totalTax: 0,
      kind: "EXEMPT_MANAGEMENT",
      label: "Bebas pajak — dana pengelolaan",
      overThreshold,
    };
  }

  // Perencanaan & pengawasan → PPh Pasal 21: 5% × (50% honor)
  if (amount > 1 && isPlanningOrSupervision(input)) {
    const pph = Math.round(amount * PPH21_NET_BASE * PPH21_RATE);
    return {
      ppn: 0,
      pph,
      totalTax: pph,
      kind: "PPH_21",
      label: "Terima PPh Pasal 21 (5 %)",
      overThreshold,
    };
  }

  if (overThreshold) {
    if (codeExempt(input.code)) {
      return {
        ppn: 0,
        pph: 0,
        totalTax: 0,
        kind: "EXEMPT_CODE",
        label: "Bebas — kode GaJ/MoP",
        overThreshold,
      };
    }
    const ppn = Math.round(amount * PPN_RATE);
    const pph = Math.round(amount * PPH_RATE);
    return {
      ppn,
      pph,
      totalTax: ppn + pph,
      kind: "PPN_PPH",
      label: "Bayar Pajak PPN (11 %) + PPH (1,5 %) — setelah nota",
      overThreshold,
    };
  }

  return {
    ppn: 0,
    pph: 0,
    totalTax: 0,
    kind: "NONE",
    label: "Di bawah ambang Rp 2.000.000",
    overThreshold: false,
  };
}

function stripMaterialPphIfSwasta(
  result: TaxLineResult,
  schoolOwnership?: string | null,
): TaxLineResult {
  if (schoolOwnership !== "SWASTA") return result;
  if (result.kind !== "PPN_PPH" || result.pph <= 0) return result;
  const ppn = result.ppn;
  return {
    ...result,
    pph: 0,
    totalTax: ppn,
    label:
      ppn > 0
        ? "Bayar Pajak PPN (11 %) — setelah nota"
        : "Tidak kena PPh material — proyek swasta",
  };
}

export type VoucherTaxInput = {
  amount: number;
  description?: string | null;
  categoryName?: string | null;
  isMaterialAlam?: boolean;
  /** Nota Mandor / Admin-LPJ — pajak menunggu APPROVED. */
  isMandorExpense?: boolean;
  breakdownStatus?: MandorBreakdownStatus | null;
  priceIncludesPpn?: boolean | null;
  taxBaseAmount?: number | null;
  fakturPpnCode?: string | null;
  /** Decimal Prisma / string / number — di-parse lewat parseRatePct. */
  inclusivePpnRatePct?: unknown;
  inclusivePphRatePct?: unknown;
  isSiplah?: boolean | null;
  schoolOwnership?: string | null;
  lines?: Array<{
    amount: number;
    description?: string | null;
    kind?: string | null;
    isMaterialAlam?: boolean;
  }> | null;
};

/**
 * Hitung pajak satu voucher BKU (bisa banyak baris item).
 * - Upah pekerja tidak masuk dasar pajak
 * - Material alam tidak masuk dasar pajak
 * - Dasar PPN/PPH = total material kena pajak
 * - Perencanaan/pengawasan = PPh Final atas total voucher
 */
export function computeVoucherTax(input: VoucherTaxInput): TaxLineResult {
  return stripMaterialPphIfSwasta(
    computeVoucherTaxInner(input),
    input.schoolOwnership,
  );
}

function computeVoucherTaxInner(input: VoucherTaxInput): TaxLineResult {
  const voucherAmount = Math.max(0, Math.round(input.amount || 0));
  const meta: TaxLineInput = {
    amount: voucherAmount,
    description: input.description,
    categoryName: input.categoryName,
    isMaterialAlam: input.isMaterialAlam,
  };

  if (!isMandorVoucherTaxEligible(input)) {
    // Sebelum APPROVED: Cek apakah PASTI bebas pajak (Material Alam / 100% LABOR)
    // untuk tampilan label UI agar user tahu pajaknya 0, bukan "menunggu".
    const definite = isDefinitelyExempt({
      isMaterialAlam: input.isMaterialAlam,
      lines: input.lines,
    });
    if (definite.exempt) {
      if (definite.isMatAlam) {
        return {
          ppn: 0,
          pph: 0,
          totalTax: 0,
          kind: "EXEMPT_ALAM",
          label: "Bebas pajak — material alam",
          overThreshold: voucherAmount > TAX_THRESHOLD,
        };
      }
      if (definite.isLabor) {
        return {
          ppn: 0,
          pph: 0,
          totalTax: 0,
          kind: "EXEMPT_LABOR",
          label: "Bebas pajak — gaji/upah pekerja",
          overThreshold: voucherAmount > TAX_THRESHOLD,
        };
      }
    }
    return {
      ppn: 0,
      pph: 0,
      totalTax: 0,
      kind: "NONE",
      label:
        input.breakdownStatus === "REJECTED"
          ? "Tidak kena pajak — nota ditolak"
          : "Pajak menunggu verifikasi AdminOK",
      overThreshold: voucherAmount > TAX_THRESHOLD && !input.isMaterialAlam,
    };
  }

  if (isManagementFundExempt(meta)) {
    return computeLineTax(meta);
  }

  if (isPlanningOrSupervision(meta)) {
    const lines = input.lines ?? [];
    const fromLines =
      lines.length > 0
        ? lines.reduce((s, l) => s + Math.round(l.amount), 0)
        : 0;
    return computeLineTax({
      ...meta,
      amount: fromLines > 0 ? fromLines : voucherAmount,
    });
  }

  // Mode inklusif PPN: dasar = DPP, PPN = selisih nota−DPP (setelah lolos bebas alam/upah).
  const dppRaw = input.taxBaseAmount;
  const inclusive =
    Boolean(input.priceIncludesPpn) &&
    dppRaw != null &&
    Number.isFinite(dppRaw) &&
    !input.isMaterialAlam;
  if (inclusive) {
    const lines = input.lines ?? [];
    if (lines.length > 0) {
      const allMatAlam = lines.every((l) => l.isMaterialAlam && l.amount > 0);
      if (allMatAlam) {
        return {
          ppn: 0,
          pph: 0,
          totalTax: 0,
          kind: "EXEMPT_ALAM",
          label: "Bebas pajak — material alam",
          overThreshold: false,
        };
      }
      let onlyLabor = true;
      for (const line of lines) {
        const labor =
          line.kind === "LABOR" ||
          isLaborWageExempt({
            amount: line.amount,
            description: line.description,
            categoryName: input.categoryName,
            lineKind: line.kind,
          });
        if (!labor) onlyLabor = false;
      }
      if (onlyLabor) {
        return computeLineTax({
          amount: voucherAmount,
          description: input.description,
          categoryName: input.categoryName,
          lineKind: "LABOR",
        });
      }
    }
    if (normalizeFakturPpnCode(input.fakturPpnCode) === "010") {
      const ppnPct = parseRatePct(
        input.inclusivePpnRatePct,
        DEFAULT_INCLUSIVE_PPN_RATE_PCT,
      );
      const pphPct = input.isSiplah
        ? SIPLAH_PPH_RATE_PCT
        : parseRatePct(
            input.inclusivePphRatePct,
            DEFAULT_INCLUSIVE_PPH_RATE_PCT,
          );
      return computeInclusiveMaterialTaxFromRates(
        Number(dppRaw),
        ppnPct,
        pphPct,
      );
    }
    return computeInclusiveMaterialTax(
      voucherAmount,
      Number(dppRaw),
      input.isSiplah ? SIPLAH_PPH_RATE_PCT / 100 : PPH_RATE,
    );
  }

  // Nota Mandor split: nominal BKK ≤ ambang → tidak kena PPN/PPh material
  if (input.isMandorExpense && voucherAmount <= TAX_THRESHOLD) {
    const earlyLines = input.lines ?? [];
    if (earlyLines.length > 0) {
      const allMatAlam = earlyLines.every(
        (l) => l.isMaterialAlam && l.amount > 0,
      );
      if (allMatAlam) {
        return {
          ppn: 0,
          pph: 0,
          totalTax: 0,
          kind: "EXEMPT_ALAM",
          label: "Bebas pajak — material alam",
          overThreshold: false,
        };
      }
      let onlyLabor = true;
      for (const line of earlyLines) {
        const labor =
          line.kind === "LABOR" ||
          isLaborWageExempt({
            amount: line.amount,
            description: line.description,
            categoryName: input.categoryName,
            lineKind: line.kind,
          });
        if (!labor) onlyLabor = false;
      }
      if (onlyLabor) {
        return computeLineTax({
          amount: voucherAmount,
          description: input.description,
          categoryName: input.categoryName,
          lineKind: "LABOR",
        });
      }
    } else if (input.isMaterialAlam) {
      return {
        ppn: 0,
        pph: 0,
        totalTax: 0,
        kind: "EXEMPT_ALAM",
        label: "Bebas pajak — material alam",
        overThreshold: false,
      };
    }
    return {
      ppn: 0,
      pph: 0,
      totalTax: 0,
      kind: "NONE",
      label: "Tidak kena pajak — nominal BKK ≤ Rp 2 jt",
      overThreshold: false,
    };
  }

  const lines = input.lines;
  if (lines && lines.length > 0) {
    let taxableMaterial = 0;
    let onlyLabor = true;
    for (const line of lines) {
      const labor = line.kind === "LABOR" || isLaborWageExempt({
        amount: line.amount,
        description: line.description,
        categoryName: input.categoryName,
        lineKind: line.kind,
      });
      if (labor) continue;
      onlyLabor = false;
      if (line.isMaterialAlam) continue;
      taxableMaterial += Math.round(line.amount);
    }
    if (onlyLabor) {
      return computeLineTax({
        amount: voucherAmount,
        description: input.description,
        categoryName: input.categoryName,
        lineKind: "LABOR",
      });
    }
    return computeLineTax({
      amount: taxableMaterial,
      description: input.description,
      categoryName: input.categoryName,
      isMaterialAlam: taxableMaterial === 0 && Boolean(input.isMaterialAlam),
      lineKind: "MATERIAL",
    });
  }

  return computeLineTax(meta);
}

export type TaxCeilingStatus = {
  spkValue: number;
  ceiling: number;
  totalTax: number;
  percentOfCeiling: number;
  remaining: number;
  status: "ok" | "warn" | "over";
};

/** Status akumulasi pajak vs plafon 3,5% SPK (monitoring). */
export function getTaxCeilingStatus(
  totalTax: number,
  spkValue: number,
): TaxCeilingStatus {
  const ceiling = Math.round(Math.max(0, spkValue) * TAX_CEILING_OF_SPK);
  const tax = Math.max(0, Math.round(totalTax));
  const percentOfCeiling =
    ceiling > 0 ? Math.min(999, (tax / ceiling) * 100) : tax > 0 ? 100 : 0;
  const remaining = Math.max(0, ceiling - tax);
  let status: TaxCeilingStatus["status"] = "ok";
  if (tax > ceiling) status = "over";
  else if (percentOfCeiling >= 80) status = "warn";
  return {
    spkValue: Math.max(0, spkValue),
    ceiling,
    totalTax: tax,
    percentOfCeiling,
    remaining,
    status,
  };
}

export function aggregateLineTaxes(lines: TaxLineInput[]) {
  let totalTax = 0;
  let totalPpn = 0;
  let totalPph = 0;
  const results = lines.map((line) => {
    const r = computeLineTax(line);
    totalTax += r.totalTax;
    totalPpn += r.ppn;
    totalPph += r.pph;
    return r;
  });
  return { results, totalTax, totalPpn, totalPph };
}
