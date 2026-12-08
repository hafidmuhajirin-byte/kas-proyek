import { endOfDay, format, parseISO, startOfDay } from "date-fns";
import { id as localeId } from "date-fns/locale";
import { redirect } from "next/navigation";
import {
  getAccessibleProjectIds,
  homePathForUser,
  isAdmin,
  isAdminProyek,
  isLpjViewer,
  isMandorLike,
  isOwner,
  requireSession,
} from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { photoAngleLabels } from "@/lib/photo-angles";
import { DeleteSitePhotoButton } from "@/components/DeleteSitePhotoButton";
import { DeleteSiteVideoButton } from "@/components/DeleteSiteVideoButton";
import { FotoProyekDownload } from "@/components/FotoProyekDownload";
import { FotoProyekVideoDownload } from "@/components/FotoProyekVideoDownload";
import { SiteVideoPlayer } from "@/components/SiteVideoPlayer";
import {
  Alert,
  EmptyState,
  Field,
  btnPrimaryClass,
  btnSecondaryClass,
  inputClass,
} from "@/components/ui";

const PHOTO_LIMIT = 300;
const VIDEO_LIMIT = 100;

/** Tanggal dari query string; kembalikan undefined bila tidak valid. */
function parseDateParam(
  raw: string | undefined,
  edge: "start" | "end",
): Date | undefined {
  if (!raw) return undefined;
  const parsed = parseISO(raw);
  if (Number.isNaN(parsed.getTime())) return undefined;
  return edge === "start" ? startOfDay(parsed) : endOfDay(parsed);
}

/** Dua jenis arsip foto yang tersimpan di tabel yang sama. */
type FotoTab = "harian" | "pekerjaan";

