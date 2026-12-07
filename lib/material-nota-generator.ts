/** Generator nota material Admin LPJ dari referensi material. */
import {
  itemAmount,
  newKey,
  randInt,
  randomWorkDate,
  scaleItems,
  weightedPick,
} from "@/lib/nota-draft-utils";
import { referencePrice, type MaterialRefItem } from "@/lib/material-reference/analyze";

export type MaterialKind = "ALAM" | "BANGUNAN" | "CAMPUR";

export const MATERIAL_KIND_LABELS: Record<MaterialKind, string> = {
  ALAM: "Material alam",
  BANGUNAN: "Bahan bangunan",
  CAMPUR: "Campur",
};

/** Opsi referensi untuk satu proyek (harga sudah = harga acuan proyek). */
export type MaterialOption = {
  key: string;
  name: string;
  unit: string;
  price: number;
  priceMin: number;
  priceMax: number;
  qtyMin: number;
  qtyMax: number;
  count: number;
  alam: boolean;
  frequent: boolean;
};

export type MatItem = {
  key: string;
  label: string;
  qty: number;
  unit: string;
  price: number;
  alam: boolean;
};

export type MatNota = {
  key: string;
  /** yyyy-mm-dd */
  date: string;
  recipient: string;
  categoryId: string;
  locked: boolean;
  items: MatItem[];
};

export type MatRandomOptions = {
  kind: MaterialKind;
  preferFrequent: boolean;
  rng?: () => number;
};

export type MatGenerateOptions = MatRandomOptions & {
  target: number;
  maxPerNota: number;
  count: number;
  itemsPerNota: [number, number];
  dateMode: "range" | "list";
  startDate: string;
  endDate: string;
  dates: string[];
  categoryId: string;
};

/** Opsi generator untuk satu proyek; harga standar alam terkunci, selain itu acuan 60/40. */
export function materialOptionsForProject(
  items: MaterialRefItem[],
  projectId: string | null,
): MaterialOption[] {
  return items.map((i) => {
    const raw = referencePrice(i, projectId);
    const price = raw > 0 ? roundPrice500(raw) : 0;
    return {
      key: i.key,
      name: i.name,
      unit: i.unit,
      price,
      priceMin: i.priceMin,
      priceMax: i.priceMax,
      qtyMin: i.qtyMin,
      qtyMax: i.qtyMax,
      count: i.count,
      alam: i.isMaterialAlam,
      frequent: i.frequent,
    };
  });
}

export function notaTotal(n: Pick<MatNota, "items">): number {
  return n.items.reduce((s, it) => s + itemAmount(it), 0);
}

export function isValidMatItem(it: MatItem): boolean {
  return Boolean(it.label.trim()) && it.qty > 0 && it.price > 0;
}

export function suggestNotaCount(target: number, maxPerNota: number): number {
  if (target <= 0 || maxPerNota <= 0) return 1;
  return Math.max(1, Math.ceil(target / maxPerNota));
}

/** Pembulatan harga ke Rp500 (di bawah Rp1.000 ke Rp50). */
export function roundPrice500(p: number): number {
  if (p < 1_000) return Math.max(50, Math.round(p / 50) * 50);
  return Math.max(500, Math.round(p / 500) * 500);
}

export function emptyMatItem(): MatItem {
  return { key: newKey(), label: "", qty: 1, unit: "", price: 0, alam: false };
}

export function emptyMatNota(date: string, categoryId: string): MatNota {
  return { key: newKey(), date, recipient: "", categoryId, locked: false, items: [emptyMatItem()] };
}

/** Uraian transaksi: "Penerima — item1, item2, item3, dll". */
export function matNotaDescription(n: Pick<MatNota, "recipient" | "items">): string {
  const labels = n.items.map((it) => it.label.trim()).filter(Boolean);
  const base = labels.length <= 3 ? labels.join(", ") : `${labels.slice(0, 3).join(", ")}, dll`;
  const recipient = n.recipient.trim();
  return (recipient ? `${recipient} — Belanja ${base}` : `Belanja ${base}`).slice(0, 500);
}

