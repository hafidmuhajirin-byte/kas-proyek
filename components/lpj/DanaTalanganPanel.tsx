"use client";

import {
  useActionState,
  useEffect,
  useMemo,
  useState,
  useTransition,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  deleteDanaTalanganAction,
  resetAllDanaTalanganDraftsAction,
  saveDanaTalanganDraftAction,
  setDanaTalanganApprovalAction,
  suggestDanaTalanganAmountAction,
} from "@/lib/actions/dana-talangan";
import type { MonthTalanganSuggestion } from "@/lib/buku-kas/dana-talangan";
import { formatNumberId, formatRupiah, parseRupiahInput } from "@/lib/money";
import { btnPrimaryClass, btnSecondaryClass } from "@/components/ui";

function formatNominalDisplay(value: number | string): string {
  const n =
    typeof value === "number" ? value : parseRupiahInput(String(value));
  return n > 0 ? formatNumberId(n) : "";
}

export type DanaTalanganLoanRow = {
  id: string;
  year: number;
  month: number;
  date: string;
  amount: number;
  agreementNo: string;
  lenderName: string;
  lenderNip: string | null;
  borrowerName: string;
  borrowerNip: string | null;
  status: "DRAFT" | "APPROVED";
  notes: string | null;
  approvedAt: string | null;
};

const MONTHS = [
  "Januari",
  "Februari",
  "Maret",
  "April",
  "Mei",
  "Juni",
  "Juli",
  "Agustus",
  "September",
  "Oktober",
  "November",
  "Desember",
];

function isoToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function defaultDateForMonth(year: number, month: number) {
  const now = new Date();
  if (now.getFullYear() === year && now.getMonth() + 1 === month) {
    return isoToday();
  }
  return `${year}-${String(month).padStart(2, "0")}-01`;
}

