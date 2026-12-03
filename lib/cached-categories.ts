import { unstable_cache } from "next/cache";
import { prisma } from "@/lib/prisma";

/** Kategori belanja — jarang berubah, cache 1 jam agar halaman LPJ lebih ringan. */
export const getExpenseCategories = unstable_cache(
  async () =>
    prisma.category.findMany({
      where: { type: "EXPENSE" },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
  ["expense-categories"],
  { revalidate: 3600 },
);
