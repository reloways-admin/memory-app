"use client";

import { useState, useTransition } from "react";
import { deleteMemory, setHidden } from "@/app/actions";

/** On a hidden memory's own page: the family doesn't see it; one tap shows it again. */
export function HiddenNote({ memoryId, labels }: { memoryId: string; labels: { hidden: string; note: string; unhide: string; error: string } }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div role="status" className="flex flex-wrap items-center gap-3 rounded-[18px] bg-raised px-4 py-3 ring-1 ring-line">
      <p className="min-w-0 flex-1 basis-60 text-sm">
        <span className="font-semibold">{labels.hidden}.</span> <span className="text-soft">{labels.note}</span>
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setFailed(false);
            if (!(await setHidden(memoryId, false)).ok) setFailed(true);
          })
        }
        className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60"
      >
        {labels.unhide}
      </button>
      {failed && <p className="w-full text-xs text-red-600">{labels.error}</p>}
    </div>
  );
}

/** Under a memory on Mine › Hidden: show it again, or delete it for good (asked first). */
export function HiddenItemActions({ memoryId, labels }: { memoryId: string; labels: { unhide: string; deleteForever: string; confirmDelete: string; error: string } }) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setFailed(false);
            if (!(await setHidden(memoryId, false)).ok) setFailed(true);
          })
        }
        className="rounded-full bg-ink px-3.5 py-1.5 text-sm font-medium text-paper disabled:opacity-60"
      >
        {labels.unhide}
      </button>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (window.confirm(labels.confirmDelete)) start(() => deleteMemory(memoryId, true));
        }}
        className="rounded-full px-3 py-1.5 text-sm text-soft ring-1 ring-line hover:text-red-600 disabled:opacity-60"
      >
        {labels.deleteForever}
      </button>
      {failed && <p className="w-full text-xs text-red-600">{labels.error}</p>}
    </div>
  );
}
