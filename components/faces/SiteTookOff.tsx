"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { putBackOnPhoto } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * On a photo, for whoever may edit it: who the site took off "Who's in the photo" by itself, since
 * no face of theirs is on it (lib/face-fix.ts: followFaces). One tap puts someone back, and they
 * stay (app/face-actions.ts: putBackOnPhoto).
 */
export function SiteTookOff({ lang, memoryId, people }: { lang: Lang; memoryId: string; people: { id: string; name: string }[] }) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [back, setBack] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const left = people.filter((person) => !back.includes(person.id));
  if (!left.length) return null;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs text-soft">
      <span className="me-1">{f.siteTookOff}</span>
      {left.map((person) => (
        <button
          key={person.id}
          type="button"
          disabled={pending}
          aria-label={f.putBackOne(person.name)}
          title={f.putBackOne(person.name)}
          onClick={() =>
            start(async () => {
              if (!(await putBackOnPhoto(memoryId, [person.id])).ok) return;
              setBack((all) => [...all, person.id]);
              router.refresh();
            })
          }
          className="rounded-full border border-dashed border-line px-2.5 py-0.5 hover:border-ink hover:text-ink disabled:opacity-50"
        >
          <span aria-hidden="true">↩ </span>
          {person.name}
        </button>
      ))}
    </div>
  );
}
