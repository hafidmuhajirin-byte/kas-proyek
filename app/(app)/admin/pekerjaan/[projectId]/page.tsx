import Link from "next/link";
import { notFound } from "next/navigation";
import {
  addProjectWorkAction,
  addProjectWorkUnitAction,
  deleteProjectWorkUnitAction,
  generateProjectWorkUnitsAction,
  removeProjectWorkAction,
  renameProjectWorkUnitAction,
  updateProjectWorkAnglesAction,
} from "@/lib/actions/project-works";
import { requireOwnerOrAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { parseAngles, photoAngleLabels } from "@/lib/photo-angles";
import { ActionForm, Field, inputClass } from "@/components/ActionForm";
import { AngleCheckboxes } from "@/components/AngleCheckboxes";
import {
  Alert,
  btnDangerClass,
  Card,
  EmptyState,
  PageHeader,
} from "@/components/ui";

export default async function AdminPekerjaanProyekPage({
  params,
  searchParams,
}: {
  params: Promise<{ projectId: string }>;
  searchParams: Promise<{ error?: string }>;
}) {
  await requireOwnerOrAdmin();
  const { projectId } = await params;
  const query = await searchParams;

  const project = await prisma.project.findUnique({
    where: { id: projectId },
    select: { id: true, name: true, location: true },
  });
  if (!project) notFound();

  const [works, availableMenus] = await Promise.all([
    prisma.projectWork.findMany({
      where: { projectId },
      orderBy: [{ sortOrder: "asc" }],
      include: {
        workMenu: { select: { name: true, unitLabel: true } },
        units: {
          orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
          include: { _count: { select: { photos: true } } },
        },
      },
    }),
    prisma.workMenu.findMany({
      where: { active: true, projectWorks: { none: { projectId } } },
      orderBy: [{ sortOrder: "asc" }],
      select: { id: true, name: true },
    }),
  ]);

  return (
    <div>
      <PageHeader
        title={project.name}
        description={`Pekerjaan dan unit yang akan didokumentasikan Pengawas di ${project.location}.`}
      />

      <div className="mb-4">
        <Link
          href="/admin/pekerjaan"
          className="text-sm text-[var(--accent)]"
        >
          ← Kembali ke menu pekerjaan
        </Link>
      </div>

      {query.error ? (
        <div className="mb-4">
          <Alert>{query.error}</Alert>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          {works.length === 0 ? (
            <Card>
              <EmptyState message="Belum ada pekerjaan dipilih untuk proyek ini." />
            </Card>
          ) : (
            works.map((work) => {
              const angles = parseAngles(work.angles);
              const unitLabel = work.workMenu.unitLabel ?? "Unit";
              return (
                <Card key={work.id}>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="font-serif text-xl text-slate-950">
                        {work.workMenu.name}
                      </h3>
                      <p className="mt-0.5 text-xs text-[var(--ink-faint)]">
                        {work.units.length} unit ·{" "}
                        {angles.map((a) => photoAngleLabels[a]).join(", ")}
                      </p>
                    </div>
                    <form action={removeProjectWorkAction}>
                      <input type="hidden" name="id" value={work.id} />
                      <button type="submit" className={btnDangerClass}>
                        Hapus
                      </button>
                    </form>
                  </div>

                  {work.units.length > 0 ? (
                    <ul className="mt-4 divide-y divide-slate-900/5 rounded-xl border border-[var(--line-soft)]">
                      {work.units.map((unit) => (
                        <li key={unit.id} className="px-3 py-2.5 text-sm">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="font-medium text-[var(--ink)]">
                              {unit.name}
                            </span>
                            <span className="text-xs text-[var(--ink-faint)]">
                              {unit._count.photos} foto
                            </span>
                          </div>
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs text-slate-700">
                              Ubah
                            </summary>
                            <div className="mt-2 max-w-sm space-y-3">
                              <ActionForm
                                action={renameProjectWorkUnitAction}
                                submitLabel="Ganti nama"
                              >
                                <input
                                  type="hidden"
                                  name="id"
                                  value={unit.id}
                                />
                                <Field label="Nama unit">
                                  <input
                                    name="name"
                                    className={inputClass}
                                    defaultValue={unit.name}
                                    required
                                  />
                                </Field>
                              </ActionForm>
                              <form action={deleteProjectWorkUnitAction}>
                                <input
                                  type="hidden"
                                  name="id"
                                  value={unit.id}
                                />
                                <button
                                  type="submit"
                                  className={btnDangerClass}
                                >
                                  Hapus unit
                                </button>
                              </form>
                            </div>
                          </details>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-4 text-sm text-[var(--ink-faint)]">
                      Belum ada unit. Buat lewat form di bawah.
                    </p>
                  )}

                  <div className="mt-4 grid gap-4 sm:grid-cols-2">
                    <div>
                      <p className="mb-2 text-sm font-medium text-[var(--ink)]/85">
                        Buat unit sekaligus
                      </p>
                      <ActionForm
                        action={generateProjectWorkUnitsAction}
                        submitLabel="Buat unit"
                      >
                        <input
                          type="hidden"
                          name="projectWorkId"
                          value={work.id}
                        />
                        <Field
                          label="Sebutan"
                          hint={`Hasil: "${unitLabel} 1", "${unitLabel} 2", dst.`}
                        >
                          <input
                            name="prefix"
                            className={inputClass}
                            defaultValue={unitLabel}
                            required
                          />
                        </Field>
                        <div className="grid grid-cols-2 gap-2">
                          <Field label="Dari">
                            <input
                              name="from"
                              type="number"
                              min={1}
                              className={inputClass}
                              defaultValue={1}
                            />
                          </Field>
                          <Field label="Sampai">
                            <input
                              name="to"
                              type="number"
                              min={1}
                              className={inputClass}
                              defaultValue={10}
                            />
                          </Field>
                        </div>
                      </ActionForm>
                    </div>

                    <div className="space-y-4">
                      <div>
                        <p className="mb-2 text-sm font-medium text-[var(--ink)]/85">
                          Tambah satu unit
                        </p>
                        <ActionForm
                          action={addProjectWorkUnitAction}
                          submitLabel="Tambah unit"
                        >
                          <input
                            type="hidden"
                            name="projectWorkId"
                            value={work.id}
                          />
                          <Field label="Nama unit">
                            <input
                              name="name"
                              className={inputClass}
                              placeholder="Toilet Putra"
                              required
                            />
                          </Field>
                        </ActionForm>
                      </div>

                      <details>
                        <summary className="cursor-pointer text-sm text-slate-700">
                          Ubah sudut wajib
                        </summary>
                        <div className="mt-2">
                          <ActionForm
                            action={updateProjectWorkAnglesAction}
                            submitLabel="Simpan sudut"
                          >
                            <input
                              type="hidden"
                              name="id"
                              value={work.id}
                            />
                            <AngleCheckboxes selected={angles} />
                          </ActionForm>
                        </div>
                      </details>
                    </div>
                  </div>
                </Card>
              );
            })
          )}
        </div>

        <Card>
          <h3 className="font-serif text-xl text-slate-950">Tambah pekerjaan</h3>
          {availableMenus.length === 0 ? (
            <p className="mt-2 text-sm text-[var(--ink-faint)]">
              Semua pekerjaan aktif sudah dipakai di proyek ini.
            </p>
          ) : (
            <div className="mt-4">
              <ActionForm action={addProjectWorkAction} submitLabel="Tambahkan">
                <input type="hidden" name="projectId" value={project.id} />
                <Field label="Pekerjaan">
                  <select name="workMenuId" className={inputClass} required>
                    {availableMenus.map((menu) => (
                      <option key={menu.id} value={menu.id}>
                        {menu.name}
                      </option>
                    ))}
                  </select>
                </Field>
              </ActionForm>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
