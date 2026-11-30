"use client";

import { useTransition } from "react";
import { createShow } from "@/app/actions";
import { PlayIcon } from "../Icons";

/** Makes a slideshow (empty, or from the memories of a year, a month, a person) and opens it. */
export function MakeShowButton({
  label,
  title,
  memoryIds = [],
  primary = false,
}: {
  label: string;
  title: string;
  memoryIds?: string[];
  primary?: boolean;
}) {
  const [pending, start] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => createShow(title, memoryIds))}
      className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-60 ${
        primary ? "btn-primary" : "bg-card text-ink ring-1 ring-line hover:ring-ink/40"
      }`}
    >
      <PlayIcon size={13} />
      {label}
    </button>
  );
}
