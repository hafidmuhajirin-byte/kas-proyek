/** URL foto versi diperbesar (2x) untuk dibuka / diunduh. */
export function bigPhotoUrl(photoUrl: string, download = false): string {
  const q = new URLSearchParams({ src: photoUrl });
  if (download) q.set("download", "1");
  return `/api/foto-proyek/besar?${q.toString()}`;
}