export default async function FotoProyekPage({
  searchParams,
}: {
  searchParams: Promise<{
    projectId?: string;
    from?: string;
    to?: string;
    tab?: string;
  }>;
}) {
  const user = await requireSession();
  if (isMandorLike(user)) redirect(homePathForUser(user));
  const owner = isOwner(user);
  const adminOk = isAdmin(user);
  const adminProyek = isAdminProyek(user);
  const lpjViewer = isLpjViewer(user);
  const canDownloadVideo = owner || adminOk || adminProyek;

  const params = await searchParams;
  const accessible = await getAccessibleProjectIds(user);

  const projects = await prisma.project.findMany({
    where: accessible === "all" ? undefined : { id: { in: accessible } },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  const projectId =
    params.projectId && projects.some((p) => p.id === params.projectId)
      ? params.projectId
      : (adminProyek || lpjViewer) && projects.length === 1
        ? projects[0]!.id
        : undefined;

  const from = parseDateParam(params.from, "start");
  const to = parseDateParam(params.to, "end");
  const rangeInvalid = Boolean(from && to && from > to);
  const dateFilterActive = Boolean(!rangeInvalid && (from || to));

  // Dipakai bersama foto & video agar filter tanggal berlaku untuk keduanya.
  const mediaWhere = {
    ...(projectId
      ? { projectId }
      : accessible === "all"
        ? {}
        : { projectId: { in: accessible } }),
    ...(dateFilterActive
      ? {
          takenAt: {
            ...(from ? { gte: from } : {}),
            ...(to ? { lte: to } : {}),
          },
        }
      : {}),
  };

  const tab: FotoTab = params.tab === "pekerjaan" ? "pekerjaan" : "harian";

  const photos = await prisma.projectSitePhoto.findMany({
    where: {
      ...mediaWhere,
      // Foto pekerjaan Pengawas selalu terkait unit; foto harian tidak.
      workUnitId: tab === "pekerjaan" ? { not: null } : null,
    },
    orderBy:
      tab === "pekerjaan"
        ? [{ workUnitId: "asc" }, { angle: "asc" }, { takenAt: "desc" }]
        : [{ takenAt: "desc" }, { createdAt: "desc" }],
    take: PHOTO_LIMIT,
    select: {
      id: true,
      photoUrl: true,
      caption: true,
      takenAt: true,
      angle: true,
      isReference: true,
      project: { select: { id: true, name: true } },
      workUnit: {
        select: {
          id: true,
          name: true,
          projectWork: { select: { workMenu: { select: { name: true } } } },
        },
      },
    },
  });

  // Video hanya relevan pada arsip harian ADM Foto.
  const videos =
    tab === "pekerjaan"
      ? []
      : await prisma.projectSiteVideo.findMany({
          where: mediaWhere,
          orderBy: [{ takenAt: "desc" }, { createdAt: "desc" }],
          take: VIDEO_LIMIT,
          select: {
            id: true,
            videoUrl: true,
            caption: true,
            durationSec: true,
            takenAt: true,
            project: { select: { id: true, name: true } },
          },
        });

  const returnQuery = new URLSearchParams();
  if (projectId) returnQuery.set("projectId", projectId);
  if (params.from) returnQuery.set("from", params.from);
  if (params.to) returnQuery.set("to", params.to);
  if (tab === "pekerjaan") returnQuery.set("tab", tab);
  const returnQueryString = returnQuery.toString();
  const returnTo = returnQueryString
    ? `/foto-proyek?${returnQueryString}`
    : "/foto-proyek";

  /** Link tab dengan filter yang sedang aktif tetap terbawa. */
  const tabHref = (target: FotoTab) => {
    const q = new URLSearchParams();
    if (projectId) q.set("projectId", projectId);
    if (params.from) q.set("from", params.from);
    if (params.to) q.set("to", params.to);
    if (target === "pekerjaan") q.set("tab", target);
    const qs = q.toString();
    return qs ? `/foto-proyek?${qs}` : "/foto-proyek";
  };

  // Foto pekerjaan dibaca per unit agar sudutnya berdampingan.
  const workGroups = new Map<
    string,
    { heading: string; sub: string; photos: typeof photos }
  >();
  if (tab === "pekerjaan") {
    for (const photo of photos) {
      const unit = photo.workUnit;
      if (!unit) continue;
      const group = workGroups.get(unit.id);
      if (group) {
        group.photos.push(photo);
      } else {
        workGroups.set(unit.id, {
          heading: `${unit.projectWork.workMenu.name} · ${unit.name}`,
          sub: photo.project.name,
          photos: [photo],
        });
      }
    }
  }

  const filterActive = Boolean(params.projectId || params.from || params.to);
  const emptyMessage =
    tab === "pekerjaan"
      ? dateFilterActive
        ? "Tidak ada foto pekerjaan pada rentang tanggal ini."
        : "Belum ada foto pekerjaan dari Pengawas."
      : dateFilterActive
        ? "Tidak ada foto atau video pada rentang tanggal ini."
        : "Belum ada foto atau video.";

  return (
    <div className="space-y-4">
      <h1 className="font-serif text-2xl text-[var(--ink)] sm:text-3xl">
        Foto Proyek
      </h1>

      <div className="flex gap-2 border-b border-[var(--line-soft)]">
        {(
          [
            ["harian", "Foto Harian"],
            ["pekerjaan", "Foto Pekerjaan"],
          ] as const
        ).map(([value, label]) => (
          <a
            key={value}
            href={tabHref(value)}
            className={`-mb-px min-h-11 border-b-2 px-3 py-2 text-sm ${
              tab === value
                ? "border-[var(--accent)] font-medium text-[var(--accent)]"
                : "border-transparent text-[var(--ink-faint)]"
            }`}
          >
            {label}
          </a>
        ))}
      </div>

      <form
        action="/foto-proyek"
        className="space-y-3 rounded-xl border border-[var(--line-soft)] bg-[#f8fafc] p-3"
      >
        {tab === "pekerjaan" ? (
          <input type="hidden" name="tab" value="pekerjaan" />
        ) : null}
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Proyek" htmlFor="filter-project">
            <select
              id="filter-project"
              name="projectId"
              defaultValue={projectId ?? ""}
              className={inputClass}
            >
              <option value="">Semua proyek</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Dari tanggal" htmlFor="filter-from">
            <input
              id="filter-from"
              type="date"
              name="from"
              defaultValue={params.from ?? ""}
              className={inputClass}
            />
          </Field>
          <Field label="Sampai tanggal" htmlFor="filter-to">
            <input
              id="filter-to"
              type="date"
              name="to"
              defaultValue={params.to ?? ""}
              className={inputClass}
            />
          </Field>
        </div>
        <p className="text-xs text-[var(--ink-faint)]">
          Kosongkan salah satu tanggal untuk menyaring satu arah saja.
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className={btnPrimaryClass}>
            Terapkan filter
          </button>
          {filterActive ? (
            <a
              href={
                tab === "pekerjaan"
                  ? "/foto-proyek?tab=pekerjaan"
                  : "/foto-proyek"
              }
              className={btnSecondaryClass}
            >
              Reset
            </a>
          ) : null}
        </div>
      </form>

      {rangeInvalid ? (
        <Alert>
          Tanggal &ldquo;Dari&rdquo; tidak boleh setelah &ldquo;Sampai&rdquo;.
          Filter tanggal belum diterapkan.
        </Alert>
      ) : null}

      {photos.length > 0 || videos.length > 0 ? (
        <p className="text-xs text-[var(--ink-faint)]">
          Menampilkan {photos.length} foto
          {videos.length > 0 ? ` · ${videos.length} video` : ""}
          {photos.length === PHOTO_LIMIT || videos.length === VIDEO_LIMIT
            ? " · batas tampilan tercapai, persempit rentang tanggal untuk melihat sisanya"
            : ""}
        </p>
      ) : null}

      {projectId ? (
        <div className="grid gap-3 sm:grid-cols-2">
          {/* key: remount agar input tanggal ikut filter halaman */}
          <FotoProyekDownload
            key={`p-${params.from ?? ""}-${params.to ?? ""}`}
            projectId={projectId}
            defaultFrom={params.from}
            defaultTo={params.to}
          />
          {canDownloadVideo ? (
            <FotoProyekVideoDownload
              key={`v-${params.from ?? ""}-${params.to ?? ""}`}
              projectId={projectId}
              defaultFrom={params.from}
              defaultTo={params.to}
            />
          ) : null}
        </div>
      ) : null}

      {videos.length > 0 ? (
        <section className="space-y-3">
          <h2 className="font-serif text-xl text-[var(--ink)]">Video</h2>
          <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {videos.map((video) => (
              <li
                key={video.id}
                className="overflow-hidden rounded-xl border border-[var(--line-soft)] bg-[#f8fafc]"
              >
                <SiteVideoPlayer src={video.videoUrl} />
                <div className="space-y-2 p-3">
                  <p className="truncate text-sm font-medium text-[var(--ink)]">
                    {video.project.name}
                  </p>
                  <p className="text-xs text-[var(--ink-faint)]">
                    {format(video.takenAt, "d MMM yyyy", { locale: localeId })}
                    {` · ${video.durationSec} dtk`}
                    {video.caption ? ` · ${video.caption}` : ""}
                  </p>
                  {canDownloadVideo ? (
                    <a
                      href={`/api/foto-proyek/videos/${video.id}/download`}
                      className={`${btnSecondaryClass} inline-flex min-h-11 w-full items-center justify-center`}
                    >
                      Download
                    </a>
                  ) : null}
                  {owner ? (
                    <DeleteSiteVideoButton
                      videoId={video.id}
                      returnTo={returnTo}
                    />
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {photos.length === 0 ? (
        videos.length === 0 ? (
          <EmptyState message={emptyMessage} />
        ) : null
      ) : tab === "pekerjaan" ? (
        <div className="space-y-6">
          {Array.from(workGroups.entries()).map(([unitId, group]) => (
            <section key={unitId} className="space-y-3">
              <div>
                <h2 className="font-serif text-xl text-[var(--ink)]">
                  {group.heading}
                </h2>
                <p className="text-xs text-[var(--ink-faint)]">{group.sub}</p>
              </div>
              <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
                {group.photos.map((photo) => (
                  <li
                    key={photo.id}
                    className="overflow-hidden rounded-xl border border-[var(--line-soft)] bg-[#f8fafc]"
                  >
                    <a
                      href={photo.photoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="block bg-[var(--paper-tint)]"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={photo.photoUrl}
                        alt={
                          photo.angle
                            ? photoAngleLabels[photo.angle]
                            : photo.project.name
                        }
                        className="aspect-square w-full object-cover"
                      />
                    </a>
                    <div className="space-y-2 p-3">
                      <p className="truncate text-sm font-medium text-[var(--ink)]">
                        {photo.angle
                          ? photoAngleLabels[photo.angle]
                          : "Tanpa sudut"}
                        {photo.isReference ? (
                          <span className="ml-2 rounded-full bg-slate-50 px-2 py-0.5 text-xs font-normal text-slate-800">
                            acuan
                          </span>
                        ) : null}
                      </p>
                      <p className="text-xs text-[var(--ink-faint)]">
                        {format(photo.takenAt, "d MMM yyyy", {
                          locale: localeId,
                        })}
                        {photo.caption ? ` · ${photo.caption}` : ""}
                      </p>
                      {owner ? (
                        <DeleteSitePhotoButton
                          photoId={photo.id}
                          returnTo={returnTo}
                        />
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {photos.map((photo) => (
            <li
              key={photo.id}
              className="overflow-hidden rounded-xl border border-[var(--line-soft)] bg-[#f8fafc]"
            >
              <a
                href={photo.photoUrl}
                target="_blank"
                rel="noreferrer"
                className="block bg-[var(--paper-tint)]"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photo.photoUrl}
                  alt={photo.caption || photo.project.name}
                  className="aspect-square w-full object-cover"
                />
              </a>
              <div className="space-y-2 p-3">
                <p className="truncate text-sm font-medium text-[var(--ink)]">
                  {photo.project.name}
                </p>
                <p className="text-xs text-[var(--ink-faint)]">
                  {format(photo.takenAt, "d MMM yyyy", { locale: localeId })}
                  {photo.caption ? ` · ${photo.caption}` : ""}
                </p>
                {owner ? (
                  <DeleteSitePhotoButton
                    photoId={photo.id}
                    returnTo={returnTo}
                  />
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
