import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";
import {
  analyzeMaterials,
  type MaterialObservation,
  type MaterialOverride,
  type MaterialRefItem,
} from "@/lib/material-reference/analyze";
import { loadNotaMaterialObservations } from "@/lib/material-reference/from-db";

export type MaterialReferenceFile = {
  version: 1;
  updatedAt: string | null;
  csv: { fileName: string; uploadedAt: string; rows: MaterialObservation[] } | null;
  useNota: boolean;
  notaRefreshedAt: string | null;
  overrides: Record<string, MaterialOverride>;
  items: MaterialRefItem[];
};

const EMPTY: MaterialReferenceFile = {
  version: 1,
  updatedAt: null,
  csv: null,
  useNota: false,
  notaRefreshedAt: null,
  overrides: {},
  items: [],
};

function storePath(): string {
  return path.join(process.cwd(), "data", "material-reference.json");
}

export async function loadMaterialReference(): Promise<MaterialReferenceFile> {
  try {
    const raw = JSON.parse(await readFile(storePath(), "utf8")) as MaterialReferenceFile;
    return { ...EMPTY, ...raw };
  } catch {
    return { ...EMPTY };
  }
}

export async function saveMaterialReference(file: MaterialReferenceFile): Promise<void> {
  const target = storePath();
  await mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(file));
  await rename(tmp, target);
}

function rowKey(o: MaterialObservation): string {
  return [o.name.trim().toLowerCase(), o.unit ?? "", o.qty ?? "", o.price ?? "", o.date ?? ""].join("|");
}

/** Gabungkan baris CSV lama dan baru tanpa duplikat persis. */
export function mergeCsvRows(
  oldRows: MaterialObservation[],
  newRows: MaterialObservation[],
): MaterialObservation[] {
  const seen = new Set(oldRows.map(rowKey));
  return [...oldRows, ...newRows.filter((r) => !seen.has(rowKey(r)))];
}

export async function buildReferenceItems(opts: {
  csvRows: MaterialObservation[];
  useNota: boolean;
  overrides: Record<string, MaterialOverride>;
}): Promise<MaterialRefItem[]> {
  const nota = opts.useNota ? await loadNotaMaterialObservations() : [];
  return analyzeMaterials([...opts.csvRows, ...nota], opts.overrides);
}

/** Tambah/perbarui MaterialMaster (nama, satuan, alam). Tidak menghapus data lama. */
export async function upsertMaterialMasters(items: MaterialRefItem[]): Promise<number> {
  const existing = await prisma.materialMaster.findMany({
    select: { id: true, name: true, unit: true, isMaterialAlam: true },
  });
  const byName = new Map(existing.map((m) => [m.name.trim().toLowerCase(), m]));
  const toCreate: { name: string; unit: string | null; isMaterialAlam: boolean }[] = [];
  let changed = 0;
  for (const it of items) {
    const name = it.name.slice(0, 190);
    const hit = byName.get(name.toLowerCase());
    const unit = it.unit || null;
    if (!hit) {
      toCreate.push({ name, unit, isMaterialAlam: it.isMaterialAlam });
      byName.set(name.toLowerCase(), { id: "", name, unit, isMaterialAlam: it.isMaterialAlam });
    } else if (hit.id && (hit.unit !== unit || hit.isMaterialAlam !== it.isMaterialAlam)) {
      await prisma.materialMaster.update({
        where: { id: hit.id },
        data: { unit, isMaterialAlam: it.isMaterialAlam },
      });
      changed++;
    }
  }
  if (toCreate.length > 0) await prisma.materialMaster.createMany({ data: toCreate });
  return toCreate.length + changed;
}
