export function formatRupiah(amount: number): string {
  const formatted = new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
  return formatted.replace(/\u00A0/g, " ");
}

export function formatNumberId(amount: number): string {
  return new Intl.NumberFormat("id-ID").format(amount);
}

/**
 * Parse input Rupiah format ID: titik = ribuan, koma = desimal.
 * Contoh: "94.594.594,59" → 94594595 (dibulatkan ke rupiah utuh).
 * Tanpa koma: hanya digit (titik ribuan diabaikan) → integer.
 */
export function parseRupiahInput(value: string): number {
  const raw = value.trim();
  if (!raw) return 0;

  if (raw.includes(",")) {
    const [intPart, fracPart = ""] = raw.split(",");
    const intDigits = intPart.replace(/[^\d]/g, "");
    const fracDigits = fracPart.replace(/[^\d]/g, "").slice(0, 6);
    if (!intDigits && !fracDigits) return 0;
    const n = Number.parseFloat(`${intDigits || "0"}.${fracDigits || "0"}`);
    return Number.isFinite(n) ? Math.round(n) : 0;
  }

  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return 0;
  return Number.parseInt(digits, 10);
}

export function signedAmount(type: "INCOME" | "EXPENSE", amount: number): number {
  return type === "INCOME" ? amount : -amount;
}