export function poolForKind(options: MaterialOption[], kind: MaterialKind): MaterialOption[] {
  const usable = options.filter((o) => o.price > 0);
  if (kind === "ALAM") return usable.filter((o) => o.alam);
  if (kind === "BANGUNAN") return usable.filter((o) => !o.alam);
  return usable;
}

function weightOf(o: MaterialOption, preferFrequent: boolean): number {
  if (!preferFrequent) return 1;
  return Math.max(1, o.count) * (o.frequent ? 3 : 1);
}

type QtyCap = (it: MatItem) => number;

/** Volume maksimal wajar: kelipatan volume tipikal di referensi (default 3x). */
function qtyCapper(options: MaterialOption[], mult = 3): QtyCap {
  const byName = new Map(options.map((o) => [o.name.trim().toLowerCase(), o]));
  return (it) => {
    const o = byName.get(it.label.trim().toLowerCase());
    return o ? Math.max(1, o.qtyMin, Math.ceil(o.qtyMax * mult)) : Number.POSITIVE_INFINITY;
  };
}

function clampQty(q: number, cap: number): number {
  return Math.min(cap, Math.max(1, q));
}

/** Skala volume ke budget tanpa melewati batas volume per item. */
function scaleWithinCaps(items: MatItem[], budget: number, capOf: QtyCap) {
  if (budget <= 0 || items.length === 0) return;
  scaleItems(items, budget);
  for (const it of items) it.qty = clampQty(it.qty, capOf(it));
  for (let iter = 0; iter < 6; iter++) {
    const gap = budget - items.reduce((s, it) => s + itemAmount(it), 0);
    const movable = items.filter((it) => (gap > 0 ? it.qty < capOf(it) : it.qty > 1));
    const base = movable.reduce((s, it) => s + itemAmount(it), 0);
    if (movable.length === 0 || base <= 0 || Math.abs(gap) < budget * 0.01) break;
    const factor = 1 + gap / base;
    for (const it of movable) it.qty = clampQty(Math.round(it.qty * factor), capOf(it));
  }
  const byPriceDesc = [...items].sort((a, b) => b.price - a.price);
  for (const it of [...byPriceDesc, ...byPriceDesc.reverse()]) {
    const gap = budget - items.reduce((s, x) => s + itemAmount(x), 0);
    if (Math.abs(gap) < it.price / 2) continue;
    it.qty = clampQty(it.qty + Math.trunc(gap / it.price), capOf(it));
  }
}

function itemFromOption(rng: () => number, o: MaterialOption): MatItem {
  const lo = o.priceMin > 0 ? Math.max(o.priceMin, o.price * 0.9) : o.price * 0.95;
  const hi = o.priceMax > 0 ? Math.min(o.priceMax, o.price * 1.1) : o.price * 1.05;
  const raw = hi > lo ? lo + rng() * (hi - lo) : o.price;
  return {
    key: newKey(),
    label: o.name,
    qty: randInt(rng, Math.max(1, o.qtyMin), Math.max(1, o.qtyMin, o.qtyMax)),
    unit: o.unit,
    price: roundPrice500(raw),
    alam: o.alam,
  };
}

/** Pilih item unik dalam satu nota; utamakan item yang harganya muat di budget nota. */
function buildItems(
  rng: () => number,
  pool: MaterialOption[],
  nItems: number,
  budget: number,
  preferFrequent: boolean,
  exclude: Set<string> = new Set(),
): MatItem[] {
  const fresh = pool.filter((o) => !exclude.has(o.name.trim().toLowerCase()));
  const fitting = fresh.filter((o) => o.price * Math.max(1, nItems) <= budget * 1.5);
  const list = [...(fitting.length >= nItems ? fitting : fresh)];
  const out: MatItem[] = [];
  while (out.length < nItems && list.length > 0) {
    const idx = weightedPick(rng, list, (o) => weightOf(o, preferFrequent));
    out.push(itemFromOption(rng, list.splice(idx, 1)[0]!));
  }
  return out;
}

