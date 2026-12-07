"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { formatRupiah } from "@/lib/money";
import { tidyCase } from "@/lib/text";
import { TAX_THRESHOLD } from "@/lib/lpj/tax-compliance";
import {
  getMandorExpenseLinesAction,
  setMandorNotaNotifyMutedAction,
} from "@/lib/actions/mandor-expense-lines";
import {
  MandorExpenseBreakdownForm,
  type BreakdownStatus,
  type ExpenseLineRow,
  type KnownWorkerOption,
} from "@/components/MandorExpenseBreakdownForm";
import { ProofReviewLink } from "@/components/ProofReviewLink";
import {
  MandorNotaSplitButton,
  MandorNotaUndoSplitButton,
} from "@/components/admin/MandorNotaSplitButton";
import { MandorNotaAdminTools } from "@/components/admin/MandorNotaAdminTools";

export type AdminNotaBkk = {
  id: string;
  date: Date | string;
  splitIndex: number | null;
  amount: number;
  description: string;
  vendor: string | null;
  breakdownStatus: BreakdownStatus;
  breakdownNote: string | null;
  laborPeriodStart: Date | string | null;
  laborPeriodEnd: Date | string | null;
  laborWeekIndex: number | null;
  isMaterialAlam?: boolean;
  priceIncludesPpn?: boolean;
  taxBaseAmount?: number | null;
  fakturPpnCode?: string | null;
  inclusivePpnRatePct?: number | null;
  inclusivePphRatePct?: number | null;
  inclusivePphIncluded?: boolean | null;
  isSiplah?: boolean;
  lineCount: number;
};

export type AdminNotaGroup = {
  parentId: string;
  date: Date | string;
  mandorTotal: number;
  /** Nominal asli Mandor (jika berbeda dari total setelah admin); opsional. */
  mandorOriginal?: number | null;
  description: string;
  proofUrl: string | null;
  mandorName: string;
  isAdminLpjNota?: boolean;
  /** Antrian Dibayar Owner — menunggu Owner bayar. */
  ownerApprovalPending?: boolean;
  isSplit: boolean;
  parentStatus: BreakdownStatus;
  parentNote: string | null;
  /** Sengaja tidak approve — hilang dari pemberitahuan. */
  notifyMuted?: boolean;
  bkks: AdminNotaBkk[];
  taxLabel: string;
  taxAmount: number;
  overThreshold: boolean;
};

type FilterTab = "pending" | "done" | "all";
type CategoryTab = "material" | "labor";

function isLaborGroup(g: AdminNotaGroup): boolean {
  return g.bkks.some((b) => b.laborWeekIndex != null && b.laborWeekIndex > 0);
}

function groupLaborWeek(g: AdminNotaGroup): number | null {
  const weeks = g.bkks
    .map((b) => b.laborWeekIndex)
    .filter((n): n is number => n != null && n > 0);
  return weeks.length > 0 ? Math.min(...weeks) : null;
}

function groupDate(g: AdminNotaGroup): number {
  const date = typeof g.date === "string" ? new Date(g.date) : g.date;
  return date.getTime();
}

function statusLabel(status: BreakdownStatus, muted = false) {
  if (status === "APPROVED")
    return { text: "APPROVED", className: "bg-emerald-100 text-emerald-800" };
  if (status === "REJECTED")
    return { text: "REJECTED", className: "bg-rose-100 text-rose-800" };
  if (muted)
    return {
      text: "DIABAIKAN",
      className: "bg-slate-200 text-slate-700",
    };
  return { text: "PENDING", className: "bg-[var(--paper-tint)] text-[var(--ink-muted)]" };
}

function groupStatus(g: AdminNotaGroup): BreakdownStatus {
  if (g.parentStatus === "REJECTED") return "REJECTED";
  if (g.bkks.every((b) => b.breakdownStatus === "APPROVED")) return "APPROVED";
  if (g.bkks.some((b) => b.breakdownStatus === "REJECTED")) return "REJECTED";
  return "PENDING";
}

