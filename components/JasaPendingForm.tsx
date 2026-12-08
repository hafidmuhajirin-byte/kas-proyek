"use client";

import { useActionState, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createJasaPendingAction } from "@/lib/actions/owner-approval";
import { RupiahInput } from "@/components/RupiahInput";
import {
  Alert,
  Field,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from "@/components/ui";
import { formatRupiah, parseRupiahInput } from "@/lib/money";
import {
  JASA_LABELS,
  jasaWarnings,
  type JasaKind,
  type JasaLine,
} from "@/lib/lpj/jasa-shared";
import type { FormState } from "@/lib/actions/projects";

export type JasaCategoryOption = { id: string; kind: JasaKind; name: string };

export function JasaPendingForm({
  projectId,
  categories,
  lines,
  initialKind,
}: {
  projectId: string;
  categories: JasaCategoryOption[];
  lines: Record<JasaKind, JasaLine>;
  /** Dari tombol "Bayar" di kartu Dana jasa: form terbuka dengan jasa ini. */
  initialKind?: JasaKind;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(!!initialKind);
  const [categoryId, setCategoryId] = useState(
    categories.find((c) => c.kind === initialKind)?.id ?? categories[0]?.id ?? "",
  );
  const [amountText, setAmountText] = useState("");
  const [formKey, setFormKey] = useState(0);
  const [state, action, pending] = useActionState(
    async (prev: FormState, fd: FormData): Promise<FormState> => {
      const res = await createJasaPendingAction(prev, fd);
      if (res.success) {
        setFormKey((k) => k + 1);
        setAmountText("");
        router.refresh();
      }
      return res;
    },
    {},
  );

  const category = categories.find((c) => c.id === categoryId);
  const line = category ? lines[category.kind] : undefined;
  const sisa = line?.spk != null ? line.spk - line.paid - line.pending : null;
  const amount = parseRupiahInput(amountText);
  const warnings = useMemo(
    () => (line && amount > 0 ? jasaWarnings(line, amount) : []),
    [line, amount],
  );

  if (!open) {
    return (
      <button type="button" className={btnSecondaryClass} onClick={() => setOpen(true)}>
        + Bayar jasa
      </button>
    );
  }

  return (
    <form
      key={formKey}
      id="bayar-jasa"
      action={action}
      className="scroll-mt-20 space-y-3 rounded-xl border border-[var(--line-soft)] bg-[var(--surface)] p-4"
      onInput={(e) => {
        const t = e.target as HTMLInputElement;
        if (t.name === "amount") setAmountText(t.value);
      }}
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="font-medium text-[var(--ink)]">Bayar jasa</h3>
          <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
            Langsung masuk LPJ dan menunggu persetujuan Owner. Kas Besar dan dana
            Mandor belum berubah sampai Owner menyetujui.
          </p>
        </div>
        <button type="button" className="text-xs text-[var(--ink-muted)] underline" onClick={() => setOpen(false)}>
          Tutup
        </button>
      </div>
      <input type="hidden" name="projectId" value={projectId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Jenis jasa" htmlFor="jasa-category">
          <select
            id="jasa-category"
            name="categoryId"
            className={inputClass}
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            required
          >
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {JASA_LABELS[c.kind]} — {c.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Tanggal" htmlFor="jasa-date">
          <input
            id="jasa-date"
            type="date"
            name="date"
            required
            defaultValue={new Date().toISOString().slice(0, 10)}
            className={inputClass}
          />
        </Field>
        <Field label="Nominal" htmlFor="jasa-amount">
          <RupiahInput
            id="jasa-amount"
            name="amount"
            required
            defaultValue={sisa != null && sisa > 0 ? sisa : 0}
            key={categoryId}
          />
        </Field>
        <Field label="Keterangan (opsional)" htmlFor="jasa-desc">
          <input
            id="jasa-desc"
            name="description"
            placeholder={category?.name ?? ""}
            className={inputClass}
          />
        </Field>
        <Field label="Bukti (opsional)" htmlFor="jasa-proof">
          <input
            id="jasa-proof"
            type="file"
            name="proof"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="block w-full text-sm"
          />
        </Field>
      </div>
      {line ? (
        <p className="text-xs text-[var(--ink-muted)]">
          {line.spk == null
            ? "SPK jasa ini belum diisi."
            : `SPK ${formatRupiah(line.spk)} · sudah dibayar ${formatRupiah(line.paid)}${line.pending ? ` · menunggu ${formatRupiah(line.pending)}` : ""} · sisa ${formatRupiah(Math.max(0, sisa ?? 0))}`}
        </p>
      ) : null}
      {warnings.length ? (
        <ul className="space-y-0.5 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          {warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      ) : null}
      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.success ? <Alert tone="success">{state.success}</Alert> : null}
      <button type="submit" className={btnPrimaryClass} disabled={pending || categories.length === 0}>
        {pending ? "Menyimpan…" : "Simpan (menunggu persetujuan Owner)"}
      </button>
    </form>
  );
}
