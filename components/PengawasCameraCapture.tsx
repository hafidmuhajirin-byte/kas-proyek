"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { compressImageFileSquare } from "@/lib/compress-image";
import { sourceNameFromFile } from "@/lib/site-photo-name";
import { uploadWorkPhotoAction } from "@/lib/actions/pengawas-foto";
import type { PhotoAngle } from "@/lib/generated/prisma/client";
import { Alert, btnPrimaryClass, btnSecondaryClass } from "@/components/ui";

type Coords = { latitude: number; longitude: number } | null;

type Props = {
  unitId: string;
  unitName: string;
  angle: PhotoAngle;
  angleLabel: string;
  /** Foto acuan yang ditumpuk sebagai bayangan; null bila sudut ini masih kosong. */
  referenceUrl: string | null;
  referenceHeading: number | null;
  onDone: () => void;
  onCancel: () => void;
};

/** Selisih arah kompas terpendek (-180..180). */
function headingDelta(current: number, target: number): number {
  return ((((current - target) % 360) + 540) % 360) - 180;
}

export function PengawasCameraCapture({
  unitId,
  unitName,
  angle,
  angleLabel,
  referenceUrl,
  referenceHeading,
  onDone,
  onCancel,
}: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [ghostOpacity, setGhostOpacity] = useState(0.4);
  const [showGhost, setShowGhost] = useState(true);
  const [coords, setCoords] = useState<Coords>(null);
  const [heading, setHeading] = useState<number | null>(null);
  const [preview, setPreview] = useState<{ url: string; file: File } | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const stopCamera = useCallback(() => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  // Kamera in-app: satu-satunya cara menumpuk bayangan foto acuan.
  useEffect(() => {
    let cancelled = false;

    async function start() {
      if (!navigator.mediaDevices?.getUserMedia) {
        setCameraError("Kamera dalam aplikasi tidak didukung browser ini.");
        return;
      }
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => undefined);
        }
        setCameraReady(true);
      } catch {
        if (!cancelled) {
          setCameraError(
            "Kamera tidak bisa dibuka. Pakai tombol kamera HP di bawah.",
          );
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [stopCamera]);

  // GPS untuk stempel foto (titik proyek dipakai server bila gagal).
  useEffect(() => {
    if (!navigator.geolocation) return;
    const id = navigator.geolocation.watchPosition(
      (pos) =>
        setCoords({
          latitude: pos.coords.latitude,
          longitude: pos.coords.longitude,
        }),
      () => undefined,
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
    return () => navigator.geolocation.clearWatch(id);
  }, []);

  // Arah kompas — panduan agar sudut sama dengan foto acuan.
  useEffect(() => {
    function onOrientation(event: DeviceOrientationEvent) {
      const webkit = (event as DeviceOrientationEvent & {
        webkitCompassHeading?: number;
      }).webkitCompassHeading;
      if (typeof webkit === "number" && Number.isFinite(webkit)) {
        setHeading(webkit);
        return;
      }
      if (typeof event.alpha === "number" && Number.isFinite(event.alpha)) {
        setHeading((360 - event.alpha) % 360);
      }
    }
    window.addEventListener("deviceorientation", onOrientation);
    return () =>
      window.removeEventListener("deviceorientation", onOrientation);
  }, []);

  async function enableCompass() {
    const anyEvent = DeviceOrientationEvent as unknown as {
      requestPermission?: () => Promise<"granted" | "denied">;
    };
    if (typeof anyEvent.requestPermission === "function") {
      try {
        await anyEvent.requestPermission();
      } catch {
        // pengguna menolak — panduan kompas tetap disembunyikan
      }
    }
  }

  async function prepareFile(raw: File, fromCamera: boolean) {
    const compressed = await compressImageFileSquare(raw, {
      maxEdge: 900,
      maxBytes: 220 * 1024,
      quality: 0.7,
      stamp: {
        at: new Date(),
        latitude: coords?.latitude ?? null,
        longitude: coords?.longitude ?? null,
      },
    });
    const sourceName = await sourceNameFromFile(compressed, fromCamera);
    return { file: compressed, sourceName };
  }

  /** Ambil frame video, crop tengah 1:1 agar framing sama dengan acuan. */
  async function captureFromVideo() {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    setError(null);
    setBusy(true);
    try {
      const side = Math.min(video.videoWidth, video.videoHeight);
      const canvas = document.createElement("canvas");
      canvas.width = side;
      canvas.height = side;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas tidak tersedia.");
      ctx.drawImage(
        video,
        Math.floor((video.videoWidth - side) / 2),
        Math.floor((video.videoHeight - side) / 2),
        side,
        side,
        0,
        0,
        side,
        side,
      );
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/jpeg", 0.9),
      );
      if (!blob) throw new Error("Gagal mengambil gambar.");
      const raw = new File([blob], "capture.jpg", { type: "image/jpeg" });
      const { file } = await prepareFile(raw, true);
      setPreview({ url: URL.createObjectURL(file), file });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengambil foto.");
    } finally {
      setBusy(false);
    }
  }

  async function handleFallbackFile(input: HTMLInputElement) {
    const raw = input.files?.[0];
    input.value = "";
    if (!raw) return;
    setError(null);
    setBusy(true);
    try {
      const { file } = await prepareFile(raw, true);
      setPreview({ url: URL.createObjectURL(file), file });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal memproses foto.");
    } finally {
      setBusy(false);
    }
  }

  async function upload() {
    if (!preview) return;
    setError(null);
    setBusy(true);
    try {
      const sourceName = await sourceNameFromFile(preview.file, true);
      const formData = new FormData();
      formData.set("unitId", unitId);
      formData.set("angle", angle);
      formData.set("photo", preview.file);
      formData.set("sourceName", sourceName);
      if (coords) {
        formData.set("latitude", String(coords.latitude));
        formData.set("longitude", String(coords.longitude));
      }
      if (heading != null) formData.set("headingDeg", String(heading));

      const result = await uploadWorkPhotoAction({}, formData);
      if (result.error) {
        setError(result.error);
        return;
      }
      URL.revokeObjectURL(preview.url);
      setPreview(null);
      stopCamera();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Gagal mengunggah foto.");
    } finally {
      setBusy(false);
    }
  }

  function retake() {
    if (preview) URL.revokeObjectURL(preview.url);
    setPreview(null);
  }

  const delta =
    referenceHeading != null && heading != null
      ? headingDelta(heading, referenceHeading)
      : null;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-black/95">
      <div className="safe-top-bar flex items-center justify-between gap-3 px-4 pb-3 text-white">
        <div className="min-w-0">
          <p className="truncate text-sm font-medium">{angleLabel}</p>
          <p className="truncate text-xs text-white/60">{unitName}</p>
        </div>
        <button
          type="button"
          onClick={() => {
            stopCamera();
            onCancel();
          }}
          className="min-h-11 rounded-lg px-3 text-sm font-medium text-white/80"
        >
          Tutup
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pb-6">
        <div className="relative mx-auto aspect-square w-full max-w-md overflow-hidden rounded-2xl bg-black">
          {preview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={preview.url}
              alt="Hasil foto"
              className="h-full w-full object-cover"
            />
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              {referenceUrl && showGhost ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={referenceUrl}
                  alt="Foto acuan"
                  style={{ opacity: ghostOpacity }}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                />
              ) : null}
              <div className="pointer-events-none absolute inset-0 grid grid-cols-3 grid-rows-3">
                {Array.from({ length: 9 }).map((_, i) => (
                  <div key={i} className="border border-white/15" />
                ))}
              </div>
            </>
          )}
        </div>

        {!preview && referenceUrl ? (
          <div className="mx-auto mt-3 max-w-md space-y-2 text-white">
            <p className="text-xs text-white/70">
              Cocokkan objek dengan bayangan foto acuan sebelum memotret.
            </p>
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={0.8}
                step={0.05}
                value={ghostOpacity}
                onChange={(e) => setGhostOpacity(Number(e.target.value))}
                className="h-2 flex-1 accent-teal-400"
                aria-label="Ketebalan bayangan acuan"
              />
              <button
                type="button"
                onClick={() => setShowGhost((v) => !v)}
                className="min-h-11 shrink-0 rounded-lg border border-white/25 px-3 text-xs"
              >
                {showGhost ? "Sembunyikan" : "Tampilkan"}
              </button>
            </div>
          </div>
        ) : null}

        {!preview && referenceHeading != null ? (
          <div className="mx-auto mt-3 max-w-md text-center text-sm text-white">
            {delta == null ? (
              <button
                type="button"
                onClick={enableCompass}
                className="min-h-11 rounded-lg border border-white/25 px-3 text-xs"
              >
                Aktifkan panduan kompas
              </button>
            ) : Math.abs(delta) <= 5 ? (
              <span className="rounded-full bg-emerald-500/20 px-3 py-1 text-emerald-200">
                Arah sudah pas ({Math.round(referenceHeading)}°)
              </span>
            ) : (
              <span className="rounded-full bg-amber-500/20 px-3 py-1 text-amber-100">
                Putar {delta > 0 ? "ke kiri" : "ke kanan"}{" "}
                {Math.abs(Math.round(delta))}° · acuan{" "}
                {Math.round(referenceHeading)}°
              </span>
            )}
          </div>
        ) : null}

        {cameraError && !preview ? (
          <div className="mx-auto mt-4 max-w-md">
            <Alert>{cameraError}</Alert>
            {referenceUrl ? (
              <div className="mt-3">
                <p className="mb-2 text-xs text-white/70">
                  Foto acuan — tiru sudut ini:
                </p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={referenceUrl}
                  alt="Foto acuan"
                  className="w-full rounded-xl border border-white/20"
                />
              </div>
            ) : null}
          </div>
        ) : null}

        {error ? (
          <div className="mx-auto mt-4 max-w-md">
            <Alert>{error}</Alert>
          </div>
        ) : null}
      </div>

      <div className="safe-bottom-nav border-t border-white/10 bg-black/80 px-4 pt-3">
        {preview ? (
          <div className="mx-auto flex max-w-md gap-2">
            <button
              type="button"
              onClick={retake}
              disabled={busy}
              className={`${btnSecondaryClass} flex-1`}
            >
              Ulangi
            </button>
            <button
              type="button"
              onClick={() => void upload()}
              disabled={busy}
              className={`${btnPrimaryClass} flex-1`}
            >
              {busy ? "Menyimpan..." : "Simpan foto"}
            </button>
          </div>
        ) : (
          <div className="mx-auto flex max-w-md flex-col gap-2">
            {cameraReady ? (
              <button
                type="button"
                onClick={() => void captureFromVideo()}
                disabled={busy}
                className={`${btnPrimaryClass} w-full`}
              >
                {busy ? "Memproses..." : "Ambil foto"}
              </button>
            ) : null}
            <label className="block">
              <span
                className={`${btnSecondaryClass} block w-full cursor-pointer text-center`}
              >
                {cameraReady ? "Pakai kamera HP" : "Buka kamera HP"}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                disabled={busy}
                onChange={(e) => void handleFallbackFile(e.currentTarget)}
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
