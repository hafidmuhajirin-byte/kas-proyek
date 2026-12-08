"use client";

import Link from "next/link";
import { useState } from "react";
import { Card } from "@/components/ui";
import { formatRupiah } from "@/lib/money";
import { tidyCase } from "@/lib/text";
import type { MandorFundMonitorRow } from "@/lib/mandor-fund";

function sisaTone(n: number) {
  if (n < 0) return "text-rose-700";
  if (n === 0) return "text-[var(--ink-faint)]";
  return "text-[var(--ink)]";
}

function StatLine({
  label,
  value,
  tone,
  emptyDash = false,
}: {
  label: string;
  value: number;
  tone?: string;
  /** Tampil "—" bila value 0 (estimasi belum tersedia). */
  emptyDash?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-sm">
      <span className="text-[var(--ink-faint)]">{label}</span>
      <span className={`tabular-nums font-medium ${tone ?? "text-[var(--ink)]"}`}>
        {emptyDash && value <= 0 ? "—" : formatRupiah(value)}
      </span>
    </div>
  );
}

function groupByProject(rows: MandorFundMonitorRow[]) {
  const order: string[] = [];
  const map = new Map<string, MandorFundMonitorRow[]>();
  for (const r of rows) {
    if (!map.has(r.projectId)) {
      order.push(r.projectId);
      map.set(r.projectId, []);
    }
    map.get(r.projectId)!.push(r);
  }
  return order.map((id) => {
    const list = map.get(id)!;
    const first = list[0]!;
    return {
      projectId: id,
      projectName: first.projectName,
      nilaiSpk: first.nilaiSpk,
      maksBoronganMandor: first.maksBoronganMandor,
      bayarKlien: first.bayarKlien,
      sisaSaldoOwner: first.sisaSaldoOwner,
      mandors: list,
    };
  });
}

export function MandorFundMonitor({ rows }: { rows: MandorFundMonitorRow[] }) {
  const [openId, setOpenId] = useState<string | null>(null);

  if (rows.length === 0) return null;

  const groups = groupByProject(rows);

  return (
    <Card className="mb-4">
      <h3 className="text-sm font-medium text-[var(--ink)]">
        Saldo dana Mandor
      </h3>
      <p className="mt-0.5 text-xs text-[var(--ink-faint)]">
        Ketuk nama proyek untuk buka rincian · SPK, maks. borongan, bayar klien,
        sisa kas · Mandor: cair / bukti / sisa
      </p>

      <ul className="mt-3 divide-y divide-[var(--line-soft)] rounded-lg border border-[var(--line-soft)]">
        {groups.map((g) => {
          const open = openId === g.projectId;
          const sisaMandor = g.mandors.reduce((s, m) => s + m.sisa, 0);
          return (
            <li key={g.projectId}>
              <button
                type="button"
                aria-expanded={open}
                onClick={() =>
                  setOpenId((cur) => (cur === g.projectId ? null : g.projectId))
                }
                className="flex w-full items-center gap-3 px-3 py-3 text-left transition hover:bg-[var(--paper-tint)]/50"
              >
                <span
                  className={`shrink-0 text-xs text-[var(--ink-faint)] transition ${
                    open ? "rotate-90" : ""
                  }`}
                  aria-hidden
                >
                  ▶
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium text-[var(--ink)]">
                    {tidyCase(g.projectName)}
                  </span>
                  <span className="mt-0.5 block text-xs text-[var(--ink-faint)]">
                    {g.mandors.length} Mandor · sisa{" "}
                    <span className={`tabular-nums ${sisaTone(sisaMandor)}`}>
                      {formatRupiah(sisaMandor)}
                    </span>
                  </span>
                </span>
              </button>

              {open ? (
                <div className="border-t border-[var(--line-soft)] bg-[var(--surface)] px-3 py-3">
                  <div className="mb-2 flex justify-end">
                    <Link
                      href={`/projects/${g.projectId}`}
                      className="text-xs text-[var(--accent)] underline"
                      onClick={(e) => e.stopPropagation()}
                    >
                      Buka proyek
                    </Link>
                  </div>

                  <div className="space-y-1">
                    <StatLine label="Nilai SPK" value={g.nilaiSpk} />
                    <StatLine
                      label="Maks. borongan Mandor"
                      value={g.maksBoronganMandor}
                      emptyDash
                    />
                    <StatLine label="Bayar klien" value={g.bayarKlien} />
                    <StatLine
                      label="Saldo owner"
                      value={g.sisaSaldoOwner}
                      tone={sisaTone(g.sisaSaldoOwner)}
                    />
                  </div>

                  <ul className="mt-3 space-y-2 border-t border-[var(--line-soft)] pt-2">
                    {g.mandors.map((r) => (
                      <li key={`${r.projectId}-${r.mandorId}`}>
                        <p className="text-sm text-[var(--ink)]">
                          {tidyCase(r.mandorName)}
                        </p>
                        <div className="mt-1 grid grid-cols-3 gap-2 text-xs">
                          <div>
                            <p className="text-[var(--ink-faint)]">Cair</p>
                            <p className="tabular-nums text-[var(--ink)]">
                              {formatRupiah(r.totalCair)}
                            </p>
                          </div>
                          <div>
                            <p className="text-[var(--ink-faint)]">Bukti</p>
                            <p className="tabular-nums text-[var(--ink)]">
                              {formatRupiah(r.totalBukti)}
                            </p>
                          </div>
                          <div className="text-right">
                            <p className="text-[var(--ink-faint)]">Sisa</p>
                            <p
                              className={`tabular-nums font-medium ${sisaTone(r.sisa)}`}
                            >
                              {formatRupiah(r.sisa)}
                            </p>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
