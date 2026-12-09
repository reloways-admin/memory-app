"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState, useTransition } from "react";
import { useFormStatus } from "react-dom";
import { setLanguage, signOut } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { LANGS, MESSAGES } from "@/lib/i18n/messages";
import type { Theme } from "@/lib/theme";
import { AlbumIcon, BellIcon, GlobeIcon, HeartIcon, InboxIcon, KeyIcon, MenuIcon, PlaceIcon, PosterIcon, ShowsIcon, SignOutIcon, StackIcon, UserIcon, VoiceIcon } from "./Icons";
import { ThemeMenuItem } from "./ThemeSwitch";
import { chooseView } from "@/app/calm-actions";
import { useNavLine } from "./NavProgress";

/** In the order people look for them on this site, each in its own letters. */
const ORDER: Lang[] = ["he", "de", "en"].filter((code): code is Lang => (LANGS as readonly string[]).includes(code));

/**
 * The viewer's own menu: my settings, places, the admin page (with waiting requests), "Updates" for
 * admins, the language and light or dark (out of the top bar, so it stays short), signing out.
 */
export function UserMenu({
  lang,
  theme,
  name,
  picture,
  admin,
  pending,
  waiting = 0,
  calm = false,
  calmReady = false,
  canLeave = true,
  labels,
}: {
  lang: Lang;
  theme: Theme;
  name: string;
  /** The member's photo from Google, if any. */
  picture?: string | null;
  admin: boolean;
  pending: number;
  /** Photos of mine waiting for my review: a number on my picture and in the menu. */
  waiting?: number;
  /** In the quiet selection (lib/calm.ts): only my settings, all the memories, and signing out. */
  calm?: boolean;
  /** The place shows the selection first: from all the memories, the way back to it. */
  calmReady?: boolean;
  /** May go from the selection to all the memories: only an admin, or someone an admin let. */
  canLeave?: boolean;
  labels: {
    calmAll: string;
    calmBack: string;
    calmManage: string;
    family: string;
    settings: string;
    mine: string;
    review: string;
    places: string;
    shows: string;
    poster: string;
    voice: string;
    signOut: string;
    pending: string;
    activity: string;
    language: string;
    toDark: string;
    toLight: string;
    opening: string;
  };
}) {
  const [open, setOpen] = useState(false);
  const closeMenu = useCallback(() => setOpen(false), []);
  const [changing, start] = useTransition();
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
          {/* Between the quiet selection and all the memories (app/calm-actions.ts: chooseView). */}
          {((calm && canLeave) || (!calm && calmReady)) && (
            <form action={() => chooseView(calm ? "all" : "calm")}>
              <ViewSwitchButton label={calm ? labels.calmAll : labels.calmBack} opening={labels.opening} className={item} iconClass={icon} onDone={closeMenu} />
            </form>
          )}
          {!calm && (
          <>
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
          </>
          )}
          {/* The printed page is for everyone (app/poster); in the selection there is no «עוד» above, so it is here on a computer too. */}
          <Link href="/poster" onClick={() => setOpen(false)} className={calm ? item : `${item} min-[1120px]:hidden`}>
            <PosterIcon size={19} className={icon} />
            {labels.poster}
          </Link>
          {admin && !calm && (
            <Link href="/activity" onClick={() => setOpen(false)} className={item}>
              <BellIcon size={19} className={icon} />
              {labels.activity}
            </Link>
          )}
          {admin && (
            <Link href="/calm" onClick={() => setOpen(false)} className={item}>
              <AlbumIcon size={19} className={icon} />
              {labels.calmManage}
            </Link>
          )}
          {admin && (
            <Link href={pending > 0 ? "/family?tab=requests" : "/family"} onClick={() => setOpen(false)} className={item}>
              <KeyIcon size={19} className={icon} />
              <span className="flex-1">{labels.family}</span>
              {pending > 0 && <span className="rounded-full bg-glow-soft px-2 py-0.5 text-xs font-medium text-ink">{labels.pending}</span>}
            </Link>
          )}
          <div className="mt-1 border-t border-line pt-1">
            <div className="flex items-center gap-3 px-3 py-2">
              <GlobeIcon size={19} className={icon} />
              <span className="sr-only">{labels.language}</span>
              <div role="group" aria-label={labels.language} className="flex flex-1 gap-1">
                {ORDER.map((code) => (
                  <button
                    key={code}
                    type="button"
                    lang={code}
                    aria-pressed={code === lang}
                    disabled={changing}
                    onClick={() => {
                      if (code !== lang) start(() => setLanguage(code));
                    }}
                    className={`flex-1 rounded-full px-2 py-1.5 text-[13px] ${code === lang ? "bg-ink font-semibold text-paper" : "text-soft ring-1 ring-line hover:text-ink"} disabled:opacity-60`}
                  >
                    {MESSAGES[code].langName}
                  </button>
                ))}
              </div>
            </div>
            <ThemeMenuItem initial={theme} labels={{ toDark: labels.toDark, toLight: labels.toLight }} className={item} />
          </div>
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

/**
 * Between the selection and all the memories. All the memories take a few seconds to come, so the
 * item says it is opening (and the line at the top runs) instead of seeming to do nothing.
 */
function ViewSwitchButton({ label, opening, className, iconClass, onDone }: { label: string; opening: string; className: string; iconClass: string; onDone: () => void }) {
  const { pending } = useFormStatus();
  useNavLine(pending, onDone);
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={`${className} w-full text-start disabled:cursor-wait`}>
      <StackIcon size={19} className={`${iconClass} ${pending ? "animate-pulse" : ""}`} />
      {pending ? opening : label}
    </button>
  );
}
