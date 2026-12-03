import type { PhotoAngle } from "@/lib/generated/prisma/client";

export const PHOTO_ANGLES = [
  "DEPAN",
  "KANAN",
  "KIRI",
  "BELAKANG",
  "DALAM",
  "LAINNYA",
] as const satisfies readonly PhotoAngle[];

export const photoAngleLabels: Record<PhotoAngle, string> = {
  DEPAN: "Tampak Depan",
  KANAN: "Tampak Kanan",
  KIRI: "Tampak Kiri",
  BELAKANG: "Tampak Belakang",
  DALAM: "Tampak Dalam",
  LAINNYA: "Lainnya",
};

export const DEFAULT_ANGLES: PhotoAngle[] = [
  "DEPAN",
  "KANAN",
  "KIRI",
  "BELAKANG",
  "DALAM",
];

/** Minimal sudut per pekerjaan sesuai aturan pengawasan. */
export const MIN_ANGLES = 4;

export function isPhotoAngle(raw: unknown): raw is PhotoAngle {
  return (
    typeof raw === "string" && PHOTO_ANGLES.includes(raw as PhotoAngle)
  );
}

/** Baca kolom `angles` (csv) menjadi daftar sudut yang urut & unik. */
export function parseAngles(raw: string | null | undefined): PhotoAngle[] {
  const seen = new Set<PhotoAngle>();
  for (const part of (raw ?? "").split(",")) {
    const value = part.trim().toUpperCase();
    if (isPhotoAngle(value)) seen.add(value);
  }
  const list = PHOTO_ANGLES.filter((a) => seen.has(a));
  return list.length > 0 ? list : [...DEFAULT_ANGLES];
}

export function serializeAngles(angles: PhotoAngle[]): string {
  const unique = PHOTO_ANGLES.filter((a) => angles.includes(a));
  return (unique.length > 0 ? unique : DEFAULT_ANGLES).join(",");
}

/** Ambil daftar sudut dari FormData (checkbox `angles`). */
export function anglesFromFormData(formData: FormData): PhotoAngle[] {
  return formData
    .getAll("angles")
    .map((v) => String(v).trim().toUpperCase())
    .filter(isPhotoAngle);
}
