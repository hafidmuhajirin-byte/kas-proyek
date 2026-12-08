"use client";

import { useActionState, useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import {
  approveMandorExpenseBreakdownAction,
  rejectMandorExpenseBreakdownAction,
  reopenMandorExpenseBreakdownAction,
  saveAndApproveMandorExpenseBreakdownAction,
  saveMandorExpenseBreakdownAction,
} from "@/lib/actions/mandor-expense-lines";
import { Alert } from "@/components/ui";
import type { FormState } from "@/lib/actions/projects";
import {
  LABOR_ROLES,
  OVERTIME_UNIT,
  formatDays,
  isLaborRole,
  isOvertimeLine,
  isValidOvertimeDays,
  normalizeWorkerName,
  overtimeWage,
} from "@/lib/labor-roles";
import { toDateInputValue } from "@/lib/labor-period";
import { formatNumberId, formatRupiah, parseRupiahInput } from "@/lib/money";
import { tidyCase } from "@/lib/text";
import {
  computeInclusiveMaterialTax,
  computeInclusiveMaterialTaxFromRates,
  ppnDiffersFromRate,
} from "@/lib/lpj/tax-compliance";
import {
  computeInclusiveFromRates,
  DEFAULT_INCLUSIVE_PPH_RATE_PCT,
  DEFAULT_INCLUSIVE_PPN_RATE_PCT,
  SIPLAH_PPH_RATE_PCT,
} from "@/lib/lpj/faktur-ppn";
export type ExpenseLineRow = {
  id: string;
  kind: "MATERIAL" | "LABOR";
  description: string;
  laborRole?: string | null;
  quantity: number | null;
  unit: string | null;
  unitPrice: number | null;
  workDays: number | null;
  dailyRate: number | null;
  amount: number;
  isMaterialAlam?: boolean | null;
};

export type KnownWorkerOption = {
  name: string;
  role: string;
  dailyWage: number;
};

export type BreakdownStatus = "PENDING" | "APPROVED" | "REJECTED";

type DraftRow = {
  key: string;
  quantity: string;
  unit: string;
  description: string;
  laborRole: string;
  unitPrice: string;
  amount: string;
  /** Jumlah hari lembur (hanya Upah); tiap hari lembur dibayar setengah hari. */
  overtimeDays: string;
};

/** Sidik isian form — untuk tahu ada perubahan yang belum disimpan. */
function draftKeyOf(d: {
  kind: string;
  isMaterialAlam: boolean;
  pengelolaan: boolean;
  priceIncludesPpn: boolean;
  fakturPpnCode: string;
  dppInput: string;
  ppnRateInput: string;
  pphRateInput: string;
  pphIncluded: boolean;
  isSiplah: boolean;
  vendorName: string;
  notaTanggal: string;
  periodStart: string;
  periodEnd: string;
  rows: DraftRow[];
}): string {
  return JSON.stringify([
    d.kind,
    d.isMaterialAlam,
    d.pengelolaan,
    d.priceIncludesPpn,
    d.fakturPpnCode,
    d.dppInput,
    d.ppnRateInput,
    d.pphRateInput,
    d.pphIncluded,
    d.isSiplah,
    d.vendorName,
    d.notaTanggal,
    d.periodStart,
    d.periodEnd,
    d.rows.map((r) => [
      r.description,
      r.laborRole,
      r.quantity,
      r.unit,
      r.unitPrice,
      r.amount,
      r.overtimeDays,
    ]),
  ]);
}

function parsePctInput(raw: string): number | null {
  const n = Number(String(raw).trim().replace(",", "."));
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return n;
}

function emptyRow(kind: "MATERIAL" | "LABOR"): DraftRow {
  return {
    key: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    quantity: "",
    unit: kind === "LABOR" ? "hari" : "",
    description: "",
    laborRole: kind === "LABOR" ? "Tukang" : "",
    unitPrice: "",
    amount: "",
    overtimeDays: "",
  };
}

function linesToDrafts(
  lines: ExpenseLineRow[],
  kind: "MATERIAL" | "LABOR",
): DraftRow[] {
  if (lines.length === 0) return [emptyRow(kind)];
  const overtime = kind === "LABOR" ? lines.filter((l) => isOvertimeLine(l)) : [];
  const regular = kind === "LABOR" ? lines.filter((l) => !isOvertimeLine(l)) : lines;
  const drafts: DraftRow[] = regular.map((l) => {
    const qty = l.quantity ?? l.workDays;
    const price = l.unitPrice ?? l.dailyRate;
    return {
      key: l.id,
      quantity: qty != null ? String(qty) : "",
      unit: l.unit ?? (kind === "LABOR" ? "hari" : ""),
      description: l.description,
      laborRole: isLaborRole(l.laborRole ?? "")
        ? l.laborRole!
        : kind === "LABOR"
          ? "Tukang"
          : "",
      unitPrice: price != null && price > 0 ? formatNumberId(price) : "",
      amount: l.amount > 0 ? formatNumberId(l.amount) : "",
      overtimeDays: "",
    };
  });
  for (const ot of overtime) {
    const otDays = ot.quantity != null ? String(ot.quantity) : "";
    const target = drafts.find(
      (d) =>
        !d.overtimeDays &&
        normalizeWorkerName(d.description) === normalizeWorkerName(ot.description),
    );
    if (target) {
      target.overtimeDays = otDays;
      continue;
    }
    drafts.push({
      key: ot.id,
      quantity: "",
      unit: "hari",
      description: ot.description,
      laborRole: isLaborRole(ot.laborRole ?? "") ? ot.laborRole! : "Tukang",
      unitPrice:
        ot.dailyRate != null && ot.dailyRate > 0 ? formatNumberId(ot.dailyRate) : "",
      amount: "",
      overtimeDays: otDays,
    });
  }
  return drafts;
}

/** Upah lembur baris draft (0 bila tanpa lembur / jam tidak sah). */
function draftOvertimeWage(r: DraftRow): number {
  const days = parseQty(r.overtimeDays);
  const workDays = parseQty(r.quantity) ?? 0;
  if (days == null || !isValidOvertimeDays(days, workDays)) return 0;
  return overtimeWage(parseRupiahInput(r.unitPrice), days);
}

function parseQty(raw: string): number | null {
  const t = raw.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const cell =
  "min-h-8 w-full rounded border border-slate-900/15 bg-[var(--card)] px-1.5 py-1 text-xs outline-none focus:border-slate-600";

export function MandorExpenseBreakdownForm({
  transactionId,
  projectId,
  proofAmount,
  lines,
  canEdit,
  notaDate = null,
  vendor = null,
  status = "PENDING",
  rejectNote = null,
  defaultOpen = true,
  afterActions = null,
  knownWorkers = [],
  laborPeriodStart = null,
  laborPeriodEnd = null,
  laborWeekIndex = null,
  priceIncludesPpn: priceIncludesPpnInitial = false,
  taxBaseAmount: taxBaseAmountInitial = null,
  fakturPpnCode: fakturPpnCodeInitial = null,
  inclusivePpnRatePct: inclusivePpnRatePctInitial = null,
  inclusivePphRatePct: inclusivePphRatePctInitial = null,
  inclusivePphIncluded: inclusivePphIncludedInitial = null,
  isSiplah: isSiplahInitial = false,
  initialGroup = null,
  allowGroups = false,
  onSaved,
}: {
  transactionId: string;
  /** Untuk memory satuan bahan (Asisten) */
  projectId?: string;
  proofAmount: number;
  lines: ExpenseLineRow[];
  canEdit: boolean;
  /** Tanggal nota / BKK (bisa diedit admin saat review, karena tanggal upload Mandor bisa tidak sama dengan nota fisik) */
  notaDate?: Date | string | null;
  vendor?: string | null;
  status?: BreakdownStatus;
  rejectNote?: string | null;
  /** false = hanya tombol singkat sampai diklik (Kas Proyek) */
  defaultOpen?: boolean;
  /** Slot di bawah aksi simpan/setujui (mis. tombol Split Nota Admin) */
  afterActions?: ReactNode;
  /** Nama pekerja yang sudah pernah tercatat di proyek ini */
  knownWorkers?: KnownWorkerOption[];
  laborPeriodStart?: Date | string | null;
  laborPeriodEnd?: Date | string | null;
  laborWeekIndex?: number | null;
  /** Pembelian sudah termasuk PPN — DPP di taxBaseAmount. */
  priceIncludesPpn?: boolean;
  taxBaseAmount?: number | null;
  /** Kode e-Faktur: "010" | "020". */
  fakturPpnCode?: string | null;
  /** Tarif % mode 010. */
  inclusivePpnRatePct?: number | null;
  inclusivePphRatePct?: number | null;
  /** Mode 010: true = PPh include (tidak menambah total). */
  inclusivePphIncluded?: boolean | null;
  /** Pembelian inklusif SIPLAH — PPh 0,5% include. */
  isSiplah?: boolean;
  /** Kelompok LPJ tersimpan (mis. Dana Pengelolaan). */
  initialGroup?: "PENGELOLAAN" | null;
  /** AdminOK/LPJ boleh memilih kelompok Dana Pengelolaan. */
  allowGroups?: boolean;
  onSaved?: () => void;
}) {
  const initialKind =
    lines[0]?.kind ?? ("MATERIAL" as "MATERIAL" | "LABOR");
  const initialIsMaterialAlam =
    lines.length > 0 &&
    lines.every((l) => l.kind === "MATERIAL" && l.isMaterialAlam);
  const [kind, setKind] = useState<"MATERIAL" | "LABOR">(initialKind);
  const [pengelolaan, setPengelolaan] = useState(
    initialGroup === "PENGELOLAAN" && initialKind === "MATERIAL",
  );
  const [isMaterialAlam, setIsMaterialAlam] = useState<boolean>(initialIsMaterialAlam && initialKind === "MATERIAL");
  const [priceIncludesPpn, setPriceIncludesPpn] = useState(
    Boolean(priceIncludesPpnInitial) &&
      initialKind === "MATERIAL" &&
      !(initialIsMaterialAlam && initialKind === "MATERIAL"),
  );
  const [dppInput, setDppInput] = useState(
    taxBaseAmountInitial != null && taxBaseAmountInitial > 0
      ? formatNumberId(taxBaseAmountInitial)
      : "",
  );
  const [fakturPpnCode, setFakturPpnCode] = useState<"" | "010" | "020">(
    fakturPpnCodeInitial === "010" || fakturPpnCodeInitial === "020"
      ? fakturPpnCodeInitial
      : "",
  );
  const [ppnRateInput, setPpnRateInput] = useState(() =>
    inclusivePpnRatePctInitial != null &&
    Number.isFinite(inclusivePpnRatePctInitial)
      ? String(inclusivePpnRatePctInitial)
      : String(DEFAULT_INCLUSIVE_PPN_RATE_PCT),
  );
  const [pphRateInput, setPphRateInput] = useState(() =>
    inclusivePphRatePctInitial != null &&
    Number.isFinite(inclusivePphRatePctInitial)
      ? String(inclusivePphRatePctInitial)
      : String(DEFAULT_INCLUSIVE_PPH_RATE_PCT),
  );
  /** Default exclude (false) — PPh menambah total, perilaku live sekarang. */
  const [pphIncluded, setPphIncluded] = useState(
    inclusivePphIncludedInitial === true || Boolean(isSiplahInitial),
  );
  const [isSiplah, setIsSiplah] = useState(Boolean(isSiplahInitial));
  const [vendorName, setVendorName] = useState(vendor ?? "");
  const [periodStart, setPeriodStart] = useState(
    () => toDateInputValue(laborPeriodStart),
  );
  const [periodEnd, setPeriodEnd] = useState(
    () => toDateInputValue(laborPeriodEnd),
  );
  const [notaTanggal, setNotaTanggal] = useState(
    () => toDateInputValue(notaDate),
  );
  const [rows, setRows] = useState<DraftRow[]>(() =>
    linesToDrafts(lines, initialKind),
  );
  const draftKey = draftKeyOf({
    kind,
    isMaterialAlam,
    pengelolaan,
    priceIncludesPpn,
    fakturPpnCode,
    dppInput,
    ppnRateInput,
    pphRateInput,
    pphIncluded,
    isSiplah,
    vendorName,
    notaTanggal,
    periodStart,
    periodEnd,
    rows,
  });
  const [savedKey, setSavedKey] = useState(draftKey);
  const draftDirty = draftKey !== savedKey;
  const [rejectOpen, setRejectOpen] = useState(false);
  const [open, setOpen] = useState(defaultOpen);
  const [saveState, saveAction, savePending] = useActionState(
    async (prev: FormState, fd: FormData): Promise<FormState> => {
      const res = await saveMandorExpenseBreakdownAction(prev, fd);
      if (res.success) setSavedKey(String(fd.get("draftKey") ?? ""));
      return res;
    },
    {},
  );
  const [saveApproveState, saveApproveAction, saveApprovePending] =
    useActionState(async (prev: FormState, fd: FormData): Promise<FormState> => {
      const res = await saveAndApproveMandorExpenseBreakdownAction(prev, fd);
      if (res.success || res.error?.startsWith("Pecahan tersimpan")) {
        setSavedKey(String(fd.get("draftKey") ?? ""));
      }
      return res;
    }, {});

  function handleSaveSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const fd = new FormData(e.currentTarget);
    fd.set("draftKey", draftKey);
    if (submitter?.getAttribute("data-intent") === "approve") {
      void saveApproveAction(fd);
    } else {
      void saveAction(fd);
    }
  }

  // onSaved sekali per hasil simpan (callback induk bisa berubah tiap render).
  const handledSaveRef = useRef<FormState[]>([saveState, saveApproveState]);
  useEffect(() => {
    const [lastSave, lastSaveApprove] = handledSaveRef.current;
    if (lastSave === saveState && lastSaveApprove === saveApproveState) return;
    handledSaveRef.current = [saveState, saveApproveState];
    const saved =
      (lastSave !== saveState && saveState.success) ||
      (lastSaveApprove !== saveApproveState &&
        (saveApproveState.success ||
          saveApproveState.error?.startsWith("Pecahan tersimpan")));
    if (saved) onSaved?.();
  }, [saveState, saveApproveState, onSaved]);
  const [rejectState, rejectAction, rejectPending] = useActionState(
    rejectMandorExpenseBreakdownAction,
    {},
  );
  const rejectScrollYRef = useRef(0);
  function handleRejectSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    rejectScrollYRef.current = window.scrollY;
    void rejectAction(fd);
  }
  useEffect(() => {
    if (!rejectPending && rejectScrollYRef.current > 0) {
      window.scrollTo({ top: rejectScrollYRef.current, behavior: "auto" });
      rejectScrollYRef.current = 0;
    }
  }, [rejectPending, rejectState]);

  const [approveState, setApproveState] = useState<{ error?: string | null }>({});
  const [approveTransition, startApproveTransition] = useTransition();
  const approvePending = approveTransition;
  async function handleApproveSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    startApproveTransition(async () => {
      try {
        await approveMandorExpenseBreakdownAction(fd);
        setApproveState({});
      } catch (err: any) {
        setApproveState({ error: err?.message ?? "Gagal menyetujui." });
      }
    });
  }

  const [reopenState, setReopenState] = useState<{ error?: string | null }>({});
  const [reopenTransition, startReopenTransition] = useTransition();
  const reopenPending = reopenTransition;
  const reopenScrollYRef = useRef(0);
  async function handleReopenSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    reopenScrollYRef.current = window.scrollY;
    startReopenTransition(async () => {
      try {
        await reopenMandorExpenseBreakdownAction(fd);
        setReopenState({});
      } catch (err: any) {
        setReopenState({ error: err?.message ?? "Gagal membuka ulang." });
      }
    });
  }
  useEffect(() => {
    if (!reopenPending && reopenScrollYRef.current > 0) {
      window.scrollTo({ top: reopenScrollYRef.current, behavior: "auto" });
      reopenScrollYRef.current = 0;
    }
  }, [reopenPending, reopenState]);

  const draftTotal = useMemo(() => {
    return rows.reduce(
      (s, r) =>
        s +
        parseRupiahInput(r.amount) +
        (kind === "LABOR" ? draftOvertimeWage(r) : 0),
      0,
    );
  }, [rows, kind]);

  const overtimeInvalid =
    kind === "LABOR" &&
    rows.some((r) => {
      if (!r.overtimeDays.trim()) return false;
      const days = parseQty(r.overtimeDays);
      if (days == null || !isValidOvertimeDays(days, parseQty(r.quantity) ?? 0)) return true;
      return !(parseRupiahInput(r.unitPrice) > 0) || !(parseRupiahInput(r.amount) > 0);
    });

  const showInclusiveTax =
    kind === "MATERIAL" && !isMaterialAlam && !pengelolaan && priceIncludesPpn;
  const isMode010 = showInclusiveTax && fakturPpnCode === "010";
  const dppValue = parseRupiahInput(dppInput);
  const ppnRatePct = parsePctInput(ppnRateInput);
  const pphRatePct = parsePctInput(pphRateInput);

  const effectivePphRatePct = isSiplah
    ? SIPLAH_PPH_RATE_PCT
    : pphRatePct;
  const effectivePphIncluded = isSiplah ? true : pphIncluded;

  const inclusiveTaxPreview = useMemo(() => {
    if (!showInclusiveTax) return null;
    if (fakturPpnCode === "010") {
      if (!(dppValue > 0)) {
        return {
          valid: false as const,
          message: "Isi DPP (harus lebih dari 0).",
        };
      }
      if (ppnRatePct == null || effectivePphRatePct == null) {
        return {
          valid: false as const,
          message: "Isi persen PPN dan PPh (0–100).",
        };
      }
      const rates = computeInclusiveFromRates(
        dppValue,
        ppnRatePct,
        effectivePphRatePct,
        effectivePphIncluded,
      );
      const tax = computeInclusiveMaterialTaxFromRates(
        dppValue,
        ppnRatePct,
        effectivePphRatePct,
      );
      return {
        valid: true as const,
        tax,
        warn: false,
        dpp: dppValue,
        total: rates.total,
        pphIncluded: effectivePphIncluded,
        mode: "010" as const,
      };
    }
    if (!(dppValue > 0 && dppValue < proofAmount)) {
      return {
        valid: false as const,
        message:
          dppValue <= 0
            ? "Isi DPP (harus lebih dari 0)."
            : "DPP harus lebih kecil dari nominal nota.",
      };
    }
    const tax = computeInclusiveMaterialTax(
      proofAmount,
      dppValue,
      effectivePphRatePct != null
        ? effectivePphRatePct / 100
        : undefined,
    );
    const warn = tax.ppn > 0 && ppnDiffersFromRate(dppValue, tax.ppn);
    return {
      valid: true as const,
      tax,
      warn,
      dpp: dppValue,
      total: proofAmount,
      mode: "020" as const,
      pphIncluded: effectivePphIncluded,
    };
  }, [
    showInclusiveTax,
    fakturPpnCode,
    dppValue,
    proofAmount,
    ppnRatePct,
    effectivePphRatePct,
    effectivePphIncluded,
  ]);

  const targetAmount =
    isMode010 && inclusiveTaxPreview?.valid
      ? inclusiveTaxPreview.total
      : proofAmount;

  const matches = draftTotal === targetAmount && draftTotal > 0;
  const savedTotal = lines.reduce((s, l) => s + l.amount, 0);
  const savedMatches = savedTotal === proofAmount && lines.length > 0;
  const canSaveAndApprove = matches && (draftDirty || !savedMatches);
  const canApproveSaved = savedMatches && !draftDirty;

  // 010: DPP > 0 + persen valid. 020/legacy: DPP < nominal nota.
  const dppRangeInvalid = showInclusiveTax
    ? isMode010
      ? !(
          dppValue > 0 &&
          ppnRatePct != null &&
          pphRatePct != null &&
          inclusiveTaxPreview?.valid
        )
      : !(dppValue > 0 && dppValue < proofAmount)
    : false;

  function updateRow(
    key: string,
    patch: Partial<DraftRow>,
    source: "qty" | "price" | "amount" | "other",
  ) {
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== key) return r;
        const next = { ...r, ...patch };
        const qty = parseQty(next.quantity);
        if (source === "qty" || source === "price") {
          const price = parseRupiahInput(next.unitPrice);
          if (qty != null && qty > 0 && price > 0) {
            next.amount = formatNumberId(Math.round(qty * price));
          }
        } else if (source === "amount") {
          const amount = parseRupiahInput(next.amount);
          if (qty != null && qty > 0 && amount > 0) {
            next.unitPrice = formatNumberId(Math.round(amount / qty));
          }
        }
        return next;
      }),
    );
  }

  function switchKind(next: "MATERIAL" | "LABOR") {
    setKind(next);
    setRows((prev) =>
      prev.map((r) => ({
        ...r,
        unit: r.unit || (next === "LABOR" ? "hari" : r.unit),
        laborRole:
          next === "LABOR" ? r.laborRole || "Tukang" : "",
      })),
    );
  }

  const duplicateNames = useMemo(() => {
    if (kind !== "LABOR") return new Set<string>();
    const counts = new Map<string, number>();
    for (const r of rows) {
      const key = normalizeWorkerName(r.description);
      if (!key) continue;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return new Set(
      [...counts.entries()].filter(([, n]) => n > 1).map(([k]) => k),
    );
  }, [kind, rows]);

  const nameListId = `workers-${transactionId}`;

  function pickKnownWorker(rowKey: string, name: string) {
    const known = knownWorkers.find(
      (w) => normalizeWorkerName(w.name) === normalizeWorkerName(name),
    );
    if (!known) {
      updateRow(rowKey, { description: name }, "other");
      return;
    }
    setRows((prev) =>
      prev.map((r) => {
        if (r.key !== rowKey) return r;
        const role = isLaborRole(known.role) ? known.role : r.laborRole || "Tukang";
        const next = {
          ...r,
          description: known.name,
          laborRole: role,
          unitPrice:
            known.dailyWage > 0
              ? formatNumberId(known.dailyWage)
              : r.unitPrice,
        };
        const qty = parseQty(next.quantity);
        const price = parseRupiahInput(next.unitPrice);
        if (qty != null && qty > 0 && price > 0) {
          next.amount = formatNumberId(Math.round(qty * price));
        }
        return next;
      }),
    );
  }

  if (status === "APPROVED" && !canEdit) {
    if (!open) {
      return (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-1 text-[11px] text-slate-700 underline"
        >
          ✓ pecahan disetujui — lihat
        </button>
      );
    }
    return (
      <div className="mt-2">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="mb-1 text-[11px] text-slate-700 underline"
        >
          Sembunyikan
        </button>
        <ApprovedSummary
          kind={initialKind}
          vendor={vendor}
          lines={lines}
          proofAmount={proofAmount}
          laborPeriodStart={laborPeriodStart}
          laborPeriodEnd={laborPeriodEnd}
          laborWeekIndex={laborWeekIndex}
          priceIncludesPpn={priceIncludesPpnInitial}
          taxBaseAmount={taxBaseAmountInitial}
          fakturPpnCode={fakturPpnCodeInitial}
          inclusivePpnRatePct={inclusivePpnRatePctInitial}
          inclusivePphRatePct={inclusivePphRatePctInitial}
          inclusivePphIncluded={inclusivePphIncludedInitial}
          group={initialGroup}
        />
      </div>
    );
  }

  if (status === "APPROVED" && canEdit) {
    if (!open) {
      return (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-1 text-[11px] text-slate-700 underline"
        >
          ✓ pecahan disetujui — lihat
        </button>
      );
    }
    return (
      <div className="mt-2 space-y-2 rounded-lg border border-slate-200 bg-slate-50/60 px-3 py-2.5">
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="text-[11px] text-slate-700 underline"
        >
          Sembunyikan
        </button>
        <ApprovedSummary
          kind={initialKind}
          vendor={vendor}
          lines={lines}
          proofAmount={proofAmount}
          laborPeriodStart={laborPeriodStart}
          laborPeriodEnd={laborPeriodEnd}
          laborWeekIndex={laborWeekIndex}
          priceIncludesPpn={priceIncludesPpnInitial}
          taxBaseAmount={taxBaseAmountInitial}
          fakturPpnCode={fakturPpnCodeInitial}
          inclusivePpnRatePct={inclusivePpnRatePctInitial}
          inclusivePphRatePct={inclusivePphRatePctInitial}
          inclusivePphIncluded={inclusivePphIncludedInitial}
          group={initialGroup}
        />
        <form onSubmit={handleReopenSubmit}>
          <input type="hidden" name="transactionId" value={transactionId} />
          <button type="submit" className="text-xs text-slate-700 underline" disabled={reopenPending}>
            {reopenPending ? "…" : "Buka ulang pecahan"}
          </button>
        </form>
      </div>
    );
  }

  if (!open) {
    const label =
      status === "REJECTED"
        ? "Ditolak — buka pecahan"
        : lines.length > 0
          ? "Buka pecahan"
          : "Pecah nota";
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-1 text-[11px] text-slate-700 underline"
      >
        {label}
      </button>
    );
  }

  return (
    <div className="mt-2 space-y-2 rounded-lg border border-slate-900/10 bg-slate-950/[0.02] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-slate-950">Pecahan Admin</p>
        <div className="flex items-center gap-2">
          <p
            className={`text-[11px] tabular-nums ${
              matches ? "text-slate-700" : "text-slate-900/55"
            }`}
          >
            Total {formatRupiah(draftTotal)}
            {matches
              ? isMode010
                ? " · sesuai total (DPP+% )"
                : " · sesuai nota"
              : ` · target ${formatRupiah(targetAmount)}`}
          </p>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="text-[11px] text-slate-700 underline"
          >
            Sembunyikan
          </button>
        </div>
      </div>

      {status === "REJECTED" ? (
        <div className="rounded-md border border-rose-200 bg-rose-50 px-2.5 py-2 text-xs text-rose-950">
          <p className="font-medium">Ditolak — minta foto/nota ulang</p>
          {rejectNote ? <p className="mt-0.5">{rejectNote}</p> : null}
        </div>
      ) : null}

      {canEdit ? (
        <>
          <div className="flex flex-wrap gap-3 text-xs">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="radio"
                name={`kind-${transactionId}`}
                checked={kind === "MATERIAL" && !isMaterialAlam && !pengelolaan}
                onChange={() => {
                  setKind("MATERIAL");
                  setIsMaterialAlam(false);
                  setPengelolaan(false);
                }}
              />
              Pembelian bahan
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="radio"
                name={`kind-${transactionId}`}
                checked={kind === "MATERIAL" && isMaterialAlam}
                onChange={() => {
                  setKind("MATERIAL");
                  setIsMaterialAlam(true);
                  setPriceIncludesPpn(false);
                  setPengelolaan(false);
                }}
              />
              Pembelian material alam
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="radio"
                name={`kind-${transactionId}`}
                checked={kind === "LABOR"}
                onChange={() => {
                  setKind("LABOR");
                  setIsMaterialAlam(false);
                  setPriceIncludesPpn(false);
                  setPengelolaan(false);
                }}
              />
              Bayar pekerja
            </label>
            {allowGroups || pengelolaan ? (
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="radio"
                  name={`kind-${transactionId}`}
                  checked={kind === "MATERIAL" && pengelolaan}
                  disabled={!allowGroups}
                  onChange={() => {
                    setKind("MATERIAL");
                    setIsMaterialAlam(false);
                    setPriceIncludesPpn(false);
                    setPengelolaan(true);
                  }}
                />
                Dana Pengelolaan (operasional)
              </label>
            ) : null}
          </div>

          {pengelolaan ? (
            <p className="rounded-md border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-900">
              Masuk LPJ sebagai Dana Pengelolaan (BKU kode D, bebas pajak). Di Owner tetap nota Mandor.
            </p>
          ) : null}

          {kind === "MATERIAL" && !isMaterialAlam && !pengelolaan ? (
            <div className="space-y-2 rounded-md border border-slate-900/10 bg-slate-950/[0.02] px-2.5 py-2">
              <label className="inline-flex items-center gap-1.5 text-xs">
                <input
                  type="checkbox"
                  checked={priceIncludesPpn}
                  onChange={(e) => setPriceIncludesPpn(e.target.checked)}
                />
                Pembelian sudah termasuk pajak
              </label>
              {priceIncludesPpn ? (
                <div className="space-y-1.5">
                  <fieldset className="space-y-1 text-[11px] text-slate-900/80">
                    <legend className="font-medium text-slate-900/70">
                      Jalur pembelian
                    </legend>
                    <label className="flex items-start gap-1.5">
                      <input
                        type="radio"
                        name={`siplah-${transactionId}`}
                        checked={!isSiplah}
                        onChange={() => {
                          setIsSiplah(false);
                          setPphRateInput(String(DEFAULT_INCLUSIVE_PPH_RATE_PCT));
                        }}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="font-medium">Tanpa SIPLAH</span> — PPh
                        1,5% (sesuai faktur)
                      </span>
                    </label>
                    <label className="flex items-start gap-1.5">
                      <input
                        type="radio"
                        name={`siplah-${transactionId}`}
                        checked={isSiplah}
                        onChange={() => {
                          setIsSiplah(true);
                          setPphRateInput(String(SIPLAH_PPH_RATE_PCT));
                          setPphIncluded(true);
                        }}
                        className="mt-0.5"
                      />
                      <span>
                        <span className="font-medium">Dengan SIPLAH</span> — PPh
                        0,5% sudah include (Terima+Bayar netto 0)
                      </span>
                    </label>
                  </fieldset>
                  <label className="block text-[11px] text-slate-900/70">
                    Kode faktur e-Faktur
                    <select
                      value={fakturPpnCode}
                      onChange={(e) =>
                        setFakturPpnCode(
                          e.target.value === "010" || e.target.value === "020"
                            ? e.target.value
                            : "",
                        )
                      }
                      required
                      className={`${cell} mt-0.5 block max-w-[16rem]`}
                    >
                      <option value="">Pilih kode…</option>
                      <option value="020">
                        020 — bendahara pungut (belanja = DPP + Bayar PPN)
                      </option>
                      <option value="010">
                        010 — PPN di penjual (DPP + % → total invoice)
                      </option>
                    </select>
                  </label>
                  <label className="block text-[11px] text-slate-900/70">
                    DPP (dasar pengenaan pajak)
                    <input
                      value={dppInput}
                      onChange={(e) => setDppInput(e.target.value)}
                      placeholder="Contoh: 5.000.000"
                      className={`${cell} mt-0.5 block max-w-[12rem] tabular-nums`}
                    />
                  </label>
                  {fakturPpnCode === "010" ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap gap-2">
                        <label className="block text-[11px] text-slate-900/70">
                          % PPN
                          <input
                            value={ppnRateInput}
                            onChange={(e) => setPpnRateInput(e.target.value)}
                            placeholder="11"
                            inputMode="decimal"
                            className={`${cell} mt-0.5 block w-20 tabular-nums`}
                          />
                        </label>
                        <label className="block text-[11px] text-slate-900/70">
                          % PPh
                          <input
                            value={
                              isSiplah
                                ? String(SIPLAH_PPH_RATE_PCT)
                                : pphRateInput
                            }
                            onChange={(e) => setPphRateInput(e.target.value)}
                            placeholder="1,5"
                            inputMode="decimal"
                            disabled={isSiplah}
                            className={`${cell} mt-0.5 block w-20 tabular-nums disabled:opacity-60`}
                          />
                        </label>
                      </div>
                      {isSiplah ? (
                        <p className="text-[11px] text-slate-900/70">
                          SIPLAH: PPh 0,5% tercatat include (tidak menambah total /
                          tidak potong kas tambahan).
                        </p>
                      ) : (
                        <fieldset className="space-y-1 text-[11px] text-slate-900/80">
                          <legend className="font-medium text-slate-900/70">
                            PPh di invoice
                          </legend>
                          <label className="flex items-start gap-1.5">
                            <input
                              type="radio"
                              name={`pphMode-${transactionId}`}
                              checked={!pphIncluded}
                              onChange={() => setPphIncluded(false)}
                              className="mt-0.5"
                            />
                            <span>
                              <span className="font-medium">Exclude</span> — PPh
                              menambah total
                            </span>
                          </label>
                          <label className="flex items-start gap-1.5">
                            <input
                              type="radio"
                              name={`pphMode-${transactionId}`}
                              checked={pphIncluded}
                              onChange={() => setPphIncluded(true)}
                              className="mt-0.5"
                            />
                            <span>
                              <span className="font-medium">Include</span> — PPh
                              tercatat, tidak menambah total
                            </span>
                          </label>
                        </fieldset>
                      )}
                    </div>
                  ) : null}
                  {inclusiveTaxPreview && !inclusiveTaxPreview.valid ? (
                    <p className="text-[11px] text-rose-700">
                      {inclusiveTaxPreview.message}
                    </p>
                  ) : null}
                  {inclusiveTaxPreview?.valid ? (
                    <div className="text-[11px] text-slate-900/80">
                      {fakturPpnCode === "010" ? (
                        <p>
                          PPN ({ppnRateInput}%) ={" "}
                          <span className="tabular-nums font-medium">
                            {formatRupiah(inclusiveTaxPreview.tax.ppn)}
                          </span>
                          {" · "}
                          PPh ({pphRateInput}%) ={" "}
                          <span className="tabular-nums font-medium">
                            {formatRupiah(inclusiveTaxPreview.tax.pph)}
                          </span>
                          {pphIncluded
                            ? " (tercatat, tidak menambah total)"
                            : " (menambah total)"}
                          {" · "}
                          <span className="font-semibold">
                            Total belanja ={" "}
                            <span className="tabular-nums">
                              {formatRupiah(inclusiveTaxPreview.total)}
                            </span>
                          </span>
                        </p>
                      ) : (
                        <p>
                          PPN = nota − DPP ={" "}
                          <span className="tabular-nums font-medium">
                            {formatRupiah(inclusiveTaxPreview.tax.ppn)}
                          </span>
                          {" · "}
                          PPh {isSiplah ? "0,5" : "1,5"}% × DPP ={" "}
                          <span className="tabular-nums font-medium">
                            {formatRupiah(inclusiveTaxPreview.tax.pph)}
                          </span>
                          {isSiplah
                            ? " (include, Terima+Bayar netto 0)"
                            : ""}
                        </p>
                      )}
                      {fakturPpnCode === "020" ? (
                        <p className="mt-0.5 text-slate-900/55">
                          {isSiplah
                            ? "BKU: belanja = DPP; Bayar PPN potong kas; PPh 0,5% SIPLAH Terima+Bayar netto 0."
                            : "BKU: belanja = DPP; Bayar PPN memotong kas (tanpa Terima PPN)."}
                        </p>
                      ) : null}
                      {fakturPpnCode === "010" ? (
                        <p className="mt-0.5 text-slate-900/55">
                          {effectivePphIncluded
                            ? "BKU: DPP + PPN potong kas; PPh tercatat (Terima+Bayar netto 0). Samakan pecahan dengan total (DPP+PPN)."
                            : "BKU: DPP + PPN + PPh potong kas. Samakan pecahan baris dengan total."}
                        </p>
                      ) : null}
                      {inclusiveTaxPreview.tax.totalTax === 0 ? (
                        <p className="mt-0.5 text-slate-900/55">
                          DPP ≤ Rp 2.000.000 — tidak kena PPN/PPh material.
                        </p>
                      ) : null}
                      {"warn" in inclusiveTaxPreview &&
                      inclusiveTaxPreview.warn ? (
                        <p className="mt-0.5 text-amber-800">
                          Peringatan: PPN jauh dari 11% × DPP. Periksa ulang DPP.
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {notaTanggal ? (
            <div className="flex flex-wrap items-end gap-2 text-xs">
              <label className="text-[11px] text-slate-900/70">
                Tanggal Nota
                <input
                  type="date"
                  required
                  value={notaTanggal}
                  onChange={(e) => setNotaTanggal(e.target.value)}
                  className={`${cell} mt-0.5 block min-w-[9.5rem]`}
                />
              </label>
              <p className="pb-2 text-[10px] text-slate-900/55">
                Sesuaikan dengan tanggal di nota fisik (jika berbeda dengan tanggal upload Mandor).
              </p>
            </div>
          ) : null}

          {kind === "MATERIAL" ? (
            <input
              value={vendorName}
              onChange={(e) => setVendorName(e.target.value)}
              placeholder="Nama toko (opsional), mis. Toko bangunan OPOJARE"
              className={`${cell} text-sm`}
            />
          ) : (
            <div className="space-y-2">
              <input
                value={vendorName}
                onChange={(e) => setVendorName(e.target.value)}
                placeholder="Catatan BKU (opsional) — kosongkan untuk otomatis “Kuitansi upah mg-…”"
                className={`${cell} w-full text-sm`}
              />
              <p className="text-[11px] text-slate-900/55">
                Isi periode gaji, nama pekerja + peran (Tukang / Pembantu tukang).
                Nama yang sama tidak boleh dobel dalam satu pecah nota.
                {knownWorkers.length > 0
                  ? " Ketik untuk memilih dari daftar pekerja proyek."
                  : ""}
                {laborWeekIndex != null && laborWeekIndex > 0
                  ? ` · Minggu Ke ${laborWeekIndex}`
                  : ""}
              </p>
              <div className="flex flex-wrap items-end gap-2">
                <label className="text-[11px] text-slate-900/70">
                  Tanggal awal
                  <input
                    type="date"
                    required={kind === "LABOR"}
                    value={periodStart}
                    onChange={(e) => setPeriodStart(e.target.value)}
                    className={`${cell} mt-0.5 block min-w-[9.5rem]`}
                  />
                </label>
                <span className="pb-2 text-[11px] text-slate-900/45">sampai</span>
                <label className="text-[11px] text-slate-900/70">
                  Tanggal akhir
                  <input
                    type="date"
                    required={kind === "LABOR"}
                    value={periodEnd}
                    onChange={(e) => setPeriodEnd(e.target.value)}
                    className={`${cell} mt-0.5 block min-w-[9.5rem]`}
                  />
                </label>
              </div>
            </div>
          )}

          <div className="overflow-x-auto rounded border border-slate-900/10 bg-[var(--card)]">
            {kind === "LABOR" && knownWorkers.length > 0 ? (
              <datalist id={nameListId}>
                {knownWorkers.map((w) => (
                  <option key={w.name} value={w.name}>
                    {w.role}
                  </option>
                ))}
              </datalist>
            ) : null}
            <table
              className={`w-full border-collapse text-left text-[11px] ${
                kind === "LABOR" ? "min-w-[720px]" : "min-w-[520px]"
              }`}
            >
              <thead>
                <tr className="border-b border-slate-900/10 bg-slate-950/[0.03] text-slate-900/55">
                  <th className="w-12 px-1.5 py-1.5 font-medium">Qty</th>
                  <th className="w-12 px-1.5 py-1.5 font-medium">Sat</th>
                  <th className="px-1.5 py-1.5 font-medium">
                    {kind === "LABOR" ? "Nama pekerja" : "Keterangan"}
                  </th>
                  {kind === "LABOR" ? (
                    <th className="w-[8.5rem] px-1.5 py-1.5 font-medium">
                      Peran
                    </th>
                  ) : null}
                  <th className="w-[7.5rem] px-1.5 py-1.5 font-medium">
                    {kind === "LABOR" ? "Upah/hari" : "Harga sat"}
                  </th>
                  {kind === "LABOR" ? (
                    <th
                      className="w-[7rem] px-1.5 py-1.5 font-medium"
                      title="Tiap hari lembur dibayar 1/2 hari"
                    >
                      Lembur (hari)
                    </th>
                  ) : null}
                  <th className="w-[7.5rem] px-1.5 py-1.5 font-medium">
                    Jumlah
                  </th>
                  <th className="w-8 px-1 py-1.5" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const dup =
                    kind === "LABOR" &&
                    r.description.trim() &&
                    duplicateNames.has(normalizeWorkerName(r.description));
                  return (
                  <tr key={r.key} className="border-b border-slate-900/6">
                    <td className="px-1 py-1 align-top">
                      <input
                        className={cell}
                        inputMode="decimal"
                        value={r.quantity}
                        placeholder="1"
                        onChange={(e) =>
                          updateRow(r.key, { quantity: e.target.value }, "qty")
                        }
                      />
                    </td>
                    <td className="px-1 py-1 align-top">
                      <input
                        className={cell}
                        value={r.unit}
                        placeholder={kind === "LABOR" ? "hari" : "m3"}
                        onChange={(e) =>
                          updateRow(r.key, { unit: e.target.value }, "other")
                        }
                      />
                    </td>
                    <td className="px-1 py-1 align-top">
                      <input
                        className={`${cell} ${dup ? "border-rose-400" : ""}`}
                        list={kind === "LABOR" ? nameListId : undefined}
                        value={r.description}
                        placeholder={
                          kind === "LABOR" ? "Nama pekerja" : "Hebel, besi…"
                        }
                        onChange={(e) =>
                          pickKnownWorker(r.key, e.target.value)
                        }
                      />
                      {dup ? (
                        <p className="mt-0.5 text-[10px] text-rose-700">
                          Nama dobel
                        </p>
                      ) : null}
                    </td>
                    {kind === "LABOR" ? (
                      <td className="px-1 py-1 align-top">
                        <select
                          className={cell}
                          value={r.laborRole || "Tukang"}
                          onChange={(e) =>
                            updateRow(
                              r.key,
                              { laborRole: e.target.value },
                              "other",
                            )
                          }
                        >
                          {LABOR_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                      </td>
                    ) : null}
                    <td className="px-1 py-1 align-top">
                      <input
                        className={cell}
                        inputMode="numeric"
                        value={r.unitPrice}
                        placeholder="0"
                        onChange={(e) => {
                          const n = parseRupiahInput(e.target.value);
                          updateRow(
                            r.key,
                            {
                              unitPrice: n > 0 ? formatNumberId(n) : "",
                            },
                            "price",
                          );
                        }}
                      />
                    </td>
                    {kind === "LABOR" ? (
                      <td className="px-1 py-1 align-top">
                        <OvertimeCell
                          row={r}
                          onChange={(v) =>
                            updateRow(r.key, { overtimeDays: v }, "other")
                          }
                        />
                      </td>
                    ) : null}
                    <td className="px-1 py-1 align-top">
                      {kind === "LABOR" && draftOvertimeWage(r) > 0 ? (
                        <>
                          <div
                            className={`${cell} flex items-center bg-slate-950/[0.03] tabular-nums font-medium`}
                            title="Upah harian + lembur (ubah lewat hari, upah/hari, atau hari lembur)"
                          >
                            {formatNumberId(
                              parseRupiahInput(r.amount) + draftOvertimeWage(r),
                            )}
                          </div>
                          <p className="mt-0.5 text-[10px] text-slate-900/60">
                            {formatNumberId(parseRupiahInput(r.amount))} +{" "}
                            {formatNumberId(draftOvertimeWage(r))} lembur
                          </p>
                        </>
                      ) : (
                        <input
                          className={cell}
                          inputMode="numeric"
                          value={r.amount}
                          placeholder="0"
                          onChange={(e) => {
                            const n = parseRupiahInput(e.target.value);
                            updateRow(
                              r.key,
                              { amount: n > 0 ? formatNumberId(n) : "" },
                              "amount",
                            );
                          }}
                        />
                      )}
                    </td>
                    <td className="px-1 py-1 align-top text-center">
                      {rows.length > 1 ? (
                        <button
                          type="button"
                          className="text-rose-600"
                          title="Hapus baris"
                          onClick={() =>
                            setRows((prev) =>
                              prev.filter((x) => x.key !== r.key),
                            )
                          }
                        >
                          ×
                        </button>
                      ) : null}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-950/[0.03] text-xs">
                  <td
                    colSpan={kind === "LABOR" ? 6 : 4}
                    className="px-1.5 py-1.5 text-right font-medium"
                  >
                    Total
                  </td>
                  <td
                    className={`px-1.5 py-1.5 tabular-nums font-medium ${
                      matches ? "text-slate-700" : "text-rose-800"
                    }`}
                  >
                    {formatRupiah(draftTotal)}
                  </td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className="text-xs text-slate-700 underline"
              onClick={() => setRows((prev) => [...prev, emptyRow(kind)])}
            >
              + Baris
            </button>

            <form onSubmit={handleSaveSubmit} className="contents">
              <input type="hidden" name="transactionId" value={transactionId} />
              <input type="hidden" name="kind" value={kind} />
              <input type="hidden" name="isMaterialAlam" value={isMaterialAlam ? "true" : "false"} />
              {allowGroups ? (
                <input
                  type="hidden"
                  name="group"
                  value={kind === "MATERIAL" && pengelolaan ? "PENGELOLAAN" : ""}
                />
              ) : null}
              <input
                type="hidden"
                name="priceIncludesPpn"
                value={
                  kind === "MATERIAL" && !isMaterialAlam && !pengelolaan && priceIncludesPpn
                    ? "true"
                    : "false"
                }
              />
              <input
                type="hidden"
                name="taxBaseAmount"
                value={
                  kind === "MATERIAL" && !isMaterialAlam && !pengelolaan && priceIncludesPpn
                    ? String(dppValue || 0)
                    : ""
                }
              />
              <input
                type="hidden"
                name="fakturPpnCode"
                value={
                  kind === "MATERIAL" &&
                  !isMaterialAlam &&
                  !pengelolaan &&
                  priceIncludesPpn
                    ? fakturPpnCode
                    : ""
                }
              />
              <input
                type="hidden"
                name="inclusivePpnRatePct"
                value={
                  kind === "MATERIAL" &&
                  !isMaterialAlam &&
                  !pengelolaan &&
                  priceIncludesPpn &&
                  fakturPpnCode === "010"
                    ? String(ppnRatePct ?? "")
                    : ""
                }
              />
              <input
                type="hidden"
                name="inclusivePphRatePct"
                value={
                  kind === "MATERIAL" &&
                  !isMaterialAlam &&
                  !pengelolaan &&
                  priceIncludesPpn
                    ? String(
                        isSiplah
                          ? SIPLAH_PPH_RATE_PCT
                          : fakturPpnCode === "010"
                            ? (pphRatePct ?? "")
                            : DEFAULT_INCLUSIVE_PPH_RATE_PCT,
                      )
                    : ""
                }
              />
              <input
                type="hidden"
                name="inclusivePphIncluded"
                value={
                  kind === "MATERIAL" &&
                  !isMaterialAlam &&
                  !pengelolaan &&
                  priceIncludesPpn
                    ? isSiplah || (fakturPpnCode === "010" && pphIncluded)
                      ? "true"
                      : "false"
                    : ""
                }
              />
              <input
                type="hidden"
                name="isSiplah"
                value={
                  kind === "MATERIAL" &&
                  !isMaterialAlam &&
                  !pengelolaan &&
                  priceIncludesPpn &&
                  isSiplah
                    ? "true"
                    : "false"
                }
              />
              <input type="hidden" name="vendor" value={vendorName} />
              <input
                type="hidden"
                name="notaDate"
                value={notaTanggal}
              />
              <input
                type="hidden"
                name="laborPeriodStart"
                value={kind === "LABOR" ? periodStart : ""}
              />
              <input
                type="hidden"
                name="laborPeriodEnd"
                value={kind === "LABOR" ? periodEnd : ""}
              />
              <input
                type="hidden"
                name="linesJson"
                value={JSON.stringify(
                  rows
                    .filter((r) => r.description.trim() && parseRupiahInput(r.amount) > 0)
                    .flatMap((r) => {
                      const base = {
                        description: r.description.trim(),
                        laborRole:
                          kind === "LABOR" ? r.laborRole || "Tukang" : null,
                        quantity: parseQty(r.quantity),
                        unit: r.unit.trim() || null,
                        unitPrice: parseRupiahInput(r.unitPrice) || null,
                        amount: parseRupiahInput(r.amount),
                        isMaterialAlam: kind === "MATERIAL" && isMaterialAlam,
                      };
                      const otWage = kind === "LABOR" ? draftOvertimeWage(r) : 0;
                      if (otWage <= 0) return [base];
                      return [
                        base,
                        {
                          ...base,
                          quantity: parseQty(r.overtimeDays),
                          unit: OVERTIME_UNIT,
                          unitPrice: overtimeWage(parseRupiahInput(r.unitPrice), 1),
                          amount: otWage,
                        },
                      ];
                    }),
                )}
              />
              <button
                type="submit"
                disabled={
                  savePending ||
                  saveApprovePending ||
                  duplicateNames.size > 0 ||
                  overtimeInvalid ||
                  dppRangeInvalid ||
                  (kind === "LABOR" && (!periodStart || !periodEnd))
                }
                className="rounded-md bg-slate-800 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
              >
                {savePending ? "Menyimpan…" : "Simpan pecahan"}
              </button>
              {canSaveAndApprove ? (
                <button
                  type="submit"
                  data-intent="approve"
                  disabled={
                    savePending ||
                    saveApprovePending ||
                    duplicateNames.size > 0 ||
                  overtimeInvalid ||
                    dppRangeInvalid ||
                    (kind === "LABOR" && (!periodStart || !periodEnd))
                  }
                  className="rounded-md bg-slate-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                >
                  {saveApprovePending ? "Menyimpan…" : "Simpan & setujui"}
                </button>
              ) : null}
            </form>

            {canApproveSaved ? (
              <form onSubmit={handleApproveSubmit}>
                <input type="hidden" name="transactionId" value={transactionId} />
                <button
                  type="submit"
                  disabled={approvePending}
                  className="rounded-md bg-slate-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
                >
                  {approvePending ? "…" : "Setujui (sesuai nota)"}
                </button>
              </form>
            ) : null}

            <button
              type="button"
              className="rounded-md border border-rose-300 px-3 py-1.5 text-xs font-medium text-rose-800"
              onClick={() => setRejectOpen((v) => !v)}
            >
              Tolak
            </button>
          </div>

          {saveState.error ? <Alert>{saveState.error}</Alert> : null}
          {saveState.success && !draftDirty ? (
            <p className="text-xs text-slate-800">{saveState.success}</p>
          ) : null}
          {saveApproveState.error ? <Alert>{saveApproveState.error}</Alert> : null}
          {approveState.error ? <Alert>{approveState.error}</Alert> : null}

          {rejectOpen ? (
            <form onSubmit={handleRejectSubmit} className="space-y-2 border-t border-slate-900/8 pt-2">
              <input type="hidden" name="transactionId" value={transactionId} />
              <textarea
                name="note"
                required
                rows={2}
                className={`${cell} text-sm`}
                placeholder="Alasan tolak, mis. foto buram / nominal tidak terbaca — minta kirim ulang. Mandor harus ganti bukti agar sesuai."
              />
              <button
                type="submit"
                disabled={rejectPending}
                className="rounded-md bg-rose-700 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60"
              >
                {rejectPending ? "Mengirim…" : "Kirim penolakan ke Mandor"}
              </button>
              {rejectState.error ? <Alert>{rejectState.error}</Alert> : null}
              {rejectState.success ? (
                <p className="text-xs text-slate-800">{rejectState.success}</p>
              ) : null}
            </form>
          ) : null}

          {afterActions}
        </>
      ) : lines.length > 0 ? (
        <ReadonlyTable kind={initialKind} vendor={vendor} lines={lines} />
      ) : (
        <p className="text-xs text-slate-900/55">Belum dipecah.</p>
      )}
    </div>
  );
}

function ApprovedSummary({
  kind,
  vendor,
  lines,
  proofAmount,
  laborPeriodStart,
  laborPeriodEnd,
  laborWeekIndex,
  priceIncludesPpn,
  taxBaseAmount,
  fakturPpnCode,
  inclusivePpnRatePct = null,
  inclusivePphRatePct = null,
  inclusivePphIncluded = null,
  group = null,
}: {
  group?: "PENGELOLAAN" | null;
  kind: "MATERIAL" | "LABOR";
  vendor: string | null | undefined;
  lines: ExpenseLineRow[];
  proofAmount: number;
  laborPeriodStart?: Date | string | null;
  laborPeriodEnd?: Date | string | null;
  laborWeekIndex?: number | null;
  priceIncludesPpn?: boolean;
  taxBaseAmount?: number | null;
  fakturPpnCode?: string | null;
  inclusivePpnRatePct?: number | null;
  inclusivePphRatePct?: number | null;
  inclusivePphIncluded?: boolean | null;
}) {
  const start = toDateInputValue(laborPeriodStart);
  const end = toDateInputValue(laborPeriodEnd);
  const isNatMat =
    kind === "MATERIAL" &&
    lines.length > 0 &&
    lines.every((l) => l.isMaterialAlam);
  const dpp =
    priceIncludesPpn && taxBaseAmount != null && taxBaseAmount > 0
      ? Math.round(taxBaseAmount)
      : null;
  const inclusive =
    dpp == null
      ? null
      : fakturPpnCode === "010"
        ? computeInclusiveMaterialTaxFromRates(
            dpp,
            inclusivePpnRatePct ?? DEFAULT_INCLUSIVE_PPN_RATE_PCT,
            inclusivePphRatePct ?? DEFAULT_INCLUSIVE_PPH_RATE_PCT,
          )
        : computeInclusiveMaterialTax(proofAmount, dpp);
  return (
    <div className="mt-2 space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/50 px-2.5 py-2">
      <p className="text-xs font-medium text-slate-900">
        ✓ Disetujui ·{" "}
        {kind === "MATERIAL"
          ? group === "PENGELOLAAN"
            ? "Dana Pengelolaan (operasional)"
            : isNatMat
              ? "Pembelian material alam"
              : "Pembelian bahan"
          : "Bayar pekerja"}
        {vendor ? ` · ${tidyCase(vendor)}` : ""}
        {kind === "LABOR" && laborWeekIndex
          ? ` · Minggu Ke ${laborWeekIndex}`
          : ""}
        {kind === "LABOR" && start && end ? ` · ${start} s/d ${end}` : ""} ·{" "}
        {formatRupiah(proofAmount)}
      </p>
      {inclusive && dpp != null ? (
        <p className="text-[11px] text-slate-900/80">
          Termasuk pajak
          {fakturPpnCode === "010" || fakturPpnCode === "020"
            ? ` · faktur ${fakturPpnCode}`
            : " · legacy"}
          {" · "}DPP {formatRupiah(dpp)}
          {inclusive.totalTax > 0
            ? ` · PPN ${formatRupiah(inclusive.ppn)} · PPh ${formatRupiah(inclusive.pph)}${
                fakturPpnCode === "010"
                  ? inclusivePphIncluded === true
                    ? " (include)"
                    : " (exclude)"
                  : ""
              }`
            : " · di bawah ambang"}
        </p>
      ) : null}
      <ReadonlyTable kind={kind} vendor={null} lines={lines} compact />
    </div>
  );
}

function OvertimeCell({
  row,
  onChange,
}: {
  row: DraftRow;
  onChange: (value: string) => void;
}) {
  const raw = row.overtimeDays.trim();
  const days = raw ? parseQty(raw) : null;
  const workDays = parseQty(row.quantity) ?? 0;
  const daily = parseRupiahInput(row.unitPrice);
  let note: ReactNode = null;
  if (raw) {
    if (!(workDays > 0) || !(parseRupiahInput(row.amount) > 0)) {
      note = <span className="text-rose-700">Isi hari kerja</span>;
    } else if (!(daily > 0)) {
      note = <span className="text-rose-700">Isi upah/hari</span>;
    } else if (days == null || !isValidOvertimeDays(days, workDays)) {
      note = (
        <span className="text-rose-700">
          Bulat, maks. {formatDays(workDays)} hari
        </span>
      );
    } else {
      note = (
        <span className="text-slate-900/60">
          {days} × ½ hari = {formatRupiah(overtimeWage(daily, days))}
        </span>
      );
    }
  }
  return (
    <>
      <input
        className={cell}
        inputMode="numeric"
        value={row.overtimeDays}
        placeholder="—"
        onChange={(e) => onChange(e.target.value)}
      />
      {note ? <p className="mt-0.5 text-[10px]">{note}</p> : null}
    </>
  );
}

function ReadonlyTable({
  kind,
  vendor,
  lines,
  compact,
}: {
  kind: "MATERIAL" | "LABOR";
  vendor: string | null | undefined;
  lines: ExpenseLineRow[];
  compact?: boolean;
}) {
  const total = lines.reduce((s, l) => s + l.amount, 0);
  return (
    <div className={compact ? "" : "overflow-x-auto"}>
      {vendor ? (
        <p className="mb-1 text-[11px] text-slate-900/55">{tidyCase(vendor)}</p>
      ) : null}
      <table className="w-full text-left text-[11px]">
        <thead>
          <tr className="text-slate-900/50">
            <th className="pr-2 font-medium">Qty</th>
            <th className="pr-2 font-medium">Sat</th>
            <th className="pr-2 font-medium">
              {kind === "LABOR" ? "Nama pekerja" : "Keterangan"}
            </th>
            {kind === "LABOR" ? (
              <th className="pr-2 font-medium">Peran</th>
            ) : null}
            <th className="pr-2 text-right font-medium">
              {kind === "LABOR" ? "Upah" : "Harga"}
            </th>
            <th className="text-right font-medium">Jumlah</th>
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const qty = l.quantity ?? l.workDays;
            const price = l.unitPrice ?? l.dailyRate;
            const ot = kind === "LABOR" && isOvertimeLine(l);
            return (
              <tr key={l.id} className="border-t border-slate-900/5">
                <td className="py-0.5 pr-2 tabular-nums">
                  {qty != null ? (ot ? formatDays(qty) : qty) : "—"}
                </td>
                <td className="py-0.5 pr-2">{l.unit ?? "—"}</td>
                <td className="py-0.5 pr-2">
                  {ot ? "Lembur " : ""}
                  {tidyCase(l.description)}
                </td>
                {kind === "LABOR" ? (
                  <td className="py-0.5 pr-2">
                    {l.laborRole ? tidyCase(l.laborRole) : "—"}
                  </td>
                ) : null}
                <td className="py-0.5 pr-2 text-right tabular-nums">
                  {ot
                    ? `½ × ${formatRupiah(l.dailyRate ?? 0)}`
                    : price != null
                      ? formatRupiah(price)
                      : "—"}
                </td>
                <td className="py-0.5 text-right tabular-nums text-rose-800">
                  {formatRupiah(l.amount)}
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="border-t border-slate-900/10 font-medium">
            <td colSpan={kind === "LABOR" ? 5 : 4} className="pt-1 text-right">
              Total
            </td>
            <td className="pt-1 text-right tabular-nums">{formatRupiah(total)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
