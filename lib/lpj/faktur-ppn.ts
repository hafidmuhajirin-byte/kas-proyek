/**
 * Kode faktur e-Faktur PPN (010 / 020) + mode pembukuan BKU/BKT.
 *
 * - legacy: priceIncludesPpn && !fakturPpnCode → Terima+Bayar PPN netto 0, belanja penuh
 * - 020: belanja = DPP; Bayar PPN memotong kas; tanpa Terima PPN
 * - 010: belanja = DPP; PPN selalu masuk total; PPh:
 *        include → tercatat (Bayar+Terima netto 0), total = DPP+PPN
 *        exclude → menambah total, Bayar PPh potong kas, total = DPP+PPN+PPh
 *        kewajiban PPN_11/PPH_15 dibuat langsung PAID (bukti bersama, masuk rekap/plafon)
 * - 020: belanja = DPP; Bayar PPN potong kas; kewajiban juga auto-PAID (lunas bersama nota)
 * - none: bukan inklusif
 */

export type FakturPpnCode = "010" | "020";
export type PpnBookMode = "none" | "legacy" | "020" | "010";

/** Ambang material (selaras tax-compliance) — di bawah ini PPN/PPh = 0. */
const TAX_THRESHOLD = 2_000_000;

export const DEFAULT_INCLUSIVE_PPN_RATE_PCT = 11;
export const DEFAULT_INCLUSIVE_PPH_RATE_PCT = 1.5;
/** PPh material SIPLAH (sudah include di harga). */
export const SIPLAH_PPH_RATE_PCT = 0.5;

export type InclusivePphTx = {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
  inclusivePphIncluded?: boolean | null;
  isSiplah?: boolean | null;
};

/** PPh material sudah include (010 include ATAU SIPLAH inklusif). */
export function isInclusivePphCashNeutral(tx: InclusivePphTx): boolean {
  if (!tx.priceIncludesPpn) return false;
  if (tx.isSiplah) return true;
  return isPphIncludedIn010(tx);
}

export function normalizeFakturPpnCode(
  raw: string | null | undefined,
): FakturPpnCode | null {
  const c = String(raw ?? "").trim();
  if (c === "010" || c === "020") return c;
  return null;
}

export function ppnBookMode(tx: {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
}): PpnBookMode {
  if (!tx.priceIncludesPpn) return "none";
  const code = normalizeFakturPpnCode(tx.fakturPpnCode);
  if (code === "010") return "010";
  if (code === "020") return "020";
  return "legacy";
}

/**
 * Mode 010: PPh include (true) = tidak menambah total.
 * false/null = exclude (default, PPh menambah total).
 */
export function isPphIncludedIn010(tx: {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
  inclusivePphIncluded?: boolean | null;
}): boolean {
  if (ppnBookMode(tx) !== "010") return false;
  return tx.inclusivePphIncluded === true;
}

/** Apakah BKU/BKT menulis baris Terima PPN (hanya legacy). */
export function shouldWriteTerimaPpn(tx: {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
}): boolean {
  return ppnBookMode(tx) === "legacy";
}

/**
 * Terima PPh material (netto 0) — 010 include atau SIPLAH inklusif (semua kode faktur).
 */
export function shouldWriteTerimaPph010(tx: InclusivePphTx): boolean {
  return isInclusivePphCashNeutral(tx);
}

/**
 * Apakah BKU/BKT menulis Bayar PPN.
 * Semua mode (termasuk 010 pencatatan bagian invoice) menulis bila tax.ppn > 0.
 */
export function shouldWriteBayarPpn(_tx?: {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
}): boolean {
  return true;
}

/** Apakah PPN inklusif memakai offset kas netto-0 (Terima mengimbangi Bayar). */
export function isInclusivePpnCashNeutral(tx: {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
}): boolean {
  return ppnBookMode(tx) === "legacy";
}

/**
 * Nominal belanja yang masuk kolom pengeluaran BKU/BKT untuk satu voucher.
 * Mode 020 dan 010: skala ke DPP (taxBaseAmount). Lainnya: amount penuh.
 */
export function bookExpenseAmount(tx: {
  amount: number;
  priceIncludesPpn?: boolean | null;
  taxBaseAmount?: number | null;
  fakturPpnCode?: string | null;
}): number {
  const amount = Math.max(0, Math.round(tx.amount || 0));
  const mode = ppnBookMode(tx);
  if (mode !== "020" && mode !== "010") return amount;
  const dpp = tx.taxBaseAmount != null ? Math.round(tx.taxBaseAmount) : 0;
  if (dpp <= 0 || dpp > amount) return amount;
  return dpp;
}

/**
 * Skala amount baris expense ke porsi DPP (mode 020 / 010).
 * totalLines = sum line amounts (atau tx.amount).
 */
