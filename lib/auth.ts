import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import {
  COOKIE_NAME,
  createSessionToken,
  verifySessionToken,
  type SessionUser,
  type SessionRole,
} from "@/lib/session";
import { prisma } from "@/lib/prisma";

export type { SessionUser, SessionRole };
export { COOKIE_NAME, createSessionToken, verifySessionToken };

/** Secure cookies require HTTPS. Override with AUTH_COOKIE_SECURE=false for HTTP IP access until SSL is ready. */
function cookieSecure(): boolean {
  const override = process.env.AUTH_COOKIE_SECURE;
  if (override === "false" || override === "0") return false;
  if (override === "true" || override === "1") return true;
  return process.env.NODE_ENV === "production";
}

export async function setSessionCookie(token: string) {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: 60 * 60 * 24 * 7,
  });
}

export async function clearSessionCookie() {
  const cookieStore = await cookies();
  cookieStore.set(COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: cookieSecure(),
    path: "/",
    maxAge: 0,
  });
}

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export async function requireSession(): Promise<SessionUser> {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }
  return session;
}

export async function requireOwner(): Promise<SessionUser> {
  const session = await requireSession();
  if (session.role !== "OWNER") {
    redirect(homePathForUser(session));
  }
  return session;
}

/** @deprecated Alias historis — tetap berarti OWNER (mutasi kas). Jangan ubah. */
export async function requireAdmin(): Promise<SessionUser> {
  return requireOwner();
}

/** Gate modul LPJ / Buku Kas — hanya role ADMIN (AdminOK). Tidak mengubah requireAdmin(). */
export async function requireRoleAdmin(): Promise<SessionUser> {
  const session = await requireSession();
  if (session.role !== "ADMIN") {
    redirect(homePathForUser(session));
  }
  return session;
}

/** Owner atau AdminOK — master data lintas proyek (mis. menu pekerjaan). */
export async function requireOwnerOrAdmin(): Promise<SessionUser> {
  const session = await requireSession();
  if (session.role !== "OWNER" && session.role !== "ADMIN") {
    redirect(homePathForUser(session));
  }
  return session;
}

/**
 * Akses modul LPJ: Owner (pengecekan), AdminOK (semua proyek),
 * Admin Proyek, atau LPJ Proyek (penugasan proyek saja).
 * Pass projectId di halaman/aksi per-proyek.
 */
export async function requireLpjAccess(
  projectId?: string,
): Promise<SessionUser> {
  const session = await requireSession();
  if (session.role === "OWNER") return session;
  if (session.role === "ADMIN") return session;
  if (session.role === "ADMIN_PROYEK" || session.role === "LPJ_VIEWER") {
    if (projectId) await requireProjectAccess(session, projectId);
    return session;
  }
  redirect(homePathForUser(session));
}

/** Mutasi terbatas LPJ: hanya bank dan pajak. */
export async function requireLpjEditor(
  projectId?: string,
): Promise<SessionUser> {
  const session = await requireLpjAccess(projectId);
  if (!canEditLimitedLpj(session)) {
    redirect(homePathForUser(session));
  }
  return session;
}

export function isOwner(user: SessionUser): boolean {
  return user.role === "OWNER";
}

export function isAdmin(user: SessionUser): boolean {
  return user.role === "ADMIN";
}

export function isMandor(user: SessionUser): boolean {
  return user.role === "MANDOR";
}

/** Login Pelaksana — rule sama Mandor, UI tanpa estimasi/dana Owner. */
export function isPelaksana(user: SessionUser): boolean {
  if (user.role === "PELAKSANA") return true;
  // Cadangan: akun lama yang baru diganti namanya sebelum role di-set
  const label = `${user.username} ${user.name}`.toLowerCase();
  return /\bpelaksana\b/.test(label);
}

/** Mandor atau Pelaksana — upload bukti / beranda lapangan. */
export function isMandorWorker(user: SessionUser): boolean {
  return user.role === "MANDOR" || user.role === "PELAKSANA" || isPelaksana(user);
}

/** Login khusus foto proyek (tanpa status dana/bukti). */
export function isAdmFoto(user: SessionUser): boolean {
  return user.role === "ADM_FOTO";
}

/** Login khusus Pengawas — dokumentasi foto pekerjaan per sudut. */
export function isPengawas(user: SessionUser): boolean {
  return user.role === "PENGAWAS";
}

/** Admin Proyek — 1 proyek mandiri (kas terpisah). */
export function isAdminProyek(user: SessionUser): boolean {
  return user.role === "ADMIN_PROYEK";
}

/** Login LPJ proyek — akses LPJ/foto proyek yang ditugaskan. */
export function isLpjViewer(user: SessionUser): boolean {
  return user.role === "LPJ_VIEWER";
}

/** Mandor, Pelaksana, atau ADM Foto — shell lapangan / penugasan proyek. */
export function isMandorLike(user: SessionUser): boolean {
  return (
    user.role === "MANDOR" ||
    user.role === "PELAKSANA" ||
    user.role === "ADM_FOTO"
  );
}

/** Role yang menerima pencairan & upload bukti belanja. */
export const MANDOR_WORKER_ROLES = ["MANDOR", "PELAKSANA"] as const;
export const MANDOR_LIKE_ROLES = ["MANDOR", "PELAKSANA", "ADM_FOTO"] as const;

export function canMutateCash(user: SessionUser): boolean {
  return user.role === "OWNER";
}

export function canManageUsers(user: SessionUser): boolean {
  return user.role === "OWNER";
}

