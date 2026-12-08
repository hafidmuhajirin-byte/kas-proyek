import { AppShell } from "@/components/AppShell";
import { countPendingApprovals } from "@/lib/owner-approval";
import { MandorShell } from "@/components/MandorShell";
import {
  adminOkManagedProjects,
  getAccessibleProjectIds,
  isAdmin,
  isMandorLike,
  isOwner,
  isPengawas,
  requireSession,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { lpjActiveProjectWhere } from "@/lib/lpj/lpj-project-where";
import { countPendingMandorNotasTotal } from "@/lib/lpj/pending-mandor-notas";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requireSession();

  // Pengawas memakai shell lapangan yang sama, tapi tidak masuk MANDOR_LIKE_ROLES
  // agar tidak ikut membuka /mandor/* dan action upload lama.
  if (isMandorLike(user) || isPengawas(user)) {
    return <MandorShell user={user}>{children}</MandorShell>;
  }

  const managedProjects = isAdmin(user) ? await adminOkManagedProjects() : [];
  const pendingApprovals = isOwner(user) ? (await countPendingApprovals()).count : 0;

  let pendingMandorNotas = 0;
  if (isAdmin(user) || isOwner(user)) {
    const accessible = await getAccessibleProjectIds(user);
    const active = await prisma.project.findMany({
      where: lpjActiveProjectWhere(
        accessible === "all" ? undefined : { id: { in: accessible } },
      ),
      select: { id: true },
    });
    pendingMandorNotas = await countPendingMandorNotasTotal(
      active.map((p) => p.id),
    );
  }

  const navBadges: Record<string, number> = {};
  if (pendingApprovals) {
    navBadges["/transactions"] = pendingApprovals;
    navBadges["/transactions#menunggu-owner"] = pendingApprovals;
  }
  if (pendingMandorNotas) navBadges["/admin/lpj"] = pendingMandorNotas;

  return (
    <AppShell
      user={user}
      managedProjects={managedProjects}
      navBadges={Object.keys(navBadges).length ? navBadges : undefined}
    >
      {children}
    </AppShell>
  );
}
