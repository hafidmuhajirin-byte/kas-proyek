import { formatRupiah } from "@/lib/money";

export type PencairanOption = {
  /** Prefixed key: "d:<id>" or "a:<id>" */
  key: string;
  kind: "disbursement" | "advance";
  id: string;
  label: string;
  amount: number;
  used: number;
  remaining: number;
  date: Date;
};

export function optionKey(kind: "disbursement" | "advance", id: string) {
  return kind === "disbursement" ? `d:${id}` : `a:${id}`;
}

export function parsePencairanKey(
  raw: string,
): { kind: "disbursement" | "advance"; id: string } | null {
  const v = raw.trim();
  if (v.startsWith("d:") && v.length > 2) {
    return { kind: "disbursement", id: v.slice(2) };
  }
  if (v.startsWith("a:") && v.length > 2) {
    return { kind: "advance", id: v.slice(2) };
  }
  return null;
}

/**
 * Pencairan default untuk nota asli: terakhir (tanggal <= nota) yang masih
 * bersisa; lalu terakhir (tanggal <= nota); lalu yang paling awal.
 * Tanggal berupa yyyy-MM-dd.
 */
export function pickDefaultDisbursement<
  T extends { id: string; date: string; remaining: number },
>(options: T[], notaDate: string): T | null {
  if (options.length === 0) return null;
  const sorted = [...options].sort((a, b) => a.date.localeCompare(b.date));
  const before = sorted.filter((o) => o.date <= notaDate);
  const withSisa = before.filter((o) => o.remaining > 0);
  return withSisa.at(-1) ?? before.at(-1) ?? sorted[0]!;
}

/**
 * Untuk Setujui Owner dari dana Mandor:
 * 1) terakhir dengan tanggal ≤ nota dan remaining ≥ amount
 * 2) else paling awal dengan tanggal > nota dan remaining ≥ amount
 * Tidak fallback ke pencairan habis.
 */
export function pickDisbursementForAmount<
  T extends { id: string; date: string; remaining: number },
>(options: T[], notaDate: string, amount: number): T | null {
  if (options.length === 0 || amount <= 0) return null;
  const sorted = [...options].sort((a, b) => a.date.localeCompare(b.date));
  const before = sorted.filter(
    (o) => o.date <= notaDate && o.remaining >= amount,
  );
  if (before.length > 0) return before.at(-1)!;
  const after = sorted.filter(
    (o) => o.date > notaDate && o.remaining >= amount,
  );
  return after[0] ?? null;
}

export function formatPencairanLabel(
  opt: Pick<PencairanOption, "label" | "amount" | "remaining">,
) {
  const sisa =
    opt.remaining > 0
      ? `sisa ${formatRupiah(opt.remaining)}`
      : opt.remaining < 0
        ? `kelebihan ${formatRupiah(-opt.remaining)}`
        : "habis";
  return `${opt.label} · ${formatRupiah(opt.amount)} (${sisa})`;
}