export function canRecordDisbursement(user: SessionUser): boolean {
  return user.role === "OWNER" || user.role === "ADMIN_PROYEK";
}

/** Hanya bagian bank/pajak LPJ yang boleh diedit oleh role viewer. */
export function canEditLimitedLpj(user: SessionUser): boolean {
  return (
    user.role === "OWNER" ||
    user.role === "ADMIN" ||
    user.role === "ADMIN_PROYEK" ||
    user.role === "LPJ_VIEWER"
  );
}

/** Owner, AdminOK, dan Admin Proyek boleh memecah nota Mandor. */
export function canBreakDownMandorExpense(user: SessionUser): boolean {
  return (
    user.role === "OWNER" ||
    user.role === "ADMIN" ||
    user.role === "ADMIN_PROYEK"
  );
}

/** Owner & AdminOK boleh menambah nota khusus LPJ. */
export function canAddAdminLpjNota(user: SessionUser): boolean {
  return isOwner(user) || isAdmin(user);
}

export async function requireBreakdownAccess(): Promise<SessionUser> {
  const session = await requireSession();
  if (!canBreakDownMandorExpense(session)) {
    redirect(homePathForUser(session));
  }
  return session;
}

export function homePathForRole(role: SessionRole): string {
  if (role === "PENGAWAS") return "/pengawas";
  if (role === "ADM_FOTO") return "/mandor/lokasi";
  if (role === "MANDOR" || role === "PELAKSANA") return "/mandor";
  if (role === "ADMIN") return "/admin/lpj";
  if (role === "ADMIN_PROYEK") return "/admin-proyek";
  if (role === "LPJ_VIEWER") return "/admin/lpj";
  return "/dashboard";
}

export function homePathForUser(user: Pick<SessionUser, "role">): string {
  return homePathForRole(user.role);
}

export async function getAccessibleProjectIds(
  user: SessionUser,
): Promise<string[] | "all"> {
  if (user.role === "OWNER" || user.role === "ADMIN") return "all";
  const rows = await prisma.projectAssignment.findMany({
    where: { userId: user.id },
    select: { projectId: true },
  });
  return rows.map((r) => r.projectId);
}

/** Proyek tunggal Admin Proyek (atau null jika belum ditugaskan). */
export async function getAdminProyekProjectId(
  user: SessionUser,
): Promise<string | null> {
  if (user.role !== "ADMIN_PROYEK") return null;
  const ids = await getAccessibleProjectIds(user);
  if (ids === "all" || ids.length === 0) return null;
  return ids[0] ?? null;
}

/**
 * Owner atau Admin Proyek yang punya akses proyek.
 * Untuk mutasi buku proyek mandiri / umum (bukan kas besar).
 */
export async function requireProjectBookkeeper(
  projectId: string,
): Promise<SessionUser> {
  const session = await requireSession();
  if (session.role === "OWNER") return session;
  if (session.role === "ADMIN_PROYEK") {
    await requireProjectAccess(session, projectId);
    return session;
  }
  redirect(homePathForUser(session));
}

export async function assertProjectAccess(
  user: SessionUser,
  projectId: string,
): Promise<boolean> {
  const ids = await getAccessibleProjectIds(user);
  if (ids === "all") return true;
  return ids.includes(projectId);
}

export async function requireProjectAccess(
  user: SessionUser,
  projectId: string,
): Promise<void> {
  const ok = await assertProjectAccess(user, projectId);
  if (!ok) redirect(homePathForUser(user));
}

/** Role yang bisa mengelola kas proyek mandiri (Admin Proyek / AdminOK). */
export function canManageStandalone(user: SessionUser): boolean {
  return user.role === "ADMIN_PROYEK" || user.role === "ADMIN";
}

export async function projectHasAdminProyek(projectId: string): Promise<boolean> {
  const count = await prisma.projectAssignment.count({
    where: { projectId, user: { role: "ADMIN_PROYEK" } },
  });
  return count > 0;
}

/**
 * Proyek mandiri yang dikelola AdminOK: mandiri dan tanpa Admin Proyek.
 * Dicek tiap request, jadi saat Admin Proyek dicabut AdminOK langsung mengambil alih.
 */
export async function adminOkManagedProjects(): Promise<
  { id: string; name: string }[]
> {
  return prisma.project.findMany({
    where: {
      standaloneBookkeeping: true,
      assignments: { none: { user: { role: "ADMIN_PROYEK" } } },
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });
}

/**
 * Cek hak kelola kas proyek mandiri. Mengembalikan pesan error atau null.
 * Owner selalu boleh (aturan Owner tetap di tempat lain).
 */
export async function assertStandaloneManager(
  user: SessionUser,
  projectId: string | null | undefined,
): Promise<string | null> {
  if (user.role === "OWNER") return null;
  if (!canManageStandalone(user)) return "Tidak berwenang mengelola kas proyek.";
  if (!projectId) return "Pilih proyek mandiri.";
  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { standaloneBookkeeping: true },
  });
  if (!project) return "Proyek tidak ditemukan.";
  if (!project.standaloneBookkeeping) {
    return user.role === "ADMIN"
      ? "AdminOK hanya mengelola kas proyek mandiri."
      : "Admin Proyek hanya untuk proyek mandiri.";
  }
  if (user.role === "ADMIN_PROYEK") {
    const ok = await assertProjectAccess(user, projectId);
    return ok ? null : "Proyek di luar penugasan Anda.";
  }
  if (await projectHasAdminProyek(projectId)) {
    return "Proyek ini dikelola Admin Proyek — AdminOK hanya memantau.";
  }
  return null;
}
