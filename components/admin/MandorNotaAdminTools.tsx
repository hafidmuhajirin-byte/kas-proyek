"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  deleteMandorNotaAction,
  updateMandorNotaAmountAction,
} from "@/lib/actions/mandor-nota-admin";
import { markNotaAwaitingOwnerPayAction } from "@/lib/actions/admin-lpj-nota";
import type { FormState } from "@/lib/actions/projects";
import { formatNumberId, formatRupiah } from "@/lib/money";
import { Alert, btnSecondaryClass } from "@/components/ui";

type MenuAction = "edit" | "delete" | "ownerPay" | null;

export function MandorNotaAdminTools({
  parentId,
  mandorTotal,
  locked,
  canConvertToOwnerPay = false,
  ownerApprovalPending = false,
  groupPending = false,
}: {
  parentId: string;
  mandorTotal: number;
  locked: boolean;
  /** AdminOK saja — jadikan antrian Dibayar Owner. */
  canConvertToOwnerPay?: boolean;
  ownerApprovalPending?: boolean;
  /** breakdown group masih PENDING. */
  groupPending?: boolean;
}) {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState<MenuAction>(null);
  const [amountInput, setAmountInput] = useState(formatNumberId(mandorTotal));
  const [confirmText, setConfirmText] = useState("");

  const showOwnerPay =
    canConvertToOwnerPay && !ownerApprovalPending && groupPending && !locked;

  const [editState, editAction, editPending] = useActionState(
    updateMandorNotaAmountAction,
    {} as FormState,
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteMandorNotaAction,
    {} as FormState,
  );
  const [ownerPayState, ownerPayAction, ownerPayPending] = useActionState(
    markNotaAwaitingOwnerPayAction,
    {} as FormState,
  );

  useEffect(() => {
    setAmountInput(formatNumberId(mandorTotal));
  }, [mandorTotal]);

  useEffect(() => {
    if (editState.success || deleteState.success || ownerPayState.success) {
      router.refresh();
      if (deleteState.success) {
        setActive(null);
        setConfirmText("");
      }
      if (editState.success || ownerPayState.success) {
        setActive(null);
      }
    }
  }, [
    editState.success,
    deleteState.success,
    ownerPayState.success,
    router,
  ]);

  useEffect(() => {
    if (!menuOpen) return;
    function onDocClick(e: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [menuOpen]);

  if (locked) {
    return (
      <span className="text-[10px] text-[var(--ink-faint)]">
        Buka ulang untuk ubah/hapus
      </span>
    );
  }

  return (
    <div className="relative shrink-0" ref={menuRef}>
      <button
        type="button"
        className="rounded border border-[var(--line)] px-2 py-0.5 text-xs text-[var(--ink-muted)] hover:bg-[var(--paper-tint)]"
        onClick={() => setMenuOpen((v) => !v)}
        aria-expanded={menuOpen}
        aria-haspopup="menu"
      >
        ⋯ Lainnya
      </button>

      {menuOpen ? (
        <div
          role="menu"
          className="absolute right-0 z-40 mt-1 min-w-[11rem] rounded-md border border-[var(--line)] bg-white py-1 shadow-md"
        >
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-1.5 text-left text-xs hover:bg-[var(--paper-tint)]"
            onClick={() => {
              setActive("edit");
              setMenuOpen(false);
            }}
          >
            Ubah nominal
          </button>
          {showOwnerPay ? (
            <button
              type="button"
              role="menuitem"
              className="block w-full px-3 py-1.5 text-left text-xs hover:bg-[var(--paper-tint)]"
              onClick={() => {
                setActive("ownerPay");
                setMenuOpen(false);
              }}
            >
              Jadikan Dibayar Owner
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            className="block w-full px-3 py-1.5 text-left text-xs text-rose-800 hover:bg-rose-50"
            onClick={() => {
              setActive("delete");
              setMenuOpen(false);
            }}
          >
            Hapus nota
          </button>
        </div>
      ) : null}

      {active === "edit" ? (
        <form
          action={editAction}
          className="absolute right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-2 rounded-md border border-[var(--line)] bg-white p-3 shadow-md"
        >
          <input type="hidden" name="parentId" value={parentId} />
          <p className="text-xs font-medium text-[var(--ink)]">Ubah nominal</p>
          <p className="text-[10px] text-[var(--ink-muted)]">
            Saat ini: {formatRupiah(mandorTotal)}
          </p>
          <input
            name="amount"
            type="text"
            inputMode="numeric"
            value={amountInput}
            onChange={(e) => setAmountInput(e.target.value)}
            className="w-full rounded border border-[var(--line)] px-2 py-1.5 text-sm"
            placeholder="Nominal baru"
          />
          <input
            name="note"
            type="text"
            className="w-full rounded border border-[var(--line)] px-2 py-1.5 text-sm"
            placeholder="Catatan (opsional)"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={editPending}
              className={`${btnSecondaryClass} flex-1 text-xs disabled:opacity-60`}
            >
              {editPending ? "…" : "Simpan"}
            </button>
            <button
              type="button"
              className="text-xs text-[var(--ink-muted)] underline"
              onClick={() => setActive(null)}
            >
              Batal
            </button>
          </div>
          {editState.error ? <Alert>{editState.error}</Alert> : null}
          {editState.success ? (
            <Alert tone="success">{editState.success}</Alert>
          ) : null}
        </form>
      ) : null}

      {active === "ownerPay" ? (
        <form
          action={ownerPayAction}
          className="absolute right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-2 rounded-md border border-[var(--line)] bg-white p-3 shadow-md"
        >
          <input type="hidden" name="parentId" value={parentId} />
          <p className="text-xs font-medium text-[var(--ink)]">
            Jadikan Dibayar Owner
          </p>
          <p className="text-[10px] text-[var(--ink-muted)]">
            Nota masuk antrian Owner. Kas dan dana Mandor belum berubah.
            Lanjutkan? ({formatRupiah(mandorTotal)})
          </p>
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={ownerPayPending}
              className={`${btnSecondaryClass} flex-1 text-xs disabled:opacity-60`}
            >
              {ownerPayPending ? "…" : "Lanjutkan"}
            </button>
            <button
              type="button"
              className="text-xs text-[var(--ink-muted)] underline"
              onClick={() => setActive(null)}
            >
              Batal
            </button>
          </div>
          {ownerPayState.error ? <Alert>{ownerPayState.error}</Alert> : null}
          {ownerPayState.success ? (
            <Alert tone="success">{ownerPayState.success}</Alert>
          ) : null}
        </form>
      ) : null}

      {active === "delete" ? (
        <form
          action={deleteAction}
          className="absolute right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-2 rounded-md border border-rose-200 bg-white p-3 shadow-md"
        >
          <input type="hidden" name="parentId" value={parentId} />
          <p className="text-xs font-medium text-rose-950">Hapus nota</p>
          <p className="text-[10px] text-rose-900/80">
            Ketik <strong>HAPUS</strong> untuk konfirmasi ({formatRupiah(mandorTotal)}).
          </p>
          <input
            name="confirmText"
            type="text"
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            className="w-full rounded border border-rose-200 px-2 py-1.5 text-sm"
            placeholder="HAPUS"
            autoComplete="off"
          />
          <div className="flex gap-2">
            <button
              type="submit"
              disabled={deletePending || confirmText !== "HAPUS"}
              className="flex-1 rounded-lg border border-rose-300 bg-rose-50 px-2 py-1.5 text-xs text-rose-900 disabled:opacity-50"
            >
              {deletePending ? "…" : "Hapus"}
            </button>
            <button
              type="button"
              className="text-xs text-[var(--ink-muted)] underline"
              onClick={() => {
                setActive(null);
                setConfirmText("");
              }}
            >
              Batal
            </button>
          </div>
          {deleteState.error ? <Alert>{deleteState.error}</Alert> : null}
          {deleteState.success ? (
            <Alert tone="success">{deleteState.success}</Alert>
          ) : null}
        </form>
      ) : null}
    </div>
  );
}
