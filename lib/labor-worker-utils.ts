import { normalizeWorkerName } from "@/lib/labor-roles";
import type { AbsenWorkerRow } from "@/lib/lpj/load-absen-weeks";

/** Gabung baris absen dengan nama pekerja sama (abaikan kapital/spasi). */
export function dedupeAbsenWorkerRows(rows: AbsenWorkerRow[]): AbsenWorkerRow[] {
  const byKey = new Map<string, AbsenWorkerRow>();

  for (const row of rows) {
    const key = normalizeWorkerName(row.name);
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { ...row, presentByDate: { ...row.presentByDate } });
      continue;
    }

    const presentByDate = { ...prev.presentByDate };
    for (const [d, v] of Object.entries(row.presentByDate)) {
      if (v) presentByDate[d] = true;
    }
    const presentCount = Object.values(presentByDate).filter(Boolean).length;
    const workDays = Math.max(prev.workDays, row.workDays, presentCount);
    const dailyWage = prev.dailyWage || row.dailyWage;
    const totalWage = prev.totalWage + row.totalWage;

    byKey.set(key, {
      ...prev,
      name: prev.name.length >= row.name.length ? prev.name : row.name,
      role: prev.role || row.role,
      presentByDate,
      workDays,
      dailyWage,
      totalWage,
    });
  }

  return [...byKey.values()];
}

type WorkerPick = { id: string; name: string };

/** Pilih pekerja kanonik dari daftar kandidat nama sama. */
export function pickCanonicalWorker(
  candidates: WorkerPick[],
  preferredName?: string,
): WorkerPick | null {
  if (candidates.length === 0) return null;
  if (candidates.length === 1) return candidates[0]!;
  const pref = preferredName ? normalizeWorkerName(preferredName) : "";
  const byPref = pref
    ? candidates.find((w) => normalizeWorkerName(w.name) === pref)
    : null;
  if (byPref) return byPref;
  return [...candidates].sort(
    (a, b) => b.name.trim().length - a.name.trim().length,
  )[0]!;
}
