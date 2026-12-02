"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setFacesOn } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** Faces on or off for the whole place (admins, Manage › AI & storage); off deletes every pattern. */
export function FacesSettings({ lang, on, stats, optedOut }: { lang: Lang; on: boolean; stats: { photos: number; faces: number; named: number }; optedOut: string[] }) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [pending, start] = useTransition();
  const turn = (next: boolean) =>
    start(async () => {
      if (!next && !window.confirm(f.confirmOff)) return;
      if ((await setFacesOn(next)).ok) router.refresh();
    });
  return (
    <section className="space-y-2 pt-6">
      <h2 className="flex items-center gap-2 text-lg font-medium text-ink">
        {f.settingsTitle}
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${on ? "bg-glow-soft text-ink" : "bg-raised text-soft"}`}>{on ? f.isOn : f.isOff}</span>
      </h2>
      <p className="max-w-prose">{f.settingsHelp}</p>
      {on && <p className="text-faint">{f.stats(stats.photos, stats.faces, stats.named)}</p>}
      {on && optedOut.length > 0 && (
        <p className="text-faint">
          {f.optedOutList}: <bdi>{optedOut.join(", ")}</bdi>
        </p>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() => turn(!on)}
        className={`mt-2 rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-50 ${on ? "bg-card text-ink ring-1 ring-line hover:ring-ink/30" : "btn-primary"}`}
      >
        {on ? f.turnOff : f.turnOn}
      </button>
    </section>
  );
}
