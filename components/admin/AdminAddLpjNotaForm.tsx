"use client";

import { useActionState, useRef, useState } from "react";
import { createAdminLpjNotaAction } from "@/lib/actions/admin-lpj-nota";
import { ProofCapture } from "@/components/ProofCapture";
import { RupiahInput } from "@/components/RupiahInput";
import {
  Alert,
  btnPrimaryClass,
  btnSecondaryClass,
  Field,
  inputClass,
} from "@/components/ui";
import type { ReceiptOcrSuggestion } from "@/lib/receipt-ocr";
import { formatNumberId } from "@/lib/money";
import { pickDefaultDisbursement } from "@/lib/mandor-pencairan-shared";
import type { FormState } from "@/lib/actions/projects";
import type { MaterialOption } from "@/lib/material-nota-generator";
import { AdminMaterialNotaGenerator } from "@/components/admin/AdminMaterialNotaGenerator";

export type AdminLpjCategoryOption = { id: string; name: string };
export type AdminLpjDisbursementOption = {
  id: string;
  label: string;
  /** yyyy-MM-dd */
  date: string;
  remaining: number;
};
export type AdminLpjMandorOption = { id: string; name: string };
export type AdminLpjCashSourceOption = {
  id: string;
  name: string;
  isCash: boolean;
};

