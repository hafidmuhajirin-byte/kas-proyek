import type { Prisma } from "@/lib/generated/prisma/client";

/**
 * Proyek yang ikut LPJ Swakelola: aktif dan bukan jenjang LAIN
 * (LAIN = proyek non-sekolah seperti Rumah Sofyan / UM).
 */
export function lpjActiveProjectWhere(
  extra?: Prisma.ProjectWhereInput,
): Prisma.ProjectWhereInput {
  return {
    status: "ACTIVE",
    jenjang: { not: "LAIN" },
    ...extra,
  };
}
