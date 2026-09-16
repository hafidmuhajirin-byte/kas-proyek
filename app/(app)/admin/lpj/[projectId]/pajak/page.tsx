import Link from "next/link";
import { notFound } from "next/navigation";
import { requireLpjAccess } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { formatRupiah } from "@/lib/money";
import { Card, PageHeader } from "@/components/ui";
import { getTaxCeilingStatus } from "@/lib/lpj/tax-compliance";
import {
  buildTaxRekapFromObligations,
  suggestTaxYearsFromObligations,
} from "@/lib/lpj/build-tax-rekap-from-obligations";
import { buildPajakBkkRincian } from "@/lib/lpj/build-pajak-bkk-rincian";
import { TaxCeilingBar } from "@/components/lpj/TaxCeilingBar";
import { RekapitulasiPembayaranPajak } from "@/components/lpj/RekapitulasiPembayaranPajak";
import { PajakBkkRincian } from "@/components/lpj/PajakBkkRincian";
import { PajakRekapToolbar } from "@/components/lpj/PajakRekapToolbar";
import { ForcePrintLandscape } from "@/components/lpj/ForcePrintLandscape";
import type { LpjHeaderMeta } from "@/components/lpj/LpjBookPreviews";
import {
  LpjSignatureProvider,
  LpjSignatureToolbar,
} from "@/components/lpj/LpjSignatureControls";
import {
  TaxObligationPayPanel,
  TaxObligationPaidList,
} from "@/components/TaxObligationPayPanel";
import {
  listTaxObligations,
  syncProjectTaxObligations,
} from "@/lib/tax-obligations";

function inTaxYear(monthKey: string, year: number) {
  return monthKey.startsWith(`${year}-`);
}

