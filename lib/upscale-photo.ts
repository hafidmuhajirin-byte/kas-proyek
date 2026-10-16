import sharp from "sharp";

/**
 * Server 2 core: satu thread supaya aplikasi tetap responsif saat ZIP besar
 * diproses; tanpa cache libvips agar RAM tidak menumpuk (PM2 restart di 512 MB).
 */
sharp.concurrency(1);
sharp.cache(false);

const SCALE = 2;
const MAX_EDGE = 2000;

/**
 * Perbesar foto (2x, maks. 2000px) untuk diunduh. Detail yang hilang saat
 * kompresi tidak kembali; hanya piksel yang ditambah agar halus saat dicetak.
 * Bila gagal dibaca, file asli dikembalikan.
 */
export async function upscalePhoto(input: Buffer): Promise<Buffer> {
  try {
    const image = sharp(input).rotate();
    const meta = await image.metadata();
    const w = meta.autoOrient?.width ?? meta.width;
    const h = meta.autoOrient?.height ?? meta.height;
    if (!w || !h) return input;

    const longest = Math.max(w, h);
    const target = Math.min(longest * SCALE, MAX_EDGE);
    if (target <= longest) return input;

    const scale = target / longest;
    return await image
      .resize({
        width: Math.round(w * scale),
        height: Math.round(h * scale),
        kernel: "lanczos3",
      })
      .sharpen({ sigma: 0.6 })
      .withMetadata()
      .jpeg({ quality: 90 })
      .toBuffer();
  } catch {
    return input;
  }
}
