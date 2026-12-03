/**
 * Uji alur foto pekerjaan Pengawas di DB nyata memakai data sementara
 * (proyek/user bertanda "ZZ-TEST") yang selalu dibersihkan di akhir.
 */
import { prisma } from "../lib/prisma";
import {
  reassignReferenceAfterDelete,
  setReferencePhoto,
} from "../lib/site-photo-reference";
import { parseAngles, serializeAngles } from "../lib/photo-angles";

let failed = 0;
function assert(cond: boolean, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

const TAG = `ZZ-TEST-pengawas-${Date.now()}`;

async function main() {
  // --- helper murni ---
  assert(
    parseAngles("DEPAN,KIRI").join(",") === "DEPAN,KIRI",
    "parseAngles membaca csv",
  );
  assert(
    parseAngles("depan, kanan, ngawur").join(",") === "DEPAN,KANAN",
    "parseAngles membuang nilai tak dikenal",
  );
  assert(
    parseAngles("").length === 5,
    "parseAngles kosong jatuh ke 5 sudut default",
  );
  assert(
    serializeAngles(["KIRI", "DEPAN"]) === "DEPAN,KIRI",
    "serializeAngles selalu urut baku",
  );

  // --- data sementara ---
  const menu = await prisma.workMenu.findFirst({
    where: { name: "Rehabilitasi Ruang Kelas" },
    select: { id: true, defaultAngles: true },
  });
  if (!menu) throw new Error("Seed WorkMenu belum ada. Jalankan migrasi dulu.");
  assert(
    parseAngles(menu.defaultAngles).length === 5,
    "seed Rehab Ruang Kelas punya 5 sudut",
  );

  const project = await prisma.project.create({
    data: { name: TAG, location: TAG },
    select: { id: true },
  });
  const user = await prisma.user.create({
    data: {
      username: TAG,
      name: TAG,
      passwordHash: "x",
      role: "PENGAWAS",
    },
    select: { id: true },
  });

  try {
    const work = await prisma.projectWork.create({
      data: {
        projectId: project.id,
        workMenuId: menu.id,
        angles: menu.defaultAngles,
      },
      select: { id: true },
    });
    const unit = await prisma.projectWorkUnit.create({
      data: { projectWorkId: work.id, name: "Ruang Kelas 1" },
      select: { id: true },
    });

    const mkPhoto = (suffix: string, takenAt: Date, isReference: boolean) =>
      prisma.projectSitePhoto.create({
        data: {
          projectId: project.id,
          createdById: user.id,
          workUnitId: unit.id,
          angle: "DEPAN",
          isReference,
          takenAt,
          photoUrl: `/uploads/pengawas/${TAG}-${suffix}.jpg`,
          sourceName: `${TAG}-${suffix}.jpg`,
        },
        select: { id: true },
      });

    // Foto pertama = acuan
    const first = await mkPhoto("1", new Date("2026-01-10T03:00:00Z"), true);
    const second = await mkPhoto("2", new Date("2026-02-10T03:00:00Z"), false);
    const third = await mkPhoto("3", new Date("2026-03-10T03:00:00Z"), false);

    const refCount = await prisma.projectSitePhoto.count({
      where: { workUnitId: unit.id, angle: "DEPAN", isReference: true },
    });
    assert(refCount === 1, "hanya satu acuan per sudut");

    // Pindah acuan manual
    await setReferencePhoto(third.id, unit.id, "DEPAN");
    const afterManual = await prisma.projectSitePhoto.findMany({
      where: { workUnitId: unit.id, angle: "DEPAN", isReference: true },
      select: { id: true },
    });
    assert(
      afterManual.length === 1 && afterManual[0]!.id === third.id,
      "setReferencePhoto memindah acuan dan melepas yang lama",
    );

    // Hapus acuan → pindah ke foto tersisa paling lama
    await prisma.projectSitePhoto.delete({ where: { id: third.id } });
    await reassignReferenceAfterDelete(unit.id, "DEPAN");
    const afterDelete = await prisma.projectSitePhoto.findMany({
      where: { workUnitId: unit.id, angle: "DEPAN", isReference: true },
      select: { id: true },
    });
    assert(
      afterDelete.length === 1 && afterDelete[0]!.id === first.id,
      "acuan berpindah ke foto tersisa paling lama",
    );

    // Hapus semua → sudut kembali kosong tanpa error
    await prisma.projectSitePhoto.deleteMany({
      where: { id: { in: [first.id, second.id] } },
    });
    await reassignReferenceAfterDelete(unit.id, "DEPAN");
    const empty = await prisma.projectSitePhoto.count({
      where: { workUnitId: unit.id, angle: "DEPAN" },
    });
    assert(empty === 0, "sudut kosong setelah semua foto dihapus");

    // Foto harian (tanpa unit) tidak ikut terhitung foto pekerjaan
    await prisma.projectSitePhoto.create({
      data: {
        projectId: project.id,
        createdById: user.id,
        takenAt: new Date(),
        photoUrl: `/uploads/lokasi/${TAG}-harian.jpg`,
        sourceName: `${TAG}-harian.jpg`,
      },
    });
    const harian = await prisma.projectSitePhoto.count({
      where: { projectId: project.id, workUnitId: null },
    });
    const pekerjaan = await prisma.projectSitePhoto.count({
      where: { projectId: project.id, workUnitId: { not: null } },
    });
    assert(
      harian === 1 && pekerjaan === 0,
      "filter tab memisahkan foto harian dan foto pekerjaan",
    );
  } finally {
    // Cascade: ProjectWork → Unit; foto ikut terhapus lewat project.
    await prisma.projectSitePhoto.deleteMany({
      where: { projectId: project.id },
    });
    await prisma.project.delete({ where: { id: project.id } });
    await prisma.user.delete({ where: { id: user.id } });
  }

  if (failed > 0) {
    console.error(`\n${failed} test gagal.`);
    process.exit(1);
  }
  console.log("\nSemua test pengawas lulus.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
