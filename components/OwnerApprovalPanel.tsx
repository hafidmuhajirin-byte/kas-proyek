"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  approveKasBesarAction,
  approveMandorAction,
  rejectPendingAction,
} from "@/lib/actions/owner-approval";
import { formatRupiah } from "@/lib/money";
import { Alert, btnDangerClass, btnPrimaryClass, inputClass } from "@/components/ui";
import {
  PendingApprovalEdit,
  type CategoryChoice,
} from "@/components/PendingApprovalEdit";
import { jasaKindFromCategoryName } from "@/lib/lpj/jasa-shared";
import { pickDisbursementForAmount } from "@/lib/mandor-pencairan-shared";
import type {
  PendingApprovalRow,
  ProjectApprovalOptions,
} from "@/lib/owner-approval";

export type ApprovalCashSource = { id: string; name: string; balance: number };

const KIND_LABEL = { JASA: "Bayar jasa", NOTA_OWNER: "Nota Dibayar Owner" } as const;

function shortDate(ymd: string) {
  const [y, m, d] = ymd.split("-");
  return `${d}/${m}/${y}`;
}

/** Owner: tinjau pengeluaran AdminOK — dari Kas Besar, dari Mandor, atau tolak. */
function hasKwitansi(r: PendingApprovalRow) {
  const kind = r.kind === "JASA" ? jasaKindFromCategoryName(r.categoryName) : null;
  return kind === "PERENCANAAN" || kind === "PENGAWASAN";
}

