"use client";

import Link from "next/link";
import { useTransition } from "react";
import { removeInvitePhoto } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * Manage, about the place: the photo of the person remembered, round as it shows in the middle of
 * the family tree and at the top of invitation and sign-in emails, with the photo it was made from
 * and a way to take it out. It is chosen on a photo's own page (components/MemoryActions.tsx).
 */
export function InvitePhoto({ lang, who, src, fromId }: { lang: Lang; who: string; src: string | null; fromId: string | null }) {
  const t = MESSAGES[lang].family;
  const [pending, start] = useTransition();
  return (
    <section className="mt-10 rounded-[24px] bg-card p-5 ring-1 ring-line md:p-6">
      <h2 className="text-lg font-semibold tracking-tight">{t.invitePhotoTitle(who)}</h2>
      <p className="mt-1 max-w-xl text-sm text-soft">{t.invitePhotoHelp(who)}</p>
      {src ? (
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" className="h-[88px] w-[88px] rounded-full object-cover ring-1 ring-line" />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            {fromId && (
              <Link href={`/m/${fromId}`} className="text-soft underline underline-offset-2 hover:text-ink">
                {t.invitePhotoFrom}
              </Link>
            )}
            <button
              type="button"
              disabled={pending}
              onClick={() => start(async () => void (await removeInvitePhoto()))}
              className="rounded-full px-4 py-2 font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-50"
            >
              {t.invitePhotoRemove}
            </button>
          </div>
          <p className="w-full text-xs text-faint">{t.invitePhotoPrivacy}</p>
        </div>
      ) : (
        <p className="mt-4 text-sm font-medium">{t.invitePhotoNone}</p>
      )}
    </section>
  );
}
