"use client";

import { useEffect, useState } from "react";
import { btnSecondaryClass } from "@/components/ui";

const STORAGE_KEY = "adminok-swasta-pph-notice-dismissed";

/** Banner sekali-tampil untuk AdminOK: dampak BKU proyek swasta tanpa PPh material. */
export function SwastaPphNotice() {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    try {
      if (localStorage.getItem(STORAGE_KEY) === "1") return;
      setVisible(true);
    } catch {
      setVisible(true);
    }
  }, []);

  if (!visible) return null;

  return (
    <div className="mb-3 rounded-lg border border-sky-200/90 bg-sky-50/80 px-3 py-2.5 text-sm text-sky-950">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="font-medium">Proyek swasta — tanpa PPh material di BKU/BKK</p>
          <p className="text-xs text-sky-900/85">
            Baris PPh material tidak lagi masuk buku. Total pemasukan/pengeluaran
            BKU bisa berubah; nominal nota dan kas proyek tetap sama. Negeri
            (SDN / SMP Negeri) tidak berubah.
          </p>
        </div>
        <button
          type="button"
          className={`${btnSecondaryClass} shrink-0 text-xs`}
          onClick={() => {
            try {
              localStorage.setItem(STORAGE_KEY, "1");
            } catch {
              /* ignore */
            }
            setVisible(false);
          }}
        >
          Tutup
        </button>
      </div>
    </div>
  );
}
