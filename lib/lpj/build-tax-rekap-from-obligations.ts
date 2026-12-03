import type { TaxKind, TaxObligationStatus } from "@/lib/generated/prisma/enums";
import type { TaxRekapMonthRow, TaxRekapResult } from "@/lib/lpj/build-tax-rekap";
import { compareBkkProofNo, parseBkkProofNo } from "@/lib/lpj/bkk-proof-map";

export type TaxObligationLineInput = {
  kind: TaxKind;
  taxAmount: number;
  monthKey: string;
  status: TaxObligationStatus;
  label?: string | null;
};

type ObligationMonthRow = TaxRekapMonthRow & {
  terhutangPpn: number;
  terhutangPph22: number;
  terhutangPphFinal: number;
  bkkPpn: Set<string>;
  bkkPph: Set<string>;
  bkkFinal: Set<string>;
};

const MONTH_NAMES = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
] as const;

function emptyMonth(month: number, year: number, keterangan = ""): ObligationMonthRow {
  return {
    month,
    label: `${MONTH_NAMES[month - 1]} - ${year}`,
    ppnMasukan: 0,
    ppnPengeluaran: 0,
    pph22Masukan: 0,
    pph22Pengeluaran: 0,
    pphFinalMasukan: 0,
    pphFinalPengeluaran: 0,
    terhutangPpn: 0,
    terhutangPph22: 0,
    terhutangPphFinal: 0,
    bkkPpn: new Set(),
    bkkPph: new Set(),
    bkkFinal: new Set(),
    keterangan,
  };
}

function formatBkkSet(set: Set<string>): string {
  return [...set].sort(compareBkkProofNo).join(", ");
}

function appendBkkKeterangan(row: ObligationMonthRow) {
  const parts: string[] = [];
  const ppn = formatBkkSet(row.bkkPpn);
  const pph = formatBkkSet(row.bkkPph);
  const fin = formatBkkSet(row.bkkFinal);
  if (ppn) parts.push(`PPN: ${ppn}`);
  if (pph) parts.push(`PPh: ${pph}`);
  if (fin) parts.push(`PPh Final: ${fin}`);
  if (parts.length === 0) return;
  const bkkNote = parts.join(" · ");
  row.keterangan = row.keterangan
    ? `${row.keterangan} | ${bkkNote}`
    : bkkNote;
}

function applyObligation(row: ObligationMonthRow, line: TaxObligationLineInput) {
  const amt = Math.max(0, Math.round(line.taxAmount));
  if (amt <= 0) return;

  const bkk = parseBkkProofNo(line.label);

  if (line.kind === "PPN_11") {
    row.ppnPengeluaran += amt;
    if (line.status === "UNPAID") row.terhutangPpn += amt;
    if (bkk) row.bkkPpn.add(bkk);
  } else if (line.kind === "PPH_15") {
    row.pph22Pengeluaran += amt;
    if (line.status === "UNPAID") row.terhutangPph22 += amt;
    if (bkk) row.bkkPph.add(bkk);
  } else if (line.kind === "PPH_FINAL_35") {
    row.pphFinalMasukan += amt;
    row.pphFinalPengeluaran += amt;
    if (line.status === "UNPAID") row.terhutangPphFinal += amt;
    if (bkk) row.bkkFinal.add(bkk);
  }
}

function sumTotals(months: ObligationMonthRow[]) {
  const totals = {
    ppnMasukan: 0,
    ppnPengeluaran: 0,
    pph22Masukan: 0,
    pph22Pengeluaran: 0,
    pphFinalMasukan: 0,
    pphFinalPengeluaran: 0,
    terhutangPpn: 0,
    terhutangPph22: 0,
    terhutangPphFinal: 0,
  };
  for (const row of months) {
    totals.ppnMasukan += row.ppnMasukan;
    totals.ppnPengeluaran += row.ppnPengeluaran;
    totals.pph22Masukan += row.pph22Masukan;
    totals.pph22Pengeluaran += row.pph22Pengeluaran;
    totals.pphFinalMasukan += row.pphFinalMasukan;
    totals.pphFinalPengeluaran += row.pphFinalPengeluaran;
    totals.terhutangPpn += row.terhutangPpn;
    totals.terhutangPph22 += row.terhutangPph22;
    totals.terhutangPphFinal += row.terhutangPphFinal;
  }
  return totals;
}

/** Susun rekap pajak dari baris kewajiban (sumber sama dengan notifikasi terhutang). */
export function buildTaxRekapFromObligations(
  lines: TaxObligationLineInput[],
  year: number,
  notesByMonth: Record<number, string> = {},
): TaxRekapResult {
  const months = Array.from({ length: 12 }, (_, i) =>
    emptyMonth(i + 1, year, notesByMonth[i + 1] ?? ""),
  );

  for (const line of lines) {
    const match = /^(\d{4})-(\d{2})$/.exec(line.monthKey.trim());
    if (!match) continue;
    const lineYear = Number(match[1]);
    const month = Number(match[2]);
    if (lineYear !== year || month < 1 || month > 12) continue;
    applyObligation(months[month - 1]!, line);
  }

  for (const row of months) {
    appendBkkKeterangan(row);
  }

  const totals = sumTotals(months);
  const pajakTertanggung =
    totals.ppnPengeluaran +
    totals.pph22Pengeluaran +
    totals.pphFinalPengeluaran;
  const terhutangTotal =
    totals.terhutangPpn + totals.terhutangPph22 + totals.terhutangPphFinal;
  const paidTotal = pajakTertanggung - terhutangTotal;

  return {
    year,
    months,
    totals,
    pajakTertanggung,
    terhutangTotal,
    paidTotal,
  };
}

/** Tahun dari monthKey kewajiban pajak (urut desc). */
export function suggestTaxYearsFromObligations(
  lines: Array<{ monthKey: string }>,
  fallback = new Date().getFullYear(),
): number[] {
  const set = new Set<number>();
  for (const line of lines) {
    const match = /^(\d{4})-\d{2}$/.exec(line.monthKey.trim());
    if (match) set.add(Number(match[1]));
  }
  if (set.size === 0) set.add(fallback);
  return [...set].sort((a, b) => b - a);
}
