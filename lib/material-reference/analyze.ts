/** Analisa referensi material: normalisasi, statistik harga, frekuensi, klasifikasi alam. */
import { standardAlamPrice } from "@/lib/material-reference/standard-alam-prices";

export type MaterialObservation = {
  name: string;
  unit: string | null;
  qty: number | null;
  price: number | null;
  /** yyyy-mm-dd */
  date: string | null;
  projectId: string | null;
  /** Tanda dari nota (Admin/Mandor); null bila sumber tidak punya tanda. */
  isMaterialAlam: boolean | null;
  source: "CSV" | "NOTA";
};

export type PricePoint = { date: string; price: number };

export type MaterialRefItem = {
  key: string;
  name: string;
  unit: string;
  priceMin: number;
  priceMedian: number;
  priceMax: number;
  qtyMin: number;
  qtyMax: number;
  count: number;
  csvCount: number;
  notaCount: number;
  isMaterialAlam: boolean;
  frequent: boolean;
  recentPrices: PricePoint[];
  byProject: Record<string, { median: number; count: number }>;
  /** Harga terkunci dari override Owner (opsional). */
  lockedPrice?: number | null;
};

export type MaterialOverride = {
  alam?: boolean;
  frequent?: boolean;
  /** Harga terkunci Owner; menang atas median bila > 0. */
  price?: number;
};

/** Baris ringkas untuk tabel Owner. */
export type MaterialRefRow = Pick<
  MaterialRefItem,
  | "key"
  | "name"
  | "unit"
  | "priceMin"
  | "priceMedian"
  | "priceMax"
  | "count"
  | "csvCount"
  | "notaCount"
  | "isMaterialAlam"
  | "frequent"
>;

export function toMaterialRefRows(items: MaterialRefItem[]): MaterialRefRow[] {
  return items.map((i) => ({
    key: i.key,
    name: i.name,
    unit: i.unit,
    priceMin: i.priceMin,
    priceMedian: i.priceMedian,
    priceMax: i.priceMax,
    count: i.count,
    csvCount: i.csvCount,
    notaCount: i.notaCount,
    isMaterialAlam: i.isMaterialAlam,
    frequent: i.frequent,
  }));
}

export type MaterialSummary = {
  items: number;
  alam: number;
  bangunan: number;
  frequent: number;
  withPrice: number;
};

