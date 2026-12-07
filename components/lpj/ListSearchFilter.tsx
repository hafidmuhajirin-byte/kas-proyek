"use client";

import { useRef, useState } from "react";

/** Hides direct children whose `data-search` does not contain the typed text. */
export function ListSearchFilter({
  placeholder,
  children,
}: {
  placeholder: string;
  children: React.ReactNode;
}) {
  const listRef = useRef<HTMLDivElement>(null);
  const [empty, setEmpty] = useState(false);

  const apply = (raw: string) => {
    const q = raw.trim().toLowerCase();
    const root = listRef.current;
    const items = root?.querySelectorAll<HTMLElement>("[data-search]");
    let shown = 0;
    items?.forEach((el) => {
      const match = !q || (el.dataset.search ?? "").includes(q);
      el.hidden = !match;
      if (match) shown += 1;
    });
    // Sembunyikan section jenjang bila semua item di dalamnya tersembunyi
    root?.querySelectorAll<HTMLElement>("[data-jenjang-section]").forEach((sec) => {
      const kids = sec.querySelectorAll<HTMLElement>("[data-search]");
      let any = false;
      kids.forEach((k) => {
        if (!k.hidden) any = true;
      });
      sec.hidden = kids.length > 0 ? !any : Boolean(q);
    });
    setEmpty(Boolean(q) && shown === 0);
  };

  return (
    <div>
      <input
        type="search"
        placeholder={placeholder}
        onChange={(e) => apply(e.target.value)}
        className="mb-3 w-full rounded-lg border border-[var(--line-soft)] bg-[var(--surface)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-faint)] focus:border-[var(--accent)]/50 focus:outline-none sm:max-w-xs"
      />
      <div ref={listRef}>{children}</div>
      {empty ? (
        <p className="px-1 py-3 text-sm text-[var(--ink-faint)]">
          Tidak ada proyek yang cocok.
        </p>
      ) : null}
    </div>
  );
}