/** Turunkan volume (harga terbesar dulu) sampai nota tidak melebihi batas. */
function capItems(items: MatItem[], max: number) {
  if (max <= 0) return;
  let over = items.reduce((s, it) => s + itemAmount(it), 0) - max;
  const byPrice = [...items].sort((a, b) => b.price - a.price);
  for (const it of byPrice) {
    if (over <= 0) break;
    const cut = Math.min(it.qty - 1, Math.ceil(over / it.price));
    if (cut > 0) {
      it.qty -= cut;
      over -= cut * it.price;
    }
  }
  while (over > 0 && items.length > 1) {
    const byAmount = [...items].sort((a, b) => itemAmount(a) - itemAmount(b));
    const drop = byAmount.find((it) => itemAmount(it) >= over) ?? byAmount.at(-1)!;
    items.splice(items.indexOf(drop), 1);
    over -= itemAmount(drop);
  }
}

/** Isi nota sampai mendekati budget: skala dalam batas volume, tambah item bila masih kurang. */
function fillNota(
  rng: () => number,
  items: MatItem[],
  pool: MaterialOption[],
  budget: number,
  maxItems: number,
  maxPerNota: number,
  preferFrequent: boolean,
  options: MaterialOption[],
) {
  const short = () => budget - items.reduce((s, it) => s + itemAmount(it), 0) > budget * 0.05;
  const capOf = qtyCapper(options);
  scaleWithinCaps(items, budget, capOf);
  while (items.length < maxItems && short()) {
    const gap = budget - items.reduce((s, it) => s + itemAmount(it), 0);
    const exclude = new Set(items.map((it) => it.label.trim().toLowerCase()));
    const [extra] = buildItems(rng, pool, 1, gap, preferFrequent, exclude);
    if (!extra) break;
    items.push(extra);
    scaleWithinCaps(items, budget, capOf);
  }
  // Item terbatas: longgarkan batas volume bertahap agar nota tetap mendekati budget.
  for (const mult of [6, 12]) {
    if (!short()) break;
    scaleWithinCaps(items, budget, qtyCapper(options, mult));
  }
  capItems(items, maxPerNota);
}

/** Bagi total ke beberapa nota secara acak; tidak ada bagian di atas maksimal per nota. */
export function splitBudget(
  rng: () => number,
  total: number,
  count: number,
  maxPerNota: number,
): number[] {
  if (count <= 0) return [];
  const cap = maxPerNota > 0 ? maxPerNota : Infinity;
  if (total >= cap * count) return Array.from({ length: count }, () => cap);
  const weights = Array.from({ length: count }, () => 0.6 + rng() * 0.8);
  const sum = weights.reduce((s, w) => s + w, 0);
  const parts = weights.map((w) => (total * w) / sum);
  for (let guard = 0; guard < 20; guard++) {
    const overflow = parts.reduce((s, p) => s + Math.max(0, p - cap), 0);
    if (overflow <= 0.5) break;
    const room = parts.map((p) => Math.max(0, cap - p));
    const roomSum = room.reduce((s, r) => s + r, 0) || 1;
    for (let i = 0; i < parts.length; i++) {
      parts[i] = Math.min(parts[i]!, cap) + (overflow * room[i]!) / roomSum;
    }
  }
  return parts.map((p) => Math.min(cap, Math.round(p)));
}

function clampRange([min, max]: [number, number]): [number, number] {
  const lo = Math.max(1, Math.floor(Math.min(min, max)));
  return [lo, Math.max(lo, Math.floor(Math.max(min, max)))];
}

function sortByDate(notas: MatNota[]): MatNota[] {
  return [...notas].sort((a, b) => a.date.localeCompare(b.date));
}

