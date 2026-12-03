import path from "path";
import sharp from "sharp";

export type StampPhotoMeta = {
  name: string;
  address?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** Waktu foto (untuk baris tanggal WIB). */
  takenAt?: Date | string | null;
};

const FONT_DIR = path.join(process.cwd(), "public", "fonts", "stamp");

function fontFileUrl(file: string): string {
  return `file://${path.join(FONT_DIR, file)}`;
}

function escapeXml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Format sama seperti stempel upload di compress-image. */
export function formatStampWib(date: Date): string {
  const parts = new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  return `${get("day")} ${get("month")} ${get("year")}  ${get("hour")}:${get("minute")} WIB`;
}

/** Pecah teks panjang agar muat di overlay. */
function wrapLine(text: string, maxChars: number): string[] {
  const t = text.trim();
  if (!t) return [];
  if (t.length <= maxChars) return [t];
  const words = t.split(/\s+/);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (next.length > maxChars && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = next;
    }
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 3);
}

function toDms(decimal: number): string {
  const abs = Math.abs(decimal);
  const deg = Math.floor(abs);
  const minFloat = (abs - deg) * 60;
  const min = Math.floor(minFloat);
  const sec = (minFloat - min) * 60;
  return `${deg},${min},${sec.toFixed(4)}`;
}

type TextLine = {
  t: string;
  size: number;
  family: string;
};

function textRight(opts: {
  x: number;
  y: number;
  line: TextLine;
  halo: number;
}): string {
  const { x, y, line, halo } = opts;
  const common = `x="${x}" y="${y}" text-anchor="end" font-size="${line.size}" font-family="${line.family}"`;
  const body = escapeXml(line.t);
  return `<text ${common} fill="none" stroke="#000000" stroke-opacity="0.45" stroke-width="${halo}" stroke-linejoin="round">${body}</text>
  <text ${common} fill="#ffffff">${body}</text>`;
}

/**
 * Satu kolom lurus rata kanan: nama → alamat → tanggal → koordinat.
 * Bilah gelap menutup stempel kiri bawaan upload.
 * Font: Arial Narrow (file Liberation Sans Narrow, metrik Arial Narrow).
 */
function buildOverlaySvg(
  width: number,
  height: number,
  meta: {
    name: string;
    address: string;
    takenAt: Date | null;
    latitude: number | null;
    longitude: number | null;
  },
): Buffer {
  const padX = Math.max(12, Math.round(width * 0.03));
  const padY = Math.max(10, Math.round(width * 0.02));
  const fontName = Math.max(17, Math.round(width * 0.034));
  const fontAddr = Math.max(14, Math.round(width * 0.027));
  const fontMeta = Math.max(14, Math.round(width * 0.028));
  const maxChars = Math.max(
    22,
    Math.floor((width - padX * 2) / (fontAddr * 0.42)),
  );
  const halo = Math.max(1.8, Math.min(4, width * 0.0028));

  const hasGps =
    meta.latitude != null &&
    meta.longitude != null &&
    Number.isFinite(meta.latitude) &&
    Number.isFinite(meta.longitude);

  const lines: TextLine[] = [
    ...wrapLine(meta.name.toUpperCase(), maxChars).map((t) => ({
      t,
      size: fontName,
      family: "StampArialNarrowBold",
    })),
    ...wrapLine(meta.address, maxChars).map((t) => ({
      t,
      size: fontAddr,
      family: "StampArialNarrow",
    })),
  ];

  if (meta.takenAt && !Number.isNaN(meta.takenAt.getTime())) {
    lines.push({
      t: formatStampWib(meta.takenAt),
      size: fontMeta,
      family: "StampArialNarrowBold",
    });
  }
  if (hasGps) {
    lines.push({
      t: `${meta.latitude!.toFixed(5)}, ${meta.longitude!.toFixed(5)}`,
      size: Math.round(fontMeta * 0.92),
      family: "StampArialNarrow",
    });
  }

  const lineGap = Math.round(fontName * 0.2);
  const contentH =
    lines.reduce((sum, l) => sum + l.size, 0) +
    lineGap * Math.max(0, lines.length - 1);
  const barH = padY * 2 + contentH;
  const x = width - padX;

  let y = padY + (lines[0]?.size ?? fontName);
  const textEls = lines
    .map((l) => {
      const el = textRight({ x, y, line: l, halo });
      y += l.size + lineGap;
      return el;
    })
    .join("\n  ");

  const svg = `<svg width="${width}" height="${barH}" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <style type="text/css"><![CDATA[
      @font-face {
        font-family: 'StampArialNarrow';
        src: url('${fontFileUrl("ArialNarrow-Regular.ttf")}');
        font-weight: 400;
        font-style: normal;
      }
      @font-face {
        font-family: 'StampArialNarrowBold';
        src: url('${fontFileUrl("ArialNarrow-Bold.ttf")}');
        font-weight: 700;
        font-style: normal;
      }
    ]]></style>
  </defs>
  <rect x="0" y="0" width="${width}" height="${barH}" fill="rgba(0,0,0,0.88)"/>
  ${textEls}
</svg>`;
  return Buffer.from(svg);
}

/**
 * Stempel overlay nama/alamat/waktu/GPS pada buffer unduhan.
 * File asli di disk tidak diubah. Gagal → kembalikan input.
 */
export async function stampDownloadPhoto(
  input: Buffer,
  meta: StampPhotoMeta,
): Promise<Buffer> {
  const name = meta.name?.trim();
  if (!name) return input;

  try {
    const image = sharp(input).rotate();
    const info = await image.metadata();
    const w = info.autoOrient?.width ?? info.width;
    const h = info.autoOrient?.height ?? info.height;
    if (!w || !h) return input;

    const address = meta.address?.trim() || "";
    const takenAt = meta.takenAt
      ? meta.takenAt instanceof Date
        ? meta.takenAt
        : new Date(meta.takenAt)
      : null;
    const lat =
      meta.latitude != null && Number.isFinite(meta.latitude)
        ? meta.latitude
        : null;
    const lng =
      meta.longitude != null && Number.isFinite(meta.longitude)
        ? meta.longitude
        : null;

    const svg = buildOverlaySvg(w, h, {
      name,
      address,
      takenAt:
        takenAt && !Number.isNaN(takenAt.getTime()) ? takenAt : null,
      latitude: lat,
      longitude: lng,
    });
    const description = address ? `${name}\n${address}` : name;

    const pipeline = image.composite([{ input: svg, gravity: "south" }]);

    const hasGps =
      lat != null &&
      lng != null &&
      lat >= -90 &&
      lat <= 90 &&
      lng >= -180 &&
      lng <= 180;

    const exif: {
      IFD0: Record<string, string>;
      IFD3?: Record<string, string>;
    } = {
      IFD0: { ImageDescription: description },
    };
    if (hasGps) {
      exif.IFD3 = {
        GPSLatitudeRef: lat! < 0 ? "S" : "N",
        GPSLatitude: toDms(lat!),
        GPSLongitudeRef: lng! < 0 ? "W" : "E",
        GPSLongitude: toDms(lng!),
      };
    }

    return await pipeline.withExif(exif).jpeg({ quality: 90 }).toBuffer();
  } catch {
    return input;
  }
}
