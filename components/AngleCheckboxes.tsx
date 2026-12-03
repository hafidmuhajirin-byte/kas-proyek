import type { PhotoAngle } from "@/lib/generated/prisma/client";
import { PHOTO_ANGLES, photoAngleLabels } from "@/lib/photo-angles";

/** Pilihan sudut wajib untuk satu pekerjaan (dipakai form master & per proyek). */
export function AngleCheckboxes({
  selected,
  name = "angles",
}: {
  selected: PhotoAngle[];
  name?: string;
}) {
  return (
    <div className="grid grid-cols-2 gap-1">
      {PHOTO_ANGLES.map((angle) => (
        <label
          key={angle}
          className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-[var(--ink)]"
        >
          <input
            type="checkbox"
            name={name}
            value={angle}
            defaultChecked={selected.includes(angle)}
            className="h-4 w-4 accent-[var(--accent)]"
          />
          {photoAngleLabels[angle]}
        </label>
      ))}
    </div>
  );
}
