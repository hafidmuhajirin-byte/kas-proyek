import { format } from "date-fns";
import { notFound, redirect } from "next/navigation";
import {
  canBreakDownMandorExpense,
  homePathForUser,
  requireLpjAccess,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { PageHeader } from "@/components/ui";
import { LpjInfoNote } from "@/components/lpj/LpjInfoNote";
import { DanaTalanganPanel } from "@/components/lpj/DanaTalanganPanel";
import { loadDanaTalanganMonthSuggestions } from "@/lib/lpj/load-dana-talangan-suggestions";

export default async function AdminLpjDanaTalanganPage({
  params,
}: {
  params: Promise<{ projectId: string }>;
}) {
  const { projectId } = await params;
  const user = await requireLpjAccess(projectId);
  if (!canBreakDownMandorExpense(user)) redirect(homePathForUser(user));

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      status: true,
      lpjKetuaNama: true,
      lpjKetuaNip: true,
      lpjKepalaNama: true,
      lpjKepalaNip: true,
    },
  });
  if (!project || project.status !== "ACTIVE") notFound();

  const [loans, monthSuggestions] = await Promise.all([
    prisma.projectCashLoan.findMany({
      where: { projectId },
      orderBy: [{ year: "desc" }, { month: "desc" }],
    }),
    loadDanaTalanganMonthSuggestions(projectId),
  ]);

  return (
    <div>
      <PageHeader
        title="Dana Talangan"
        description={`${project.name.trim().toUpperCase()} · Opsional — perjanjian Ketua P2SP ↔ Kepala Sekolah`}
      />

      <LpjInfoNote>
        Rekomendasi pinjaman per bulan tampil otomatis (boleh diubah manual).
        Simpan draft, cetak surat, lalu centang persetujuan agar baris{" "}
        <strong>Dana talangan</strong> / <strong>Pengembalian</strong> muncul di
        BKU &amp; BKT saja (net nol; tidak mengubah Owner / Buku Bank / nota).
      </LpjInfoNote>

      <DanaTalanganPanel
        projectId={projectId}
        monthSuggestions={monthSuggestions}
        defaults={{
          lenderName: project.lpjKetuaNama?.trim() || "",
          lenderNip: project.lpjKetuaNip?.trim() || "",
          borrowerName: project.lpjKepalaNama?.trim() || "",
          borrowerNip: project.lpjKepalaNip?.trim() || "",
        }}
        loans={loans.map((l) => ({
          id: l.id,
          year: l.year,
          month: l.month,
          date: format(l.date, "yyyy-MM-dd"),
          amount: l.amount,
          agreementNo: l.agreementNo,
          lenderName: l.lenderName,
          lenderNip: l.lenderNip,
          borrowerName: l.borrowerName,
          borrowerNip: l.borrowerNip,
          status: l.status,
          notes: l.notes,
          approvedAt: l.approvedAt ? l.approvedAt.toISOString() : null,
        }))}
      />
    </div>
  );
}
