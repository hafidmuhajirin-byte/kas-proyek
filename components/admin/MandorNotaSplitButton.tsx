"use client";

import { useActionState, useEffect, useRef, useTransition } from "react";
import {
  splitMandorNotaAction,
  undoSplitMandorNotaAction,
} from "@/lib/actions/mandor-nota-split";
import { MAX_BKK_PARTS, TAX_THRESHOLD } from "@/lib/lpj/tax-compliance";
import { formatRupiah } from "@/lib/money";
import { Alert } from "@/components/ui";

/** Tombol Split Nota — di bawah pecah isi Admin (bukan redesign tabel). */
export function MandorNotaSplitButton({
  transactionId,
  mandorTotal,
  lineCount,
  remainingAfterCurrent,
  partCount,
}: {
  transactionId: string;
  mandorTotal: number;
  lineCount: number;
  /** Sisa nota Mandor setelah BKK lain + pecah isi BKK ini (perkiraan). */
  remainingAfterCurrent: number;
  partCount: number;
}) {
  const [state, action] = useActionState(splitMandorNotaAction, {});
  const [pending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const scrollYRef = useRef(0);

  const eligible =
    lineCount > 0 && partCount < MAX_BKK_PARTS;

  if (!eligible) return null;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    scrollYRef.current = window.scrollY;
    startTransition(async () => {
      await action(fd);
    });
  }

  useEffect(() => {
    if (!pending && scrollYRef.current > 0) {
      window.scrollTo({ top: scrollYRef.current, behavior: "auto" });
      scrollYRef.current = 0;
    }
  }, [pending, state]);

  return (
    <div className="mt-2 space-y-1.5 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-2">
      <p className="text-[11px] text-amber-950">
        Sudah {partCount} BKK tersimpan · Total nota{" "}
        {formatRupiah(mandorTotal)}. Sisa ≈{" "}
        {formatRupiah(remainingAfterCurrent)} — lanjut pecah ke{" "}
        <strong>BKK berikutnya</strong> (maks. {MAX_BKK_PARTS} BKK/nota).
      </p>
      <form ref={formRef} onSubmit={handleSubmit}>
        <input type="hidden" name="transactionId" value={transactionId} />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md border border-amber-700/40 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 hover:bg-amber-100 disabled:opacity-60"
        >
          {pending ? "Memproses…" : "Split Nota → BKK berikutnya"}
        </button>
      </form>
      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.success ? (
        <p className="text-xs text-emerald-800">{state.success}</p>
      ) : null}
    </div>
  );
}

export function MandorNotaUndoSplitButton({ parentId }: { parentId: string }) {
  const [state, action] = useActionState(undoSplitMandorNotaAction, {});
  const [pending, startTransition] = useTransition();
  const scrollYRef = useRef(0);

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    if (!confirm("Batalkan split dan gabung lagi ke satu nota?")) {
      e.preventDefault();
      return;
    }
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    scrollYRef.current = window.scrollY;
    startTransition(async () => {
      await action(fd);
    });
  }

  useEffect(() => {
    if (!pending && scrollYRef.current > 0) {
      window.scrollTo({ top: scrollYRef.current, behavior: "auto" });
      scrollYRef.current = 0;
    }
  }, [pending, state]);

  return (
    <form onSubmit={handleSubmit} className="inline">
      <input type="hidden" name="parentId" value={parentId} />
      <button
        type="submit"
        disabled={pending}
        className="text-xs text-[var(--ink-muted)] underline hover:text-[var(--ink)] disabled:opacity-60"
      >
        {pending ? "…" : "Batalkan split"}
      </button>
      {state.error ? (
        <p className="mt-1 text-xs text-rose-700">{state.error}</p>
      ) : null}
      {state.success ? (
        <p className="mt-1 text-xs text-emerald-800">{state.success}</p>
      ) : null}
    </form>
  );
}
