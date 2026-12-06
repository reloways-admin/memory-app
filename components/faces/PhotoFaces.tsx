"use client";

import { useRouter } from "next/navigation";
import { type TouchEvent, useEffect, useMemo, useRef, useState, useTransition } from "react";
import { removeFromPhoto } from "@/app/actions";
import { confirmFaces, fixFace, ignoreFace, keepOnPhoto, putBackOnPhoto } from "@/app/face-actions";
import type { Lang } from "@/lib/dates";
import { faceCrop, type FaceBox } from "@/lib/faces";
import { MESSAGES } from "@/lib/i18n/messages";
import { NameMenu } from "./NameMenu";

type PhotoFace = { id: string; box: FaceBox; personId: string | null; name: string | null; auto?: boolean; ignored?: boolean };

/**
 * One photo with a frame on every face found and the name of whoever it was named for
 * (app/m/[id]/faces). A tap on a face: "not them" takes the name back, or someone else is chosen
 * for it (app/face-actions.ts: fixFace), saved as it is chosen; a new name makes a new card, so the
 * person is everywhere on the site at once. A face of someone not known can be left (ignoreFace). The
 * photo's "Who's in it" follows. For an admin, a name the site gave by itself can be confirmed right
 * here, one face or the whole photo (confirmFaces). A swipe left or right, on the photo or on the
 * chosen face's card (or the arrows, or the keyboard's), goes to the face beside it, so a photo full
 * of people is named one after the other.
 */
