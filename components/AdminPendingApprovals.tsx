"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  deleteOwnPendingAction,
  dismissRejectionAction,
} from "@/lib/actions/owner-approval";
import { formatRupiah } from "@/lib/money";
import { Alert } from "@/components/ui";
import {
  PendingApprovalEdit,
  type CategoryChoice,
} from "@/components/PendingApprovalEdit";
import type { PendingApprovalRow, RejectionNotice } from "@/lib/owner-approval";
import { jasaKindFromCategoryName } from "@/lib/lpj/jasa-shared";

const KIND_LABEL = { JASA: "Bayar jasa", NOTA_OWNER: "Nota Dibayar Owner" } as const;

function shortDate(ymd: string) {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/** AdminOK: catatan miliknya yang menunggu Owner + pemberitahuan penolakan. */
function hasKwitansi(r: PendingApprovalRow) {
  const kind = r.kind === "JASA" ? jasaKindFromCategoryName(r.categoryName) : null;
  return kind === "PERENCANAAN" || kind === "PENGAWASAN";
}

export function AdminPendingApprovals({
  rows,
  rejections,
  jasaCategories,
  expenseCategories,
}: {
  rows: PendingApprovalRow[];
  rejections: RejectionNotice[];
  jasaCategories: CategoryChoice[];
  expenseCategories: CategoryChoice[];
}) {
  const router = useRouter();
  const [editId, setEditId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  if (rows.length === 0 && rejections.length === 0) return null;

  function run(fn: () => Promise<{ error?: string }>) {
    setError(null);
    startTransition(async () => {
      const res = await fn();
      if (res.error) setError(res.error);
      else router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {error ? <Alert>{error}</Alert> : null}
      {rejections.map((r) => (
        <div key={r.id} className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-medium text-[var(--rose-ink)]">
                Ditolak: {r.reason}
              </p>
              <p className="text-xs text-rose-900/70">
                {KIND_LABEL[r.kind]} · {r.categoryName} · {shortDate(r.date)} ·{" "}
                {formatRupiah(r.amount)} · {r.description} — oleh {r.rejectedByName},{" "}
                {shortDate(r.rejectedAt)}
              </p>
            </div>
            <button
              type="button"
              disabled={busy}
              className="text-xs text-rose-900 underline"
              onClick={() => run(() => dismissRejectionAction(r.id))}
            >
              Sudah dibaca
            </button>
          </div>
        </div>
      ))}
      {rows.length ? (
        <ul className="divide-y divide-[var(--line-soft)] rounded-xl border border-amber-200 bg-amber-50/60">
          {rows.map((r) => (
            <li key={r.id} className="px-3 py-2 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-[var(--ink)]">
                    <span className="mr-1.5 rounded bg-amber-200/70 px-1.5 py-0.5 text-[11px] font-medium text-amber-950">
                      Menunggu Owner
                    </span>
                    {KIND_LABEL[r.kind]} · {r.categoryName} ·{" "}
                    <span className="tabular-nums font-medium">{formatRupiah(r.amount)}</span>
                  </p>
                  <p className="truncate text-xs text-[var(--ink-muted)]">
                    {shortDate(r.date)} · {r.description}
                    {r.spkInfo ? ` · ${r.spkInfo}` : ""}
                  </p>
                  {r.warnings.length ? (
                    <p className="text-xs text-amber-900">{r.warnings.join(" ")}</p>
                  ) : null}
                </div>
                <div className="flex gap-3 text-xs">
                  {hasKwitansi(r) ? (
                    <a
                      href={`/admin/lpj/${r.projectId}/kwitansi/${r.id}`}
                      target="_blank"
                      rel="noreferrer"
                      className="text-[var(--accent)] underline"
                    >
                      Kwitansi
                    </a>
                  ) : null}
                  <button
                    type="button"
                    className="text-[var(--accent)] underline"
                    onClick={() => setEditId(editId === r.id ? null : r.id)}
                  >
                    {editId === r.id ? "Batal" : "Edit"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    className="text-[var(--rose-ink)] underline"
                    onClick={() => {
                      if (confirm("Hapus catatan yang menunggu Owner ini?")) {
                        run(() => deleteOwnPendingAction(r.id));
                      }
                    }}
                  >
                    Hapus
                  </button>
                </div>
              </div>
              {editId === r.id ? (
                <PendingApprovalEdit
                  row={r}
                  categories={r.kind === "JASA" ? jasaCategories : expenseCategories}
                  onDone={() => setEditId(null)}
                />
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