/** Isi draf acak: nota terkunci dipertahankan, sisanya diganti. */
export function generateMaterialNotas(
  current: MatNota[],
  options: MaterialOption[],
  opts: MatGenerateOptions,
): MatNota[] {
  const rng = opts.rng ?? Math.random;
  const pool = poolForKind(options, opts.kind);
  const locked = current.filter((n) => n.locked);
  const need = Math.max(0, Math.floor(opts.count) - locked.length);
  if (need === 0 || pool.length === 0) return sortByDate(locked.length ? locked : current);

  const [minItems, maxItems] = clampRange(opts.itemsPerNota);
  const budget = Math.max(0, opts.target - locked.reduce((s, n) => s + notaTotal(n), 0));
  const budgets = splitBudget(rng, budget, need, opts.maxPerNota);
  const dates = [...opts.dates].filter(Boolean).sort();

  const fresh = budgets.map((b, i) => {
    const nItems = Math.min(pool.length, randInt(rng, minItems, maxItems));
    const items = buildItems(rng, pool, nItems, b, opts.preferFrequent);
    fillNota(rng, items, pool, b, maxItems, opts.maxPerNota, opts.preferFrequent, options);
    return {
      key: newKey(),
      date:
        opts.dateMode === "list" && dates.length > 0
          ? dates[i % dates.length]!
          : randomWorkDate(rng, opts.startDate, opts.endDate),
      recipient: "",
      categoryId: opts.categoryId,
      locked: false,
      items,
    };
  });

  let shortfall = budget - fresh.reduce((s, n) => s + notaTotal(n), 0);
  const cap = opts.maxPerNota > 0 ? opts.maxPerNota : Number.POSITIVE_INFINITY;
  for (const n of [...fresh].sort((a, b) => notaTotal(a) - notaTotal(b))) {
    if (shortfall <= budget * 0.01) break;
    const before = notaTotal(n);
    const room = cap - before;
    if (room <= 0) continue;
    fillNota(rng, n.items, pool, before + Math.min(room, shortfall), maxItems, opts.maxPerNota, opts.preferFrequent, options);
    shortfall -= notaTotal(n) - before;
  }
  return sortByDate([...locked, ...fresh]);
}

function kindOfNota(n: MatNota, fallback: MaterialKind): MaterialKind {
  const filled = n.items.filter((it) => it.label.trim());
  if (filled.length === 0) return fallback;
  if (filled.every((it) => it.alam)) return "ALAM";
  if (filled.every((it) => !it.alam)) return "BANGUNAN";
  return "CAMPUR";
}

/** Acak ulang isi satu nota: tanggal, penerima, kategori tetap; nominal dijaga. */
export function rerollMatNota(
  notas: MatNota[],
  key: string,
  options: MaterialOption[],
  opts: MatRandomOptions & { maxPerNota: number },
): MatNota[] {
  const rng = opts.rng ?? Math.random;
  const idx = notas.findIndex((n) => n.key === key);
  if (idx < 0) return notas;
  const old = notas[idx]!;
  const pool = poolForKind(options, opts.kind);
  const oldAmount = notaTotal(old);
  const exclude = new Set(old.items.map((it) => it.label.trim().toLowerCase()));
  const nItems = Math.min(pool.length, Math.max(1, old.items.length));
  let items = buildItems(rng, pool, nItems, oldAmount, opts.preferFrequent, exclude);
  if (items.length < nItems) items = buildItems(rng, pool, nItems, oldAmount, opts.preferFrequent);
  if (items.length === 0) return notas;
  scaleWithinCaps(items, oldAmount, qtyCapper(options));
  capItems(items, opts.maxPerNota);
  const out = [...notas];
  out[idx] = { ...old, items };
  return out;
}

/** Acak ulang satu item: jenis mengikuti nota, nominal item dijaga, tanpa ganda dalam nota. */
export function rerollMatItem(
  notas: MatNota[],
  notaKey: string,
  itemKey: string,
  options: MaterialOption[],
  opts: MatRandomOptions,
): MatNota[] {
  const rng = opts.rng ?? Math.random;
  const nIdx = notas.findIndex((n) => n.key === notaKey);
  if (nIdx < 0) return notas;
  const nota = notas[nIdx]!;
  const iIdx = nota.items.findIndex((it) => it.key === itemKey);
  if (iIdx < 0) return notas;
  const old = nota.items[iIdx]!;
  const kind = kindOfNota({ ...nota, items: nota.items.filter((it) => it.key !== itemKey) }, opts.kind);
  const exclude = new Set(nota.items.map((it) => it.label.trim().toLowerCase()));
  const oldAmount = itemAmount(old);
  const [next] = buildItems(
    rng,
    poolForKind(options, kind),
    1,
    oldAmount || Infinity,
    opts.preferFrequent,
    exclude,
  );
  if (!next) return notas;
  if (oldAmount > 0) {
    next.qty = clampQty(Math.round(oldAmount / next.price), qtyCapper(options)(next));
  }
  next.key = old.key;
  const items = [...nota.items];
  items[iIdx] = next;
  const out = [...notas];
  out[nIdx] = { ...nota, items };
  return out;
}
