"use client";

import { useTransition } from "react";
import { chooseView } from "@/app/calm-actions";
import { useNavLine } from "./NavProgress";

/** All the memories, quietly at the end: only for whoever may see them (app/calm-actions.ts: chooseView). */
export function CalmLeave({ label, hint }: { label: string; hint: string }) {
  const [pending, start] = useTransition();
  // All the memories take a few seconds to come: the line at the top shows they are on their way.
  useNavLine(pending);
  return (
    <div className="mt-24 border-t border-line pt-8 text-center">
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => chooseView("all"))}
        className="rounded-full px-5 py-2.5 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-60"
      >
        {label}
      </button>
      <p className="mx-auto mt-3 max-w-sm text-xs text-faint">{hint}</p>
    </div>
  );
}