function MonthInlineRow({
  projectId,
  row,
  loan,
  isCurrent,
  defaults,
  saveAction,
  savePending,
  deleteAction,
  deletePending,
  onOpenDetail,
}: {
  projectId: string;
  row: MonthTalanganSuggestion;
  loan: DanaTalanganLoanRow | null;
  isCurrent: boolean;
  defaults: {
    lenderName: string;
    lenderNip: string;
    borrowerName: string;
    borrowerNip: string;
  };
  saveAction: (payload: FormData) => void;
  savePending: boolean;
  deleteAction: (payload: FormData) => void;
  deletePending: boolean;
  onOpenDetail: () => void;
}) {
  const [amt, setAmt] = useState(
    formatNominalDisplay(
      row.existingAmount ?? (row.suggestedAmount > 0 ? row.suggestedAmount : 0),
    ),
  );
  const amtNum = parseRupiahInput(amt);
  const [dt, setDt] = useState(
    row.existingDate ?? defaultDateForMonth(row.year, row.month),
  );
  const locked = row.existingStatus === "APPROVED";
  const canReset = row.existingStatus === "DRAFT" && Boolean(loan?.id);

  return (
    <tr
      className={`border-b border-[var(--line-soft)]/70 ${
        isCurrent ? "bg-[var(--paper-tint)]" : ""
      }`}
    >
      <td className="py-2.5 pr-2 font-medium text-[var(--ink)] align-middle">
        {MONTHS[row.month - 1]} {row.year}
        {isCurrent ? (
          <span className="ml-1 text-[10px] font-normal text-[var(--ink-muted)]">
            (bulan ini)
          </span>
        ) : null}
      </td>
      <td className="py-2.5 pr-2 tabular-nums align-middle whitespace-nowrap">
        <span
          className={
            row.suggestedAmount > 0
              ? "font-semibold text-[var(--ink)]"
              : "text-[var(--ink-muted)]"
          }
        >
          {formatRupiah(row.suggestedAmount)}
        </span>
        {!locked ? (
          <button
            type="button"
            className="ml-1 text-[10px] text-[var(--accent)] underline"
            title="Isi field dari rekomendasi"
            onClick={() => setAmt(formatNominalDisplay(row.suggestedAmount))}
          >
            →
          </button>
        ) : null}
      </td>
      <td className="py-2 pr-2 align-middle">
        <input
          type="text"
          inputMode="numeric"
          value={amt}
          disabled={locked}
          onChange={(e) => setAmt(formatNominalDisplay(e.target.value))}
          placeholder="0"
          className="w-[9.5rem] rounded-md border border-[var(--line-soft)] px-2 py-1.5 tabular-nums disabled:bg-[var(--paper-tint)]"
        />
      </td>
      <td className="py-2 pr-2 align-middle">
        <input
          type="date"
          value={dt}
          disabled={locked}
          onChange={(e) => setDt(e.target.value)}
          className="rounded-md border border-[var(--line-soft)] px-2 py-1.5 text-xs disabled:bg-[var(--paper-tint)]"
        />
      </td>
      <td className="py-2.5 pr-2 text-xs align-middle">
        {row.existingStatus === "APPROVED" ? (
          <span className="text-emerald-700 font-medium">Disetujui</span>
        ) : row.existingStatus === "DRAFT" ? (
          <span className="text-amber-700 font-medium">Draft</span>
        ) : (
          <span className="text-[var(--ink-muted)]">—</span>
        )}
      </td>
      <td className="py-2 align-middle">
        {locked ? (
          <button type="button" className={btnSecondaryClass} onClick={onOpenDetail}>
            Detail
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-1.5">
            <form action={saveAction} className="flex flex-wrap items-center gap-1.5">
              <input type="hidden" name="projectId" value={projectId} />
              <input type="hidden" name="year" value={row.year} />
              <input type="hidden" name="month" value={row.month} />
              <input type="hidden" name="date" value={dt} />
              <input type="hidden" name="amount" value={amtNum || ""} />
              <input
                type="hidden"
                name="lenderName"
                value={loan?.lenderName || defaults.lenderName}
              />
              <input
                type="hidden"
                name="lenderNip"
                value={loan?.lenderNip || defaults.lenderNip}
              />
              <input
                type="hidden"
                name="borrowerName"
                value={loan?.borrowerName || defaults.borrowerName}
              />
              <input
                type="hidden"
                name="borrowerNip"
                value={loan?.borrowerNip || defaults.borrowerNip}
              />
              <input
                type="hidden"
                name="agreementNo"
                value={loan?.agreementNo || ""}
              />
              <input type="hidden" name="notes" value={loan?.notes || ""} />
              <button
                type="submit"
                disabled={savePending || amtNum <= 0}
                className={btnPrimaryClass}
              >
                Simpan
              </button>
            </form>
            {canReset ? (
              <form action={deleteAction}>
                <input type="hidden" name="projectId" value={projectId} />
                <input type="hidden" name="loanId" value={loan!.id} />
                <button
                  type="submit"
                  disabled={deletePending}
                  className={btnSecondaryClass}
                  title="Reset — draft bulan ini tidak jadi dipakai"
                >
                  Reset
                </button>
              </form>
            ) : null}
          </div>
        )}
      </td>
    </tr>
  );
}

