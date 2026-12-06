"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { setFacesAuto, setFacesOn } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * Faces on or off for the whole place (admins, Manage › AI & storage); off deletes every pattern. While
 * on: whether the site names by itself the people it is very sure of (lib/face-sweep.ts), and the way
 * to the faces to look at (/faces).
 */
export function FacesSettings({ lang, on, auto, stats, optedOut }: { lang: Lang; on: boolean; auto: boolean; stats: { photos: number; faces: number; named: number }; optedOut: string[] }) {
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
      {on && (
        <div className="mt-3 max-w-prose rounded-[16px] bg-card p-4 ring-1 ring-line">
          <p className="flex flex-wrap items-center gap-2 font-medium text-ink">
            {f.autoSetting}
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${auto ? "bg-glow-soft text-ink" : "bg-raised text-soft"}`}>{auto ? f.isOn : f.isOff}</span>
          </p>
          <p className="mt-1 text-sm">{f.autoSettingHelp}</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  if ((await setFacesAuto(!auto)).ok) router.refresh();
                })
              }
              className={`rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50 ${auto ? "bg-card text-ink ring-1 ring-line hover:ring-ink/30" : "btn-primary"}`}
            >
              {auto ? f.autoStop : f.autoOn}
            </button>
            <Link href="/faces" className="rounded-full bg-card px-4 py-2 text-sm font-medium text-ink ring-1 ring-line hover:ring-ink/30">
              {f.hubLink}
            </Link>
          </div>
        </div>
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
