import Link from "next/link";
import {
  createWorkMenuAction,
  deleteWorkMenuAction,
  updateWorkMenuAction,
} from "@/lib/actions/work-menus";
import { requireOwnerOrAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { DEFAULT_ANGLES, parseAngles, photoAngleLabels } from "@/lib/photo-angles";
import { ActionForm, Field, inputClass } from "@/components/ActionForm";
import { AngleCheckboxes } from "@/components/AngleCheckboxes";
import {
  Alert,
  btnDangerClass,
  Card,
  EmptyState,
  PageHeader,
} from "@/components/ui";

export default async function AdminPekerjaanPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  await requireOwnerOrAdmin();

  const [menus, projects] = await Promise.all([
    prisma.workMenu.findMany({
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
      include: { _count: { select: { projectWorks: true } } },
    }),
    prisma.project.findMany({
      where: { status: "ACTIVE" },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        location: true,
        _count: { select: { works: true } },
      },
    }),
  ]);
  const params = await searchParams;

  return (
    <div>
      <PageHeader
        title="Menu Pekerjaan"
        description="Daftar acuan pekerjaan beserta sudut foto wajibnya. Pengawas memakai daftar ini saat mendokumentasikan proyek."
      />

      {params.error ? (
        <div className="mb-4">
          <Alert>{params.error}</Alert>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card className="overflow-x-auto">
            {menus.length === 0 ? (
              <EmptyState message="Belum ada menu pekerjaan." />
            ) : (
              <table className="min-w-full text-left text-sm">
                <thead className="border-b border-slate-900/10 text-xs tracking-wide text-slate-900/55 uppercase">
                  <tr>
                    <th className="pb-3 pr-3 font-medium">Pekerjaan</th>
                    <th className="pb-3 pr-3 font-medium">Sudut wajib</th>
                    <th className="pb-3 font-medium">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {menus.map((menu) => {
                    const angles = parseAngles(menu.defaultAngles);
                    return (
                      <tr
                        key={menu.id}
                        className="border-b border-slate-900/5 align-top"
                      >
                        <td className="py-3 pr-3 font-medium text-slate-950">
                          {menu.sortOrder}. {menu.name}
                          {!menu.active ? (
                            <span className="ml-2 rounded-full bg-stone-100 px-2 py-0.5 text-xs font-normal text-stone-600">
                              nonaktif
                            </span>
                          ) : null}
                          <p className="mt-0.5 text-xs font-normal text-[var(--ink-faint)]">
                            Unit: {menu.unitLabel ?? "—"} · dipakai{" "}
                            {menu._count.projectWorks} proyek
                          </p>

                          <details className="mt-2">
                            <summary className="cursor-pointer text-xs font-normal text-slate-700">
                              Edit
                            </summary>
                            <div className="mt-2 max-w-sm">
                              <ActionForm
                                action={updateWorkMenuAction}
                                submitLabel="Update"
                              >
                                <input
                                  type="hidden"
                                  name="id"
                                  value={menu.id}
                                />
                                <Field label="Nama pekerjaan">
                                  <input
                                    name="name"
                                    className={inputClass}
                                    defaultValue={menu.name}
                                    required
                                  />
                                </Field>
                                <Field
                                  label="Sebutan unit"
                                  hint='Dipakai saat membuat unit massal, mis. "Ruang Kelas" jadi Ruang Kelas 1..10.'
                                >
                                  <input
                                    name="unitLabel"
                                    className={inputClass}
                                    defaultValue={menu.unitLabel ?? ""}
                                  />
                                </Field>
                                <Field label="Urutan">
                                  <input
                                    name="sortOrder"
                                    type="number"
                                    className={inputClass}
                                    defaultValue={menu.sortOrder}
                                  />
                                </Field>
                                <Field label="Sudut wajib">
                                  <AngleCheckboxes selected={angles} />
                                </Field>
                                <label className="flex items-center gap-2 text-sm text-[var(--ink)]">
                                  <input
                                    type="checkbox"
                                    name="active"
                                    defaultChecked={menu.active}
                                    className="h-4 w-4 accent-[var(--accent)]"
                                  />
                                  Aktif
                                </label>
                              </ActionForm>
                            </div>
                          </details>
                        </td>
                        <td className="py-3 pr-3 text-xs text-[var(--ink-faint)]">
                          {angles
                            .map((a) => photoAngleLabels[a])
                            .join(", ")}
                        </td>
                        <td className="py-3">
                          <form action={deleteWorkMenuAction}>
                            <input type="hidden" name="id" value={menu.id} />
                            <button type="submit" className={btnDangerClass}>
                              Hapus
                            </button>
                          </form>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </Card>

          <Card>
            <h3 className="font-serif text-xl text-slate-950">
              Atur pekerjaan per proyek
            </h3>
            <p className="mt-1 text-sm text-[var(--ink-faint)]">
              Pilih proyek untuk menentukan pekerjaan mana yang dipakai dan
              membuat unitnya.
            </p>
            {projects.length === 0 ? (
              <div className="mt-4">
                <EmptyState message="Belum ada proyek aktif." />
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-slate-900/5 rounded-xl border border-[var(--line-soft)]">
                {projects.map((project) => (
                  <li key={project.id}>
                    <Link
                      href={`/admin/pekerjaan/${project.id}`}
                      className="flex items-center justify-between gap-3 px-3 py-3 text-sm"
                    >
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-[var(--ink)]">
                          {project.name}
                        </span>
                        <span className="block truncate text-xs text-[var(--ink-faint)]">
                          {project.location}
                        </span>
                      </span>
                      <span className="shrink-0 text-xs text-[var(--accent)]">
                        {project._count.works} pekerjaan
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <Card>
          <h3 className="font-serif text-xl text-slate-950">Tambah pekerjaan</h3>
          <div className="mt-4">
            <ActionForm
              action={createWorkMenuAction}
              submitLabel="Tambah pekerjaan"
            >
              <Field label="Nama pekerjaan">
                <input name="name" className={inputClass} required />
              </Field>
              <Field
                label="Sebutan unit"
                hint='Contoh "Ruang Kelas" agar bisa dibuat Ruang Kelas 1..10 sekaligus.'
              >
                <input name="unitLabel" className={inputClass} />
              </Field>
              <Field label="Sudut wajib">
                <AngleCheckboxes selected={DEFAULT_ANGLES} />
              </Field>
            </ActionForm>
          </div>
        </Card>
      </div>
    </div>
  );
}
