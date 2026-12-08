"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { updatePendingAction } from "@/lib/actions/owner-approval";
import { RupiahInput } from "@/components/RupiahInput";
import { Alert, btnPrimaryClass, inputClass } from "@/components/ui";
import type { FormState } from "@/lib/actions/projects";
import type { PendingApprovalRow } from "@/lib/owner-approval";

export type CategoryChoice = { id: string; name: string };

/** Koreksi catatan menunggu Owner: nominal, tanggal, kategori, keterangan. */
export function PendingApprovalEdit({
  row,
  categories,
  onDone,
}: {
  row: PendingApprovalRow;
  categories: CategoryChoice[];
  onDone?: () => void;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(
    async (prev: FormState, fd: FormData): Promise<FormState> => {
      const res = await updatePendingAction(prev, fd);
      if (res.success) {
        router.refresh();
        onDone?.();
      }
      return res;
    },
    {},
  );

  return (
    <form action={action} className="mt-2 grid gap-2 border-t border-[var(--line-soft)] pt-2 sm:grid-cols-2">
      <input type="hidden" name="id" value={row.id} />
      <label className="text-xs text-[var(--ink-muted)]">
        Nominal
        <RupiahInput name="amount" defaultValue={row.amount} required />
      </label>
      <label className="text-xs text-[var(--ink-muted)]">
        Tanggal
        <input type="date" name="date" defaultValue={row.date} required className={inputClass} />
      </label>
      <label className="text-xs text-[var(--ink-muted)]">
        Kategori
        <select name="categoryId" defaultValue={row.categoryId} className={inputClass}>
          {categories.some((c) => c.id === row.categoryId) ? null : (
            <option value={row.categoryId}>{row.categoryName}</option>
          )}
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="text-xs text-[var(--ink-muted)]">
        Keterangan
        <input name="description" defaultValue={row.description} required className={inputClass} />
      </label>
      {state.error ? (
        <div className="sm:col-span-2">
          <Alert>{state.error}</Alert>
        </div>
      ) : null}
      <div className="sm:col-span-2">
        <button type="submit" className={btnPrimaryClass} disabled={pending}>
          {pending ? "Menyimpan…" : "Simpan koreksi"}
        </button>
      </div>
    </form>
  );
}