export function scaleLineAmountToBook(
  lineAmount: number,
  tx: {
    amount: number;
    priceIncludesPpn?: boolean | null;
    taxBaseAmount?: number | null;
    fakturPpnCode?: string | null;
  },
  totalLines: number,
): number {
  const raw = Math.max(0, Math.round(lineAmount || 0));
  const mode = ppnBookMode(tx);
  if (mode !== "020" && mode !== "010") return raw;
  const bookTotal = bookExpenseAmount(tx);
  const base = totalLines > 0 ? totalLines : Math.max(0, Math.round(tx.amount || 0));
  if (base <= 0 || bookTotal === base) return raw;
  return Math.round((raw * bookTotal) / base);
}

/**
 * Apakah sync kewajiban membuat baris PPN_11.
 * 010/020 juga dibuat (lalu di-settle PAID) agar masuk rekap + plafon.
 */
export function shouldCreatePpnObligation(_tx?: {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
}): boolean {
  return true;
}

/**
 * Apakah sync kewajiban membuat baris PPH_15.
 * 010/020 juga dibuat lalu auto-PAID (bukti bersama dengan PPN).
 * Proyek swasta: tanpa PPh material.
 */
export function shouldCreatePph15Obligation(tx?: {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
  schoolOwnership?: string | null;
}): boolean {
  if (tx?.schoolOwnership === "SWASTA") return false;
  return true;
}

/** 010/020: pajak lunas bersama nota — tidak lewat panel terhutang. */
export function shouldAutoSettleFakturObligation(tx: {
  priceIncludesPpn?: boolean | null;
  fakturPpnCode?: string | null;
}): boolean {
  const mode = ppnBookMode(tx);
  return mode === "010" || mode === "020";
}

/** Penanda billingId auto-settle (bukan NTPN setor manual). */
export function isFakturAutoSettleBillingId(
  billingId: string | null | undefined,
): boolean {
  return /^FAKTUR-0(10|20)(\b|·)/i.test(String(billingId ?? "").trim());
}

export function fakturAutoSettleBillingId(
  code: FakturPpnCode,
  bkkProofNo?: string | null,
): string {
  const bkk = bkkProofNo?.trim();
  return bkk ? `FAKTUR-${code}·${bkk}` : `FAKTUR-${code}`;
}

/** Parse persen dari form/DB (Decimal | string | number). */
export function parseRatePct(raw: unknown, fallback: number): number {
  if (raw == null || raw === "") return fallback;
  const n =
    typeof raw === "number"
      ? raw
      : typeof raw === "string"
        ? Number(raw.replace(",", "."))
        : typeof raw === "object" &&
            raw !== null &&
            "toNumber" in raw &&
            typeof (raw as { toNumber: () => number }).toNumber === "function"
          ? (raw as { toNumber: () => number }).toNumber()
          : Number(raw);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return n;
}

export type InclusiveRateTax = {
  dpp: number;
  ppn: number;
  pph: number;
  total: number;
  ppnRatePct: number;
  pphRatePct: number;
  pphIncluded: boolean;
  overThreshold: boolean;
};

/**
 * Hitung PPN/PPh/total dari DPP + persen (mode 010).
 * pphIncluded=true → total = DPP+PPN (PPh tercatat, tidak menambah total).
 * pphIncluded=false → total = DPP+PPN+PPh.
 */
export function computeInclusiveFromRates(
  dpp: number,
  ppnRatePct: number,
  pphRatePct: number,
  pphIncluded = false,
): InclusiveRateTax {
  const base = Math.max(0, Math.round(dpp || 0));
  const ppnPct = Math.max(0, Number(ppnRatePct) || 0);
  const pphPct = Math.max(0, Number(pphRatePct) || 0);
  const included = Boolean(pphIncluded);
  const overThreshold = base > TAX_THRESHOLD;
  if (!overThreshold || base <= 0) {
    return {
      dpp: base,
      ppn: 0,
      pph: 0,
      total: base,
      ppnRatePct: ppnPct,
      pphRatePct: pphPct,
      pphIncluded: included,
      overThreshold: false,
    };
  }
  const ppn = Math.round((base * ppnPct) / 100);
  const pph = Math.round((base * pphPct) / 100);
  return {
    dpp: base,
    ppn,
    pph,
    total: included ? base + ppn : base + ppn + pph,
    ppnRatePct: ppnPct,
    pphRatePct: pphPct,
    pphIncluded: included,
    overThreshold: true,
  };
}

/** Format label persen untuk uraian BKU (11 → "11%", 1.5 → "1,5%"). */
export function formatRatePctLabel(pct: number): string {
  const n = Number(pct);
  if (!Number.isFinite(n)) return "";
  const s = Number.isInteger(n)
    ? String(n)
    : n.toFixed(3).replace(/\.?0+$/, "").replace(".", ",");
  return `${s}%`;
}
