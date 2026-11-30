"use client";

import { useOptimistic, useTransition } from "react";
import { toggleHeart } from "@/app/actions";
import { HeartIcon } from "./Icons";

type Person = { id: string; name: string };

/** A heart, and the names of those who left one: names, not a number. */
export function HeartButton({
  memoryId,
  viewer,
  hearts,
  labels,
}: {
  memoryId: string;
  viewer: Person;
  hearts: Person[];
  labels: { heart: string; remove: string };
}) {
  const [list, setList] = useOptimistic(hearts);
  const [, start] = useTransition();
  const mine = list.some((person) => person.id === viewer.id);
  return (
    <div className="flex items-center gap-3">
      <button
        type="button"
        aria-pressed={mine}
        aria-label={mine ? labels.remove : labels.heart}
        onClick={() =>
          start(async () => {
            setList(mine ? list.filter((person) => person.id !== viewer.id) : [...list, viewer]);
            await toggleHeart(memoryId);
          })
        }
        className={`inline-flex h-10 w-10 items-center justify-center rounded-full border transition-colors ${
          mine ? "border-glow bg-glow-soft text-glow" : "border-line text-soft hover:text-ink"
        }`}
      >
        <HeartIcon size={18} filled={mine} />
      </button>
      {list.length > 0 && <span className="text-sm text-soft">{list.map((person) => person.name).join(", ")}</span>}
    </div>
  );
}
