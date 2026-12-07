"use client";

import { useTransition } from "react";
import { chooseView } from "@/app/calm-actions";
import { useNavLine } from "./NavProgress";

/**
 * The two areas, for whoever may see both (lib/calm.ts): the selection (what everyone invited
 * sees) and the personal area (all the memories, and what was shared as personal). This device
 * remembers the choice.
 */
export function AreaSwitch({ now, labels }: { now: "calm" | "all"; labels: { label: string; calm: string; all: string } }) {
  const [pending, start] = useTransition();
  // All the memories take a few seconds to come: the line at the top shows they are on their way.
  useNavLine(pending);
  const pill = (view: "calm" | "all", text: string) => (
    <button
      type="button"
      role="radio"
      aria-checked={now === view}
      disabled={pending}
      onClick={() => now !== view && start(() => chooseView(view))}
      className={`rounded-full px-4 py-1.5 text-sm font-medium transition-colors disabled:opacity-60 ${now === view ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
    >
      {text}
    </button>
  );
  return (
    <div className="flex justify-center px-4 pt-4 md:pt-5">
      <div role="radiogroup" aria-label={labels.label} className="inline-flex rounded-full bg-card p-1 shadow-[var(--shadow)] ring-1 ring-line">
        {pill("calm", labels.calm)}
        {pill("all", labels.all)}
      </div>
    </div>
  );
}
