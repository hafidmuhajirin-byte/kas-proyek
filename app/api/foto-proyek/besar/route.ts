import { readFile, stat } from "fs/promises";
import path from "path";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { stampDownloadPhoto } from "@/lib/stamp-download-photo";
import { upscalePhoto } from "@/lib/upscale-photo";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);

/** Satu foto dari public/uploads, diperbesar 2x untuk dibuka / diunduh. */
export async function GET(request: Request) {
  const session = await getSession();
  if (!session) return new Response("Unauthorized", { status: 401 });

  const { searchParams } = new URL(request.url);
  const src = String(searchParams.get("src") ?? "").trim();
  const download = searchParams.get("download") === "1";

  if (!src.startsWith("/uploads/") || src.includes("\0")) {
    return new Response("Forbidden", { status: 403 });
  }
  const uploadsRoot = path.resolve(process.cwd(), "public", "uploads");
  const abs = path.resolve(process.cwd(), "public", src.replace(/^\/+/, ""));
  if (!abs.startsWith(uploadsRoot + path.sep)) {
    return new Response("Forbidden", { status: 403 });
  }
  const ext = path.extname(abs).toLowerCase();
  if (!IMAGE_EXT.has(ext)) {
    return new Response("Forbidden", { status: 403 });
  }

  try {
    const info = await stat(abs);
    if (!info.isFile()) return new Response("Not found", { status: 404 });
  } catch {
    return new Response("Not found", { status: 404 });
  }

  const original = await readFile(abs);
  let data = await upscalePhoto(original);
  let asJpeg = data !== original;

  const sitePhoto = await prisma.projectSitePhoto.findFirst({
    where: { photoUrl: src },
    select: {
      latitude: true,
      longitude: true,
      takenAt: true,
      project: {
        select: {
          name: true,
          address: true,
          latitude: true,
          longitude: true,
        },
      },
    },
  });

  if (sitePhoto?.project?.name) {
    const stamped = await stampDownloadPhoto(data, {
      name: sitePhoto.project.name,
      address: sitePhoto.project.address,
      latitude: sitePhoto.latitude ?? sitePhoto.project.latitude,
      longitude: sitePhoto.longitude ?? sitePhoto.project.longitude,
      takenAt: sitePhoto.takenAt,
    });
    if (stamped !== data) {
      data = stamped;
      asJpeg = true;
    }
  }

  const type = asJpeg
    ? "image/jpeg"
    : ext === ".png"
      ? "image/png"
      : ext === ".webp"
        ? "image/webp"
        : "image/jpeg";

  const headers: Record<string, string> = {
    "Content-Type": type,
    "Content-Length": String(data.length),
    "Cache-Control": "private, max-age=86400",
  };
  if (download) {
    const stem = path.basename(abs, ext).replace(/[^\w\-.]+/g, "_");
    const name = `${stem || "foto"}-2x${asJpeg ? ".jpg" : ext}`;
    headers["Content-Disposition"] = `attachment; filename="${name}"`;
  }

  return new Response(new Uint8Array(data), { headers });
}