export function OwnerApprovalPanel({
  rows,
  options,
  cashSources,
  jasaCategories,
  expenseCategories,
}: {
  rows: PendingApprovalRow[];
  options: Record<string, ProjectApprovalOptions>;
  cashSources: ApprovalCashSource[];
  jasaCategories: CategoryChoice[];
  expenseCategories: CategoryChoice[];
}) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [mode, setMode] = useState<"KAS_BESAR" | "MANDOR">("KAS_BESAR");
  const [notaSettle, setNotaSettle] = useState<"OWNER_DIRECT" | "MANDOR">(
    "OWNER_DIRECT",
  );
  const [cashSourceId, setCashSourceId] = useState(cashSources[0]?.id ?? "");
  const [mandorId, setMandorId] = useState("");
  const [disbursementId, setDisbursementId] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [busy, startTransition] = useTransition();

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.location.hash !== "#menunggu-owner") return;
    const el = document.getElementById("menunggu-owner");
    el?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  const chosen = rows.filter((r) => selected.has(r.id));
  const total = chosen.reduce((s, r) => s + r.amount, 0);
  const single = chosen.length === 1 ? chosen[0]! : null;
  const singleOptions = single ? options[single.projectId] : undefined;
  const source = cashSources.find((c) => c.id === cashSourceId);
  const chosenHasNota = chosen.some((r) => r.kind === "NOTA_OWNER");
  const needsMandorPick =
    mode === "KAS_BESAR" &&
    notaSettle === "MANDOR" &&
    chosenHasNota &&
    single?.kind === "NOTA_OWNER" &&
    (singleOptions?.mandors.length ?? 0) > 1;

  /** Preflight Mandor: simulasi sisa per proyek (urut tanggal seperti server). */
  const mandorBlock = useMemo(() => {
    if (mode !== "MANDOR" || chosen.length === 0) return null;
    const remainingByProject = new Map<
      string,
      { id: string; date: string; remaining: number; label: string }[]
    >();
    const ordered = [...chosen].sort((a, b) => a.date.localeCompare(b.date));
    for (const r of ordered) {
      let opts = remainingByProject.get(r.projectId);
      if (!opts) {
        const src = options[r.projectId]?.disbursements ?? [];
        opts = src.map((d) => ({
          id: d.id,
          date: d.date,
          remaining: d.remaining,
          label: d.label,
        }));
        remainingByProject.set(r.projectId, opts);
      }
      const useManual = chosen.length === 1 && !!disbursementId;
      const picked = useManual
        ? opts.find((o) => o.id === disbursementId)
        : pickDisbursementForAmount(opts, r.date, r.amount);
      if (!picked) {
        if (useManual) {
          return `${r.projectName}: pencairan tidak ditemukan.`;
        }
        if (opts.length === 0) {
          return `${r.projectName}: belum ada pencairan Mandor.`;
        }
        return `${r.projectName}: tidak ada pencairan Mandor dengan sisa ≥ ${formatRupiah(r.amount)}. Ganti ke Kas Besar atau pilih satu catatan + pencairan manual.`;
      }
      if (picked.remaining < r.amount) {
        return `${r.projectName}: sisa pencairan hanya ${formatRupiah(Math.max(0, picked.remaining))}, perlu ${formatRupiah(r.amount)}. Ganti ke Kas Besar atau pilih pencairan lain.`;
      }
      picked.remaining -= r.amount;
    }
    return null;
  }, [mode, chosen, options, disbursementId]);

  const allIds = useMemo(() => rows.map((r) => r.id), [rows]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function run(fn: () => Promise<{ error?: string; success?: string }>) {
    setMessage({});
    startTransition(async () => {
      const res = await fn();
      setMessage(res);
      if (res.success) {
        setSelected(new Set());
        setRejectId(null);
        setReason("");
        router.refresh();
      }
    });
  }

  function approve() {
    const ids = chosen.map((r) => r.id);
    if (mode === "KAS_BESAR") {
      run(() =>
        approveKasBesarAction({
          ids,
          cashSourceId,
          mandorId: needsMandorPick ? mandorId : undefined,
          settleMode: chosenHasNota ? notaSettle : undefined,
        }),
      );
    } else {
      run(() =>
        approveMandorAction({
          ids,
          disbursementId: single && disbursementId ? disbursementId : undefined,
        }),
      );
    }
  }

  return (
    <section
      id="menunggu-owner"
      className="mb-5 scroll-mt-20 rounded-xl border border-amber-300/80 bg-amber-50/70 p-3 sm:p-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-sm font-medium text-amber-950">
            Menunggu persetujuan Owner · {rows.length} catatan ·{" "}
            {formatRupiah(rows.reduce((s, r) => s + r.amount, 0))}
          </h2>
          <p className="mt-0.5 text-xs text-amber-900/75">
            Dicatat AdminOK dan sudah masuk LPJ. Kas Besar dan dana Mandor belum
            berubah sampai disetujui.
          </p>
        </div>
        <label className="flex items-center gap-2 text-xs text-amber-950">
          <input
            type="checkbox"
            checked={selected.size === rows.length && rows.length > 0}
            onChange={(e) => setSelected(e.target.checked ? new Set(allIds) : new Set())}
          />
          Pilih semua
        </label>
      </div>

      <ul className="mt-3 space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="rounded-lg border border-amber-200/80 bg-[var(--card)] px-3 py-2 text-sm">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1"
                checked={selected.has(r.id)}
                onChange={() => toggle(r.id)}
                aria-label={`Pilih ${r.description}`}
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-[var(--ink)]">
                    <span className="mr-1.5 rounded bg-amber-200/70 px-1.5 py-0.5 text-[11px] font-medium text-amber-950">
                      {KIND_LABEL[r.kind]}
                    </span>
                    <span className="font-medium">{r.projectName.toUpperCase()}</span>
                    {" · "}
                    {r.categoryName}
                  </p>
                  <p className="tabular-nums font-medium">{formatRupiah(r.amount)}</p>
                </div>
                <p className="text-xs text-[var(--ink-muted)]">
                  {shortDate(r.date)} · {r.description} · dicatat {r.createdByName}
                  {r.proofUrl ? (
                    <>
                      {" · "}
                      <a href={r.proofUrl} target="_blank" rel="noreferrer" className="text-[var(--accent)] underline">
                        Bukti
                      </a>
                    </>
                  ) : null}
                </p>
                {r.spkInfo ? <p className="text-xs text-[var(--ink-muted)]">{r.spkInfo}</p> : null}
                {r.warnings.length ? (
                  <p className="text-xs text-amber-900">{r.warnings.join(" ")}</p>
                ) : null}
                <div className="mt-1 flex gap-3 text-xs">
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
                    {editId === r.id ? "Batal koreksi" : "Koreksi"}
                  </button>
                  <button
                    type="button"
                    className="text-[var(--rose-ink)] underline"
                    onClick={() => {
                      setRejectId(rejectId === r.id ? null : r.id);
                      setReason("");
                    }}
                  >
                    {rejectId === r.id ? "Batal tolak" : "Tolak"}
                  </button>
                </div>
                {editId === r.id ? (
                  <PendingApprovalEdit
                    row={r}
                    categories={r.kind === "JASA" ? jasaCategories : expenseCategories}
                    onDone={() => setEditId(null)}
                  />
                ) : null}
                {rejectId === r.id ? (
                  <div className="mt-2 flex flex-wrap items-end gap-2 border-t border-[var(--line-soft)] pt-2">
                    <label className="min-w-0 flex-1 text-xs text-[var(--ink-muted)]">
                      Alasan penolakan (dibaca AdminOK)
                      <input
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        className={inputClass}
                        placeholder="Contoh: nominal tidak sesuai kwitansi"
                      />
                    </label>
                    <button
                      type="button"
                      className={btnDangerClass}
                      disabled={busy || !reason.trim()}
                      onClick={() => {
                        if (confirm("Tolak dan hapus catatan ini dari LPJ?")) {
                          run(() => rejectPendingAction(r.id, reason));
                        }
                      }}
                    >
                      Tolak & hapus
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          </li>
        ))}
      </ul>

      {chosen.length ? (
        <div className="sticky bottom-2 mt-3 space-y-2 rounded-lg border border-amber-300 bg-[var(--card)] p-3 shadow-sm">
          <p className="text-sm font-medium text-[var(--ink)]">
            {chosen.length} dipilih · total {formatRupiah(total)}
          </p>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2">
              <input type="radio" checked={mode === "KAS_BESAR"} onChange={() => setMode("KAS_BESAR")} />
              Dari Kas Besar
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" checked={mode === "MANDOR"} onChange={() => setMode("MANDOR")} />
              Dari dana Mandor
            </label>
          </div>
          {mode === "KAS_BESAR" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="text-xs text-[var(--ink-muted)]">
                Sumber kas
                <select value={cashSourceId} onChange={(e) => setCashSourceId(e.target.value)} className={inputClass}>
                  {cashSources.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — saldo {formatRupiah(c.balance)}
                    </option>
                  ))}
                </select>
              </label>
              {chosenHasNota ? (
                <div className="space-y-1 text-xs text-[var(--ink-muted)] sm:col-span-2">
                  <p className="font-medium text-[var(--ink)]">Untuk nota Dibayar Owner</p>
                  <label className="flex items-start gap-2">
                    <input
                      type="radio"
                      className="mt-0.5"
                      checked={notaSettle === "OWNER_DIRECT"}
                      onChange={() => setNotaSettle("OWNER_DIRECT")}
                    />
                    <span>
                      <span className="font-medium text-[var(--ink)]">Belanja Owner (material)</span>
                      {" — "}
                      potong kas, tidak ke Mandor
                    </span>
                  </label>
                  <label className="flex items-start gap-2">
                    <input
                      type="radio"
                      className="mt-0.5"
                      checked={notaSettle === "MANDOR"}
                      onChange={() => setNotaSettle("MANDOR")}
                    />
                    <span>
                      <span className="font-medium text-[var(--ink)]">Lewat Mandor</span>
                      {" — "}
                      pencairan + bukti Mandor (sisa net-zero)
                    </span>
                  </label>
                </div>
              ) : null}
              {needsMandorPick ? (
                <label className="text-xs text-[var(--ink-muted)]">
                  Mandor penerima
                  <select value={mandorId} onChange={(e) => setMandorId(e.target.value)} className={inputClass}>
                    <option value="">Pilih Mandor…</option>
                    {singleOptions!.mandors.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              {source && total > source.balance ? (
                <p className="text-xs text-[var(--rose-ink)] sm:col-span-2">
                  Saldo {source.name} tidak cukup untuk {formatRupiah(total)}.
                </p>
              ) : null}
              <p className="text-xs text-[var(--ink-muted)] sm:col-span-2">
                Bayar jasa menjadi pengeluaran Kas Besar (Kas Konsultan bertambah
                otomatis). Nota: pilih Belanja Owner atau Lewat Mandor di atas.
              </p>
            </div>
          ) : single && singleOptions ? (
            <label className="block text-xs text-[var(--ink-muted)]">
              Pencairan Mandor
              <select
                value={disbursementId}
                onChange={(e) => setDisbursementId(e.target.value)}
                className={inputClass}
              >
                <option value="">Otomatis (sisa cukup; utamakan ≤ tanggal, lalu Termin berikutnya)</option>
                {singleOptions.disbursements.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="text-xs text-[var(--ink-muted)]">
              Pencairan dipilih otomatis per catatan (utamakan ≤ tanggal dengan
              sisa cukup; jika tidak ada, Termin berikutnya yang bersisa). Pilih
              satu catatan saja untuk memilih manual.
            </p>
          )}
          {mode === "MANDOR" && mandorBlock ? (
            <Alert>{mandorBlock}</Alert>
          ) : null}
          {message.error ? <Alert>{message.error}</Alert> : null}
          <button
            type="button"
            className={btnPrimaryClass}
            disabled={
              busy ||
              (needsMandorPick && !mandorId) ||
              (mode === "MANDOR" && !!mandorBlock)
            }
            onClick={approve}
          >
            {busy
              ? "Memproses…"
              : mode === "MANDOR" && mandorBlock
                ? "Sisa pencairan tidak cukup"
                : `Setujui ${chosen.length} catatan`}
          </button>
        </div>
      ) : null}
      {message.success ? (
        <div className="mt-3">
          <Alert tone="success">{message.success}</Alert>
        </div>
      ) : null}
      {message.error && !chosen.length ? (
        <div className="mt-3">
          <Alert>{message.error}</Alert>
        </div>
      ) : null}
    </section>
  );
}
