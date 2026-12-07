import { mkdir, readFile, rename, writeFile } from "fs/promises";
import path from "path";

export type ProgressWeekEntry = { fisik?: number; target?: number };

export type ProjectProgressData = {
  /** Tanggal mulai manual (yyyy-MM-dd); kosong = otomatis dari Pengambilan Ke-1. */
  startDate?: string;
  /** Tanggal selesai manual (yyyy-MM-dd); kosong = rencana otomatis. */
  endDate?: string;
  excluded?: boolean;
  weeks: Record<string, ProgressWeekEntry>;
};

type ProgressFile = Record<string, ProjectProgressData>;

function storePath(): string {
  return path.join(process.cwd(), "data", "lpj-physical-progress.json");
}

async function readAll(): Promise<ProgressFile> {
  try {
    const raw = JSON.parse(await readFile(storePath(), "utf8"));
    return raw && typeof raw === "object" ? (raw as ProgressFile) : {};
  } catch {
    return {};
  }
}

export async function getProjectProgress(projectId: string): Promise<ProjectProgressData> {
  const all = await readAll();
  const p = all[projectId];
  return p && typeof p === "object"
    ? { ...p, weeks: { ...(p.weeks ?? {}) } }
    : { weeks: {} };
}

export async function getAllProjectProgress(): Promise<ProgressFile> {
  return readAll();
}

export async function setProjectProgress(
  projectId: string,
  data: ProjectProgressData,
): Promise<void> {
  const all = await readAll();
  all[projectId] = data;
  const target = storePath();
  await mkdir(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(all));
  await rename(tmp, target);
}
