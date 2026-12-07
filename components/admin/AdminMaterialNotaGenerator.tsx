"use client";

import { useActionState, useRef, useState } from "react";
import { createAdminLpjNotasBatchAction } from "@/lib/actions/admin-lpj-nota";
import {
  MATERIAL_KIND_LABELS,
  type MatItem,
  type MatNota,
  type MaterialKind,
  type MaterialOption,
  emptyMatItem,
  emptyMatNota,
  generateMaterialNotas,
  isValidMatItem,
  matNotaDescription,
  notaTotal,
  rerollMatItem,
  rerollMatNota,
  suggestNotaCount,
} from "@/lib/material-nota-generator";
import { addDaysIso, itemAmount } from "@/lib/nota-draft-utils";
import { Alert, btnPrimaryClass, inputClass } from "@/components/ui";
import { formatNumberId, formatRupiah, parseRupiahInput } from "@/lib/money";
import type { AdminLpjCategoryOption } from "@/components/admin/AdminAddLpjNotaForm";
import type { FormState } from "@/lib/actions/projects";

const KINDS = Object.keys(MATERIAL_KIND_LABELS) as MaterialKind[];

export function AdminMaterialNotaGenerator({
  projectId,
  categories,
  defaultCategoryId,
  materials,
}: {
  projectId: string;
  categories: AdminLpjCategoryOption[];
  defaultCategoryId: string;
  materials: MaterialOption[];
}) {
  const today = new Date().toISOString().slice(0, 10);
  const datalistId = `mat-ref-${projectId}`;
  const byName = new Map(materials.map((m) => [m.name.toLowerCase(), m]));
  const proofRef = useRef<HTMLInputElement>(null);

  const [notas, setNotas] = useState<MatNota[]>([]);
  const [descEdits, setDescEdits] = useState<Record<string, string>>({});
  const [target, setTarget] = useState("");
  const [maxPerNota, setMaxPerNota] = useState(formatNumberId(5_000_000));
  const [count, setCount] = useState(1);
  const [countTouched, setCountTouched] = useState(false);
  const [minItems, setMinItems] = useState(2);
  const [maxItems, setMaxItems] = useState(5);
  const [dateMode, setDateMode] = useState<"range" | "list">("range");
  const [startDate, setStartDate] = useState(addDaysIso(today, -14));
  const [endDate, setEndDate] = useState(today);
  const [dateList, setDateList] = useState<string[]>([today]);
  const [kind, setKind] = useState<MaterialKind>("BANGUNAN");
  const [preferFrequent, setPreferFrequent] = useState(true);
  const [state, action, pending] = useActionState(
    async (prev: FormState, formData: FormData): Promise<FormState> => {
      const result = await createAdminLpjNotasBatchAction(prev, formData);
      if (result.success) {
        setNotas([]);
        setDescEdits({});
        if (proofRef.current) proofRef.current.value = "";
      }
      return result;
    },
    {},
  );

  const targetN = parseRupiahInput(target);
  const maxN = parseRupiahInput(maxPerNota);
  const randomOpts = { kind, preferFrequent };

  const payload = notas
    .map((n) => {
      const items = n.items.filter(isValidMatItem).map(({ label, qty, unit, price, alam }) => ({
        label,
        qty,
        unit,
        price,
        alam,
      }));
      return {
        date: n.date,
        recipient: n.recipient,
        categoryId: n.categoryId,
        description: descEdits[n.key]?.trim() || matNotaDescription({ recipient: n.recipient, items: n.items.filter(isValidMatItem) }),
        items,
      };
    })
    .filter((n) => n.items.length > 0 && n.date);
  const total = notas.reduce((s, n) => s + notaTotal(n), 0);
  const itemCount = payload.reduce((s, n) => s + n.items.length, 0);
  const diff = targetN > 0 ? total - targetN : 0;
  const overMax = maxN > 0 ? notas.filter((n) => notaTotal(n) > maxN).length : 0;

  function onTargetOrMaxChange(nextTarget: number, nextMax: number) {
    if (!countTouched) setCount(suggestNotaCount(nextTarget, nextMax));
  }

  function updateNota(key: string, patch: Partial<MatNota>) {
    setNotas((prev) => prev.map((n) => (n.key === key ? { ...n, ...patch } : n)));
  }

  function updateItem(notaKey: string, itemKey: string, patch: Partial<MatItem>) {
    setNotas((prev) =>
      prev.map((n) =>
        n.key === notaKey
          ? { ...n, items: n.items.map((it) => (it.key === itemKey ? { ...it, ...patch } : it)) }
          : n,
      ),
    );
  }

  function generate() {
    setNotas((prev) =>
      generateMaterialNotas(prev, materials, {
        ...randomOpts,
        target: targetN,
        maxPerNota: maxN,
        count,
        itemsPerNota: [minItems, maxItems],
        dateMode,
        startDate,
        endDate,
        dates: dateList,
        categoryId: defaultCategoryId,
      }),
    );
  }

  const noMaterials = materials.length === 0;

  return (
    <div className="space-y-3">
      <datalist id={datalistId}>
        {materials.map((m) => (
          <option key={m.key} value={m.name} />
        ))}
      </datalist>

      {noMaterials ? (
        <Alert>
          Belum ada referensi material — Owner dapat mengunggah di menu Referensi Material. Item tetap
          bisa diketik manual.
        </Alert>
      ) : null}

      <div className="space-y-2 rounded-lg border border-[var(--line-soft)] bg-[var(--card)]/60 p-3">
        <p className="text-xs font-medium text-[var(--ink)]">Rekomendasi acak dari referensi material</p>
        <div className="grid gap-2 sm:grid-cols-3 lg:grid-cols-4">
          <label className="block text-xs">
            <span className="mb-1 block text-[var(--ink-faint)]">Target total</span>
            <input
              inputMode="numeric"
              value={target}
              placeholder="0"
              onChange={(e) => {
                setTarget(e.target.value);
                onTargetOrMaxChange(parseRupiahInput(e.target.value), maxN);
              }}
              onBlur={() => targetN && setTarget(formatNumberId(targetN))}
              className={inputClass}
            />
          </label>
          <label className="block text-xs">
            <span className="mb-1 block text-[var(--ink-faint)]">Maksimal per nota</span>
            <input
              inputMode="numeric"
              value={maxPerNota}
              onChange={(e) => {
                setMaxPerNota(e.target.value);
                onTargetOrMaxChange(targetN, parseRupiahInput(e.target.value));
              }}
              onBlur={() => maxN && setMaxPerNota(formatNumberId(maxN))}
              className={inputClass}
            />
          </label>
          <label className="block text-xs">
            <span className="mb-1 block text-[var(--ink-faint)]">Jumlah nota</span>
            <input
              type="number"
              min={1}
              value={count}
              onChange={(e) => {
                setCountTouched(true);
                setCount(Math.max(1, Number(e.target.value) || 1));
              }}
              className={inputClass}
            />
          </label>
          <div className="block text-xs">
            <span className="mb-1 block text-[var(--ink-faint)]">Item per nota</span>
            <div className="flex items-center gap-1">
              <input
                type="number"
                min={1}
                aria-label="Item per nota minimal"
                value={minItems}
                onChange={(e) => setMinItems(Math.max(1, Number(e.target.value) || 1))}
                className={inputClass}
              />
              <span className="text-[var(--ink-faint)]">–</span>
              <input
                type="number"
                min={minItems}
                aria-label="Item per nota maksimal"
                value={maxItems}
                onChange={(e) => setMaxItems(Math.max(1, Number(e.target.value) || 1))}
                className={inputClass}
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--ink-muted)]">
          <span className="text-[var(--ink-faint)]">Jenis:</span>
          {KINDS.map((k) => (
            <label key={k} className="flex items-center gap-1">
              <input type="radio" checked={kind === k} onChange={() => setKind(k)} />
              {MATERIAL_KIND_LABELS[k]}
            </label>
          ))}
          <label className="flex items-center gap-1">
            <input
              type="checkbox"
              checked={preferFrequent}
              onChange={(e) => setPreferFrequent(e.target.checked)}
            />
            Utamakan yang sering dipakai
          </label>
        </div>

        <div className="space-y-1.5 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[var(--ink-muted)]">
            <span className="text-[var(--ink-faint)]">Tanggal:</span>
            <label className="flex items-center gap-1">
              <input type="radio" checked={dateMode === "range"} onChange={() => setDateMode("range")} />
              Rentang (acak, tanpa Minggu)
            </label>
            <label className="flex items-center gap-1">
              <input type="radio" checked={dateMode === "list"} onChange={() => setDateMode("list")} />
              Pilih tanggal tertentu
            </label>
          </div>
          {dateMode === "range" ? (
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="date"
                aria-label="Dari tanggal"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className={`${inputClass} w-auto`}
              />
              <span className="text-[var(--ink-faint)]">s/d</span>
              <input
                type="date"
                aria-label="Sampai tanggal"
                value={endDate}
                min={startDate}
                onChange={(e) => setEndDate(e.target.value)}
                className={`${inputClass} w-auto`}
              />
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              {dateList.map((d, i) => (
                <span key={i} className="flex items-center gap-1">
                  <input
                    type="date"
                    aria-label={`Tanggal ${i + 1}`}
                    value={d}
                    onChange={(e) =>
                      setDateList((prev) => prev.map((x, j) => (j === i ? e.target.value : x)))
                    }
                    className={`${inputClass} w-auto`}
                  />
                  <button
                    type="button"
                    className="text-rose-700 underline disabled:opacity-40"
                    disabled={dateList.length <= 1}
                    onClick={() => setDateList((prev) => prev.filter((_, j) => j !== i))}
                  >
                    ×
                  </button>
                </span>
              ))}
              <button
                type="button"
                className="text-[var(--accent)] underline"
                onClick={() => setDateList((prev) => [...prev, prev.at(-1) ?? today])}
              >
                + Tanggal
              </button>
              <span className="text-[11px] text-[var(--ink-faint)]">
                Nota dibagi bergiliran ke tanggal-tanggal ini.
              </span>
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={generate}
          disabled={noMaterials || targetN <= 0}
          className="rounded-md border border-[var(--accent)]/40 bg-[var(--card)] px-3 py-1.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--paper-tint)] disabled:opacity-50"
        >
          Rekomendasikan acak
        </button>
        <p className="text-[11px] text-[var(--ink-faint)]">
          Harga acuan: 60% harga terbaru + 40% harga di proyek ini. Nota terkunci tidak ikut diganti.
          Semua isian tetap bisa diedit atau diketik manual.
        </p>
      </div>

      <form action={action} className="space-y-3">
        <input type="hidden" name="projectId" value={projectId} />
        <input type="hidden" name="notas" value={JSON.stringify(payload)} />

        {notas.map((n, nIdx) => {
          const sub = notaTotal(n);
          const autoDesc = matNotaDescription({ recipient: n.recipient, items: n.items.filter(isValidMatItem) });
          return (
            <div
              key={n.key}
              className={`space-y-2 rounded-lg border p-2.5 ${
                n.locked ? "border-emerald-300 bg-emerald-50/50" : "border-[var(--line-soft)] bg-[var(--card)]/50"
              }`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-[var(--ink)]">Nota {nIdx + 1}</span>
                <input
                  type="date"
                  aria-label={`Tanggal nota ${nIdx + 1}`}
                  value={n.date}
                  onChange={(e) => updateNota(n.key, { date: e.target.value })}
                  className={`${inputClass} w-auto`}
                />
                <input
                  placeholder="Toko / penerima (opsional)"
                  value={n.recipient}
                  onChange={(e) => updateNota(n.key, { recipient: e.target.value })}
                  className={`${inputClass} min-w-36 flex-1`}
                />
                <select
                  aria-label={`Kategori nota ${nIdx + 1}`}
                  value={n.categoryId}
                  onChange={(e) => updateNota(n.key, { categoryId: e.target.value })}
                  className={`${inputClass} w-auto`}
                >
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <div className="flex gap-3 text-[11px]">
                  <button
                    type="button"
                    className="text-[var(--accent)] underline disabled:opacity-40"
                    disabled={n.locked || noMaterials}
                    onClick={() =>
                      setNotas((prev) =>
                        rerollMatNota(prev, n.key, materials, { ...randomOpts, maxPerNota: maxN }),
                      )
                    }
                  >
                    Acak ulang nota
                  </button>
                  <button
                    type="button"
                    className="text-emerald-800 underline"
                    onClick={() => updateNota(n.key, { locked: !n.locked })}
                  >
                    {n.locked ? "Buka kunci" : "Kunci"}
                  </button>
                  <button
                    type="button"
                    className="text-rose-700 underline"
                    onClick={() => setNotas((prev) => prev.filter((x) => x.key !== n.key))}
                  >
                    Hapus nota
                  </button>
                </div>
              </div>

              <input
                aria-label={`Uraian nota ${nIdx + 1}`}
                placeholder={autoDesc || "Uraian nota"}
                value={descEdits[n.key] ?? ""}
                onChange={(e) => setDescEdits((prev) => ({ ...prev, [n.key]: e.target.value }))}
                className={`${inputClass} text-xs`}
              />

              <div className="space-y-1.5">
                {n.items.map((it, iIdx) => (
                  <div
                    key={it.key}
                    className="grid grid-cols-[4.5rem_5rem_1fr] items-center gap-1.5 sm:grid-cols-[1fr_4.5rem_5.5rem_8rem_7rem_3.5rem_auto]"
                  >
                    <input
                      list={datalistId}
                      aria-label={`Material item ${iIdx + 1}`}
                      placeholder="Material (pilih atau ketik manual)"
                      value={it.label}
                      disabled={n.locked}
                      onChange={(e) => {
                        const label = e.target.value;
                        const hit = byName.get(label.toLowerCase());
                        updateItem(
                          n.key,
                          it.key,
                          hit && !it.unit
                            ? { label, unit: hit.unit, qty: Math.max(1, hit.qtyMin), price: hit.price, alam: hit.alam }
                            : hit
                              ? { label, alam: hit.alam }
                              : { label },
                        );
                      }}
                      className={`${inputClass} col-span-3 sm:col-span-1`}
                    />
                    <input
                      type="number"
                      min={0}
                      step="any"
                      aria-label="Volume"
                      value={it.qty}
                      disabled={n.locked}
                      onChange={(e) =>
                        updateItem(n.key, it.key, { qty: Math.max(0, Number(e.target.value) || 0) })
                      }
                      className={inputClass}
                    />
                    <input
                      placeholder="Satuan"
                      value={it.unit}
                      disabled={n.locked}
                      onChange={(e) => updateItem(n.key, it.key, { unit: e.target.value })}
                      className={inputClass}
                    />
                    <input
                      inputMode="numeric"
                      aria-label="Harga satuan"
                      placeholder="Harga satuan"
                      value={it.price ? formatNumberId(it.price) : ""}
                      disabled={n.locked}
                      onChange={(e) =>
                        updateItem(n.key, it.key, { price: parseRupiahInput(e.target.value) })
                      }
                      className={inputClass}
                    />
                    <p className="text-right text-sm tabular-nums text-[var(--ink)]">
                      {formatRupiah(itemAmount(it))}
                    </p>
                    <label className="flex items-center gap-1 text-[11px] text-[var(--ink-muted)]">
                      <input
                        type="checkbox"
                        checked={it.alam}
                        disabled={n.locked}
                        onChange={(e) => updateItem(n.key, it.key, { alam: e.target.checked })}
                      />
                      Alam
                    </label>
                    <div className="col-span-2 flex justify-end gap-3 text-[11px] sm:col-span-1">
                      <button
                        type="button"
                        className="text-[var(--accent)] underline disabled:opacity-40"
                        disabled={n.locked || noMaterials}
                        onClick={() =>
                          setNotas((prev) => rerollMatItem(prev, n.key, it.key, materials, randomOpts))
                        }
                      >
                        Acak ulang
                      </button>
                      <button
                        type="button"
                        className="text-rose-700 underline disabled:opacity-40"
                        disabled={n.locked || n.items.length <= 1}
                        onClick={() =>
                          updateNota(n.key, { items: n.items.filter((x) => x.key !== it.key) })
                        }
                      >
                        Hapus
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  className="text-xs text-[var(--accent)] underline disabled:opacity-40"
                  disabled={n.locked}
                  onClick={() => updateNota(n.key, { items: [...n.items, emptyMatItem()] })}
                >
                  + Item
                </button>
                <p
                  className={`text-xs tabular-nums ${
                    maxN > 0 && sub > maxN ? "text-rose-700" : "text-[var(--ink-muted)]"
                  }`}
                >
                  Subtotal {formatRupiah(sub)}
                  {maxN > 0 && sub > maxN ? ` · melebihi maks ${formatRupiah(maxN)}` : ""}
                </p>
              </div>
            </div>
          );
        })}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            className="text-xs text-[var(--accent)] underline"
            onClick={() =>
              setNotas((prev) => [...prev, emptyMatNota(prev.at(-1)?.date ?? today, defaultCategoryId)])
            }
          >
            + Nota
          </button>
          <p className="text-xs tabular-nums text-[var(--ink-faint)]">
            {payload.length} nota · {itemCount} item · Total {formatRupiah(total)}
            {targetN > 0 ? (
              <>
                {" "}
                · Target {formatRupiah(targetN)} ·{" "}
                <span className={diff === 0 ? "text-emerald-800" : "text-amber-800"}>
                  {diff === 0 ? "pas" : diff < 0 ? `kurang ${formatRupiah(-diff)}` : `lebih ${formatRupiah(diff)}`}
                </span>
              </>
            ) : null}
            {overMax > 0 ? <span className="text-rose-700"> · {overMax} nota melebihi maks</span> : null}
          </p>
        </div>

        <label className="block text-xs">
          <span className="mb-1 block text-[var(--ink-faint)]">
            Bukti (opsional, dipakai untuk semua nota di atas)
          </span>
          <input
            ref={proofRef}
            name="proof"
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className={inputClass}
          />
        </label>

        {state.error ? <Alert>{state.error}</Alert> : null}
        {state.success ? <Alert tone="success">{state.success}</Alert> : null}

        <button type="submit" className={btnPrimaryClass} disabled={pending || payload.length === 0}>
          {pending ? "Menyimpan..." : `Simpan ${payload.length} nota Admin LPJ`}
        </button>
      </form>
    </div>
  );
}
