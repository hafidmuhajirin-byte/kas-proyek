"use client";

import { useActionState, useState } from "react";
import {
  compactLaborWeeksAction,
  mergeLaborWeeksAction,
} from "@/lib/actions/merge-labor-weeks";
import type { LaborMergeCandidate } from "@/lib/lpj/load-absen-weeks";
import { Alert, btnPrimaryClass, btnSecondaryClass } from "@/components/ui";
import type { FormState } from "@/lib/actions/projects";

function formatRp(n: number) {
  return `Rp ${n.toLocaleString("id-ID")}`;
}

export function MergeLaborWeeksPanel({
  projectId,
  candidates,
  weekCount = 0,
}: {
  projectId: string;
  candidates: LaborMergeCandidate[];
  /** Jumlah minggu gaji di proyek — untuk tombol rapikan nomor */
  weekCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Record<string, Set<string>>>({});
  const [state, mergeAction, mergePending] = useActionState(
    mergeLaborWeeksAction,
    {} as FormState,
  );
  const [compactState, compactAction, compactPending] = useActionState(
    compactLaborWeeksAction,
    {} as FormState,
  );

  if (candidates.length === 0 && weekCount === 0) return null;

  const pending = mergePending || compactPending;
  const feedback = state.error || state.success || compactState.error || compactState.success;
  const feedbackTone =
    state.success || compactState.success ? "success" : "error";

  function toggle(groupKey: string, txId: string) {
    setSelected((prev) => {
      const next = { ...prev };
      const set = new Set(next[groupKey] ?? []);
      if (set.has(txId)) set.delete(txId);
      else set.add(txId);
      next[groupKey] = set;
      return next;
    });
  }

  function mergeGroup(group: LaborMergeCandidate) {
    const ids = [...(selected[group.calendarWeekKey] ?? [])];
    if (ids.length < 2) return;
    const fd = new FormData();
    fd.set("projectId", projectId);
    fd.set("transactionIds", JSON.stringify(ids));
    mergeAction(fd);
  }

  return (
    <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50/80 p-4 print:hidden">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="font-medium text-amber-950">
            Gabung absensi pekerja (minggu sama)
          </p>
          <p className="mt-1 text-sm text-amber-900/80">
            Jika Mandor mengunggah lebih dari satu pembayaran pekerja dalam minggu
            kalender yang sama, pilih nota yang ingin digabung menjadi{" "}
            <strong>satu nota</strong> (nomor minggu terkecil). Semua pekerja
            ditumpuk — nama sama tetap baris terpisah. Setelah digabung, nomor
            minggu gaji otomatis diurutkan ulang (1, 2, 3…).
          </p>
        </div>
        {candidates.length > 0 ? (
          <button
            type="button"
            className={btnSecondaryClass}
            onClick={() => setOpen((v) => !v)}
          >
            {open ? "Tutup" : "Gabung absensi"}
          </button>
        ) : null}
      </div>

      {weekCount > 0 ? (
        <form action={compactAction} className="mt-3">
          <input type="hidden" name="projectId" value={projectId} />
          <button
            type="submit"
            disabled={compactPending}
            className={`${btnSecondaryClass} text-xs`}
          >
            {compactPending ? "Merapikan…" : "Rapikan nomor minggu menurut tanggal"}
          </button>
          <p className="mt-1 text-[11px] text-amber-900/70">
            Urutkan ulang Minggu Ke 1, 2, 3… menurut tanggal nota gaji (terlama
            = minggu 1).
          </p>
        </form>
      ) : null}

      {feedback ? (
        <Alert tone={feedbackTone === "success" ? "success" : "error"}>
          {feedback}
        </Alert>
      ) : null}

      {open && candidates.length > 0 ? (
        <div className="mt-4 space-y-4">
          {candidates.map((group) => {
            const picked = selected[group.calendarWeekKey] ?? new Set<string>();
            return (
              <div
                key={group.calendarWeekKey}
                className="rounded-md border border-amber-200 bg-white p-3"
              >
                <p className="text-sm font-medium text-[var(--ink)]">
                  Minggu kalender: {group.calendarLabel}
                </p>
                <ul className="mt-2 space-y-2">
                  {group.transactions.map((tx) => (
                    <li key={tx.id} className="flex items-start gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="mt-1"
                        checked={picked.has(tx.id)}
                        onChange={() =>
                          toggle(group.calendarWeekKey, tx.id)
                        }
                      />
                      <span>
                        <strong>{tx.label}</strong>
                        {" · "}
                        {formatRp(tx.totalAmount)}
                        {" · "}
                        {tx.workerCount} pekerja
                        {" · "}
                        bayar{" "}
                        {tx.paymentDate.toLocaleDateString("id-ID", {
                          day: "numeric",
                          month: "short",
                          year: "numeric",
                          timeZone: "UTC",
                        })}
                      </span>
                    </li>
                  ))}
                </ul>
                <button
                  type="button"
                  disabled={pending || picked.size < 2}
                  className={`${btnPrimaryClass} mt-3`}
                  onClick={() => mergeGroup(group)}
                >
                  {mergePending
                    ? "Menggabung…"
                    : `Gabung ${picked.size} absensi terpilih`}
                </button>
              </div>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
