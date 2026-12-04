"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  deleteMandorNotaAction,
  ownerPayAdminLpjAsMandorAction,
  updateMandorNotaAmountAction,
} from "@/lib/actions/mandor-nota-admin";
import type { FormState } from "@/lib/actions/projects";
import { formatNumberId, formatRupiah } from "@/lib/money";
import { Alert, btnPrimaryClass, btnSecondaryClass } from "@/components/ui";

type MenuAction = "edit" | "delete" | "ownerPay" | null;

export type OwnerPayOption = { id: string; name: string };

export function MandorNotaAdminTools({
  parentId,
  mandorTotal,
  locked,
  isAdminLpjNota = false,
  ownerApprovalPending = false,
  isOwner = false,
  mandors = [],
  cashSources = [],
}: {
  parentId: string;
  mandorTotal: number;
  locked: boolean;
  isAdminLpjNota?: boolean;
  ownerApprovalPending?: boolean;
  isOwner?: boolean;
  mandors?: OwnerPayOption[];
  cashSources?: OwnerPayOption[];
  /** @deprecated unused — bayar Owner selalu dari sumber kas channel */
  standaloneBookkeeping?: boolean;
}) {
  const router = useRouter();
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [active, setActive] = useState<MenuAction>(null);
  const [amountInput, setAmountInput] = useState(formatNumberId(mandorTotal));
  const [confirmText, setConfirmText] = useState("");
  const [mandorId, setMandorId] = useState(mandors[0]?.id ?? "");
  const [cashSourceId, setCashSourceId] = useState(cashSources[0]?.id ?? "");
  const [settleMode, setSettleMode] = useState<"MANDOR" | "OWNER_DIRECT">(
    "OWNER_DIRECT",
  );

  const [editState, editAction, editPending] = useActionState(
    updateMandorNotaAmountAction,
    {} as FormState,
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteMandorNotaAction,
    {} as FormState,
  );
  const [payState, payAction, payPending] = useActionState(
    ownerPayAdminLpjAsMandorAction,
    {} as FormState,
  );

  const eligibleOwnerPay = isAdminLpjNota || ownerApprovalPending;
  const canOwnerPay =
    isOwner && eligibleOwnerPay && cashSources.length > 0;
  const mandorModeOk = settleMode === "OWNER_DIRECT" || mandors.length > 0;
  const showMenu = !locked || canOwnerPay;
  const showLockedOnly = locked && !canOwnerPay;

  useEffect(() => {
    setAmountInput(formatNumberId(mandorTotal));
  }, [mandorTotal]);

  useEffect(() => {
    if (!mandorId && mandors[0]?.id) setMandorId(mandors[0].id);
  }, [mandors, mandorId]);

  useEffect(() => {
    if (!cashSourceId && cashSources[0]?.id) setCashSourceId(cashSources[0].id);
  }, [cashSources, cashSourceId]);

  useEffect(() => {
    if (editState.success || deleteState.success || payState.success) {
      router.refresh();
      if (deleteState.success) {
        setActive(null);
        setConfirmText("");
      }
      if (editState.success || payState.success) {
        setActive(null);
      }
    }
  }, [editState.success, deleteState.success, payState.success, router]);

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

  if (showLockedOnly) {
    return (
      <span className="text-[10px] text-[var(--ink-faint)]">
        Buka ulang untuk ubah/hapus
      </span>
    );
  }

  const payForm =
    active === "ownerPay" && canOwnerPay ? (
      <form
        action={payAction}
        className="absolute right-0 z-30 mt-1 w-80 max-w-[calc(100vw-2rem)] space-y-2 rounded-md border border-[var(--line)] bg-white p-3 shadow-md"
      >
        <input type="hidden" name="parentId" value={parentId} />
        <input type="hidden" name="settleMode" value={settleMode} />
        <p className="text-xs font-medium text-[var(--ink)]">
          Bayar dari kas Owner
        </p>
        <div className="space-y-1 text-[10px] text-[var(--ink-muted)]">
          <label className="flex items-start gap-2">
            <input
              type="radio"
              className="mt-0.5"
              checked={settleMode === "OWNER_DIRECT"}
              onChange={() => setSettleMode("OWNER_DIRECT")}
            />
            <span>
              <span className="font-medium text-[var(--ink)]">
                Belanja Owner (material)
              </span>
              {" — "}
              potong kas {formatRupiah(mandorTotal)}, Mandor tidak berubah
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="radio"
              className="mt-0.5"
              checked={settleMode === "MANDOR"}
              onChange={() => setSettleMode("MANDOR")}
              disabled={mandors.length === 0}
            />
            <span>
              <span className="font-medium text-[var(--ink)]">Lewat Mandor</span>
              {" — "}
              potong kas + bukti Mandor (sisa Mandor net-zero)
            </span>
          </label>
        </div>
        {settleMode === "MANDOR" ? (
          <label className="block text-[10px] text-[var(--ink-muted)]">
            Mandor
            <select
              name="mandorId"
              value={mandorId}
              onChange={(e) => setMandorId(e.target.value)}
              className="mt-0.5 w-full rounded border border-[var(--line)] px-2 py-1.5 text-sm"
              required
            >
              {mandors.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <input type="hidden" name="mandorId" value="" />
        )}
        <label className="block text-[10px] text-[var(--ink-muted)]">
          Sumber kas
          <select
            name="cashSourceId"
            value={cashSourceId}
            onChange={(e) => setCashSourceId(e.target.value)}
            className="mt-0.5 w-full rounded border border-[var(--line)] px-2 py-1.5 text-sm"
            required
          >
            {cashSources.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <div className="flex gap-2">
          <button
            type="submit"
            disabled={payPending || !mandorModeOk}
            className={`${btnPrimaryClass} min-h-9 flex-1 px-3 py-1.5 text-xs disabled:opacity-60`}
          >
            {payPending ? "…" : "Bayar"}
          </button>
          <button
            type="button"
            className="text-xs text-[var(--ink-muted)] underline"
            onClick={() => setActive(null)}
          >
            Batal
          </button>
        </div>
        {payState.error ? <Alert>{payState.error}</Alert> : null}
        {payState.success ? (
          <Alert tone="success">{payState.success}</Alert>
        ) : null}
      </form>
    ) : null;

  return (
    <div className="relative flex shrink-0 items-center gap-1.5" ref={menuRef}>
      {canOwnerPay ? (
        <button
          type="button"
          className={`${btnPrimaryClass} min-h-8 px-2.5 py-1 text-[11px]`}
          onClick={() => {
            setActive("ownerPay");
            setMenuOpen(false);
          }}
        >
          Bayar dari kas Owner
        </button>
      ) : null}

      {showMenu ? (
        <button
          type="button"
          className="rounded border border-[var(--line)] px-2 py-0.5 text-xs text-[var(--ink-muted)] hover:bg-[var(--paper-tint)]"
          onClick={() => setMenuOpen((v) => !v)}
          aria-expanded={menuOpen}
          aria-haspopup="menu"
        >
          ⋯
        </button>
      ) : null}

      {menuOpen ? (
        <div
          role="menu"
          className="absolute right-0 top-full z-40 mt-1 min-w-[11rem] rounded-md border border-[var(--line)] bg-white py-1 shadow-md"
        >
          {canOwnerPay ? (
            <button
              type="button"
              role="menuitem"
              className="block w-full px-3 py-1.5 text-left text-xs hover:bg-[var(--paper-tint)]"
              onClick={() => {
                setActive("ownerPay");
                setMenuOpen(false);
              }}
            >
              Bayar dari kas Owner
            </button>
          ) : null}
          {!locked ? (
            <>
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
            </>
          ) : null}
          {locked && canOwnerPay ? (
            <p className="border-t border-[var(--line-soft)] px-3 py-1.5 text-[10px] text-[var(--ink-faint)]">
              Ubah/hapus: buka ulang dulu
            </p>
          ) : null}
        </div>
      ) : null}

      {payForm}

      {active === "edit" && !locked ? (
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

      {active === "delete" && !locked ? (
        <form
          action={deleteAction}
          className="absolute right-0 z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] space-y-2 rounded-md border border-rose-200 bg-white p-3 shadow-md"
        >
          <input type="hidden" name="parentId" value={parentId} />
          <p className="text-xs font-medium text-rose-950">Hapus nota</p>
          <p className="text-[10px] text-rose-900/80">
            Ketik <strong>HAPUS</strong> untuk konfirmasi (
            {formatRupiah(mandorTotal)}).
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
