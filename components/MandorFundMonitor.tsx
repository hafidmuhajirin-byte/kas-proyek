import Link from "next/link";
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
  if (rows.length === 0) return null;

  const groups = groupByProject(rows);

  return (
    <Card className="mb-4">
      <h3 className="text-sm font-medium text-[var(--ink)]">
        Saldo dana Mandor
      </h3>
      <p className="mt-0.5 text-xs text-[var(--ink-faint)]">
        Per proyek: SPK, maks. borongan, bayar klien, sisa kas · Per Mandor:
        cair / bukti / sisa
      </p>

      <div className="mt-3 space-y-3">
        {groups.map((g) => (
          <div
            key={g.projectId}
            className="rounded-lg border border-[var(--line-soft)] px-3 py-3"
          >
            <Link
              href={`/projects/${g.projectId}`}
              className="block text-sm font-medium text-[var(--ink)] underline-offset-2 hover:underline"
            >
              {tidyCase(g.projectName)}
            </Link>

            <div className="mt-2 space-y-1">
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
        ))}
      </div>
    </Card>
  );
}