function needsReview(g: AdminNotaGroup): boolean {
  if (g.notifyMuted) return false;
  const s = groupStatus(g);
  return s === "PENDING" || s === "REJECTED";
}

function bkkRangeLabel(g: AdminNotaGroup): string {
  if (!g.isSplit || g.bkks.length === 0) return "1 nota";
  const indices = g.bkks
    .map((b) => b.splitIndex)
    .filter((n): n is number => n != null)
    .sort((a, b) => a - b);
  if (indices.length === 0) return `${g.bkks.length} BKK`;
  if (indices.length === 1) return `BKK.${indices[0]}`;
  return `BKK.${indices[0]}–${indices[indices.length - 1]}`;
}

function pecahHint(bkk: AdminNotaBkk) {
  if (bkk.breakdownStatus === "APPROVED") return "Lihat";
  if (bkk.lineCount > 0) return "Lanjut";
  return "Pecah";
}

export function AdminMandorNotaReview({
  groups,
  knownWorkers = [],
  projectId,
  canConvertToOwnerPay = false,
}: {
  groups: AdminNotaGroup[];
  knownWorkers?: KnownWorkerOption[];
  projectId: string;
  /** AdminOK: menu Jadikan Dibayar Owner pada nota PENDING. */
  canConvertToOwnerPay?: boolean;
}) {
  const router = useRouter();
  const [category, setCategory] = useState<CategoryTab>("material");
  const [filter, setFilter] = useState<FilterTab>("pending");
  const [openGroupId, setOpenGroupId] = useState<string | null>(null);
  const [openBkkId, setOpenBkkId] = useState<string | null>(null);
  const [linesByTx, setLinesByTx] = useState<Record<string, ExpenseLineRow[]>>(
    {},
  );
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [muteBusyId, setMuteBusyId] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  const categoryGroups = useMemo(() => {
    const labor: AdminNotaGroup[] = [];
    const material: AdminNotaGroup[] = [];
    for (const g of groups) {
      if (isLaborGroup(g)) labor.push(g);
      else material.push(g);
    }
    labor.sort((a, b) => {
      const dateDiff = groupDate(b) - groupDate(a);
      if (dateDiff !== 0) return dateDiff;
      const wa = groupLaborWeek(a) ?? 0;
      const wb = groupLaborWeek(b) ?? 0;
      return wb - wa;
    });
    return { labor, material };
  }, [groups]);

  const activeGroups =
    category === "labor" ? categoryGroups.labor : categoryGroups.material;

  const counts = useMemo(() => {
    let pending = 0;
    let done = 0;
    for (const g of activeGroups) {
      if (needsReview(g)) pending++;
      else done++;
    }
    return { pending, done, all: activeGroups.length };
  }, [activeGroups]);

  const filtered = useMemo(() => {
    if (filter === "all") return activeGroups;
    if (filter === "done") return activeGroups.filter((g) => !needsReview(g));
    return activeGroups.filter((g) => needsReview(g));
  }, [activeGroups, filter]);

  function invalidateLines(txId: string) {
    setLinesByTx((prev) => {
      const next = { ...prev };
      delete next[txId];
      return next;
    });
    router.refresh();
  }

  async function toggleNotifyMuted(g: AdminNotaGroup, muted: boolean) {
    if (groupStatus(g) === "APPROVED") return;
    setMuteBusyId(g.parentId);
    setLoadError(null);
    const result = await setMandorNotaNotifyMutedAction(g.parentId, muted);
    setMuteBusyId(null);
    if (result.error) {
      setLoadError(result.error);
      return;
    }
    startTransition(() => router.refresh());
  }

  function toggleGroup(parentId: string) {
    setOpenGroupId((prev) => (prev === parentId ? null : parentId));
    setOpenBkkId(null);
  }

  async function toggleBkk(bkk: AdminNotaBkk) {
    if (openBkkId === bkk.id) {
      setOpenBkkId(null);
      return;
    }
    setLoadError(null);
    if (!linesByTx[bkk.id]) {
      setLoadingId(bkk.id);
      const result = await getMandorExpenseLinesAction(bkk.id);
      setLoadingId(null);
      if ("error" in result) {
        setLoadError(result.error ?? "Gagal memuat pecahan.");
        return;
      }
      setLinesByTx((prev) => ({ ...prev, [bkk.id]: result.lines }));
    }
    setOpenBkkId(bkk.id);
  }

  if (groups.length === 0) {
    return (
      <p className="text-sm text-[var(--ink-muted)]">
        Belum ada nota Mandor untuk proyek ini.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg border border-[var(--line)] p-0.5 text-xs">
          {(
            [
              ["material", `Nota material (${categoryGroups.material.length})`],
              ["labor", `Ongkos pekerja (${categoryGroups.labor.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setCategory(key);
                setOpenGroupId(null);
                setOpenBkkId(null);
              }}
              className={`rounded-md px-2.5 py-1 ${
                category === key
                  ? "bg-teal-800 text-white"
                  : "text-[var(--ink-muted)] hover:bg-[var(--paper-tint)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-[var(--ink-faint)]">
          {categoryGroups.labor.length} ongkos pekerja ·{" "}
          {categoryGroups.material.length} nota material
        </p>
      </div>

      {category === "labor" ? (
        <p className="text-[11px] text-[var(--ink-muted)]">
          <Link
            href={`/admin/lpj/${projectId}/absen`}
            className="text-[var(--accent)] underline"
          >
            → Absen & rekap gaji
          </Link>
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg border border-[var(--line)] p-0.5 text-xs">
          {(
            [
              ["pending", `Perlu ditinjau (${counts.pending})`],
              ["done", `Selesai (${counts.done})`],
              ["all", `Semua (${counts.all})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-md px-2.5 py-1 ${
                filter === key
                  ? "bg-teal-800 text-white"
                  : "text-[var(--ink-muted)] hover:bg-[var(--paper-tint)]"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-[11px] text-[var(--ink-faint)]">
          {counts.pending} perlu ditinjau · {counts.done} selesai
          {" · "}
          centang Abaikan jika sengaja tidak di-approve
        </p>
      </div>

      {loadError ? (
        <p className="text-sm text-rose-800">{loadError}</p>
      ) : null}

      {filtered.length === 0 ? (
        <p className="rounded-lg border border-dashed border-[var(--line)] px-4 py-8 text-center text-sm text-[var(--ink-muted)]">
          Tidak ada nota di filter ini.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--line-soft)] rounded-lg border border-[var(--line)] bg-white [&>li:first-child>button]:rounded-t-lg [&>li:last-child>button]:rounded-b-lg [&>li:last-child>div]:rounded-b-lg">
          {filtered.map((g) => {
            const date = typeof g.date === "string" ? new Date(g.date) : g.date;
            const expanded = openGroupId === g.parentId;
            const st = statusLabel(groupStatus(g), !!g.notifyMuted);
            const laborWeek = groupLaborWeek(g);
            const locked =
              g.parentStatus === "APPROVED" ||
              g.bkks.some((b) => b.breakdownStatus === "APPROVED");
            const groupPending = groupStatus(g) === "PENDING";
            const canMute =
              groupStatus(g) === "PENDING" || !!g.notifyMuted;

            return (
              <li key={g.parentId}>
                <div className="flex w-full items-center gap-2 px-3 py-2.5 text-xs hover:bg-[var(--paper-tint)]">
                  {canMute ? (
                    <label
                      className="flex shrink-0 items-center gap-1 text-[10px] text-[var(--ink-muted)]"
                      title="Centang jika sengaja tidak di-approve — hilang dari pemberitahuan"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        className="size-3.5 accent-teal-800"
                        checked={!!g.notifyMuted}
                        disabled={muteBusyId === g.parentId}
                        onChange={(e) =>
                          void toggleNotifyMuted(g, e.target.checked)
                        }
                        aria-label="Abaikan pemberitahuan"
                      />
                      <span className="hidden sm:inline">Abaikan</span>
                    </label>
                  ) : (
                    <span className="w-3.5 shrink-0" aria-hidden />
                  )}
                  <button
                    type="button"
                    onClick={() => toggleGroup(g.parentId)}
                    className="flex min-w-0 flex-1 items-center gap-2 text-left"
                  >
                    <span
                      className="shrink-0 text-[var(--ink-faint)]"
                      aria-hidden
                    >
                      {expanded ? "▼" : "▶"}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-[var(--ink)]">
                      {category === "labor" && laborWeek != null ? (
                        <>
                          <span className="font-medium">Minggu {laborWeek}</span>
                          {" · "}
                        </>
                      ) : null}
                      <span className="tabular-nums">
                        {format(date, "dd/MM/yy")}
                      </span>
                      {category === "material" ? (
                        <>
                          {" · "}
                          {g.isAdminLpjNota ? "Admin" : g.mandorName}
                        </>
                      ) : null}
                      {" · "}
                      <span className="font-medium tabular-nums text-[var(--rose-ink)]">
                        {formatRupiah(g.mandorTotal)}
                      </span>
                      {category === "material" ? (
                        <>
                          {" · "}
                          {bkkRangeLabel(g)}
                        </>
                      ) : null}
                    </span>
                    {g.ownerApprovalPending ? (
                      <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                        Menunggu Owner
                      </span>
                    ) : null}
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${st.className}`}
                    >
                      {st.text}
                    </span>
                  </button>
                </div>

                {expanded ? (
                  <div className="border-t border-[var(--line-soft)] bg-[var(--paper-tint)]/40 px-3 pb-3 pt-2">
                    <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 text-xs text-[var(--ink-muted)]">
                        <p className="font-medium text-[var(--ink)]">
                          {tidyCase(g.description) || "Tanpa uraian"}
                          {g.ownerApprovalPending ? (
                            <span className="ml-1.5 rounded border border-amber-300 bg-amber-50 px-1 py-0.5 text-[10px] font-normal text-amber-900">
                              Menunggu Owner
                            </span>
                          ) : g.isAdminLpjNota ? (
                            <span className="ml-1.5 rounded border border-[var(--line)] px-1 py-0.5 text-[10px] font-normal">
                              Admin LPJ
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5">
                          Pajak {formatRupiah(g.taxAmount)}
                          {g.proofUrl ? (
                            <>
                              {" · "}
                              <ProofReviewLink
                                href={g.proofUrl}
                                title={tidyCase(g.description)}
                                className="text-[var(--accent)] underline"
                              >
                                Bukti
                              </ProofReviewLink>
                            </>
                          ) : null}
                          {g.isSplit ? " · di-split" : null}
                        </p>
                        {g.overThreshold ? (
                          <p className="mt-0.5 text-[10px] text-amber-800">
                            &gt; {formatRupiah(TAX_THRESHOLD)} — pecah isi; split
                            opsional
                          </p>
                        ) : null}
                        {g.parentStatus === "REJECTED" && g.parentNote ? (
                          <p className="mt-0.5 text-[10px] text-rose-800">
                            Tolak: {g.parentNote}
                          </p>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-2">
                        {g.isSplit ? (
                          <MandorNotaUndoSplitButton parentId={g.parentId} />
                        ) : null}
                        <MandorNotaAdminTools
                          parentId={g.parentId}
                          mandorTotal={g.mandorTotal}
                          locked={locked}
                          canConvertToOwnerPay={canConvertToOwnerPay}
                          ownerApprovalPending={!!g.ownerApprovalPending}
                          groupPending={groupPending}
                        />
                      </div>
                    </div>

                    <ul className="divide-y divide-[var(--line-soft)] rounded border border-[var(--line)] bg-white">
                      {g.bkks.map((bkk) => {
                        const bkkOpen = openBkkId === bkk.id;
                        const bkkSt = statusLabel(bkk.breakdownStatus);
                        const label =
                          g.isSplit && bkk.splitIndex
                            ? `BKK.${bkk.splitIndex}`
                            : "Nota";
                        const lines = linesByTx[bkk.id] ?? [];
                        const lineSum = bkkOpen
                          ? lines.reduce((s, l) => s + l.amount, 0)
                          : 0;
                        const others = g.bkks.filter((b) => b.id !== bkk.id);
                        const sumOthers = g.isSplit
                          ? others.reduce((s, b) => s + b.amount, 0)
                          : others.reduce((s, b) => s + b.lineCount, 0);
                        const remainingAfterCurrent =
                          g.mandorTotal - sumOthers - (bkkOpen ? lineSum : 0);

                        return (
                          <li key={bkk.id} className="px-2 py-1.5">
                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
                              <span className="min-w-[3rem] font-medium text-[var(--ink)]">
                                {label}
                              </span>
                              <span className="tabular-nums text-[var(--rose-ink)]">
                                {formatRupiah(bkk.amount)}
                              </span>
                              <span
                                className={`rounded px-1 py-0.5 text-[10px] ${bkkSt.className}`}
                              >
                                {bkkSt.text}
                              </span>
                              <span className="text-[10px] text-[var(--ink-faint)]">
                                {bkk.lineCount} baris
                              </span>
                              <button
                                type="button"
                                disabled={loadingId === bkk.id}
                                onClick={() => {
                                  startTransition(() => {
                                    void toggleBkk(bkk);
                                  });
                                }}
                                className="ml-auto rounded border border-[var(--line)] px-2 py-0.5 hover:bg-[var(--paper-tint)] disabled:opacity-50"
                              >
                                {loadingId === bkk.id
                                  ? "…"
                                  : bkkOpen
                                    ? "Tutup"
                                    : pecahHint(bkk)}
                              </button>
                            </div>

                            {bkkOpen && linesByTx[bkk.id] ? (
                              <div className="mt-1.5">
                                <MandorExpenseBreakdownForm
                                  transactionId={bkk.id}
                                  projectId={projectId}
                                  proofAmount={bkk.amount}
                                  lines={linesByTx[bkk.id]!}
                                  canEdit
                                  notaDate={bkk.date}
                                  vendor={bkk.vendor}
                                  status={bkk.breakdownStatus}
                                  rejectNote={bkk.breakdownNote}
                                  knownWorkers={knownWorkers}
                                  laborPeriodStart={bkk.laborPeriodStart}
                                  laborPeriodEnd={bkk.laborPeriodEnd}
                                  laborWeekIndex={bkk.laborWeekIndex}
                                  priceIncludesPpn={bkk.priceIncludesPpn}
                                  taxBaseAmount={bkk.taxBaseAmount}
                                  fakturPpnCode={bkk.fakturPpnCode}
                                  inclusivePpnRatePct={bkk.inclusivePpnRatePct}
                                  inclusivePphRatePct={bkk.inclusivePphRatePct}
                                  inclusivePphIncluded={bkk.inclusivePphIncluded}
                                  isSiplah={bkk.isSiplah}
                                  onSaved={() => invalidateLines(bkk.id)}
                                  afterActions={
                                    bkk.breakdownStatus !== "APPROVED" ? (
                                      <MandorNotaSplitButton
                                        transactionId={bkk.id}
                                        mandorTotal={g.mandorTotal}
                                        lineCount={
                                          linesByTx[bkk.id]?.length ??
                                          bkk.lineCount
                                        }
                                        remainingAfterCurrent={
                                          remainingAfterCurrent
                                        }
                                        partCount={
                                          g.isSplit ? g.bkks.length : 1
                                        }
                                      />
                                    ) : null
                                  }
                                />
                              </div>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
