"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setCalm } from "@/app/calm-actions";

/**
 * On the family's answers (app/years/answers): a photo that got a year goes into the selection by itself
 * (lib/years.ts sendAnswers). An admin takes it out here, or puts it back.
 */
export function SelectionToggle({
  memoryId,
  calm,
  labels,
}: {
  memoryId: string;
  calm: "suggested" | "in" | "out" | "personal" | null;
  labels: { inSelection: string; out: string; add: string; error: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
  if (calm === "personal") return null;
  const inside = calm === "in";
  return (
    <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {inside && <span className="rounded-full bg-glow-soft px-2 py-0.5 text-xs font-medium text-ink">{labels.inSelection}</span>}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const result = await setCalm([memoryId], inside ? "out" : "in").catch(() => ({ ok: false }));
            setFailed(!result.ok);
            if (result.ok) router.refresh();
          })
        }
        className="font-medium text-soft underline-offset-4 hover:text-ink hover:underline disabled:opacity-50"
      >
        {inside ? labels.out : labels.add}
      </button>
      {failed && (
        <span role="alert" className="text-xs font-medium text-red-700">
          {labels.error}
        </span>
      )}
    </span>
  );
}
