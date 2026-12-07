/** Helper bersama draf nota multi-item (split Dana Pengelolaan, nota material Admin LPJ). */

export type DraftItemLike = { qty: number; price: number };

export function itemAmount(it: DraftItemLike): number {
  return Math.max(0, Math.round(it.qty * it.price));
}

export function roundPrice(p: number): number {
  if (p < 1_000) return Math.max(50, Math.round(p / 50) * 50);
  if (p < 10_000) return Math.round(p / 500) * 500;
  return Math.round(p / 1_000) * 1_000;
}

export function randInt(rng: () => number, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function parseIsoDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y!, (m ?? 1) - 1, d ?? 1);
}

export function addDaysIso(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setDate(d.getDate() + days);
  return toIsoDate(d);
}

/** Tanggal acak di rentang [start, end], tidak jatuh hari Minggu (bila memungkinkan). */
export function randomWorkDate(
  rng: () => number,
  startDate: string,
  endDate: string,
): string {
  const start = parseIsoDate(startDate);
  const end = parseIsoDate(endDate);
  const span = Math.max(0, Math.round((end.getTime() - start.getTime()) / 86_400_000));
  const candidates: string[] = [];
  for (let i = 0; i <= span; i++) {
    const d = new Date(start);
    d.setDate(start.getDate() + i);
    if (d.getDay() !== 0) candidates.push(toIsoDate(d));
  }
  if (candidates.length === 0) return toIsoDate(start);
  return candidates[randInt(rng, 0, candidates.length - 1)]!;
}

let keySeq = 0;
export function newKey(): string {
  keySeq += 1;
  return `k${Date.now().toString(36)}-${keySeq}`;
}

export function weightedPick<T>(
  rng: () => number,
  list: T[],
  weightOf: (t: T) => number,
): number {
  const total = list.reduce((s, t) => s + weightOf(t), 0);
  let r = rng() * total;
  let idx = 0;
  for (; idx < list.length - 1; idx++) {
    r -= weightOf(list[idx]!);
    if (r <= 0) break;
  }
  return idx;
}

/** Skala volume item agar total mendekati budget: kasar lewat harga besar, halus lewat harga kecil. */
export function scaleItems(items: DraftItemLike[], budget: number) {
  if (budget <= 0 || items.length === 0) return;
  const rawTotal = items.reduce((s, it) => s + itemAmount(it), 0) || 1;
  for (const it of items) {
    const desired = (budget * itemAmount(it)) / rawTotal;
    it.qty = Math.max(1, Math.round(desired / it.price));
  }
  const byPriceDesc = [...items].sort((a, b) => b.price - a.price);
  for (const it of [...byPriceDesc, ...byPriceDesc.reverse()]) {
    const gap = budget - items.reduce((s, x) => s + itemAmount(x), 0);
    if (Math.abs(gap) < it.price / 2) continue;
    it.qty = Math.max(1, it.qty + Math.trunc(gap / it.price));
  }
}
