import type { ReactNode } from "react";
import {
  groupProjectsByJenjang,
  type ProjectJenjang,
} from "@/lib/project-jenjang";

type ItemBase = {
  id: string;
  jenjang?: string | null;
  name: string;
  location?: string | null;
  contractValue?: number;
};

/**
 * Membungkus daftar proyek menjadi section TK / SD / SMP / Lainnya.
 * Tiap item harus punya `data-search` agar ListSearchFilter tetap bekerja;
 * section kosong saat pencarian disembunyikan lewat ListSearchFilter.
 */
export function ProjectJenjangSections<T extends ItemBase>({
  items,
  renderItem,
  listClassName = "divide-y divide-[var(--line-soft)] overflow-hidden rounded-xl border border-[var(--line-soft)] bg-[var(--surface)]",
}: {
  items: T[];
  renderItem: (item: T, jenjang: ProjectJenjang) => ReactNode;
  listClassName?: string;
}) {
  const groups = groupProjectsByJenjang(items);
  if (groups.length === 0) return null;

  return (
    <div className="space-y-5">
      {groups.map((g) => (
        <section
          key={g.jenjang}
          data-jenjang-section=""
          className="space-y-2"
        >
          <h3 className="flex items-baseline gap-2 px-0.5 text-sm font-semibold tracking-wide text-[var(--ink)]">
            <span>{g.label}</span>
            <span className="text-xs font-normal tabular-nums text-[var(--ink-faint)]">
              ({g.items.length})
            </span>
          </h3>
          <ul className={listClassName}>
            {g.items.map((item) => renderItem(item, g.jenjang))}
          </ul>
        </section>
      ))}
    </div>
  );
}
