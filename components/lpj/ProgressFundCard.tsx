import Link from "next/link";
import { formatRupiah } from "@/lib/money";
import type { LpjFundStatus } from "@/lib/lpj/fund-status";
import { DEVIATION_LABEL, formatPercent } from "@/lib/lpj/physical-progress";
import { Card } from "@/components/ui";
import { FundAlertList } from "@/components/lpj/FundAlertList";

const clampPct = (n: number) => Math.max(0, Math.min(100, n));

/** Kartu "Progres & Dana" untuk beranda Admin Proyek. */
export function ProgressFundCard({ fund }: { fund: LpjFundStatus }) {
  const spk = fund.contractValue;
  const latest = fund.latest;
  const cakupan = spk > 0 ? Math.round((fund.totalPengambilan / spk) * 10000) / 100 : 0;
  const keu = fund.keuanganNow ?? 0;
  const sisaDana = fund.totalPengambilan - fund.totalSpend;
  const fisik = latest?.fisik ?? null;
  const ruang = fisik != null ? Math.round((cakupan - fisik) * 100) / 100 : null;

  return (
    <Card className="mt-4 space-y-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-medium text-[var(--ink)]">Progres &amp; Dana</h3>
        <Link
          href={`/admin/lpj/${fund.projectId}/progres`}
          className="text-xs text-[var(--ink-muted)] underline"
        >
          Lihat Progres Fisik
        </Link>
      </div>

      {fund.excluded ? (
        <p className="text-sm text-[var(--ink-muted)]">Proyek ini tidak ikut progres.</p>
      ) : (
        <>
          {latest ? (
            <p className="text-sm">
              Minggu ke-{latest.index}: fisik <strong>{formatPercent(latest.fisik)}</strong>
              {latest.target != null ? <> · target {formatPercent(latest.target)}</> : null}
              {latest.deviation != null && latest.category ? (
                <>
                  {" "}
                  · deviasi {latest.deviation > 0 ? "+" : ""}
                  {formatPercent(latest.deviation)} ({DEVIATION_LABEL[latest.category]})
                </>
              ) : null}
            </p>
          ) : (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Progres fisik belum diisi — minta AdminOK mengisi Progres Fisik.
            </p>
          )}

          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-[var(--ink-faint)]">Dana masuk (pengambilan)</dt>
              <dd className="font-medium tabular-nums">{formatRupiah(fund.totalPengambilan)}</dd>
              <dd className="text-xs text-[var(--ink-muted)]">{formatPercent(cakupan)} dari SPK</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ink-faint)]">Terpakai (BKU)</dt>
              <dd className="font-medium tabular-nums">{formatRupiah(fund.totalSpend)}</dd>
              <dd className="text-xs text-[var(--ink-muted)]">Keuangan {formatPercent(keu)}</dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ink-faint)]">Sisa dana</dt>
              <dd className={`font-medium tabular-nums ${sisaDana < 0 ? "text-rose-800" : ""}`}>
                {formatRupiah(sisaDana)}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-[var(--ink-faint)]">Nilai SPK</dt>
              <dd className="font-medium tabular-nums">{formatRupiah(spk)}</dd>
            </div>
          </dl>

          {ruang != null ? (
            <p className="text-sm">
              {ruang > 0
                ? `Dana masuk cukup untuk ± ${formatPercent(ruang)} progres lagi (± ${formatRupiah(Math.round((ruang / 100) * spk))}).`
                : `Progres fisik sudah melewati dana masuk (${formatPercent(-ruang)}) — perlu meminta dana ke User.`}
            </p>
          ) : null}

          <div>
            <div className="relative h-3 rounded-full bg-[var(--paper-tint)]">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-sky-200"
                style={{ width: `${clampPct(cakupan)}%` }}
                title={`Dana masuk ${formatPercent(cakupan)}`}
              />
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-amber-300"
                style={{ width: `${clampPct(keu)}%` }}
                title={`Keuangan ${formatPercent(keu)}`}
              />
              {fisik != null ? (
                <div
                  className="absolute -top-1 -bottom-1 w-1 rounded bg-emerald-700"
                  style={{ left: `calc(${clampPct(fisik)}% - 2px)` }}
                  title={`Fisik ${formatPercent(fisik)}`}
                />
              ) : null}
            </div>
            <p className="mt-1 flex flex-wrap gap-3 text-[11px] text-[var(--ink-muted)]">
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-emerald-700" />Fisik</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-amber-300" />Keuangan</span>
              <span><span className="mr-1 inline-block h-2 w-2 rounded-full bg-sky-200" />Dana masuk</span>
            </p>
          </div>

          <FundAlertList alerts={fund.alerts} projectId={fund.projectId} />
        </>
      )}
    </Card>
  );
}

/** Kotak kecil progres saat ini — tanpa angka uang (Mandor / Pelaksana / Pengawas). */
export function CurrentProgressBox({
  weekIndex,
  fisik,
}: {
  weekIndex: number;
  fisik: number;
}) {
  return (
    <div className="mt-3 rounded-lg border border-[var(--line-soft)] bg-[var(--paper-tint)]/50 px-3 py-2">
      <p className="text-xs text-[var(--ink-muted)]">
        Progres pekerjaan: Minggu ke-{weekIndex} · <strong className="text-[var(--ink)]">{formatPercent(fisik)}</strong>
      </p>
      <div className="mt-1.5 h-2 rounded-full bg-[var(--line-soft)]">
        <div className="h-2 rounded-full bg-emerald-600" style={{ width: `${clampPct(fisik)}%` }} />
      </div>
    </div>
  );
}
