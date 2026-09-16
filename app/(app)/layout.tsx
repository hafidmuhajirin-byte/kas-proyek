import { AppShell } from "@/components/AppShell";
import { MandorShell } from "@/components/MandorShell";
import { isMandorLike, isPengawas, requireSession } from "@/lib/auth";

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

  return <AppShell user={user}>{children}</AppShell>;
}
