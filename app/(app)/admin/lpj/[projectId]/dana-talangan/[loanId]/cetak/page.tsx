import Link from "next/link";
import { notFound } from "next/navigation";
import { requireLpjAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DanaTalanganAgreementDoc } from "@/components/lpj/DanaTalanganAgreementDoc";
import { DanaTalanganCetakShell } from "@/components/lpj/DanaTalanganCetakShell";
import { ForcePrintPortrait } from "@/components/lpj/ForcePrintPortrait";
import { LpjPrintButton } from "@/components/lpj/LpjPrintButton";
import { btnSecondaryClass } from "@/components/ui";

export default async function CetakDanaTalanganPage({
  params,
}: {
  params: Promise<{ projectId: string; loanId: string }>;
}) {
  const { projectId, loanId } = await params;
  await requireLpjAccess(projectId);

  const loan = await prisma.projectCashLoan.findFirst({
    where: { id: loanId, projectId },
    include: {
      project: {
        select: {
          name: true,
          location: true,
          lpjKabKota: true,
          lpjKepalaTtdUrl: true,
          lpjKetuaTtdUrl: true,
          lpjStempelUrl: true,
        },
      },
    },
  });
  if (!loan) notFound();

  return (
    <div>
      <ForcePrintPortrait margin="15mm" />
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <Link
          href={`/admin/lpj/${projectId}/dana-talangan`}
          className={btnSecondaryClass}
        >
          ← Kembali
        </Link>
        <LpjPrintButton />
        <span className="text-xs text-[var(--ink-muted)]">
          Status: {loan.status === "APPROVED" ? "Disetujui" : "Draft"}
        </span>
      </div>
      <DanaTalanganCetakShell projectId={projectId}>
        <DanaTalanganAgreementDoc
          data={{
            projectName: loan.project.name,
            location: loan.project.location,
            agreementNo: loan.agreementNo,
            date: loan.date,
            amount: loan.amount,
            year: loan.year,
            month: loan.month,
            lenderName: loan.lenderName,
            lenderNip: loan.lenderNip,
            borrowerName: loan.borrowerName,
            borrowerNip: loan.borrowerNip,
            lenderTtdUrl: loan.project.lpjKetuaTtdUrl,
            borrowerTtdUrl: loan.project.lpjKepalaTtdUrl,
            stempelUrl: loan.project.lpjStempelUrl,
            notes: loan.notes,
            kabKota: loan.project.lpjKabKota,
            status: loan.status === "APPROVED" ? "APPROVED" : "DRAFT",
          }}
        />
      </DanaTalanganCetakShell>
    </div>
  );
}
