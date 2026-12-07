import Link from "next/link";
import { format } from "date-fns";
import { formatRupiah } from "@/lib/money";
import { Card } from "@/components/ui";
import { JASA_KINDS, JASA_LABELS, type JasaKind, type JasaStatus } from "@/lib/lpj/jasa-shared";
import {
  KwitansiLainToggle,
  type ExtraKwitansiGroup,
} from "@/components/lpj/KwitansiLainToggle";

export type { ExtraKwitansiGroup, ExtraKwitansiItem } from "@/components/lpj/KwitansiLainToggle";

/** Status pecahan LPJ dana pengelolaan dibanding yang sudah dibayar. */
export function pengelolaanSplitGap(status: JasaStatus): number {
  const line = status.PENGELOLAAN;
  return line.paid - line.lpjSplitTotal;
}

/** Ringkasan bayar jasa per proyek di menu LPJ (Owner & AdminOK). */
export function JasaFundCard({
  projectId,
  status,
  payHref,
  extraKwitansi = [],
}: {
  projectId: string;
  status: JasaStatus;
  /** Tautan tombol "Bayar" per jenis jasa; null = tanpa tombol. */
  payHref: ((kind: JasaKind) => string) | null;
  /** Kwitansi formal upah / material alam (sejajar perencanaan & pengawasan). */
  extraKwitansi?: ExtraKwitansiGroup[];
}) {
  const gap = pengelolaanSplitGap(status);
  const hasExtra = extraKwitansi.some((g) => g.items.length > 0);
  const hasAnyKwitansi =
    status.PERENCANAAN.payments.length > 0 ||
    status.PENGAWASAN.payments.length > 0 ||
    hasExtra;

  return (
    <Card className="mb-5" id="dana-jasa">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-medium text-[var(--ink)]">Dana jasa & kwitansi</h2>
        {hasAnyKwitansi ? (
          <Link
            href={`/admin/lpj/${projectId}/kwitansi`}
            className="text-xs text-[var(--accent)] underline"
          >
            Cetak semua kwitansi
          </Link>
        ) : null}
      </div>
      <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
        Belum dibayar = Nilai SPK − sudah dibayar − menunggu Owner. Perencanaan dan
        pengawasan dibayar sekaligus; pengelolaan dibayar sekaligus lalu dipecah di LPJ.
        Kwitansi upah pekerja dan material alam dicetak dari nota yang sudah ada.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-sm">
          <thead>
            <tr className="text-left text-[11px] tracking-wide text-[var(--ink-faint)] uppercase">
              <th className="py-1 pr-2 font-medium">Jasa</th>
              <th className="py-1 pr-2 text-right font-medium">Nilai SPK</th>
              <th className="py-1 pr-2 text-right font-medium">Sudah dibayar</th>
              <th className="py-1 pr-2 text-right font-medium">Menunggu Owner</th>
              <th className="py-1 pr-2 text-right font-medium">Belum dibayar</th>
              <th className="py-1" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--line-soft)]">
            {JASA_KINDS.map((kind) => {
              const line = status[kind];
              const unpaid = line.unpaid;
              return (
                <tr key={kind} className="align-top">
                  <td className="py-2 pr-2">
                    <p className="font-medium text-[var(--ink)]">{JASA_LABELS[kind]}</p>
                    {kind !== "PENGELOLAAN" && line.payments.length ? (
                      <ul className="mt-0.5 space-y-0.5 text-xs text-[var(--ink-muted)]">
                        {line.payments.map((p) => (
                          <li key={p.id}>
                            {format(p.date, "dd/MM/yyyy")} · {formatRupiah(p.amount)}
                            {p.pending ? " · menunggu Owner" : ""} ·{" "}
                            <Link
                              href={`/admin/lpj/${projectId}/kwitansi/${p.id}`}
                              className="text-[var(--accent)] underline"
                            >
                              Kwitansi
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {kind === "PENGELOLAAN" && line.paid > 0 ? (
                      <p className="mt-0.5 text-xs">
                        {gap > 0 ? (
                          <span className="text-amber-800">Belum dipecah di LPJ {formatRupiah(gap)}</span>
                        ) : gap < 0 ? (
                          <span className="text-rose-800">Pecahan melebihi pembayaran {formatRupiah(-gap)}</span>
                        ) : (
                          <span className="text-emerald-800">Sudah dipecah di LPJ</span>
                        )}
                        {" · "}
                        <Link
                          href={`/admin/lpj/${projectId}/pengelolaan`}
                          className="text-[var(--accent)] underline"
                        >
                          Pecah di LPJ
                        </Link>
                      </p>
                    ) : null}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums">
                    {line.spk == null ? (
                      <span className="text-xs text-[var(--ink-faint)]">SPK belum diisi</span>
                    ) : (
                      formatRupiah(line.spk)
                    )}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums">{formatRupiah(line.paid)}</td>
                  <td className="py-2 pr-2 text-right tabular-nums">
                    {line.pending ? formatRupiah(line.pending) : "-"}
                  </td>
                  <td className="py-2 pr-2 text-right tabular-nums">
                    {unpaid == null ? (
                      "-"
                    ) : unpaid > 0 ? (
                      <span className="rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-900">
                        {formatRupiah(unpaid)}
                      </span>
                    ) : unpaid < 0 ? (
                      <span className="text-xs text-rose-800">Lebih bayar {formatRupiah(-unpaid)}</span>
                    ) : (
                      <span className="text-emerald-800">Lunas</span>
                    )}
                  </td>
                  <td className="py-2 text-right">
                    {payHref && unpaid != null && unpaid > 0 ? (
                      <Link
                        href={payHref(kind)}
                        className="rounded-md border border-[var(--line)] px-2 py-1 text-xs hover:bg-[var(--paper-tint)]"
                      >
                        Bayar
                      </Link>
                    ) : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {hasExtra ? (
        <KwitansiLainToggle projectId={projectId} groups={extraKwitansi} />
      ) : null}
    </Card>
  );
}
