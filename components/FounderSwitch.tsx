"use client";

import { useOptimistic, useTransition } from "react";
import { setFounderPublic } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** The owner's choice, any time: show "Set up by <name>" on the entry page, or not. Saved at once. */
export function FounderSwitch({ lang, name, on }: { lang: Lang; name: string; on: boolean }) {
  const t = MESSAGES[lang];
  const [, start] = useTransition();
  const [shown, setShown] = useOptimistic(on);
  return (
    <section className="mt-12 border-t border-line pt-6">
      <label className="flex cursor-pointer items-start gap-4 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-glow">
        <input
          type="checkbox"
          checked={shown}
          onChange={(event) => {
            const next = event.target.checked;
            start(async () => {
              setShown(next);
              await setFounderPublic(next);
            });
          }}
          className="sr-only"
        />
        <span className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors ${shown ? "bg-ink" : "bg-line"}`} aria-hidden="true">
          <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-paper shadow transition-[inset-inline-start] ${shown ? "start-[18px]" : "start-0.5"}`} />
        </span>
        <span className="flex-1">
          <span className="block font-medium">{t.family.founderTitle}</span>
          <span className="mt-1 block text-sm text-soft">{t.family.founderHelp(name)}</span>
        </span>
      </label>
    </section>
  );
}
