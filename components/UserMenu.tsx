"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { HeartIcon, InboxIcon, KeyIcon, MenuIcon, PlaceIcon, ShowsIcon, SignOutIcon, UserIcon, VoiceIcon } from "./Icons";

/** The viewer's own menu: my settings, places, the admin page (with waiting requests), signing out. */
export function UserMenu({
  name,
  picture,
  admin,
  pending,
  waiting = 0,
  labels,
}: {
  lang: Lang;
  name: string;
  /** The member's photo from Google, if any. */
  picture?: string | null;
  admin: boolean;
  pending: number;
  /** Photos of mine waiting for my review: a number on my picture and in the menu. */
  waiting?: number;
  labels: { family: string; settings: string; mine: string; review: string; places: string; shows: string; voice: string; signOut: string; pending: string };
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent | KeyboardEvent) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !ref.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  const item = "flex items-center gap-3 rounded-xl px-3 py-2.5 hover:bg-raised";
  // Each line with its picture, so it can be found without reading.
  const icon = "shrink-0 text-soft";
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        aria-label={name}
        className="relative flex h-9 w-9 items-center justify-center rounded-full text-soft hover:bg-raised hover:text-ink"
      >
        {picture ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={picture} alt="" referrerPolicy="no-referrer" className="h-8 w-8 rounded-full object-cover ring-1 ring-line" />
        ) : (
          <MenuIcon size={22} />
        )}
        {waiting > 0 ? (
          <span className="absolute -end-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-glow px-1 text-[11px] font-bold tabular-nums text-glow-ink ring-2 ring-paper">
            {waiting > 99 ? "99+" : waiting}
          </span>
        ) : (
          pending > 0 && <span className="absolute end-1 top-1 h-2.5 w-2.5 rounded-full bg-glow ring-2 ring-paper" />
        )}
      </button>
      {open && (
        <div className="absolute end-0 top-11 z-40 w-64 rounded-[20px] bg-card p-2 text-sm shadow-[var(--shadow-lift)] ring-1 ring-line">
          <p className="px-3 pb-2 pt-1.5 font-semibold">{name}</p>
          <Link href="/me" onClick={() => setOpen(false)} className={item}>
            <UserIcon size={19} className={icon} />
            {labels.settings}
          </Link>
          <Link href="/mine" onClick={() => setOpen(false)} className={item}>
            <HeartIcon size={19} className={icon} />
            {labels.mine}
          </Link>
          <Link href="/inbox" onClick={() => setOpen(false)} className={item}>
            <InboxIcon size={19} className={icon} />
            <span className="flex-1">{labels.review}</span>
            {waiting > 0 && <span className="rounded-full bg-glow px-2 py-0.5 text-xs font-bold tabular-nums text-glow-ink">{waiting}</span>}
          </Link>
          <Link href="/voice" onClick={() => setOpen(false)} className={`${item} min-[1120px]:hidden`}>
            <VoiceIcon size={19} className={icon} />
            {labels.voice}
          </Link>
          <Link href="/places" onClick={() => setOpen(false)} className={`${item} min-[1120px]:hidden`}>
            <PlaceIcon size={19} className={icon} />
            {labels.places}
          </Link>
          <Link href="/shows" onClick={() => setOpen(false)} className={`${item} min-[1120px]:hidden`}>
            <ShowsIcon size={19} className={icon} />
            {labels.shows}
          </Link>
          {admin && (
            <Link href={pending > 0 ? "/family?tab=requests" : "/family"} onClick={() => setOpen(false)} className={item}>
              <KeyIcon size={19} className={icon} />
              <span className="flex-1">{labels.family}</span>
              {pending > 0 && <span className="rounded-full bg-glow-soft px-2 py-0.5 text-xs font-medium text-ink">{labels.pending}</span>}
            </Link>
          )}
          <form action={signOut} className="mt-1 border-t border-line pt-1">
            <button type="submit" className={`${item} w-full text-start text-soft`}>
              <SignOutIcon size={19} className={`${icon} rtl:-scale-x-100`} />
              {labels.signOut}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
