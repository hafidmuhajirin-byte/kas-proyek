"use client";

import type { ReactNode } from "react";
import {
  LpjSignatureProvider,
  LpjSignatureToolbar,
} from "@/components/lpj/LpjSignatureControls";
import { DANA_TALANGAN_SIGN_FORMAT } from "@/lib/lpj/dana-talangan-agreement";

/** Shell cetak perjanjian talangan: toolbar TTD/stempel + provider layout. */
export function DanaTalanganCetakShell({
  projectId,
  children,
}: {
  projectId: string;
  children: ReactNode;
}) {
  return (
    <LpjSignatureProvider projectId={projectId} format={DANA_TALANGAN_SIGN_FORMAT}>
      <div className="mb-3 print:hidden">
        <LpjSignatureToolbar />
      </div>
      {children}
    </LpjSignatureProvider>
  );
}
