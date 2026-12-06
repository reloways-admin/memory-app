"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { choosePortrait } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * Picking someone's picture by hand (the person's page, an admin or they themselves;
 * lib/portrait.ts): their photos, one tap; or back to the picture the site picks by itself.
 */
export function PortraitPicker({ lang, personId, photos, manual }: { lang: Lang; personId: string; photos: { id: string; thumb: string }[]; manual: boolean }) {
  const p = MESSAGES[lang].people;
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  const pick = (memoryId: string | null) =>
    start(async () => {
      setFailed(false);
      const result = await choosePortrait(personId, memoryId);
      if (result.ok) {
        setOpen(false);
        router.refresh();
      } else setFailed(true);
    });

  if (photos.length === 0 && !manual) return null;
  return (
    <div className="mt-3">
      <div className="flex flex-wrap gap-2">
        {photos.length > 0 && (
          <button type="button" onClick={() => setOpen(!open)} className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
            {p.portraitChoose}
          </button>
        )}
        {manual && (
          <button type="button" disabled={pending} onClick={() => pick(null)} className="rounded-full px-4 py-2 text-sm text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50">
            {p.portraitBack}
          </button>
        )}
      </div>
      {open && (
        <div className="mt-3 max-w-2xl rounded-[20px] bg-card p-4 ring-1 ring-line">
          <p className="text-sm text-soft">{p.portraitHelp}</p>
          <div className="mt-3 grid grid-cols-4 gap-2 sm:grid-cols-6">
            {photos.map((photo) => (
              <button key={photo.id} type="button" disabled={pending} onClick={() => pick(photo.id)} className="overflow-hidden rounded-[10px] ring-1 ring-line hover:ring-2 hover:ring-glow disabled:opacity-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.thumb} alt="" loading="lazy" decoding="async" className="aspect-square w-full object-cover" />
              </button>
            ))}
          </div>
          {pending && <p className="mt-3 text-sm text-soft">{MESSAGES[lang].faces.getReady}</p>}
          {failed && <p className="mt-3 text-sm text-red-600">{MESSAGES[lang].common.error}</p>}
        </div>
      )}
    </div>
  );
}
