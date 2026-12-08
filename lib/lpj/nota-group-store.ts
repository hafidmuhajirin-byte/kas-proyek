import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";
import { projectFundCategoryNames } from "@/lib/project-funds";

/**
 * Kelompok LPJ untuk BKK nota Mandor yang diubah AdminOK saat pecah isi.
 * Hanya berlaku di LPJ (BKU/BKK/pajak); kategori transaksi di Owner tidak berubah.
 */
export const NOTA_GROUPS = ["PENGELOLAAN"] as const;
export type NotaGroup = (typeof NOTA_GROUPS)[number];
export type NotaGroupMap = Record<string, NotaGroup>;

function storePath(): string {
  return path.join(process.cwd(), "data", "lpj-nota-group.json");
}

export function parseNotaGroup(v: unknown): NotaGroup | null {
  return (NOTA_GROUPS as readonly string[]).includes(String(v)) ? (v as NotaGroup) : null;
}

export async function getNotaGroups(): Promise<NotaGroupMap> {
  try {
    const raw = JSON.parse(await readFile(storePath(), "utf8"));
    if (!raw || typeof raw !== "object") return {};
    const out: NotaGroupMap = {};
    for (const [k, v] of Object.entries(raw)) {
      const g = parseNotaGroup(v);
      if (g) out[k] = g;
    }
    return out;
  } catch {
    return {};
  }
}

async function writeAll(all: NotaGroupMap): Promise<void> {
  const target = storePath();
  await mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(all));
  await rename(tmp, target);
}

export async function setNotaGroup(txId: string, group: NotaGroup | null): Promise<void> {
  const all = await getNotaGroups();
  if (group) {
    if (all[txId] === group) return;
    all[txId] = group;
  } else {
    if (!(txId in all)) return;
    delete all[txId];
  }
  await writeAll(all);
}

export async function clearNotaGroups(txIds: string[]): Promise<void> {
  const all = await getNotaGroups();
  let changed = false;
  for (const id of txIds) {
    if (id in all) {
      delete all[id];
      changed = true;
    }
  }
  if (changed) await writeAll(all);
}

/** Nama kategori yang dipakai perhitungan LPJ (BKU kode, status, pajak). */
export function lpjCategoryName(
  txId: string,
  categoryName: string,
  groups: NotaGroupMap,
): string {
  return groups[txId] === "PENGELOLAAN" ? projectFundCategoryNames.MANAGEMENT : categoryName;
}
