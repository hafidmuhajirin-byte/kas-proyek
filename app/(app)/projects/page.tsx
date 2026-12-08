import Link from "next/link";
import {
  createProjectAction,
  updateProjectAction,
} from "@/lib/actions/projects";
import { getProjectBalances } from "@/lib/balance";
import {
  getAccessibleProjectIds,
  isAdminProyek,
  isOwner,
  requireSession,
} from "@/lib/auth";
import { formatRupiah } from "@/lib/money";
import { billingModeLabels, projectStatusLabels } from "@/lib/labels";
import { formatMapPoint } from "@/lib/maps-link";
import { tidyCase } from "@/lib/text";
import { ActionForm, Field, inputClass } from "@/components/ActionForm";
import { DeleteProjectButton } from "@/components/DeleteProjectButton";
import { ProjectBillingFields } from "@/components/ProjectBillingFields";
import {
  Alert,
  btnPrimaryClass,
  btnSecondaryClass,
  Card,
  EmptyState,
  PageHeader,
} from "@/components/ui";
import { redirect } from "next/navigation";

type StatusFilter = "ACTIVE" | "COMPLETED" | "ALL";

function parseStatus(value?: string): StatusFilter {
  if (value === "COMPLETED" || value === "ALL" || value === "ACTIVE") {
    return value;
  }
  return "ACTIVE";
}

function detailLabel(billingMode: string) {
  if (billingMode === "PAY_AT_END") return "Pekerjaan & tagihan";
  if (billingMode === "TERMIN_PLAN") return "Tahapan dana";
  return "Detail proyek";
}

