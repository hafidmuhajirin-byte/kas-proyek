"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PengawasCameraCapture } from "@/components/PengawasCameraCapture";
import type { PhotoAngle } from "@/lib/generated/prisma/client";
import { btnPrimaryClass, btnSecondaryClass } from "@/components/ui";

export type AngleSlot = {
  angle: PhotoAngle;
  label: string;
  referenceUrl: string | null;
  referenceHeading: number | null;
  latestUrl: string | null;
  latestAt: string | null;
  total: number;
};

export function PengawasUnitAngles({
  unitId,
  unitName,
  slots,
}: {
  unitId: string;
  unitName: string;
  slots: AngleSlot[];
}) {
  const router = useRouter();
  const [active, setActive] = useState<AngleSlot | null>(null);

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {slots.map((slot) => (
          <div
            key={slot.angle}
            className="rounded-2xl border border-[var(--line-soft)] bg-[#f8fafc] p-3"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-[var(--ink)]">
                  {slot.label}
                </p>
                <p className="text-xs text-[var(--ink-faint)]">
                  {slot.total === 0
                    ? "Belum ada foto"
                    : `${slot.total} foto · terakhir ${slot.latestAt}`}
                </p>
              </div>
              {slot.referenceUrl ? (
                <span className="shrink-0 rounded-full bg-slate-50 px-2 py-0.5 text-xs text-slate-800">
                  ada acuan
                </span>
              ) : null}
            </div>

            <div className="mt-3 aspect-square w-full overflow-hidden rounded-xl bg-stone-100">
              {slot.latestUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={slot.latestUrl}
                  alt={slot.label}
                  className="h-full w-full object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-xs text-[var(--ink-faint)]">
                  Kosong
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setActive(slot)}
              className={`mt-3 w-full ${
                slot.referenceUrl ? btnSecondaryClass : btnPrimaryClass
              }`}
            >
              {slot.referenceUrl ? "Foto ulang" : "Ambil foto acuan"}
            </button>
          </div>
        ))}
      </div>

      {active ? (
        <PengawasCameraCapture
          unitId={unitId}
          unitName={unitName}
          angle={active.angle}
          angleLabel={active.label}
          referenceUrl={active.referenceUrl}
          referenceHeading={active.referenceHeading}
          onDone={() => {
            setActive(null);
            router.refresh();
          }}
          onCancel={() => setActive(null)}
        />
      ) : null}
    </>
  );
}