export default async function AdminLpjPajakPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  const { projectId } = await params;
  await requireLpjAccess(projectId);
  const sp = await searchParams;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: {
      id: true,
      name: true,
      notes: true,
      location: true,
      contractValue: true,
      status: true,
      lpjKabKota: true,
      lpjProvinsi: true,
      lpjKepalaNama: true,
      lpjKepalaNip: true,
      lpjKetuaNama: true,
      lpjKetuaNip: true,
      lpjBendaharaNama: true,
      lpjBendaharaNip: true,
      lpjNpwp: true,
      lpjKepalaTtdUrl: true,
      lpjKetuaTtdUrl: true,
      lpjBendaharaTtdUrl: true,
      lpjStempelUrl: true,
    },
  });
  if (!project || project.status !== "ACTIVE") notFound();

  await syncProjectTaxObligations(projectId);

  const [allLines, unpaidTax, paidTax, obligationDetail] = await Promise.all([
    prisma.taxWithholdingLine.findMany({
      where: { projectId },
      select: {
        kind: true,
        taxAmount: true,
        monthKey: true,
        status: true,
        label: true,
      },
    }),
    listTaxObligations(projectId, "UNPAID"),
    listTaxObligations(projectId, "PAID"),
    prisma.taxWithholdingLine.findMany({
      where: { projectId, transactionId: { not: null } },
      select: {
        kind: true,
        taxAmount: true,
        monthKey: true,
        status: true,
        label: true,
        transactionId: true,
        transaction: { select: { description: true } },
      },
    }),
  ]);

  const years = suggestTaxYearsFromObligations(allLines);
  const yearParam = sp.year ? Number(sp.year) : NaN;
  const year =
    Number.isFinite(yearParam) && years.includes(yearParam)
      ? yearParam
      : years[0]!;

  const notes = await prisma.taxMonthNote.findMany({
    where: { projectId, year },
    select: { month: true, keterangan: true },
  });
  const notesByMonth: Record<number, string> = {};
  for (const n of notes) {
    if (n.keterangan) notesByMonth[n.month] = n.keterangan;
  }

  const rekap = buildTaxRekapFromObligations(allLines, year, notesByMonth);
  const bkkRincian = buildPajakBkkRincian(obligationDetail, year);
  const unpaidYear = unpaidTax.filter((u) => inTaxYear(u.monthKey, year));
  const paidYear = paidTax.filter((p) => inTaxYear(p.monthKey, year));

  const ceiling = getTaxCeilingStatus(
    rekap.pajakTertanggung,
    project.contractValue,
  );

  const projectTitle = (project.notes ?? "").trim() || project.name;
  const meta: LpjHeaderMeta = {
    schoolName: project.name,
    location: project.location,
    kabKota: project.lpjKabKota,
    provinsi: project.lpjProvinsi,
    kepalaNama: project.lpjKepalaNama,
    kepalaNip: project.lpjKepalaNip,
    ketuaNama: project.lpjKetuaNama,
    ketuaNip: project.lpjKetuaNip,
    bendaharaNama: project.lpjBendaharaNama,
    bendaharaNip: project.lpjBendaharaNip,
    npwp: project.lpjNpwp,
    kepalaTtdUrl: project.lpjKepalaTtdUrl,
    ketuaTtdUrl: project.lpjKetuaTtdUrl,
    bendaharaTtdUrl: project.lpjBendaharaTtdUrl,
    stempelUrl: project.lpjStempelUrl,
  };

  return (
    <LpjSignatureProvider projectId={project.id}>
    <div className="absen-print-landscape">
      <ForcePrintLandscape />
      <div className="print:hidden">
        <PageHeader
          title="Pajak"
          description={project.name.trim().toUpperCase()}
          actions={
            <Link
              href={`/admin/lpj/${project.id}`}
              className="rounded-lg border border-[var(--line-soft)] px-3 py-2 text-sm text-[var(--ink-muted)] hover:bg-[var(--paper-tint)]"
            >
              ← Menu proyek
            </Link>
          }
        />

        <TaxCeilingBar status={ceiling} />

        <TaxObligationPayPanel
          unpaid={unpaidYear.map((u) => ({
            id: u.id,
            kindLabel: u.kindLabel,
            taxAmount: u.taxAmount,
            label: u.label,
            monthKey: u.monthKey,
            sourceDescription: u.sourceDescription,
            sourceDate: u.sourceDate ? u.sourceDate.toISOString() : null,
            bkkProofNo: u.bkkProofNo,
          }))}
          title={`Notifikasi: pajak terhutang ${year} — menunggu pembayaran`}
        />

        <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card className="!p-3">
            <p className="text-xs text-[var(--ink-muted)]">
              Pajak tertanggung {year}
            </p>
            <p className="font-medium">
              {formatRupiah(rekap.pajakTertanggung)}
            </p>
          </Card>
          <Card className="!p-3">
            <p className="text-xs text-[var(--ink-muted)]">
              PPN (pengeluaran) {year}
            </p>
            <p className="font-medium">
              {formatRupiah(rekap.totals.ppnPengeluaran)}
            </p>
          </Card>
          <Card className="!p-3">
            <p className="text-xs text-[var(--ink-muted)]">
              Terhutang {year}
            </p>
            <p className="font-medium text-rose-800">
              {formatRupiah(rekap.terhutangTotal ?? 0)}
            </p>
          </Card>
          <Card className="!p-3">
            <p className="text-xs text-[var(--ink-muted)]">
              Sudah dibayar {year}
            </p>
            <p className="font-medium text-emerald-800">
              {formatRupiah(rekap.paidTotal ?? 0)}
            </p>
          </Card>
        </div>

        <Card className="mt-4 text-sm text-[var(--ink-muted)]">
          Rekapitulasi dan notifikasi memakai sumber yang sama (kewajiban pajak
          per nota). Angka di atas untuk tahun {year}. Pajak tertanggung = terhutang
          + sudah dibayar. Nota Mandor masuk setelah disetujui AdminOK.
        </Card>

        <TaxObligationPaidList
          paid={paidYear.map((p) => ({
            id: p.id,
            kindLabel: p.kindLabel,
            taxAmount: p.taxAmount,
            billingId: p.billingId,
            proofUrl: p.proofUrl,
            paidAt: p.paidAt ? p.paidAt.toISOString() : null,
          }))}
        />

        <div className="mt-4">
          <PajakRekapToolbar
            projectId={project.id}
            year={year}
            years={years}
            npwp={project.lpjNpwp ?? ""}
          />
        </div>

        <LpjSignatureToolbar className="mt-4" />
      </div>

      <div className="overflow-x-auto rounded-lg border border-[var(--line)] bg-white p-3 print:overflow-visible print:border-0 print:p-0">
        <RekapitulasiPembayaranPajak
          rekap={rekap}
          meta={meta}
          projectTitle={projectTitle}
        />
        <PajakBkkRincian rows={bkkRincian} year={year} />
      </div>
    </div>
    </LpjSignatureProvider>
  );
}