export default async function ProjectsPage({
  searchParams,
}: {
  searchParams: Promise<{
    error?: string;
    status?: string;
    location?: string;
    hide?: string;
  }>;
}) {
  const user = await requireSession();
  if (isAdminProyek(user)) {
    redirect("/admin-proyek");
  }
  const admin = isOwner(user);
  const accessible = await getAccessibleProjectIds(user);
  const balances = await getProjectBalances();
  const params = await searchParams;

  const statusFilter = parseStatus(params.status);
  const locationFilter = params.location?.trim() || "";
  const hideDetail = params.hide === "1";

  const locations = [
    ...new Set(balances.map((p) => p.location).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b, "id"));

  const filtered = balances.filter((project) => {
    if (accessible !== "all" && !accessible.includes(project.id)) {
      return false;
    }
    if (statusFilter !== "ALL" && project.status !== statusFilter) {
      return false;
    }
    if (locationFilter && project.location !== locationFilter) {
      return false;
    }
    return true;
  });

  const hasCustomFilter =
    statusFilter !== "ACTIVE" || Boolean(locationFilter) || hideDetail;

  return (
    <div>
      <PageHeader
        title="Proyek"
        description="Pilih mode: bayar sesuai permintaan, rencana termin, atau kerja dulu bayar di akhir berdasarkan pekerjaan selesai."
      />

      {params.error ? (
        <div className="mb-4">
          <Alert>{params.error}</Alert>
        </div>
      ) : null}

      <form
        method="get"
        className="mb-4 flex flex-wrap items-end gap-2 rounded-xl border border-[var(--line-soft)] bg-[var(--surface)] p-3 sm:p-4"
      >
        <label className="min-w-[8rem] flex-1 space-y-1 sm:max-w-[11rem]">
          <span className="text-xs font-medium text-[var(--ink-faint)]">
            Status
          </span>
          <select
            name="status"
            defaultValue={statusFilter}
            className={inputClass}
          >
            <option value="ACTIVE">Aktif saja</option>
            <option value="COMPLETED">Selesai saja</option>
            <option value="ALL">Semua status</option>
          </select>
        </label>

        <label className="min-w-[9rem] flex-1 space-y-1">
          <span className="text-xs font-medium text-[var(--ink-faint)]">
            Lokasi
          </span>
          <select
            name="location"
            defaultValue={locationFilter}
            className={inputClass}
          >
            <option value="">Semua lokasi</option>
            {locations.map((loc) => (
              <option key={loc} value={loc}>
                {tidyCase(loc)}
              </option>
            ))}
          </select>
        </label>

        <label className="flex items-center gap-2 pb-2.5 text-sm text-[var(--ink)]/85">
          <input
            type="checkbox"
            name="hide"
            value="1"
            defaultChecked={hideDetail}
            className="size-4 rounded border-[var(--line)] accent-[var(--accent)]"
          />
          Sembunyikan detail
        </label>

        <button type="submit" className={`${btnSecondaryClass} w-full sm:w-auto`}>
          Terapkan
        </button>

        {hasCustomFilter ? (
          <Link
            href="/projects"
            className="pb-2.5 text-sm text-[var(--ink-faint)] underline-offset-2 hover:underline"
          >
            Reset
          </Link>
        ) : null}

        <p className="w-full text-sm text-[var(--ink-faint)] sm:ml-auto sm:w-auto sm:pb-2.5">
          {filtered.length} dari {balances.length} proyek
        </p>
      </form>

      <div className={`grid gap-6 ${admin ? "lg:grid-cols-[1fr_320px]" : ""}`}>
        <div className="min-w-0 space-y-3">
          {filtered.length === 0 ? (
            <Card>
              <EmptyState message="Tidak ada proyek untuk filter ini." />
            </Card>
          ) : (
            filtered.map((project) => (
              <Card key={project.id} className="min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/projects/${project.id}`}
                      className="font-medium text-slate-950 hover:underline"
                    >
                      {tidyCase(project.name)}
                    </Link>
                    <p className="text-xs text-slate-900/50">
                      {projectStatusLabels[project.status]} ·{" "}
                      {billingModeLabels[project.billingMode]}
                      {project.standaloneBookkeeping ? " · Mandiri" : ""}
                    </p>
                    {hideDetail ? null : project.billingMode ===
                      "PAY_AT_END" ? (
                      <p className="mt-0.5 text-xs font-medium text-sky-800">
                        Kerja {formatRupiah(project.workCompletedValue)} ·
                        tanpa kontrak & saldo awal
                      </p>
                    ) : (
                      <p className="mt-0.5 text-xs font-medium text-slate-800">
                        Kontrak {formatRupiah(project.contractValue)}
                      </p>
                    )}
                  </div>
                  <p className="shrink-0 text-right">
                    <span className="block text-[10px] tracking-wide text-slate-900/50 uppercase">
                      Saldo
                    </span>
                    <span className="font-medium text-slate-900">
                      {formatRupiah(project.balance)}
                    </span>
                  </p>
                </div>

                <p className="mt-2 text-sm text-slate-900/75">
                  <span className="text-xs text-slate-900/50">Lokasi · </span>
                  {tidyCase(project.location)}
                </p>

                {hideDetail ? null : (
                  <div className="mt-3">
                    {project.billingMode === "PAY_AT_END" ? (
                      <>
                        <div className="mb-1 flex justify-between text-xs text-slate-900/60">
                          <span>{project.workPaidPercent}% dibayar</span>
                          <span>
                            Piutang {formatRupiah(project.receivable)}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-900/10">
                          <div
                            className="h-full rounded-full bg-slate-700"
                            style={{
                              width: `${project.workPaidPercent}%`,
                            }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-900/55">
                          Kerja {formatRupiah(project.workCompletedValue)} ·
                          Bayar {formatRupiah(project.income)}
                        </p>
                      </>
                    ) : (
                      <>
                        <div className="mb-1 flex justify-between text-xs text-slate-900/60">
                          <span>{project.fundingProgressPercent}%</span>
                          <span>
                            {project.billingMode === "TERMIN_PLAN"
                              ? `${project.stages.length} tahap`
                              : "sesuai permintaan"}
                          </span>
                        </div>
                        <div className="h-2 overflow-hidden rounded-full bg-slate-900/10">
                          <div
                            className="h-full rounded-full bg-slate-700"
                            style={{
                              width: `${project.fundingProgressPercent}%`,
                            }}
                          />
                        </div>
                        <p className="mt-1 text-xs text-slate-900/55">
                          Masuk {formatRupiah(project.income)}
                        </p>
                      </>
                    )}
                  </div>
                )}

                <div className="mt-4 space-y-3">
                  <Link
                    href={`/projects/${project.id}`}
                    className={`${btnPrimaryClass} w-full`}
                  >
                    {detailLabel(project.billingMode)}
                  </Link>

                  {admin && !hideDetail ? (
                    <details className="rounded-lg border border-slate-900/10 bg-[#f8fafc]/50 px-3 py-2">
                      <summary className="cursor-pointer text-xs text-slate-700">
                        Edit cepat
                      </summary>
                      <div className="mt-2">
                        <ActionForm
                          action={updateProjectAction}
                          submitLabel="Update"
                        >
                          <input
                            type="hidden"
                            name="id"
                            value={project.id}
                          />
                          <Field label="Nama">
                            <input
                              name="name"
                              className={inputClass}
                              defaultValue={project.name}
                              required
                            />
                          </Field>
                          <Field label="Lokasi">
                            <input
                              name="location"
                              className={inputClass}
                              defaultValue={project.location}
                              required
                            />
                          </Field>
                          <Field
                            label="Titik map"
                            hint="Buka Google Maps, tekan lama di lokasi sampai muncul pin, Bagikan, lalu tempel link-nya. Dipakai sebagai koordinat cadangan foto bila GPS HP Mandor gagal."
                          >
                            <input
                              name="mapPoint"
                              className={inputClass}
                              defaultValue={formatMapPoint(
                                project.latitude,
                                project.longitude,
                              )}
                              placeholder="Tempel link Google Maps"
                            />
                          </Field>
                          <Field label="Status">
                            <select
                              name="status"
                              className={inputClass}
                              defaultValue={project.status}
                            >
                              <option value="ACTIVE">Aktif</option>
                              <option value="COMPLETED">Selesai</option>
                            </select>
                            <p className="mt-1 text-xs text-slate-900/50">
                              Status Selesai hanya jika checklist di detail
                              proyek lengkap dan kas proyek = Rp 0.
                            </p>
                          </Field>
                          <ProjectBillingFields
                            defaultBillingMode={project.billingMode}
                            defaultContractValue={project.contractValue}
                            defaultOpeningBalance={project.openingBalance}
                          />
                          <Field label="Catatan">
                            <textarea
                              name="notes"
                              className={inputClass}
                              rows={2}
                            />
                          </Field>
                        </ActionForm>
                      </div>
                    </details>
                  ) : null}

                  {admin ? (
                    <div className="flex justify-end border-t border-slate-900/5 pt-2">
                      <DeleteProjectButton
                        projectId={project.id}
                        projectName={tidyCase(project.name)}
                      />
                    </div>
                  ) : null}
                </div>
              </Card>
            ))
          )}
        </div>

        {admin ? (
          <Card>
            <h3 className="font-serif text-xl text-slate-950">Tambah proyek</h3>
            <p className="mt-1 text-xs text-slate-900/55">
              Saldo awal opsional. Kosong = ambil dari kas besar. Centang
              mandiri jika kas proyek terpisah permanen dari Owner.
            </p>
            <div className="mt-4">
              <ActionForm
                action={createProjectAction}
                submitLabel="Tambah proyek"
              >
                <Field label="Nama proyek">
                  <input name="name" className={inputClass} required />
                </Field>
                <Field label="Lokasi">
                  <input
                    name="location"
                    className={inputClass}
                    placeholder="Contoh: Bandung, Jakarta Barat"
                    required
                  />
                </Field>
                <Field
                  label="Titik map"
                  hint="Buka Google Maps, tekan lama di lokasi sampai muncul pin, Bagikan, lalu tempel link-nya. Dipakai sebagai koordinat cadangan foto bila GPS HP Mandor gagal."
                >
                  <input
                    name="mapPoint"
                    className={inputClass}
                    placeholder="Tempel link Google Maps (opsional)"
                  />
                </Field>
                <Field label="Status">
                  <select
                    name="status"
                    className={inputClass}
                    defaultValue="ACTIVE"
                  >
                    <option value="ACTIVE">Aktif</option>
                  </select>
                </Field>
                <label className="flex items-start gap-2 rounded-lg border border-slate-900/15 bg-slate-50/50 px-3 py-2 text-sm text-slate-950">
                  <input
                    type="checkbox"
                    name="standaloneBookkeeping"
                    value="on"
                    className="mt-1 size-4 accent-slate-800"
                  />
                  <span>
                    <span className="font-medium">Proyek mandiri</span>
                    <span className="mt-0.5 block text-xs text-slate-900/65">
                      Kas terpisah dari kas besar Owner. Hanya untuk proyek baru
                      — tidak bisa diubah kemudian. Tugaskan Admin Proyek +
                      Mandor + ADM Foto.
                    </span>
                  </span>
                </label>
                <ProjectBillingFields />
                <Field label="Catatan">
                  <textarea name="notes" className={inputClass} rows={3} />
                </Field>
              </ActionForm>
            </div>
          </Card>
        ) : null}
      </div>
    </div>
  );
}
