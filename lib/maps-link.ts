/**
 * Pengurai titik koordinat dari input Owner: link Google Maps (panjang atau
 * pendek) maupun angka "lat, lng" langsung.
 */

export type LatLng = { latitude: number; longitude: number };

export type MapPointResult =
  | { ok: true; point: LatLng | null }
  | { ok: false; error: string };

const SHORT_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "www.goo.gl",
  "maps.google.app.goo.gl",
]);

function validLatLng(lat: number, lng: number): LatLng | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90) return null;
  if (lng < -180 || lng > 180) return null;
  // 0,0 di tengah laut — hampir pasti hasil parsing yang salah.
  if (lat === 0 && lng === 0) return null;
  return { latitude: lat, longitude: lng };
}

/**
 * Cari koordinat di dalam teks / URL yang memang memuat angkanya.
 * Tidak melakukan request jaringan.
 */
export function parseLatLngFromText(raw: string): LatLng | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // Link Google sering meng-encode koma dan spasi (%2C, %20).
  let decoded = trimmed;
  try {
    decoded = decodeURIComponent(trimmed);
  } catch {
    // biarkan apa adanya kalau encoding-nya rusak
  }

  return findLatLng(trimmed) ?? (decoded === trimmed ? null : findLatLng(decoded));
}

function findLatLng(text: string): LatLng | null {
  // 1) "@lat,lng,17z" — URL /maps/place/... hasil tombol bagikan desktop
  const at = text.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/);
  if (at) {
    const hit = validLatLng(Number(at[1]), Number(at[2]));
    if (hit) return hit;
  }

  // 2) "!3dlat!4dlng" — data tempat di URL panjang
  const bang = text.match(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/);
  if (bang) {
    const hit = validLatLng(Number(bang[1]), Number(bang[2]));
    if (hit) return hit;
  }

  // 3) Parameter query: query=, q=, ll=, destination=, origin=, dll.
  //    Alternatif terpanjang lebih dulu agar "query=" tidak terpotong jadi "q".
  const param = text.match(
    /[?&](?:query|destination|viewpoint|center|origin|daddr|saddr|sll|ll|q)=(-?\d+(?:\.\d+)?)(?:,|%2C|%2c)\s*(-?\d+(?:\.\d+)?)/i,
  );
  if (param) {
    const hit = validLatLng(Number(param[1]), Number(param[2]));
    if (hit) return hit;
  }

  // 4) Angka mentah "lat, lng" — hanya bila seluruh teks memang cuma itu,
  //    supaya tidak salah menangkap angka acak di dalam URL.
  const bare = text.match(
    /^\(?\s*(-?\d+(?:\.\d+)?)\s*[,;]\s*(-?\d+(?:\.\d+)?)\s*\)?$/,
  );
  if (bare) {
    const hit = validLatLng(Number(bare[1]), Number(bare[2]));
    if (hit) return hit;
  }

  return null;
}

function isShortMapsLink(text: string): boolean {
  try {
    const url = new URL(text);
    return SHORT_HOSTS.has(url.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Link pendek hasil tombol "Bagikan" di HP tidak memuat koordinat sama sekali,
 * jadi harus dibuka dulu untuk mendapat URL panjangnya.
 */
async function expandShortLink(text: string): Promise<string | null> {
  try {
    const res = await fetch(text, {
      redirect: "follow",
      signal: AbortSignal.timeout(8000),
      headers: {
        // Tanpa UA browser, Google kadang membalas halaman tanpa koordinat.
        "User-Agent":
          "Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/152.0.0.0 Mobile Safari/537.36",
      },
    });
    const parts = [res.url];
    // Sebagian link hanya memuat koordinat di badan HTML-nya.
    if (res.ok) {
      const body = await res.text();
      parts.push(body.slice(0, 200_000));
    }
    return parts.join("\n");
  } catch {
    return null;
  }
}

/**
 * Ubah input Owner jadi titik koordinat.
 * Input kosong sah — berarti titik map dihapus.
 */
export async function resolveMapPointInput(
  raw: string | null | undefined,
): Promise<MapPointResult> {
  const text = (raw ?? "").trim();
  if (!text) return { ok: true, point: null };

  const direct = parseLatLngFromText(text);
  if (direct) return { ok: true, point: direct };

  if (isShortMapsLink(text)) {
    const expanded = await expandShortLink(text);
    if (!expanded) {
      return {
        ok: false,
        error:
          "Link pendek Google Maps gagal dibuka. Coba lagi, atau buka link itu di HP lalu tempel link panjangnya / angka koordinatnya (contoh: -8.1234, 112.5678).",
      };
    }
    const hit = parseLatLngFromText(expanded);
    if (hit) return { ok: true, point: hit };
    return {
      ok: false,
      error:
        "Link itu tidak memuat titik koordinat. Di Google Maps, tekan lama pada lokasi sampai muncul pin merah, lalu Bagikan link-nya.",
    };
  }

  return {
    ok: false,
    error:
      "Titik map tidak dikenali. Tempel link Google Maps, atau isi angka koordinat (contoh: -8.1234, 112.5678).",
  };
}

/** Untuk prefill kolom form saat mengubah proyek. */
export function formatMapPoint(
  latitude: number | null | undefined,
  longitude: number | null | undefined,
): string {
  if (latitude == null || longitude == null) return "";
  return `${latitude}, ${longitude}`;
}