export function PhotoFaces({
  lang,
  src,
  size = null,
  faces,
  people: first,
  memoryId,
  extras = [],
  inPhoto = [],
  canConfirm = false,
}: {
  lang: Lang;
  src: string;
  /** The photo's own size, for the chosen face's close-up (else read once it has loaded). */
  size?: { width: number; height: number } | null;
  faces: PhotoFace[];
  people: { id: string; name: string }[];
  memoryId: string;
  /** In "Who's in it" without a face here, once every face is named (app/m/[id]/faces), for whoever may edit the photo. */
  extras?: { id: string; name: string }[];
  /** Everyone in "Who's in it" here: first in the menu of names. */
  inPhoto?: string[];
  /** An admin: the site's own names here can be confirmed. */
  canConfirm?: boolean;
}) {
  const f = MESSAGES[lang].faces;
  const router = useRouter();
  const [at, setAt] = useState<string | null>(faces.length === 1 ? faces[0].id : null);
  const [people, setPeople] = useState(first);
  const [pending, start] = useTransition();
  const face = faces.find((one) => one.id === at) ?? null;
  const panel = useRef<HTMLDivElement>(null);
  // Who left "Who's in it" as the faces were named (lib/face-fix.ts: followFaces), a tap from coming back.
  const [gone, setGone] = useState<string[]>([]);
  const [kept, setKept] = useState(false);
  const [loaded, setLoaded] = useState<{ width: number; height: number } | null>(null);
  const whole = size ?? loaded;

  // The faces as they stand on the photo, left to right; numbered in reading order (right to left in Hebrew).
  const rtl = lang === "he";
  const row = useMemo(() => [...faces].sort((a, b) => a.box.x + a.box.w / 2 - (b.box.x + b.box.w / 2) || a.box.y - b.box.y), [faces]);
  const place = row.findIndex((one) => one.id === at);
  // -1: the face on the left, 1: the face on the right. With none chosen yet, the first in reading order.
  const go = (side: -1 | 1) => {
    if (!row.length) return;
    const next = place < 0 ? row[rtl ? row.length - 1 : 0] : row[place + side];
    if (next) setAt(next.id);
  };
  const goRef = useRef(go);
  useEffect(() => {
    goRef.current = go;
  });
  // The keyboard's arrows on a computer, unless typing or choosing in a list.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.key !== "ArrowLeft" && event.key !== "ArrowRight") || event.altKey || event.metaKey || event.ctrlKey) return;
      if ((document.activeElement as HTMLElement | null)?.closest("input, textarea, select, [role=listbox], [role=dialog]")) return;
      event.preventDefault();
      goRef.current(event.key === "ArrowLeft" ? -1 : 1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // A swipe: a quick, mostly sideways move of one finger. The finger to the left brings the face on
  // the right, as a page turns; not while the page is zoomed in (the finger moves around it then).
  const touch = useRef<{ x: number; y: number; at: number } | null>(null);
  const swipe = {
    onTouchStart: (event: TouchEvent) => {
      const point = event.touches[0];
      touch.current = event.touches.length === 1 ? { x: point.clientX, y: point.clientY, at: Date.now() } : null;
    },
    onTouchEnd: (event: TouchEvent) => {
      const from = touch.current;
      touch.current = null;
      if (!from || (window.visualViewport?.scale ?? 1) > 1.01) return;
      if ((event.target as HTMLElement).closest("input, textarea")) return;
      const point = event.changedTouches[0];
      const dx = point.clientX - from.x;
      const dy = point.clientY - from.y;
      if (Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5 || Date.now() - from.at > 700) return;
      go(dx < 0 ? 1 : -1);
    },
  };

  const nameOf = (id: string) => people.find((one) => one.id === id)?.name ?? extras.find((one) => one.id === id)?.name ?? "…";
  const list = (ids: string[]) => new Intl.ListFormat(lang, { type: "conjunction" }).format(ids.map(nameOf));

  // Names the site gave by itself here, nobody checked yet: confirmed in one tap.
  const unchecked = canConfirm ? faces.filter((one) => one.auto && one.personId && one.name) : [];
  const confirm = (faceId: string | null) =>
    start(async () => {
      if ((await confirmFaces(memoryId, faceId)).ok) router.refresh();
    });

  const save = (to: string | null) =>
    start(async () => {
      const result = face ? await fixFace(face.id, to) : null;
      if (result?.ok) {
        if (result.gone?.length) setGone(result.gone);
        router.refresh();
      }
    });

  // "Don't know them, leave it" (or undo): the site stops asking about this face.
  const leave = (ignore: boolean) =>
    start(async () => {
      const result = face ? await ignoreFace(face.id, ignore) : null;
      if (result?.ok) {
        if (result.gone?.length) setGone(result.gone);
        router.refresh();
      }
    });

  return (
    <section className="mt-6">
      <p className="text-soft">{faces.length ? f.fixHelp : f.fixNone}</p>
      {gone.length > 0 && (
        <p role="status" className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-[14px] bg-glow-soft px-4 py-3 text-sm font-medium">
          {f.followGone(list(gone), gone.length)}
          <button
            type="button"
            disabled={pending}
            onClick={() =>
              start(async () => {
                if ((await putBackOnPhoto(memoryId, gone)).ok) {
                  setGone([]);
                  router.refresh();
                }
              })
            }
            className="underline underline-offset-2 disabled:opacity-50"
          >
            {f.undo}
          </button>
        </p>
      )}
      {!gone.length && !kept && extras.length > 0 && (
        <div className="mt-4 rounded-[14px] bg-glow-soft px-4 py-3 text-sm">
          <p className="font-medium">{f.extraTitle(list(extras.map((one) => one.id)))}</p>
          <p className="mt-0.5 text-soft">{f.extraHelp}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  if ((await removeFromPhoto(memoryId, extras.map((one) => one.id))).ok) {
                    setGone(extras.map((one) => one.id));
                    router.refresh();
                  }
                })
              }
              className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-50"
            >
              {f.extraRemove}
            </button>
            <button
              type="button"
              disabled={pending}
              onClick={() =>
                start(async () => {
                  await keepOnPhoto(memoryId, extras.map((one) => one.id));
                  setKept(true);
                })
              }
              className="rounded-full bg-card px-4 py-1.5 text-sm ring-1 ring-line hover:ring-ink/30"
            >
              {f.extraKeep}
            </button>
          </div>
        </div>
      )}
      {unchecked.length > 0 && (
        <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[14px] bg-raised px-4 py-3 text-sm">
          <span className="min-w-0 flex-1">{f.siteNamedHere(new Intl.ListFormat(lang, { type: "conjunction" }).format(unchecked.map((one) => one.name!)))}</span>
          <button type="button" disabled={pending} onClick={() => confirm(null)} className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-50">
            {f.allRight}
          </button>
        </div>
      )}
      {/* On a computer the choices sit beside the photo; on a phone, under it. */}
      <div className="mt-5 md:grid md:grid-cols-[minmax(0,1fr)_300px] md:items-start md:gap-5">
      <div className="flex justify-center overflow-hidden rounded-[18px] bg-print" {...swipe}>
        <div className="relative w-fit">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt=""
            onLoad={(event) => setLoaded({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight })}
            className="block h-auto max-h-[70vh] w-auto max-w-full"
          />
          {faces.map((one) => (
            <button
              key={one.id}
              type="button"
              aria-label={one.name ?? (one.ignored ? f.ignoredLabel : f.fixUnknown)}
              aria-pressed={one.id === at}
              onClick={() => {
                setAt(one.id);
                // On a phone the choices are under the photo: a tap brings them into view.
                window.setTimeout(() => panel.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
              }}
              className={`absolute rounded-[10px] outline outline-1 outline-black/30 transition ${one.id === at ? "border-[3px] border-glow" : one.personId ? "border-2 border-white" : one.ignored ? "border border-dotted border-white/50" : "border-2 border-dashed border-white/80"} hover:border-[3px] hover:border-glow focus-visible:border-[3px] focus-visible:border-glow`}
              style={{ left: `${one.box.x * 100}%`, top: `${one.box.y * 100}%`, width: `${one.box.w * 100}%`, height: `${one.box.h * 100}%` }}
            >
              {one.name && <span className="absolute -top-6 start-0 whitespace-nowrap rounded-full bg-black/60 px-2 py-0.5 text-xs text-white">{one.name}</span>}
              {!one.name && one.ignored && <span className="absolute -top-6 start-0 whitespace-nowrap rounded-full bg-black/40 px-2 py-0.5 text-xs text-white/80">{f.ignoredLabel}</span>}
            </button>
          ))}
        </div>
      </div>
      {face && (
        <div ref={panel} {...swipe} className="mt-4 scroll-mb-28 rounded-[18px] bg-card p-4 ring-1 ring-line md:sticky md:top-24 md:mt-0">
          {/* The face itself, close, so it is clear which one this is after a swipe; and the way to the next. */}
          <div className="flex items-center gap-3">
            {whole && (() => {
              const crop = faceCrop(face.box, whole.width, whole.height);
              return (
                <span
                  aria-hidden="true"
                  className="h-12 w-12 shrink-0 rounded-xl bg-print bg-no-repeat ring-2 ring-glow"
                  style={{ backgroundImage: `url(${src})`, backgroundSize: `${crop.size}%`, backgroundPosition: `${crop.x}% ${crop.y}%` }}
                />
              );
            })()}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{face.name ?? (face.ignored ? f.ignoredLabel : f.fixUnknown)}</p>
              {row.length > 1 && <p className="text-xs tabular-nums text-soft">{f.faceCount(rtl ? row.length - place : place + 1, row.length)}</p>}
            </div>
            {row.length > 1 && (
              <div dir="ltr" className="flex shrink-0 gap-1.5">
                {([-1, 1] as const).map((side) => (
                  <button
                    key={side}
                    type="button"
                    onClick={() => go(side)}
                    disabled={!row[place + side]}
                    aria-label={side < 0 ? f.faceLeft : f.faceRight}
                    className="grid h-9 w-9 place-items-center rounded-full ring-1 ring-line hover:ring-ink/30 disabled:opacity-30"
                  >
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d={side < 0 ? "m15 6-6 6 6 6" : "m9 6 6 6-6 6"} />
                    </svg>
                  </button>
                ))}
              </div>
            )}
          </div>
          {canConfirm && face.auto && face.personId && face.name && (
            <>
              <p className="mt-1 text-sm text-soft">{f.siteNamedOne}</p>
              <button
                type="button"
                disabled={pending}
                onClick={() => confirm(face.id)}
                className="btn-primary mt-3 flex items-center gap-1.5 rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50"
              >
                <span aria-hidden="true">✓</span> {f.rightIs(face.name)}
              </button>
            </>
          )}
          {face.ignored && !face.personId && (
            <p className="mt-2 flex flex-wrap items-center gap-x-3 text-sm text-soft">
              {f.ignoredNote}
              <button type="button" disabled={pending} onClick={() => leave(false)} className="underline underline-offset-2 hover:text-ink disabled:opacity-50">
                {f.undo}
              </button>
            </p>
          )}
          <p className="mt-4 text-xs text-faint">{f.fixWhoHelp}</p>
          {/* Who it is: one menu, the photo's names first; chosen is saved at once, a new name makes a new card (components/faces/NameMenu.tsx). */}
          <NameMenu
            key={face.id}
            lang={lang}
            value={face.personId}
            first={[...new Set([...faces.flatMap((one) => (one.personId ? [one.personId] : [])), ...inPhoto])]
              .filter((id) => people.some((person) => person.id === id))
              .map((id) => ({ id, name: nameOf(id), note: id !== face.personId && faces.some((one) => one.personId === id) ? f.sheetOnOther : undefined }))}
            all={people}
            onChoose={(id) => save(id)}
            onCreated={(created) => setPeople((all) => [...all, created])}
            disabled={pending}
          />
          {/* The rest, quiet: take the name off, or leave an unknown face. */}
          <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm">
            {face.personId && face.name && (
              <button type="button" disabled={pending} onClick={() => save(null)} className="text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50">
                × {f.fixNot(face.name)}
              </button>
            )}
            {!face.personId && !face.ignored && (
              <button type="button" disabled={pending} onClick={() => leave(true)} className="text-soft underline-offset-2 hover:text-ink hover:underline disabled:opacity-50">
                {f.ignoreFace}
              </button>
            )}
          </div>
        </div>
      )}
      </div>
    </section>
  );
}