const UNIT_ALIASES: [RegExp, string][] = [
  [/^(sak|zak|sack)$/, "sak"],
  [/^(m3|m³|kubik|kubikasi|meter kubik|cbm)$/, "m3"],
  [/^(m2|m²|meter persegi)$/, "m2"],
  [/^(m|mtr|meter|m1|m')$/, "m"],
  [/^(btg|batang|lonjor|ljr)$/, "batang"],
  [/^(bh|buah|pcs|pc|biji|bj|unit)$/, "buah"],
  [/^(lbr|lembar|lb|sheet)$/, "lembar"],
  [/^(kg|kilo|kilogram)$/, "kg"],
  [/^(ltr|liter|lt|l)$/, "liter"],
  [/^(dus|dos|kardus|box|karton)$/, "dus"],
  [/^(klg|kaleng)$/, "kaleng"],
  [/^(rit|ret|truk|truck|dump)$/, "rit"],
  [/^(roll|rol|gulung)$/, "roll"],
  [/^(pail|pil|ember)$/, "pail"],
  [/^(set|stel)$/, "set"],
  [/^(pak|pack|pk|bungkus|bks)$/, "pak"],
];

export function normalizeUnit(raw: string | null | undefined): string {
  const u = (raw ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (!u) return "";
  for (const [re, out] of UNIT_ALIASES) if (re.test(u)) return out;
  return u;
}

export function normalizeMaterialName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/[″“”]/g, '"')
    .replace(/[’‘]/g, "'")
    .replace(/[^\p{L}\p{N}"'/.,\-+ ]/gu, " ")
    .replace(/\s+/g, " ")
    .replace(/[.,\-\s]+$/g, "")
    .trim();
}

const ALAM_RE =
  /\b(pasir|batu|kerikil|koral|sirtu|split|tanah|urug|urugan|makadam|padas|pedel|grosok|abu batu|bolder|boulder|limestone)\b/;
const NOT_ALAM_RE =
  /\b(bata|batako|paving|keramik|granit|marmer|gerinda|cat|mesin|lem|nat|ringan|garuk|kawat|ayak|ayakan|skrop|sekop|serok|pacul|cangkul|timba|ember|gerobak|saringan|kereta)\b/;

/** Klasifikasi kata kunci: true = material alam (pasir, batu, tanah, dsb.). */
export function isAlamByKeyword(name: string): boolean {
  const n = normalizeMaterialName(name);
  return ALAM_RE.test(n) && !NOT_ALAM_RE.test(n);
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid]! : Math.round((s[mid - 1]! + s[mid]!) / 2);
}

function mostCommon(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best = "";
  let bestN = 0;
  for (const [v, n] of counts) {
    if (n > bestN) {
      best = v;
      bestN = n;
    }
  }
  return best;
}

function titleName(raw: string): string {
  const t = raw.trim().replace(/\s+/g, " ");
  return t === t.toLowerCase() ? t.charAt(0).toUpperCase() + t.slice(1) : t;
}

const RECENT_LIMIT = 10;

/** Gabungkan observasi CSV + nota menjadi katalog per nama yang sudah dinormalisasi. */
export function analyzeMaterials(
  observations: MaterialObservation[],
  overrides: Record<string, MaterialOverride> = {},
): MaterialRefItem[] {
  const groups = new Map<string, MaterialObservation[]>();
  for (const o of observations) {
    const key = normalizeMaterialName(o.name);
    if (!key || key.length < 2) continue;
    const list = groups.get(key);
    if (list) list.push(o);
    else groups.set(key, [o]);
  }

  const items: MaterialRefItem[] = [];
  for (const [key, obs] of groups) {
    const unit = mostCommon(obs.map((o) => normalizeUnit(o.unit)));
    const sameUnit = obs.filter((o) => !unit || normalizeUnit(o.unit) === unit);
    const prices = sameUnit.map((o) => o.price).filter((p): p is number => p != null && p > 0);
    const qtys = sameUnit.map((o) => o.qty).filter((q): q is number => q != null && q > 0);
    const notaObs = obs.filter((o) => o.source === "NOTA");
    // Tanda alam di nota lama sering dicentang untuk seluruh nota (semen, besi ikut), jadi
    // klasifikasi otomatis hanya dari kata kunci; koreksi lewat override Owner.
    const alamAuto = isAlamByKeyword(key);

    const recentPrices = sameUnit
      .filter((o) => o.date && o.price && o.price > 0)
      .map((o) => ({ date: o.date!, price: o.price! }))
      .sort((a, b) => b.date.localeCompare(a.date))
      .slice(0, RECENT_LIMIT);

    const projPrices = new Map<string, number[]>();
    for (const o of sameUnit) {
      if (!o.projectId || !o.price || o.price <= 0) continue;
      projPrices.set(o.projectId, [...(projPrices.get(o.projectId) ?? []), o.price]);
    }
    const byProject: MaterialRefItem["byProject"] = {};
    for (const [pid, ps] of projPrices) byProject[pid] = { median: median(ps), count: ps.length };

    const qSorted = [...qtys].sort((a, b) => a - b);
    const q = (p: number) => qSorted[Math.min(qSorted.length - 1, Math.floor(p * qSorted.length))]!;
    const ov = overrides[key];
    const lockedPrice =
      ov?.price != null && Number.isFinite(ov.price) && ov.price > 0
        ? Math.round(ov.price)
        : null;
    items.push({
      key,
      name: titleName(mostCommon(obs.map((o) => o.name.trim())) || key),
      unit,
      priceMin: prices.length ? Math.min(...prices) : 0,
      priceMedian: median(prices),
      priceMax: prices.length ? Math.max(...prices) : 0,
      qtyMin: qSorted.length ? Math.max(1, Math.floor(q(0.1))) : 1,
      qtyMax: qSorted.length ? Math.max(1, Math.ceil(q(0.9))) : 5,
      count: obs.length,
      csvCount: obs.length - notaObs.length,
      notaCount: notaObs.length,
      isMaterialAlam: ov?.alam ?? alamAuto,
      frequent: false,
      recentPrices,
      byProject,
      lockedPrice,
    });
  }

  const ranked = [...items].sort((a, b) => b.count - a.count);
  const topN = Math.max(1, Math.ceil(ranked.length * 0.2));
  const frequentKeys = new Set(ranked.slice(0, topN).filter((i) => i.count >= 2).map((i) => i.key));
  for (const it of items) {
    it.frequent = overrides[it.key]?.frequent ?? frequentKeys.has(it.key);
  }
  return items.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
}

export function summarizeMaterials(items: MaterialRefItem[]): MaterialSummary {
  const alam = items.filter((i) => i.isMaterialAlam).length;
  return {
    items: items.length,
    alam,
    bangunan: items.length - alam,
    frequent: items.filter((i) => i.frequent).length,
    withPrice: items.filter((i) => i.priceMedian > 0).length,
  };
}

/**
 * Harga acuan untuk proyek.
 * Urutan: lockedPrice Owner → harga standar alam → 60% terbaru + 40% proyek → median.
 */
export function referencePrice(
  item: Pick<MaterialRefItem, "recentPrices" | "byProject" | "priceMedian"> &
    Partial<Pick<MaterialRefItem, "key" | "unit" | "lockedPrice">>,
  projectId: string | null,
): number {
  if (item.lockedPrice != null && item.lockedPrice > 0) return item.lockedPrice;
  if (item.key) {
    const std = standardAlamPrice(item.key, item.unit ?? "");
    if (std != null) return std;
  }
  const recent = median(item.recentPrices.map((p) => p.price));
  const project = projectId ? (item.byProject[projectId]?.median ?? 0) : 0;
  if (recent > 0 && project > 0) return Math.round(recent * 0.6 + project * 0.4);
  return recent || project || item.priceMedian;
}