export function DanaTalanganPanel({
  projectId,
  loans,
  defaults,
  monthSuggestions,
}: {
  projectId: string;
  loans: DanaTalanganLoanRow[];
  defaults: {
    lenderName: string;
    lenderNip: string;
    borrowerName: string;
    borrowerNip: string;
  };
  monthSuggestions: MonthTalanganSuggestion[];
}) {
  const router = useRouter();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [date, setDate] = useState(isoToday());
  const [amount, setAmount] = useState("");
  const [agreementNo, setAgreementNo] = useState("");
  const [lenderName, setLenderName] = useState(defaults.lenderName);
  const [lenderNip, setLenderNip] = useState(defaults.lenderNip);
  const [borrowerName, setBorrowerName] = useState(defaults.borrowerName);
  const [borrowerNip, setBorrowerNip] = useState(defaults.borrowerNip);
  const [notes, setNotes] = useState("");
  const [hint, setHint] = useState<string | null>(null);
  const [pendingSuggest, startSuggest] = useTransition();

  const [saveState, saveAction, savePending] = useActionState(
    saveDanaTalanganDraftAction,
    {},
  );
  const [approveState, approveAction, approvePending] = useActionState(
    setDanaTalanganApprovalAction,
    {},
  );
  const [deleteState, deleteAction, deletePending] = useActionState(
    deleteDanaTalanganAction,
    {},
  );
  const [resetAllState, resetAllAction, resetAllPending] = useActionState(
    resetAllDanaTalanganDraftsAction,
    {},
  );

  const draftCount = useMemo(
    () => loans.filter((l) => l.status === "DRAFT").length,
    [loans],
  );

  useEffect(() => {
    if (
      saveState.success ||
      deleteState.success ||
      resetAllState.success ||
      approveState.success
    ) {
      router.refresh();
    }
  }, [
    saveState.success,
    deleteState.success,
    resetAllState.success,
    approveState.success,
    router,
  ]);

  const existingForMonth = useMemo(
    () => loans.find((l) => l.year === year && l.month === month) ?? null,
    [loans, year, month],
  );

  function fillForm(opts: {
    year: number;
    month: number;
    amount: number | string;
    date?: string;
    fromExisting?: DanaTalanganLoanRow | null;
  }) {
    setYear(opts.year);
    setMonth(opts.month);
    setDate(opts.date ?? defaultDateForMonth(opts.year, opts.month));
    setAmount(formatNominalDisplay(opts.amount));
    if (opts.fromExisting) {
      setAgreementNo(opts.fromExisting.agreementNo);
      setLenderName(opts.fromExisting.lenderName);
      setLenderNip(opts.fromExisting.lenderNip ?? "");
      setBorrowerName(opts.fromExisting.borrowerName);
      setBorrowerNip(opts.fromExisting.borrowerNip ?? "");
      setNotes(opts.fromExisting.notes ?? "");
    }
    setHint(
      `Form diisi untuk ${MONTHS[opts.month - 1]} ${opts.year}. Nominal boleh diubah manual sebelum simpan.`,
    );
    document
      .getElementById("dana-talangan-form")
      ?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function loadExisting() {
    if (!existingForMonth) return;
    fillForm({
      year: existingForMonth.year,
      month: existingForMonth.month,
      amount: existingForMonth.amount,
      date: existingForMonth.date,
      fromExisting: existingForMonth,
    });
  }

  function onSuggest() {
    startSuggest(async () => {
      setHint(null);
      const res = await suggestDanaTalanganAmountAction(projectId, year, month);
      if ("error" in res) {
        setHint(res.error);
        return;
      }
      setAmount(formatNominalDisplay(res.amount));
      setHint(
        res.amount > 0
          ? `Saran ± ${formatRupiah(res.amount)} (saldo sebelum bulan ${formatRupiah(res.openingBefore)}). Boleh diubah manual.`
          : "Rekomendasi 0 — isi manual jika tetap perlu pinjam.",
      );
    });
  }

  const currentYm = now.getFullYear() * 100 + (now.getMonth() + 1);

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--line-soft)] bg-[var(--card)] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold text-[var(--ink)]">
              Rekomendasi per bulan
            </h2>
            <p className="text-xs text-[var(--ink-muted)]">
              Ketik nominal langsung di sebelah rekomendasi, lalu Simpan. Klik →
              untuk mengisi dari rekomendasi. Saran bulan berikutnya mengikuti
              setelah tersimpan. Reset jika draft tidak jadi dipakai.
            </p>
          </div>
          {draftCount > 0 ? (
            <form
              action={resetAllAction}
              onSubmit={(e) => {
                if (
                  !window.confirm(
                    `Reset ${draftCount} draft dana talangan? Data draft akan dihapus (yang sudah disetujui tidak ikut).`,
                  )
                ) {
                  e.preventDefault();
                }
              }}
            >
              <input type="hidden" name="projectId" value={projectId} />
              <button
                type="submit"
                disabled={resetAllPending}
                className={btnSecondaryClass}
                title="Hapus semua draft — dana talangan tidak jadi dipakai"
              >
                {resetAllPending ? "Reset…" : "Reset semua draft"}
              </button>
            </form>
          ) : null}
        </div>

        {monthSuggestions.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)]">
            Belum ada mutasi kas untuk dihitung.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--line-soft)] text-xs text-[var(--ink-muted)]">
                  <th className="py-2 pr-2 font-medium">Bulan</th>
                  <th className="py-2 pr-2 font-medium">Rekomendasi</th>
                  <th className="py-2 pr-2 font-medium">Isi nominal</th>
                  <th className="py-2 pr-2 font-medium">Tanggal</th>
                  <th className="py-2 pr-2 font-medium">Status</th>
                  <th className="py-2 font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {monthSuggestions.map((row) => {
                  const ym = row.year * 100 + row.month;
                  const isCurrent = ym === currentYm;
                  const loan = loans.find(
                    (l) => l.year === row.year && l.month === row.month,
                  );
                  return (
                    <MonthInlineRow
                      key={`${row.year}-${row.month}-${row.existingAmount}-${row.suggestedAmount}-${row.existingStatus}`}
                      projectId={projectId}
                      row={row}
                      loan={loan ?? null}
                      isCurrent={isCurrent}
                      defaults={defaults}
                      saveAction={saveAction}
                      savePending={savePending}
                      deleteAction={deleteAction}
                      deletePending={deletePending}
                      onOpenDetail={() =>
                        fillForm({
                          year: row.year,
                          month: row.month,
                          amount: row.existingAmount ?? row.suggestedAmount,
                          date:
                            row.existingDate ??
                            defaultDateForMonth(row.year, row.month),
                          fromExisting: loan ?? null,
                        })
                      }
                    />
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {saveState.error || deleteState.error || resetAllState.error ? (
          <p className="text-xs text-rose-700">
            {saveState.error || deleteState.error || resetAllState.error}
          </p>
        ) : null}
        {saveState.success || deleteState.success || resetAllState.success ? (
          <p className="text-xs text-emerald-700">
            {saveState.success || deleteState.success || resetAllState.success}
          </p>
        ) : null}
      </section>

      <section
        id="dana-talangan-form"
        className="rounded-xl border border-[var(--line-soft)] bg-[var(--card)] p-4 space-y-3"
      >
        <h2 className="text-sm font-semibold text-[var(--ink)]">
          Draft pinjaman (maks. 1× per bulan) — bisa isi manual
        </h2>
        <p className="text-xs text-[var(--ink-muted)]">
          Opsional. Belum disetujui = tidak muncul di BKU/BKT. Penalang:{" "}
          <strong>Ketua P2SP</strong>. Pihak sekolah:{" "}
          <strong>Kepala Sekolah</strong>.
        </p>

        <form action={saveAction} className="grid gap-3 sm:grid-cols-2">
          <input type="hidden" name="projectId" value={projectId} />
          <label className="text-xs space-y-1">
            <span className="text-[var(--ink-muted)]">Tahun</span>
            <input
              type="number"
              name="year"
              value={year}
              onChange={(e) => setYear(Number(e.target.value))}
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--ink-muted)]">Bulan</span>
            <select
              name="month"
              value={month}
              onChange={(e) => setMonth(Number(e.target.value))}
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
            >
              {MONTHS.map((label, i) => (
                <option key={label} value={i + 1}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--ink-muted)]">Tanggal perjanjian</span>
            <input
              type="date"
              name="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
              required
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--ink-muted)]">Nominal (Rp) — manual OK</span>
            <div className="flex gap-2">
              <input
                name="amount"
                inputMode="numeric"
                autoComplete="off"
                value={amount}
                onChange={(e) => setAmount(formatNominalDisplay(e.target.value))}
                className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5 tabular-nums"
                placeholder="0"
                required
              />
              <button
                type="button"
                onClick={onSuggest}
                disabled={pendingSuggest}
                className={btnSecondaryClass}
              >
                {pendingSuggest ? "…" : "Saran"}
              </button>
            </div>
          </label>
          <label className="text-xs space-y-1 sm:col-span-2">
            <span className="text-[var(--ink-muted)]">No. perjanjian</span>
            <input
              name="agreementNo"
              value={agreementNo}
              onChange={(e) => setAgreementNo(e.target.value)}
              placeholder="Kosongkan = otomatis"
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--ink-muted)]">Ketua P2SP (penalang)</span>
            <input
              name="lenderName"
              value={lenderName}
              onChange={(e) => setLenderName(e.target.value)}
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
              required
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--ink-muted)]">NIP/NIK Ketua P2SP</span>
            <input
              name="lenderNip"
              value={lenderNip}
              onChange={(e) => setLenderNip(e.target.value)}
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--ink-muted)]">Kepala Sekolah</span>
            <input
              name="borrowerName"
              value={borrowerName}
              onChange={(e) => setBorrowerName(e.target.value)}
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
              required
            />
          </label>
          <label className="text-xs space-y-1">
            <span className="text-[var(--ink-muted)]">NIP/NIK Kepala Sekolah</span>
            <input
              name="borrowerNip"
              value={borrowerNip}
              onChange={(e) => setBorrowerNip(e.target.value)}
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
            />
          </label>
          <label className="text-xs space-y-1 sm:col-span-2">
            <span className="text-[var(--ink-muted)]">Catatan</span>
            <textarea
              name="notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
              className="w-full rounded-md border border-[var(--line-soft)] px-2 py-1.5"
            />
          </label>

          <div className="sm:col-span-2 flex flex-wrap gap-2 items-center">
            <button type="submit" disabled={savePending} className={btnPrimaryClass}>
              {savePending ? "Menyimpan…" : "Simpan draft"}
            </button>
            {existingForMonth ? (
              <button
                type="button"
                onClick={loadExisting}
                className={btnSecondaryClass}
              >
                Muat data {MONTHS[month - 1]} {year}
              </button>
            ) : null}
          </div>
          {hint ? (
            <p className="sm:col-span-2 text-xs text-[var(--ink-muted)]">{hint}</p>
          ) : null}
          {saveState.error ? (
            <p className="sm:col-span-2 text-xs text-rose-700">{saveState.error}</p>
          ) : null}
          {saveState.success ? (
            <p className="sm:col-span-2 text-xs text-emerald-700">
              {saveState.success}
            </p>
          ) : null}
        </form>
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--ink)]">
          Daftar pinjaman
        </h2>
        {loans.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)]">
            Belum ada draft. Proyek ini belum memakai dana talangan.
          </p>
        ) : (
          <ul className="space-y-3">
            {loans.map((loan) => (
              <li
                key={loan.id}
                className="rounded-xl border border-[var(--line-soft)] bg-[var(--card)] p-4 space-y-2"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-medium text-[var(--ink)]">
                      {MONTHS[loan.month - 1]} {loan.year} · {loan.agreementNo}
                    </p>
                    <p className="text-sm text-[var(--ink-muted)]">
                      {formatRupiah(loan.amount)} ·{" "}
                      {loan.status === "APPROVED" ? (
                        <span className="text-emerald-700 font-medium">
                          Disetujui
                        </span>
                      ) : (
                        <span className="text-amber-700 font-medium">Draft</span>
                      )}
                    </p>
                    <p className="text-xs text-[var(--ink-muted)] mt-1">
                      Penalang: {loan.lenderName}
                      {loan.lenderNip ? ` (${loan.lenderNip})` : ""} · Kepala:{" "}
                      {loan.borrowerName}
                      {loan.borrowerNip ? ` (${loan.borrowerNip})` : ""}
                    </p>
                  </div>
                  <Link
                    href={`/admin/lpj/${projectId}/dana-talangan/${loan.id}/cetak`}
                    className={btnSecondaryClass}
                    target="_blank"
                  >
                    Cetak perjanjian
                  </Link>
                </div>

                <form action={approveAction} className="flex flex-wrap items-center gap-3">
                  <input type="hidden" name="projectId" value={projectId} />
                  <input type="hidden" name="loanId" value={loan.id} />
                  {loan.status === "APPROVED" ? (
                    <>
                      <input type="hidden" name="approve" value="0" />
                      <label className="flex items-center gap-2 text-sm">
                        <input type="checkbox" checked readOnly className="size-4" />
                        <span>Persetujuan aktif — tampil di BKU &amp; BKT</span>
                      </label>
                      <button
                        type="submit"
                        disabled={approvePending}
                        className={btnSecondaryClass}
                      >
                        Cabut persetujuan
                      </button>
                    </>
                  ) : (
                    <>
                      <input type="hidden" name="approve" value="1" />
                      <label className="flex items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          name="confirm"
                          required
                          className="size-4"
                        />
                        <span>
                          Saya setujui memakai dana talangan di BKU &amp; BKT
                          bulan ini
                        </span>
                      </label>
                      <button
                        type="submit"
                        disabled={approvePending}
                        className={btnPrimaryClass}
                      >
                        Setujui
                      </button>
                    </>
                  )}
                </form>

                {loan.status === "DRAFT" ? (
                  <form action={deleteAction}>
                    <input type="hidden" name="projectId" value={projectId} />
                    <input type="hidden" name="loanId" value={loan.id} />
                    <button
                      type="submit"
                      disabled={deletePending}
                      className="text-xs text-rose-700 underline"
                    >
                      Hapus draft
                    </button>
                  </form>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {approveState.error || deleteState.error ? (
          <p className="text-xs text-rose-700">
            {approveState.error || deleteState.error}
          </p>
        ) : null}
        {approveState.success || deleteState.success ? (
          <p className="text-xs text-emerald-700">
            {approveState.success || deleteState.success}
          </p>
        ) : null}
      </section>
    </div>
  );
}
