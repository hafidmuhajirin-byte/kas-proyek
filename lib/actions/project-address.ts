"use server";

import { requireAdmin } from "@/lib/auth";
import { resolveMapPointInput } from "@/lib/maps-link";
import { reverseAddress } from "@/lib/reverse-address";

/** Isi "Alamat lengkap" dari Titik map — hanya mengembalikan teks, tidak menyimpan. */
export async function lookupAddressFromMapAction(
  mapPoint: string,
): Promise<{ address?: string; error?: string }> {
  await requireAdmin();
  if (!mapPoint.trim()) {
    return { error: "Isi Titik map dulu (tempel link Google Maps)." };
  }
  const point = await resolveMapPointInput(mapPoint);
  if (!point.ok) return { error: point.error };
  if (!point.point) return { error: "Titik map kosong." };
  const res = await reverseAddress(point.point.latitude, point.point.longitude);
  return res.ok ? { address: res.address } : { error: res.error };
}
