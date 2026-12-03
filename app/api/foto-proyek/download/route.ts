import { existsSync } from "fs";
import { readFile, stat } from "fs/promises";
import path from "path";
import { endOfDay, format, parseISO, startOfDay } from "date-fns";
import {
  assertProjectAccess,
  getSession,
  isAdmin,
  isAdminProyek,
  isLpjViewer,
  isOwner,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { stampDownloadPhoto } from "@/lib/stamp-download-photo";
import { upscalePhoto } from "@/lib/upscale-photo";
import { ZipStreamWriter } from "@/lib/zip-stream";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Dua arsip foto yang tersimpan di tabel yang sama. */
type Scope = "harian" | "pekerjaan";

/** Batas total ukuran foto asli per ZIP (foto 2x di dalam ZIP sekitar 4x lebih besar). */
const MAX_ZIP_BYTES = 200 * 1024 * 1024;

/** Bersihkan satu potongan nama folder/file di dalam ZIP. */
function safeZipSegment(raw: string): string {
  return (
    raw
      .replace(/[^\w\-.]+/g, "_")
      .replace(/\.{2,}/g, "_")
      .replace(/_+/g, "_")
      .replace(/^[_.]+|[_.]+$/g, "")
      .slice(0, 80) || "tanpa-nama"
  );
}

export async function GET(request: Request) {
  const session = await getSession();
  if (
    !session ||
    (!isOwner(session) &&
      !isAdmin(session) &&
      !isAdminProyek(session) &&
      !isLpjViewer(session))
  ) {
    return new Response("Unauthorized", { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const projectId = String(searchParams.get("projectId") ?? "").trim();
  const fromRaw = String(searchParams.get("from") ?? "").trim();
  const toRaw = String(searchParams.get("to") ?? "").trim();
  const workId = String(searchParams.get("workId") ?? "").trim();
  const scope: Scope =
    searchParams.get("scope") === "pekerjaan" ? "pekerjaan" : "harian";

  if (!projectId) {
    return new Response("projectId wajib diisi.", { status: 400 });
  }
  // Foto pekerjaan jauh lebih sedikit, jadi boleh diunduh tanpa rentang tanggal.
  if (scope === "harian" && (!fromRaw || !toRaw)) {
    return new Response("projectId, from, to wajib diisi.", { status: 400 });
  }
  if (!(await assertProjectAccess(session, projectId))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const from = fromRaw ? startOfDay(parseISO(fromRaw)) : null;
  const to = toRaw ? endOfDay(parseISO(toRaw)) : null;
  if (
    (from && Number.isNaN(from.getTime())) ||
    (to && Number.isNaN(to.getTime()))
  ) {
    return new Response("Tanggal tidak valid.", { status: 400 });
  }
  if (from && to && from > to) {
    return new Response("Tanggal dari tidak boleh setelah sampai.", {
      status: 400,
    });
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      address: true,
      latitude: true,
      longitude: true,
    },
  });
  if (!project) {
    return new Response("Proyek tidak ditemukan.", { status: 404 });
  }

  // Dipakai untuk nama file ZIP bila unduhan dibatasi ke satu menu.
  let workMenuName: string | null = null;
  if (scope === "pekerjaan" && workId) {
    const work = await prisma.projectWork.findUnique({
      where: { id: workId },
      select: { projectId: true, workMenu: { select: { name: true } } },
    });
    if (!work || work.projectId !== projectId) {
      return new Response("Pekerjaan tidak ditemukan.", { status: 404 });
    }
    workMenuName = work.workMenu.name;
  }

  const photos = await prisma.projectSitePhoto.findMany({
    where: {
      projectId,
      ...(from || to
        ? {
            takenAt: {
              ...(from ? { gte: from } : {}),
              ...(to ? { lte: to } : {}),
            },
          }
        : {}),
      ...(scope === "pekerjaan"
        ? {
            workUnitId: { not: null },
            ...(workId ? { workUnit: { projectWorkId: workId } } : {}),
          }
        : { workUnitId: null }),
    },
    orderBy: [{ takenAt: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      photoUrl: true,
      sourceName: true,
      takenAt: true,
      angle: true,
      isReference: true,
      latitude: true,
      longitude: true,
      workUnit: {
        select: {
          name: true,
          projectWork: { select: { workMenu: { select: { name: true } } } },
        },
      },
    },
  });

  if (photos.length === 0) {
    return new Response(
      scope === "pekerjaan"
        ? "Tidak ada foto pekerjaan untuk pilihan itu."
        : "Tidak ada foto pada rentang tanggal itu.",
      { status: 404 },
    );
  }

  const uploadsRoot = path.join(process.cwd(), "public", "uploads");
  const usedNames = new Set<string>();
  const queue: {
    entry: string;
    abs: string;
    latitude: number | null;
    longitude: number | null;
    takenAt: Date;
  }[] = [];
  let totalBytes = 0;

  for (const photo of photos) {
    if (!photo.photoUrl.startsWith("/uploads/")) continue;
    const rel = photo.photoUrl.replace(/^\//, "");
    const abs = path.join(process.cwd(), "public", rel);
    if (!abs.startsWith(uploadsRoot + path.sep)) continue;
    if (!existsSync(abs)) continue;

    // Tanggal lokal (WIB) supaya cocok dengan rentang filter, bukan UTC.
    const day = format(photo.takenAt, "yyyy-MM-dd");
    let base: string;
    let folder: string;

    if (scope === "pekerjaan" && photo.workUnit) {
      const menu = safeZipSegment(photo.workUnit.projectWork.workMenu.name);
      const unit = safeZipSegment(photo.workUnit.name);
      folder = `${menu}/${unit}`;
      const angle = photo.angle ? photo.angle.toLowerCase() : "lainnya";
      const ext = path.extname(photo.photoUrl) || ".jpg";
      base = `${angle}-${day}${photo.isReference ? "-acuan" : ""}${ext}`;
    } else {
      folder = day;
      base =
        safeZipSegment(photo.sourceName) ||
        safeZipSegment(path.basename(photo.photoUrl)) ||
        photo.id;
    }

    // Satu sudut bisa difoto beberapa kali pada hari yang sama.
    let entry = `${folder}/${base}`;
    if (usedNames.has(entry)) {
      const ext = path.extname(base);
      const stem = base.slice(0, base.length - ext.length);
      let n = 2;
      while (usedNames.has(`${folder}/${stem}-${n}${ext}`)) n += 1;
      entry = `${folder}/${stem}-${n}${ext}`;
    }
    usedNames.add(entry);

    const { size } = await stat(abs);
    totalBytes += size;
    if (totalBytes > MAX_ZIP_BYTES) {
      return new Response(
        "Foto yang dipilih terlalu besar untuk satu file ZIP. Persempit rentang tanggal lalu coba lagi.",
        { status: 413 },
      );
    }
    queue.push({
      entry,
      abs,
      latitude: photo.latitude,
      longitude: photo.longitude,
      takenAt: photo.takenAt,
    });
  }

  if (queue.length === 0) {
    return new Response("File foto tidak ditemukan di server.", {
      status: 404,
    });
  }

  const projectSlug = safeZipSegment(project.name) || "proyek";
  const range = from && to ? `-${fromRaw}_${toRaw}` : "";
  const filename =
    scope === "pekerjaan"
      ? `foto-pekerjaan-${projectSlug}${
          workMenuName ? `-${safeZipSegment(workMenuName)}` : ""
        }${range}.zip`
      : `foto-${projectSlug}${range}.zip`;

  // Tiap foto dibaca, diperbesar, lalu langsung dikirim — memori hanya memuat
  // satu foto, dan data terus mengalir sehingga timeout nginx tidak tercapai.
  const writer = new ZipStreamWriter();
  let next = 0;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (next >= queue.length) {
        controller.enqueue(new Uint8Array(writer.finish()));
        controller.close();
        return;
      }
      const item = queue[next++];
      try {
        const original = await readFile(item.abs);
        let data = await upscalePhoto(original);
        data = await stampDownloadPhoto(data, {
          name: project.name,
          address: project.address,
          latitude: item.latitude ?? project.latitude,
          longitude: item.longitude ?? project.longitude,
          takenAt: item.takenAt,
        });
        const entry =
          data !== original && !/\.jpe?g$/i.test(item.entry)
            ? item.entry.replace(/\.[^./]*$/, "") + ".jpg"
            : item.entry;
        for (const part of writer.file(entry, data)) {
          controller.enqueue(new Uint8Array(part));
        }
      } catch (err) {
        controller.error(err);
      }
    },
  });

  return new Response(body, {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "no-store",
    },
  });
}
