/**
 * Jenjang sekolah proyek (TK / SD / SMP / Lainnya).
 * Infer dari nama; bisa di-override manual di form.
 */

export const PROJECT_JENJANG = ["TK", "SD", "SMP", "LAIN"] as const;
export type ProjectJenjang = (typeof PROJECT_JENJANG)[number];

export const PROJECT_JENJANG_ORDER: ProjectJenjang[] = ["TK", "SD", "SMP", "LAIN"];

export const projectJenjangLabels: Record<ProjectJenjang, string> = {
  TK: "TK",
  SD: "SD",
  SMP: "SMP",
  LAIN: "Lainnya",
};

export function parseProjectJenjang(v: unknown): ProjectJenjang | null {
  const s = String(v ?? "").trim().toUpperCase();
  return (PROJECT_JENJANG as readonly string[]).includes(s)
    ? (s as ProjectJenjang)
    : null;
}

/** Token pertama nama yang menandai jenjang. */
const TK_TOKENS = new Set(["TK", "TKN", "TKS", "KB", "PAUD"]);
const SD_TOKENS = new Set(["SD", "SDN", "SDS", "MI", "MIN", "MIS"]);
const SMP_TOKENS = new Set(["SMP", "SMPN", "SMPS", "MTS", "MTSN", "MTSS"]);

/**
 * Tebak jenjang dari nama proyek (huruf di awal token).
 * MI → SD, MTs → SMP; SMA/SMK/MA → LAIN.
 */
export function inferJenjangFromName(name: string): ProjectJenjang {
  const tokens = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9\s]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  for (const t of tokens) {
    if (TK_TOKENS.has(t)) return "TK";
    if (SD_TOKENS.has(t)) return "SD";
    if (SMP_TOKENS.has(t)) return "SMP";
    // SMA/SMK/MA dll. → lanjut cari; jika hanya itu, LAIN
    if (
      t === "SMA" ||
      t === "SMAN" ||
      t === "SMK" ||
      t === "SMKN" ||
      t === "MA" ||
      t === "MAN"
    ) {
      return "LAIN";
    }
  }
  return "LAIN";
}

export function groupProjectsByJenjang<T extends { jenjang?: string | null; name: string }>(
  items: T[],
): Array<{ jenjang: ProjectJenjang; label: string; items: T[] }> {
  const buckets = new Map<ProjectJenjang, T[]>();
  for (const j of PROJECT_JENJANG_ORDER) buckets.set(j, []);

  for (const item of items) {
    const j =
      parseProjectJenjang(item.jenjang) ?? inferJenjangFromName(item.name);
    buckets.get(j)!.push(item);
  }

  for (const list of buckets.values()) {
    list.sort((a, b) => a.name.localeCompare(b.name, "id"));
  }

  return PROJECT_JENJANG_ORDER.filter((j) => (buckets.get(j)?.length ?? 0) > 0).map(
    (j) => ({
      jenjang: j,
      label: projectJenjangLabels[j],
      items: buckets.get(j)!,
    }),
  );
}
