"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import {
  revalidateSitePhotosAction,
  uploadSitePhotosBatchAction,
} from "@/lib/actions/mandor-lokasi";
import {
  MAX_UPLOAD_PER_CLICK,
  SitePhotoMultiCapture,
  type QueuedSitePhoto,
} from "@/components/SitePhotoMultiCapture";
import {
  Alert,
  btnPrimaryClass,
  btnSecondaryClass,
  Field,
  inputClass,
} from "@/components/ui";

const UPLOAD_BATCH = 5;

function todayYmd() {
  return new Date().toISOString().slice(0, 10);
}

/** Form foto — proyek sudah terkunci (dipilih di langkah sebelumnya). */
export function MandorSitePhotoForm({
  projectId,
  projectName,
  projectLat,
  projectLng,
}: {
  projectId: string;
  projectName: string;
  /** Titik map proyek — cadangan koordinat bila GPS HP gagal. */
  projectLat?: number | null;
  projectLng?: number | null;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<string | null>(null);
  const [photoDate, setPhotoDate] = useState(todayYmd);
  const [caption, setCaption] = useState("");
  const [photos, setPhotos] = useState<QueuedSitePhoto[]>([]);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [gpsStatus, setGpsStatus] = useState<
    "idle" | "loading" | "ok" | "denied" | "unavailable"
  >("idle");

  const fallbackLat = projectLat != null ? String(projectLat) : "";
  const fallbackLng = projectLng != null ? String(projectLng) : "";
  const hasFallback = fallbackLat !== "" && fallbackLng !== "";
  // Dipakai untuk stempel di foto: GPS kalau ada, kalau tidak titik proyek.
  const stampLat = latitude || fallbackLat;
  const stampLng = longitude || fallbackLng;

  // State dipakai untuk tampilan; ref dipakai saat submit karena nilai state
  // di dalam closure onSubmit tidak ikut berubah setelah await.
  const coordsRef = useRef<{ lat: string; lng: string } | null>(null);

  /** Satu permintaan GPS; resolve setelah berhasil atau gagal. */
  const requestGps = useCallback(() => {
    if (!navigator.geolocation) {
      setGpsStatus("unavailable");
      return Promise.resolve();
    }
    setGpsStatus("loading");
    return new Promise<void>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = String(pos.coords.latitude);
          const lng = String(pos.coords.longitude);
          coordsRef.current = { lat, lng };
          setLatitude(lat);
          setLongitude(lng);
          setGpsStatus("ok");
          resolve();
        },
        () => {
          coordsRef.current = null;
          setLatitude("");
          setLongitude("");
          setGpsStatus("denied");
          resolve();
        },
        { enableHighAccuracy: true, timeout: 15_000, maximumAge: 300_000 },
      );
    });
  }, []);

  // Simpan promise yang sedang jalan supaya submit bisa menunggunya.
  const gpsPromiseRef = useRef<Promise<void> | null>(null);

  const startGps = useCallback(() => {
    const p = requestGps().finally(() => {
      gpsPromiseRef.current = null;
    });
    gpsPromiseRef.current = p;
    return p;
  }, [requestGps]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void startGps();
    }, 400);
    return () => window.clearTimeout(timer);
  }, [startGps]);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (photos.length === 0 || pending) return;

    const toUpload = photos.slice(0, MAX_UPLOAD_PER_CLICK);
    const remaining = photos.slice(MAX_UPLOAD_PER_CLICK);

    setPending(true);
    setError(null);
    setSuccess(null);

    // Jangan kirim dengan koordinat kosong hanya karena GPS belum selesai.
    if (gpsPromiseRef.current) {
      setUploadProgress("Mencari lokasi…");
      await gpsPromiseRef.current;
    }
    // GPS gagal -> pakai titik map proyek (server juga punya cadangan sama).
    const lat = coordsRef.current?.lat || fallbackLat;
    const lng = coordsRef.current?.lng || fallbackLng;

    let uploaded = 0;
    const total = toUpload.length;
    const batches = Math.ceil(total / UPLOAD_BATCH);
    const doneIds = new Set<string>();

    try {
      for (let b = 0; b < batches; b++) {
        const slice = toUpload.slice(b * UPLOAD_BATCH, (b + 1) * UPLOAD_BATCH);
        setUploadProgress(
          `${Math.min((b + 1) * UPLOAD_BATCH, total)}/${total}`,
        );

        const fd = new FormData();
        fd.set("projectId", projectId);
        fd.set("date", photoDate);
        fd.set("caption", caption);
        fd.set("latitude", lat);
        fd.set("longitude", lng);
        fd.set("skipRevalidate", "1");
        for (const item of slice) {
          fd.append("photos", item.file);
          fd.append("sourceNames", item.sourceName);
        }

        const result = await uploadSitePhotosBatchAction({}, fd);
        if (result.error) {
          const keep = photos.filter((p) => !doneIds.has(p.id));
          setPhotos(keep);
          setError(
            uploaded > 0
              ? `${result.error} (${uploaded} tersimpan, sisa di kotak)`
              : result.error,
          );
          return;
        }
        uploaded += result.count ?? slice.length;
        for (const item of slice) doneIds.add(item.id);
      }

      for (const item of toUpload) {
        URL.revokeObjectURL(item.previewUrl);
      }
      setPhotos(remaining);
      setPhotoDate(todayYmd());
      setSuccess(
        remaining.length > 0
          ? `${uploaded} tersimpan. ${remaining.length} masih di kotak — unggah lagi.`
          : `${uploaded} foto tersimpan.`,
      );

      await revalidateSitePhotosAction(projectId);
      router.refresh();
    } catch {
      const keep = photos.filter((p) => !doneIds.has(p.id));
      setPhotos(keep);
      setError(
        uploaded > 0
          ? `${uploaded} tersimpan. Sisa masih di kotak — unggah lagi.`
          : "Gagal mengunggah. Coba lagi.",
      );
    } finally {
      setPending(false);
      setUploadProgress(null);
    }
  }

  const uploadCount = Math.min(photos.length, MAX_UPLOAD_PER_CLICK);

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="space-y-4">
      {error ? <Alert>{error}</Alert> : null}
      {success ? <Alert tone="success">{success}</Alert> : null}

      <input type="hidden" name="projectId" value={projectId} />
      <p className="rounded-lg border border-slate-200/80 bg-slate-50/70 px-3 py-2 text-sm text-slate-950">
        Foto untuk: <span className="font-medium">{projectName}</span>
      </p>

      <Field label="Tanggal foto" htmlFor="date">
        <input
          id="date"
          name="date"
          type="date"
          className={inputClass}
          required
          value={photoDate}
          onChange={(e) => setPhotoDate(e.target.value)}
          disabled={pending}
        />
      </Field>

      <Field label="Catatan" htmlFor="caption">
        <input
          id="caption"
          name="caption"
          className={inputClass}
          placeholder="Opsional"
          maxLength={500}
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          disabled={pending}
        />
      </Field>

      <Field label="Foto">
        <SitePhotoMultiCapture
          items={photos}
          onChange={setPhotos}
          latitude={stampLat}
          longitude={stampLng}
          photoDate={photoDate}
        />
      </Field>

      {gpsStatus === "denied" || gpsStatus === "unavailable" ? (
        <div className="space-y-2 rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-2">
          <p className="text-xs text-amber-950">
            {gpsStatus === "unavailable"
              ? "HP ini tidak mendukung GPS."
              : "Lokasi GPS tidak didapat — izin lokasi mungkin ditolak."}{" "}
            {hasFallback
              ? "Koordinat foto akan memakai titik map proyek."
              : "Foto akan tersimpan tanpa koordinat."}
          </p>
          <button
            type="button"
            className={`${btnSecondaryClass} min-h-10 text-xs`}
            disabled={pending}
            onClick={() => void startGps()}
          >
            Coba ambil lokasi lagi
          </button>
        </div>
      ) : null}

      {uploadProgress ? (
        <p className="text-center text-sm font-medium text-slate-900">
          {uploadProgress}
        </p>
      ) : null}

      <button
        type="submit"
        className={`${btnPrimaryClass} w-full min-h-14 text-base !bg-slate-700 hover:!bg-slate-800`}
        disabled={pending || photos.length === 0}
      >
        {pending
          ? uploadProgress ?? "…"
          : photos.length > MAX_UPLOAD_PER_CLICK
            ? `Unggah ${uploadCount} foto (${photos.length - uploadCount} nanti)`
            : photos.length > 1
              ? `Unggah ${photos.length} foto`
              : "Unggah foto"}
      </button>
    </form>
  );
}
