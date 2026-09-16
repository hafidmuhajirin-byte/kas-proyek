import { redirect } from "next/navigation";
import Link from "next/link";
import { format } from "date-fns";
import {
  getAdminProyekProjectId,
  isAdminProyek,
  requireSession,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/money";
import { getProjectCashBalance } from "@/lib/balance";
import { getMandorFundSummariesFor } from "@/lib/mandor-fund";
import { tidyCase } from "@/lib/text";
import { MandorDisbursementPanel } from "@/components/MandorDisbursementPanel";
import { Alert, Card, PageHeader, btnPrimaryClass } from "@/components/ui";

export default async function AdminProyekHomePage() {
  const user = await requireSession();
  if (!isAdminProyek(user)) {
    redirect("/");
  }

  const projectId = await getAdminProyekProjectId(user);
  if (!projectId) {
    return (
      <div>
        <PageHeader
          title="Proyek Saya"
          description="Akun Admin Proyek belum ditugaskan ke proyek mandiri."
        />
        <Card>
          <Alert>
            Hubungi Owner untuk menugaskan Anda ke tepat satu proyek mandiri.
          </Alert>
        </Card>
      </div>
    );
  }

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      location: true,
      status: true,
      standaloneBookkeeping: true,
      contractValue: true,
    },
  });
  if (!project) {
    return (
      <div>
        <PageHeader title="Proyek Saya" />
        <Card>
          <Alert>Proyek penugasan tidak ditemukan.</Alert>
        </Card>
      </div>
    );
  }

  const [cash, assignedMandors, sources, disbursements] = await Promise.all([
    getProjectCashBalance(project.id),
    prisma.projectAssignment.findMany({
      where: {
        projectId: project.id,
        user: { role: { in: ["MANDOR", "PELAKSANA"] } },
      },
      include: {
        user: { select: { id: true, name: true } },
      },
    }),
    prisma.cashSource.findMany({
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.mandorDisbursement.findMany({
      where: { projectId: project.id },
      orderBy: [{ sequence: "asc" }, { date: "asc" }],
      include: { mandor: { select: { name: true } } },
    }),
  ]);

  const fundMap = await getMandorFundSummariesFor(
    assignedMandors.map((a) => ({ projectId: project.id, mandorId: a.userId })),
  );
  const overspend: { mandorName: string; amount: number }[] = [];
  const fundBriefs = assignedMandors.map((a) => {
    const s = fundMap.get(`${project.id}::${a.userId}`);
    if (s && s.sisa < 0) {
      overspend.push({ mandorName: a.user.name, amount: -s.sisa });
    }
    return {
      mandorName: a.user.name,
      totalCair: s?.totalCair ?? 0,
      totalBukti: s?.totalBukti ?? 0,
      sisa: s?.sisa ?? 0,
    };
  });

  const mandors = assignedMandors.map((a) => ({
    id: a.user.id,
    name: a.user.name,
  }));

  return (
    <div>
      <PageHeader
        title="Proyek Saya"
        description="Kas proyek ini terpisah permanen dari kas besar Owner."
      />
      <Card>
        <p className="text-xs tracking-wide text-[var(--ink-faint)] uppercase">
          Proyek mandiri
        </p>
        <h2 className="mt-1 font-medium text-[var(--ink)]">
          {tidyCase(project.name)}
        </h2>
        <p className="mt-1 text-sm text-[var(--ink-faint)]">
          {tidyCase(project.location)} · {project.status}
        </p>
        <dl className="mt-4 grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="text-xs text-[var(--ink-faint)]">Saldo kas proyek</dt>
            <dd className="font-medium text-[var(--ink)]">
              {formatRupiah(cash)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-faint)]">Nilai kontrak</dt>
            <dd className="font-medium text-[var(--ink)]">
              {formatRupiah(project.contractValue)}
            </dd>
          </div>
        </dl>
        <div className="mt-5 flex flex-wrap gap-2">
          <Link
            href={`/admin/lpj/${project.id}`}
            className={btnPrimaryClass}
          >
            Buka LPJ
          </Link>
          <Link
            href="/transactions/project"
            className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm"
          >
            Kas proyek
          </Link>
          <Link
            href="/foto-proyek"
            className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm"
          >
            Foto proyek
          </Link>
        </div>
      </Card>

      {mandors.length === 0 && disbursements.length === 0 ? (
        <Card className="mt-4">
          <Alert>
            Belum ada Mandor/Pelaksana ditugaskan. Hubungi Owner untuk
            menugaskan Mandor/Pelaksana ke proyek ini sebelum mencatat
            pencairan.
          </Alert>
        </Card>
      ) : (
        <>
          {fundBriefs.length > 0 ? (
            <Card className="mt-4">
              <h3 className="mb-3 font-medium text-[var(--ink)]">
                Ringkasan dana Mandor
              </h3>
              <ul className="divide-y divide-[var(--line-soft)] text-sm">
                {fundBriefs.map((f) => (
                  <li
                    key={f.mandorName}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                  >
                    <span className="font-medium">{f.mandorName}</span>
                    <span className="text-[var(--ink-muted)] tabular-nums">
                      Cair {formatRupiah(f.totalCair)} · Bukti{" "}
                      {formatRupiah(f.totalBukti)} · Sisa{" "}
                      <span
                        className={
                          f.sisa < 0 ? "text-rose-800" : "text-[var(--ink)]"
                        }
                      >
                        {formatRupiah(f.sisa)}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          <Card className="mt-4">
            <MandorDisbursementPanel
              projectId={project.id}
              mandors={mandors}
              sources={sources}
              rows={disbursements.map((d) => ({
                id: d.id,
                date: format(d.date, "dd/MM/yyyy"),
                label: d.label,
                amount: d.amount,
                mandorName: d.mandor.name,
                proofUrl: d.proofUrl,
                hasKasBesar: Boolean(d.transactionId),
              }))}
              canEdit
              canDelete={false}
              allowFromGlobalCash={false}
              overspend={overspend}
            />
          </Card>
        </>
      )}
    </div>
  );
}
