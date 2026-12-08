import { formatRupiah } from "@/lib/money";
import { stripBkkFromNoteDescription } from "@/lib/lpj/bkk-proof-map";
import type { PajakBkkRincianRow } from "@/lib/lpj/build-pajak-bkk-rincian";

function formatRpCell(n: number) {
  if (!n) return "—";
  return formatRupiah(n);
}

/**
 * Rincian kewajiban pajak per BKK — selaras penomoran BKU/BKT.
 */
export function PajakBkkRincian({
  rows,
  year,
  projectTitle: _projectTitle,
  projectId: _projectId,
}: {
  rows: PajakBkkRincianRow[];
  year: number;
  projectTitle?: string;
  projectId?: string;
}) {
  if (rows.length === 0) return null;

  return (
    <section className="pajak-bkk-rincian-doc mt-6 print:mt-0 print:break-before-page">
      <h2 className="mb-2 font-serif text-lg text-[var(--ink)] print:mb-1 print:text-sm print:text-black">
        Rincian Pajak per BKK ({year})
      </h2>
      <p className="mb-3 text-xs text-[var(--ink-muted)] print:hidden">
        Nomor BKK sama dengan Buku Kas Umum / Buku Kas Tunai. Satu baris per nota
        sumber.
      </p>
      <div className="overflow-x-auto rounded-lg border border-[var(--line)] bg-white print:overflow-visible print:border-0">
        <table className="w-full min-w-[640px] border-collapse text-xs print:text-[9px] print:text-black">
          <thead>
            <tr className="bg-[var(--paper-tint)] text-left">
              <th className="border border-[var(--line-soft)] px-2 py-1.5 font-medium print:border-black">
                BKK
              </th>
              <th className="border border-[var(--line-soft)] px-2 py-1.5 font-medium print:border-black">
                Uraian nota
              </th>
              <th className="border border-[var(--line-soft)] px-2 py-1.5 text-right font-medium print:border-black">
                PPN 11%
              </th>
              <th className="border border-[var(--line-soft)] px-2 py-1.5 text-right font-medium print:border-black">
                PPh 1,5%
              </th>
              <th className="border border-[var(--line-soft)] px-2 py-1.5 text-right font-medium print:border-black">
                PPh Final
              </th>
              <th className="border border-[var(--line-soft)] px-2 py-1.5 font-medium print:border-black">
                Status
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.transactionId} className="align-top">
                <td className="border border-[var(--line-soft)] px-2 py-1.5 font-medium whitespace-nowrap print:border-black">
                  {row.bkkProofNo}
                </td>
                <td className="border border-[var(--line-soft)] px-2 py-1.5 print:border-black">
                  {stripBkkFromNoteDescription(row.description)}
                  <span className="block text-[10px] text-[var(--ink-muted)] print:text-[8px] print:text-black/70">
                    {row.monthKey}
                  </span>
                </td>
                <td className="border border-[var(--line-soft)] px-2 py-1.5 text-right tabular-nums print:border-black">
                  {formatRpCell(row.ppn)}
                </td>
                <td className="border border-[var(--line-soft)] px-2 py-1.5 text-right tabular-nums print:border-black">
                  {formatRpCell(row.pph15)}
                </td>
                <td className="border border-[var(--line-soft)] px-2 py-1.5 text-right tabular-nums print:border-black">
                  {formatRpCell(row.pphFinal)}
                </td>
                <td className="border border-[var(--line-soft)] px-2 py-1.5 whitespace-nowrap print:border-black">
                  {row.status === "PAID" ? (
                    <span className="text-slate-800">Lunas</span>
                  ) : (
                    <span className="text-rose-800">Terhutang</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
