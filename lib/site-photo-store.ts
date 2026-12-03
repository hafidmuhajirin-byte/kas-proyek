import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";

/** Subfolder di public/uploads yang boleh menampung foto lokasi. */
export type SitePhotoFolder = "lokasi" | "pengawas";

const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/webp"];

function extFor(type: string): string {
  if (type === "image/png") return ".png";
  if (type === "image/webp") return ".webp";
  return ".jpg";
}

/**
 * Simpan satu foto ke public/uploads/<folder> dan kembalikan URL publiknya.
 * Foto harian ADM Foto/Mandor memakai "lokasi", foto pekerjaan Pengawas
 * memakai "pengawas" agar arsipnya mudah dipisah saat backup.
 */
export async function saveSitePhoto(
  file: File,
  folder: SitePhotoFolder = "lokasi",
): Promise<string> {
  if (file.size === 0) {
    throw new Error("Ada foto kosong.");
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error("Ukuran tiap foto maksimal 5 MB.");
  }
  if (!ALLOWED_TYPES.includes(file.type)) {
    throw new Error("Foto harus berupa JPG, PNG, atau WEBP.");
  }

  const uploadsDir = path.join(process.cwd(), "public", "uploads", folder);
  await mkdir(uploadsDir, { recursive: true });
  const filename = `${Date.now()}-${Math.random()
    .toString(36)
    .slice(2, 8)}${extFor(file.type)}`;
  await writeFile(
    path.join(uploadsDir, filename),
    Buffer.from(await file.arrayBuffer()),
  );
  return `/uploads/${folder}/${filename}`;
}

/** Hapus file unggahan; menolak path di luar public/uploads. */
export async function unlinkUpload(url: string): Promise<void> {
  if (!url.startsWith("/uploads/")) return;
  const rel = url.replace(/^\//, "");
  const abs = path.join(process.cwd(), "public", rel);
  const uploadsRoot = path.join(process.cwd(), "public", "uploads");
  if (!abs.startsWith(uploadsRoot + path.sep)) return;
  try {
    await unlink(abs);
  } catch {
    // file mungkin sudah tidak ada
  }
}
