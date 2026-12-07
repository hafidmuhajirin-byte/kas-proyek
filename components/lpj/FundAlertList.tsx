import Link from "next/link";
import type { AlertLevel, FundAlert } from "@/lib/lpj/physical-progress";

export const ALERT_TONE: Record<AlertLevel, string> = {
  red: "border-red-200 bg-red-50 text-red-800",
  orange: "border-orange-200 bg-orange-50 text-orange-800",
  yellow: "border-amber-200 bg-amber-50 text-amber-800",
  blue: "border-sky-200 bg-sky-50 text-sky-800",
};

const ACTION_LABEL: Record<NonNullable<FundAlert["href"]>, string> = {
  bank: "Buku Bank",
  progres: "Progres Fisik",
  nota: "Tambah nota LPJ",
};

export function FundAlertList({
  alerts,
  projectId,
  showActions = true,
  canAddNota = false,
  emptyText = "Kas dan progres aman.",
}: {
  alerts: FundAlert[];
  projectId: string;
  showActions?: boolean;
  canAddNota?: boolean;
  emptyText?: string | null;
}) {
  if (alerts.length === 0) {
    if (!emptyText) return null;
    return (
      <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
        ✓ {emptyText}
      </p>
    );
  }
  return (
    <ul className="space-y-2">
      {alerts.map((a) => {
        const href = a.href === "nota" && !canAddNota ? null : a.href;
        return (
          <li
            key={a.code}
            className={`flex flex-col gap-2 rounded-lg border px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between ${ALERT_TONE[a.level]}`}
          >
            <span className="min-w-0">{a.text}</span>
            {showActions && href ? (
              <Link
                href={`/admin/lpj/${projectId}/${href}`}
                className="shrink-0 rounded-md border border-black/10 bg-[var(--card)]/70 px-2.5 py-1 text-xs font-medium hover:bg-[var(--card)]"
              >
                {ACTION_LABEL[href]} →
              </Link>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export function FundAlertBadges({ alerts }: { alerts: FundAlert[] }) {
  const counts = new Map<AlertLevel, number>();
  for (const a of alerts) counts.set(a.level, (counts.get(a.level) ?? 0) + 1);
  const order: AlertLevel[] = ["red", "orange", "yellow", "blue"];
  if (alerts.length === 0) {
    return (
      <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] text-emerald-800">
        Aman
      </span>
    );
  }
  return (
    <span className="flex flex-wrap gap-1">
      {order
        .filter((l) => counts.get(l))
        .map((l) => {
          const first = alerts.find((a) => a.level === l)!;
          const n = counts.get(l)!;
          return (
            <span
              key={l}
              title={alerts.filter((a) => a.level === l).map((a) => a.text).join("\n")}
              className={`max-w-[16rem] truncate rounded-full border px-2 py-0.5 text-[11px] ${ALERT_TONE[l]}`}
            >
              {badgeLabel(first)}
              {n > 1 ? ` +${n - 1}` : ""}
            </span>
          );
        })}
    </span>
  );
}

function badgeLabel(a: FundAlert): string {
  switch (a.code) {
    case "KAS_MINUS":
      return "Kas minus";
    case "BANK_KURANG":
      return "Perlu 30%";
    case "DANA_DINI":
      return "Minta dana";
    case "KRITIS":
      return "Deviasi kritis";
    case "MULAI_SEBELUM_AMBIL":
      return "Tgl mulai salah";
    case "NOTA_LPJ":
      return "Kurang nota";
    case "SISA_SPK":
      return "Sisa SPK";
    case "BANK_HAMPIR_HABIS":
      return "Dana 70% hampir habis";
    case "ISI_PROGRES":
      return "Isi progres";
    case "TARGET_KOSONG":
    case "TARGET_BELUM_LENGKAP":
    case "TARGET_AKHIR":
      return "Target belum lengkap";
    case "MULAI_TERLAMBAT":
      return "Mulai terlambat";
    case "SIAP_BA50":
      return "Siap BA 50%";
    case "BA_SERAH_TERIMA":
      return "BA serah terima";
    default:
      return a.text;
  }
}
