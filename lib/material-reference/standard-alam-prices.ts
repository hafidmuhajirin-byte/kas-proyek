/**
 * Harga standar material alam (terkunci untuk generator / acuan nota).
 * Match nama dinormalisasi + satuan yang relevan.
 */

/** Satuan rit-equivalent (truk/dump → rit), selaras normalizeUnit. */
const RIT_LIKE = new Set(["rit"]);

/** Satuan pickup kecil (tidak digabung oleh normalizeUnit). */
const PICKUP_LIKE = new Set(["pickup", "pikup", "pu"]);

type Rule = { price: number; units: Set<string> };

const RULES: Record<string, Rule> = {
  "pasir lumajang": { price: 2_350_000, units: RIT_LIKE },
  "pasir pasang": { price: 1_600_000, units: RIT_LIKE },
  koral: { price: 350_000, units: PICKUP_LIKE },
  "koral etika": { price: 350_000, units: PICKUP_LIKE },
  "koral l300": { price: 350_000, units: PICKUP_LIKE },
  "koral 2 x 1": { price: 350_000, units: PICKUP_LIKE },
};

/** Override seed untuk halaman Materials (kunci yang unit katalognya cocok). */
export const STANDARD_ALAM_PRICE_OVERRIDES: Record<string, { price: number }> = {
  "pasir lumajang": { price: 2_350_000 },
  "pasir pasang": { price: 1_600_000 },
  koral: { price: 350_000 },
  "koral etika": { price: 350_000 },
  "koral 2 x 1": { price: 350_000 },
  // koral l300: katalog sering "rit" — jangan seed price global; pakai RULES + satuan
};

function keyOf(nameOrKey: string): string {
  return nameOrKey
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function unitOf(unit: string | null | undefined): string {
  const u = (unit ?? "").trim().toLowerCase().replace(/\.$/, "");
  if (/^(rit|ret|truk|truck|dump)$/.test(u)) return "rit";
  return u;
}

/**
 * Harga standar bila nama+satuan cocok; selain itu null.
 * `truk`/`dump` sudah jadi `rit` lewat normalisasi lokal.
 */
export function standardAlamPrice(
  nameOrKey: string,
  unit: string | null | undefined,
): number | null {
  const key = keyOf(nameOrKey);
  const u = unitOf(unit);
  if (!key || !u) return null;
  const rule = RULES[key];
  if (!rule) return null;
  return rule.units.has(u) ? rule.price : null;
}

/** Target harga untuk koreksi pecahan nota (satuan mentah DB). */
export function targetLinePrice(description: string, unit: string): number | null {
  const name = description.trim();
  const u = unit.trim().toLowerCase();
  if (name === "Pasir Lumajang" && (u === "rit" || u === "truk")) return 2_350_000;
  if (name === "Pasir Pasang" && (u === "rit" || u === "truk")) return 1_600_000;
  if (
    (name === "Koral" ||
      name === "Koral Etika" ||
      name === "Koral L300" ||
      name === "Koral 2 x 1") &&
    (u === "pickup" || u === "pikup" || u === "pu")
  ) {
    return 350_000;
  }
  return null;
}