export function AdminAddLpjNotaForm({
  projectId,
  categories,
  materials,
  defaultDate,
  defaultAmount,
  standalone = false,
  disbursementOptions = [],
  mandorOptions = [],
  cashSourceOptions = [],
  ownerPaidNeedsApproval = false,
}: {
  projectId: string;
  categories: AdminLpjCategoryOption[];
  materials: MaterialOption[];
  /** Acuan dari Progres Fisik (yyyy-MM-dd). */
  defaultDate?: string;
  defaultAmount?: number;
  standalone?: boolean;
  disbursementOptions?: AdminLpjDisbursementOption[];
  mandorOptions?: AdminLpjMandorOption[];
  cashSourceOptions?: AdminLpjCashSourceOption[];
  /** AdminOK: "Dibayar Owner" menunggu persetujuan Owner (tanpa pilih sumber kas). */
  ownerPaidNeedsApproval?: boolean;
}) {
  const [realNota, setRealNota] = useState(false);
  const [payer, setPayer] = useState<"OWNER" | "MANDOR">("OWNER");
  const [date, setDate] = useState(
    () => defaultDate || new Date().toISOString().slice(0, 10),
  );
  const [pickedDisbursementId, setPickedDisbursementId] = useState<string | null>(null);
  const disbursementId =
    pickedDisbursementId ?? pickDefaultDisbursement(disbursementOptions, date)?.id ?? "";
  const defaultCashSourceId =
    cashSourceOptions.find((c) => c.name.trim().toLowerCase() === "kas tunai")?.id ??
    cashSourceOptions.find((c) => c.isCash)?.id ??
    cashSourceOptions[0]?.id ??
    "";
  const realNotaTouchedRef = useRef(false);
  function autoRealNota(hasProof: boolean) {
    if (!realNotaTouchedRef.current) setRealNota(hasProof);
  }
  const hasAcuan = !!defaultDate || (defaultAmount ?? 0) > 0;
  const [open, setOpen] = useState(hasAcuan);
  const [mode, setMode] = useState<"generate" | "manual">(hasAcuan ? "manual" : "generate");
  const defaultCategoryId =
    categories.find((c) => c.name === "Belanja Mandor")?.id ?? categories[0]?.id ?? "";
  /** iOS Safari: inject bukti ke FormData (input tersembunyi sering kosong). */
  const proofFileRef = useRef<File | null>(null);
  const [state, action, pending] = useActionState(
    async (prev: FormState, formData: FormData): Promise<FormState> => {
      const proof = proofFileRef.current;
      if (proof && proof.size > 0) {
        formData.set("proof", proof, proof.name || "bukti.jpg");
      }
      return createAdminLpjNotaAction(prev, formData);
    },
    {},
  );
  const [amountKey, setAmountKey] = useState(0);
  const [amountDefault, setAmountDefault] = useState(defaultAmount ?? 0);

  function applyOcr(s: ReceiptOcrSuggestion) {
    if (s.amount != null && s.amount > 0) {
      setAmountDefault(s.amount);
      setAmountKey((k) => k + 1);
    }
  }

  if (!open) {
    return (
      <div className="mb-4">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className={btnSecondaryClass}
        >
          + Tambah nota Admin LPJ
        </button>
      </div>
    );
  }

  const header = (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h3 className="font-medium text-[var(--ink)]">Tambah nota Admin LPJ</h3>
        <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
          Masuk LPJ dengan nilai penuh; di Owner tampil Rp 0 (tidak menambah
          Total bukti / Ringkasan dana). Bukti tidak wajib.
        </p>
        <div className="mt-2 flex gap-4 text-sm">
          <button
            type="button"
            onClick={() => setMode("generate")}
            className={mode === "generate" ? "font-medium text-[var(--accent)] underline" : "text-[var(--ink-muted)]"}
          >
            Generate dari referensi material
          </button>
          <button
            type="button"
            onClick={() => setMode("manual")}
            className={mode === "manual" ? "font-medium text-[var(--accent)] underline" : "text-[var(--ink-muted)]"}
          >
            Manual satu nota
          </button>
        </div>
      </div>
      <button
        type="button"
        onClick={() => setOpen(false)}
        className="text-xs text-[var(--ink-muted)] underline"
      >
        Tutup
      </button>
    </div>
  );

  if (mode === "generate") {
    return (
      <div className="mb-6 space-y-4 rounded-lg border border-[var(--line)] bg-[var(--paper-tint)]/40 p-4">
        {header}
        <AdminMaterialNotaGenerator
          projectId={projectId}
          categories={categories}
          defaultCategoryId={defaultCategoryId}
          materials={materials}
        />
      </div>
    );
  }

  return (
    <form
      action={action}
      className="mb-6 space-y-4 rounded-lg border border-[var(--line)] bg-[var(--paper-tint)]/40 p-4"
    >
      {header}

      {state.error ? <Alert>{state.error}</Alert> : null}
      {state.success ? (
        <Alert tone="success">{state.success}</Alert>
      ) : null}

      <input type="hidden" name="projectId" value={projectId} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Tanggal" htmlFor="admin-lpj-date">
          <input
            id="admin-lpj-date"
            name="date"
            type="date"
            className={inputClass}
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>

        <Field label="Nominal (nilai LPJ)" htmlFor="admin-lpj-amount">
          <RupiahInput
            key={amountKey}
            id="admin-lpj-amount"
            name="amount"
            defaultValue={amountDefault}
            required
            placeholder={formatNumberId(0)}
          />
        </Field>
      </div>

      <Field label="Uraian" htmlFor="admin-lpj-description">
        <input
          id="admin-lpj-description"
          name="description"
          type="text"
          className={inputClass}
          required
          placeholder="Contoh: Belanja semen toko X"
        />
      </Field>

      <Field label="Kategori" htmlFor="admin-lpj-category">
        <select
          id="admin-lpj-category"
          name="categoryId"
          className={inputClass}
          required
          defaultValue={defaultCategoryId}
        >
          {categories.length === 0 ? (
            <option value="" disabled>
              Belum ada kategori
            </option>
          ) : (
            categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))
          )}
        </select>
      </Field>

      <label className="flex items-center gap-2 text-sm text-[var(--ink)]">
        <input
          type="checkbox"
          name="isMaterialAlam"
          className="rounded border-[var(--line)]"
        />
        Material alam (bebas PPN/PPh)
      </label>

      <Field label="Bukti (opsional)">
        <ProofCapture
          onApplySuggestion={applyOcr}
          onFileChange={(f) => {
            proofFileRef.current = f;
            autoRealNota(!!f && f.size > 0);
          }}
        />
      </Field>

      <Field label="Atau URL bukti" htmlFor="admin-lpj-proof-url">
        <input
          id="admin-lpj-proof-url"
          name="proofUrl"
          type="text"
          className={inputClass}
          placeholder="https://… atau /uploads/…"
          onChange={(e) => {
            if (!proofFileRef.current) autoRealNota(e.target.value.trim() !== "");
          }}
        />
      </Field>

      <div className="space-y-2 rounded-lg border border-[var(--line)] bg-[var(--card)] px-3 py-2">
        <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
          <input
            type="checkbox"
            name="isRealNota"
            checked={realNota}
            onChange={(e) => {
              realNotaTouchedRef.current = true;
              setRealNota(e.target.checked);
            }}
            className="rounded border-[var(--line)]"
          />
          Nota asli (potong kas)
        </label>
        <p className="text-xs text-[var(--ink-muted)]">
          {standalone
            ? "Nota asli yang terselip dari Mandor — memotong saldo kas proyek."
            : ownerPaidNeedsApproval
              ? "Nota asli — dibayar Owner (menunggu persetujuan Owner) atau dari dana Mandor (potong sisa pencairan)."
              : "Nota asli — dibayar Owner langsung (potong kas Owner) atau dari dana Mandor (potong sisa pencairan)."}{" "}
          Tanpa centang: hanya masuk LPJ.
        </p>
        {realNota && !standalone ? (
          <div className="space-y-3 border-t border-[var(--line)] pt-2">
            <div className="flex flex-wrap gap-4 text-sm text-[var(--ink)]">
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="payer"
                  value="OWNER"
                  checked={payer === "OWNER"}
                  onChange={() => setPayer("OWNER")}
                />
                Dibayar Owner
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="radio"
                  name="payer"
                  value="MANDOR"
                  checked={payer === "MANDOR"}
                  onChange={() => setPayer("MANDOR")}
                />
                Dari dana Mandor
              </label>
            </div>

            {payer === "OWNER" && ownerPaidNeedsApproval ? (
              <p className="text-xs text-[var(--ink-muted)]">
                Nota langsung masuk LPJ dan menunggu persetujuan Owner. Owner
                memilih dibayar dari Kas Besar atau dari dana Mandor — sebelum
                disetujui, kas dan dana Mandor belum berubah.
              </p>
            ) : payer === "OWNER" ? (
              <>
                <p className="text-xs text-[var(--ink-muted)]">
                  Otomatis dicatat seperti Owner transfer ke Mandor lalu Mandor
                  belanja: kas Owner terpotong sebesar nota, sisa dana Mandor
                  tetap.
                </p>
                {mandorOptions.length === 0 ? (
                  <p className="text-xs text-rose-800">
                    Belum ada Mandor yang ditugaskan ke proyek ini.
                  </p>
                ) : mandorOptions.length === 1 ? (
                  <>
                    <input type="hidden" name="payMandorId" value={mandorOptions[0]!.id} />
                    <p className="text-xs text-[var(--ink)]">
                      Mandor: <strong>{mandorOptions[0]!.name}</strong>
                    </p>
                  </>
                ) : (
                  <Field label="Mandor" htmlFor="admin-lpj-pay-mandor">
                    <select
                      id="admin-lpj-pay-mandor"
                      name="payMandorId"
                      className={inputClass}
                      required
                      defaultValue=""
                    >
                      <option value="" disabled>
                        Pilih Mandor…
                      </option>
                      {mandorOptions.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </Field>
                )}
                <Field label="Sumber kas Owner" htmlFor="admin-lpj-pay-source">
                  <select
                    id="admin-lpj-pay-source"
                    name="payCashSourceId"
                    className={inputClass}
                    required
                    defaultValue={defaultCashSourceId}
                  >
                    {cashSourceOptions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </>
            ) : disbursementOptions.length === 0 ? (
              <p className="text-xs text-rose-800">
                Belum ada pencairan Mandor di proyek ini — pilih &quot;Dibayar Owner&quot;.
              </p>
            ) : (
              <Field label="Pencairan Mandor" htmlFor="admin-lpj-disbursement">
                <select
                  id="admin-lpj-disbursement"
                  name="linkedMandorDisbursementId"
                  className={inputClass}
                  required
                  value={disbursementId}
                  onChange={(e) => setPickedDisbursementId(e.target.value)}
                >
                  {disbursementOptions.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </select>
                {pickedDisbursementId == null ? (
                  <p className="mt-1 text-xs text-[var(--ink-muted)]">
                    Dipilih otomatis — pencairan terakhir sebelum tanggal nota
                    yang masih ada sisa. Bisa diganti.
                  </p>
                ) : null}
              </Field>
            )}
          </div>
        ) : null}
      </div>

      <button
        type="submit"
        className={btnPrimaryClass}
        disabled={pending || categories.length === 0}
      >
        {pending
          ? "Menyimpan…"
          : realNota
            ? !standalone && payer === "OWNER"
              ? ownerPaidNeedsApproval
                ? "Simpan nota (menunggu persetujuan Owner)"
                : "Simpan nota (dibayar Owner)"
              : "Simpan nota asli"
            : "Simpan nota Admin LPJ"}
      </button>
    </form>
  );
}
