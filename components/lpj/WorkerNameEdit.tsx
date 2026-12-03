"use client";

import { useActionState, useEffect, useState } from "react";
import { renameAbsenWorkerAction } from "@/lib/actions/worker-rename";
import type { FormState } from "@/lib/actions/projects";

export function WorkerNameEdit({
  workerId,
  projectId,
  weekIndex,
  initialName,
  canEdit,
}: {
  workerId: string;
  projectId: string;
  weekIndex: number;
  initialName: string;
  canEdit: boolean;
}) {
  const [name, setName] = useState(initialName);
  const [state, action, pending] = useActionState(renameAbsenWorkerAction, {} as FormState);

  useEffect(() => {
    setName(initialName);
  }, [initialName, workerId]);

  if (!canEdit) {
    return <span>{initialName}</span>;
  }

  function save() {
    const trimmed = name.trim();
    if (!trimmed || trimmed === initialName.trim()) return;
    const fd = new FormData();
    fd.set("workerId", workerId);
    fd.set("projectId", projectId);
    fd.set("weekIndex", String(weekIndex));
    fd.set("newName", trimmed);
    action(fd);
  }

  return (
    <div className="min-w-[5rem]">
      <input
        type="text"
        value={name}
        disabled={pending}
        className="w-full rounded border border-black/20 bg-white px-1 py-0.5 text-left text-[9px] print:border-0 print:bg-transparent print:p-0"
        onChange={(e) => setName(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            (e.target as HTMLInputElement).blur();
          }
        }}
        title="Ketik nama lalu klik di luar kotak — otomatis sinkron ke Review Nota"
      />
      {state.error ? (
        <p className="mt-0.5 text-[8px] text-rose-700 print:hidden">{state.error}</p>
      ) : null}
      {state.success && name.trim() !== initialName.trim() ? (
        <p className="mt-0.5 text-[8px] text-emerald-800 print:hidden">✓</p>
      ) : null}
    </div>
  );
}
