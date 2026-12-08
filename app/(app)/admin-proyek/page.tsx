import { redirect } from "next/navigation";
import Link from "next/link";
import {
  assertStandaloneManager,
  getAdminProyekProjectId,
  isAdmin,
  isAdminProyek,
  requireSession,
} from "@/lib/auth";
import { getInclusivePpnPaymentIds } from "@/lib/inclusive-ppn";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/money";
import { getProjectCashBalance } from "@/lib/balance";
import { tidyCase } from "@/lib/text";
import { excludeLpjOnlySplitWhere } from "@/lib/lpj-only-split";
import { isOwnerPersonalDraw } from "@/lib/owner-personal";
import {
  affectsProjectCash,
  isOriginalMandorNota,
  mandorNotaAmount,
} from "@/lib/standalone-cash";
import { Alert, Card, PageHeader, btnPrimaryClass } from "@/components/ui";
import { computeLpjFundStatus } from "@/lib/lpj/fund-status";
import { ProgressFundCard } from "@/components/lpj/ProgressFundCard";

export default async function AdminProyekHomePage({
  searchParams,
}: {
  searchParams: Promise<{ projectId?: string }>;
}) {
  const user = await requireSession();
  const adminOk = isAdmin(user);
  if (!isAdminProyek(user) && !adminOk) {
    redirect("/");
  }

  let projectId: string | null;
  if (adminOk) {
    projectId = (await searchParams).projectId ?? null;
    if (!projectId || (await assertStandaloneManager(user, projectId))) {
      redirect(projectId ? `/admin/lpj/${projectId}` : "/admin/lpj");
    }
  } else {
    projectId = await getAdminProyekProjectId(user);
  }
  const q = adminOk ? `?projectId=${projectId}` : "";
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

  const [cash, assignedMandors, txs, fund, inclusivePpnIds] = await Promise.all([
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
    prisma.transaction.findMany({
      where: { projectId: project.id, ...excludeLpjOnlySplitWhere },
      select: {
        id: true,
        type: true,
        amount: true,
        mandorAmount: true,
        isOwnerPersonal: true,
        isFeeTransfer: true,
        isMandorExpense: true,
        isMandorDisbursement: true,
        isAdminLpjNota: true,
        splitParentId: true,
      },
    }),
    computeLpjFundStatus(project.id).catch(() => null),
    getInclusivePpnPaymentIds(project.id),
  ]);

  let danaMasuk = 0;
  let notaTotal = 0;
  let notaCount = 0;
  let pengeluaranLain = 0;
  for (const tx of txs) {
    if (tx.type === "INCOME") {
      danaMasuk += tx.amount;
      continue;
    }
    if (isOwnerPersonalDraw(tx)) continue;
    if (inclusivePpnIds.has(tx.id)) continue;
    if (!affectsProjectCash(tx, project.standaloneBookkeeping)) continue;
    if (isOriginalMandorNota(tx)) {
      notaTotal += mandorNotaAmount(tx);
      notaCount += 1;
    } else {
      pengeluaranLain += tx.amount;
    }
  }

  return (
    <div>
      <PageHeader
        title={adminOk ? "Proyek mandiri" : "Proyek Saya"}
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
            href={`/transactions/new?projectId=${project.id}&type=INCOME`}
            className={btnPrimaryClass}
          >
            + Pembayaran
          </Link>
          <Link
            href={`/admin/lpj/${project.id}`}
            className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm"
          >
            Buka LPJ
          </Link>
          <Link
            href={`/transactions/project${q}`}
            className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm"
          >
            Kas proyek
          </Link>
          <Link
            href={`/foto-proyek${q}`}
            className="rounded-lg border border-[var(--line)] px-4 py-2 text-sm"
          >
            Foto proyek
          </Link>
        </div>
      </Card>

      {fund ? <ProgressFundCard fund={fund} /> : null}

      <Card className="mt-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-medium text-[var(--ink)]">Kas proyek</h3>
            <p className="mt-0.5 text-xs text-[var(--ink-faint)]">
              Cukup catat dana masuk. Nota Mandor langsung memotong saldo — tanpa
              pencairan ke pelaksana.
            </p>
          </div>
          <Link
            href={`/transactions/new?projectId=${project.id}&type=INCOME`}
            className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-sm"
          >
            + Pembayaran
          </Link>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
          <div>
            <dt className="text-xs text-[var(--ink-faint)]">Dana masuk</dt>
            <dd className="font-medium tabular-nums text-[var(--emerald-ink)]">
              {formatRupiah(danaMasuk)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-faint)]">
              Nota Mandor ({notaCount})
            </dt>
            <dd className="font-medium tabular-nums text-[var(--rose-ink)]">
              {formatRupiah(notaTotal)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-faint)]">
              Pengeluaran
            </dt>
            <dd className="font-medium tabular-nums text-[var(--rose-ink)]">
              {formatRupiah(pengeluaranLain)}
            </dd>
          </div>
          <div>
            <dt className="text-xs text-[var(--ink-faint)]">Saldo</dt>
            <dd
              className={`font-medium tabular-nums ${cash < 0 ? "text-[var(--rose-ink)]" : "text-[var(--ink)]"}`}
            >
              {formatRupiah(cash)}
            </dd>
          </div>
        </dl>
        {assignedMandors.length === 0 ? (
          <p className="mt-3 text-xs text-[var(--ink-muted)]">
            Belum ada Mandor/Pelaksana ditugaskan — hubungi Owner agar Mandor
            bisa upload nota.
          </p>
        ) : (
          <p className="mt-3 text-xs text-[var(--ink-muted)]">
            Tim: {assignedMandors.map((a) => a.user.name).join(", ")}
          </p>
        )}
      </Card>
    </div>
  );
}
