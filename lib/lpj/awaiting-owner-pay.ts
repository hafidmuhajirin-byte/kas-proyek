/** Prefix deskripsi nota Admin LPJ / Nota Susulan. */
export const ADMIN_LPJ_PREFIX = "[Admin LPJ]";
export const NOTA_SUSULAN_PREFIX = "[Nota susulan]";

/** Hapus prefix [Admin LPJ] / [Nota susulan] (case-insensitive untuk susulan). */
export function stripNotaPrefix(description: string): string {
  for (const p of [ADMIN_LPJ_PREFIX, NOTA_SUSULAN_PREFIX]) {
    if (description.startsWith(p)) return description.slice(p.length).trimStart();
  }
  const susulan = description.match(/^\[nota\s+susulan\]\s*/i);
  if (susulan) return description.slice(susulan[0].length);
  const admin = description.match(/^\[admin\s+lpj\]\s*/i);
  if (admin) return description.slice(admin[0].length);
  return description;
}

/** Field update bersama create AdminOK → Dibayar Owner (antrian, tanpa potong kas). */
export function awaitingOwnerPayUpdateData(description: string) {
  return {
    isAdminLpjNota: true,
    ownerApproval: "NOTA_OWNER" as const,
    ownerApprovalPending: true,
    linkedMandorDisbursementId: null,
    description: stripNotaPrefix(description),
  };
}

/** Cek eligibility convert (mirror markNotaAwaitingOwnerPayAction). */
export function canMarkNotaAwaitingOwnerPay(n: {
  ownerApprovalPending: boolean;
  ownerApproval: string | null;
  ownerApprovedAt?: Date | string | null;
  breakdownStatus: string;
  childStatuses?: string[];
  standaloneBookkeeping?: boolean;
}): boolean {
  if (n.standaloneBookkeeping) return false;
  if (n.ownerApprovalPending && n.ownerApproval === "NOTA_OWNER") return false;
  if (n.ownerApprovedAt) return false;
  if (n.breakdownStatus !== "PENDING") return false;
  if (n.childStatuses?.some((s) => s !== "PENDING")) return false;
  return true;
}
