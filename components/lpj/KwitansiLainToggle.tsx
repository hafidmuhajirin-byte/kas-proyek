"use client";

import { useState } from "react";
import Link from "next/link";
import { format } from "date-fns";
import { formatRupiah } from "@/lib/money";

export type ExtraKwitansiItem = {
  txId: string;
  date: Date;
  amount: number;
  number: string;
};

export type ExtraKwitansiGroup = {
  kind: "UPAH" | "MATERIAL_ALAM";
  items: ExtraKwitansiItem[];
};

const KIND_LABELS: Record<ExtraKwitansiGroup["kind"], string> = {
  UPAH: "Upah pekerja",
  MATERIAL_ALAM: "Material alam",
};

export function KwitansiLainToggle({
  projectId,
  groups,
}: {
  projectId: string;
  groups: ExtraKwitansiGroup[];
}) {
  const visible = groups.filter((g) => g.items.length > 0);
  const total = visible.reduce((s, g) => s + g.items.length, 0);
  const [open, setOpen] = useState(false);
  if (total === 0) return null;

  return (
    <div className="mt-4 border-t border-[var(--line-soft)] pt-3">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 text-left text-[11px] font-medium tracking-wide text-[var(--ink-faint)] uppercase hover:text-[var(--ink-muted)]"
        aria-expanded={open}
      >
        <span>
          Kwitansi lain
          <span className="ml-1.5 font-normal normal-case tracking-normal text-[var(--ink-muted)]">
            ({total})
          </span>
        </span>
        <span className="normal-case tracking-normal text-[var(--accent)]">
          {open ? "Sembunyikan" : "Tampilkan"}
        </span>
      </button>
      {open ? (
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          {visible.map((g) => (
            <div key={g.kind} className="text-sm">
              <p className="font-medium text-[var(--ink)]">{KIND_LABELS[g.kind]}</p>
              <ul className="mt-0.5 space-y-0.5 text-xs text-[var(--ink-muted)]">
                {g.items.map((p) => (
                  <li key={p.txId}>
                    {format(p.date, "dd/MM/yyyy")} · {formatRupiah(p.amount)} ·{" "}
                    <Link
                      href={`/admin/lpj/${projectId}/kwitansi/${p.txId}`}
                      className="text-[var(--accent)] underline"
                    >
                      {p.number}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
