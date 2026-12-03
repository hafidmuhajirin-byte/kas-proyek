/**
 * Alamat "jalan & desa" dari titik koordinat lewat OpenStreetMap (Nominatim).
 * OSM tidak menyediakan kecamatan untuk wilayah ini — kecamatan tetap dari Lokasi.
 */

export type OsmAddress = {
  road?: string;
  pedestrian?: string;
  path?: string;
  footway?: string;
  residential?: string;
  hamlet?: string;
  village?: string;
  suburb?: string;
  neighbourhood?: string;
  city_district?: string;
};

const cache = new Map<string, string | null>();
const CACHE_MAX = 200;

function titleCase(s: string) {
  return s
    .toLowerCase()
    .replace(/(^|[\s.-])(\p{L})/gu, (_, sep: string, ch: string) => sep + ch.toUpperCase());
}

function formatRoad(raw: string): string {
  const road = raw.trim();
  if (!road) return "";
  return /^(jl\.?|jalan)\s/i.test(road)
    ? titleCase(road).replace(/^Jalan\s/, "Jl. ")
    : `Jl. ${titleCase(road)}`;
}

/** Ambil nama jalan dari road atau alternatif OSM (path/pedestrian/dll). */
export function pickOsmRoad(a: OsmAddress): string | undefined {
  for (const key of ["road", "pedestrian", "path", "footway", "residential"] as const) {
    const v = a[key]?.trim();
    if (v) return v;
  }
  return undefined;
}

/**
 * Potong display_name Nominatim: segmen sebelum Kabupaten/Kota/Jawa.
 * Contoh: "Lowokbeji, Banjarsari, Kec. ..., Kabupaten ..., Jawa Timur, ..."
 * → "Lowokbeji, Banjarsari"
 */
export function fallbackFromDisplayName(displayName: string): string {
  const raw = displayName.trim();
  if (!raw) return "";
  const parts = raw.split(",").map((p) => p.trim()).filter(Boolean);
  const stop = parts.findIndex((p) =>
    /^(kab(upaten)?\.?\s|kota\s|jawa\b|kec(\.|amatan)?\b)/i.test(p),
  );
  const keep = (stop > 0 ? parts.slice(0, stop) : parts.slice(0, 2)).filter(
    (p) => !/^(indonesia|id)$/i.test(p),
  );
  return keep.slice(0, 3).join(", ");
}

/** Susun "Jl. X, Dusun Y, Desa Z" dari komponen alamat OSM. */
export function formatOsmAddress(
  a: OsmAddress,
  displayName?: string | null,
): string {
  const parts: string[] = [];
  const road = pickOsmRoad(a);
  if (road) parts.push(formatRoad(road));

  const village = a.village?.trim();
  const kelurahan = (a.suburb ?? a.city_district)?.trim();
  const hamlet = (a.hamlet ?? a.neighbourhood)?.trim();

  if (hamlet && village) {
    parts.push(
      /^dusun\s/i.test(hamlet) ? titleCase(hamlet) : `Dusun ${titleCase(hamlet)}`,
    );
    parts.push(
      /^desa\s/i.test(village) ? titleCase(village) : `Desa ${titleCase(village)}`,
    );
  } else if (village) {
    parts.push(
      /^desa\s/i.test(village) ? titleCase(village) : `Desa ${titleCase(village)}`,
    );
  } else if (kelurahan) {
    parts.push(
      /^kel(urahan)?\.?\s/i.test(kelurahan)
        ? titleCase(kelurahan)
        : `Kel. ${titleCase(kelurahan)}`,
    );
  } else if (hamlet) {
    parts.push(titleCase(hamlet));
  }

  // Tanpa jalan → coba potong display_name agar dusun/kampung tidak hilang.
  if (!road && displayName) {
    const fallback = fallbackFromDisplayName(displayName);
    if (fallback) {
      const joined = parts.join(", ").toLowerCase();
      const fbParts = fallback.split(",").map((p) => p.trim()).filter(Boolean);
      const extra = fbParts.filter((p) => {
        const low = p.toLowerCase().replace(/^(dusun|desa|kel\.?)\s+/i, "");
        return low && !joined.includes(low);
      });
      if (parts.length === 0) return fallback;
      if (extra.length > 0 && parts.length <= 1) {
        return [...extra, ...parts].join(", ");
      }
    }
  }

  if (parts.length === 0 && displayName) {
    return fallbackFromDisplayName(displayName);
  }
  return parts.join(", ");
}

export async function reverseAddress(
  latitude: number,
  longitude: number,
): Promise<{ ok: true; address: string } | { ok: false; error: string }> {
  const key = `${latitude.toFixed(5)},${longitude.toFixed(5)}`;
  if (cache.has(key)) {
    const hit = cache.get(key);
    return hit
      ? { ok: true, address: hit }
      : { ok: false, error: "Alamat tidak ditemukan di map." };
  }
  const url = new URL("https://nominatim.openstreetmap.org/reverse");
  url.searchParams.set("format", "jsonv2");
  url.searchParams.set("lat", String(latitude));
  url.searchParams.set("lon", String(longitude));
  url.searchParams.set("zoom", "18");
  url.searchParams.set("addressdetails", "1");
  url.searchParams.set("accept-language", "id");
  let data: { address?: OsmAddress; display_name?: string; error?: string };
  try {
    const res = await fetch(url, {
      signal: AbortSignal.timeout(8000),
      headers: { "User-Agent": "kas-proyek/1.0 (https://hafitproyek.online)" },
    });
    if (!res.ok)
      return { ok: false, error: "Layanan map sedang sibuk. Coba lagi sebentar." };
    data = await res.json();
  } catch {
    return { ok: false, error: "Gagal menghubungi layanan map. Coba lagi." };
  }
  const address = data.address
    ? formatOsmAddress(data.address, data.display_name)
    : data.display_name
      ? fallbackFromDisplayName(data.display_name)
      : "";
  if (cache.size >= CACHE_MAX) cache.clear();
  cache.set(key, address || null);
  if (!address) return { ok: false, error: "Alamat tidak ditemukan di map. Isi manual." };
  return { ok: true, address };
}
