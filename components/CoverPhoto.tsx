"use client";

import Link from "next/link";
import { useRef, useState, useTransition, type KeyboardEvent, type PointerEvent } from "react";
import { setCoverFocus } from "@/app/actions";
import { DEFAULT_FOCUS, dragged, focusOf, objectPosition, overflowOf, sameFocus, type Focus } from "@/lib/cover-focus";

type Labels = { move: string; help: string; save: string; cancel: string; reset: string; failed: string };

/**
 * The main photo at the top of the home page (app/page.tsx, components/CalmHome.tsx), sitting in its
 * frame where an admin put it (lib/cover-focus.ts). Admins move it here: "Move the photo", then drag
 * it (or the arrow keys), and save. Everyone else sees it where it was saved.
 */
export function CoverPhoto({
  src,
  alt,
  href,
  focus,
  canMove,
  labels,
}: {
  src: string;
  alt: string;
  /** Its page, for whoever may open it; null: the photo opens nothing. */
  href: string | null;
  focus: Focus;
  canMove: boolean;
  labels: Labels;
}) {
  const [moving, setMoving] = useState(false);
  const [draft, setDraft] = useState<Focus>(focus);
  // Just saved: held here until the page brings the new point back.
  const [saved, setSaved] = useState<Focus | null>(null);
  const [seen, setSeen] = useState<Focus>(focus);
  if (!sameFocus(seen, focus)) {
    setSeen(focus);
    setSaved(null);
  }
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  const img = useRef<HTMLImageElement>(null);
  const drag = useRef<{ id: number; x: number; y: number; from: Focus } | null>(null);
  const now = moving ? draft : (saved ?? focus);

  const overflow = () => {
    const el = img.current;
    if (!el) return { x: 0, y: 0 };
    return overflowOf({ w: el.naturalWidth, h: el.naturalHeight }, { w: el.clientWidth, h: el.clientHeight });
  };
  const begin = () => {
    setDraft(saved ?? focus);
    setFailed(false);
    setMoving(true);
  };
  const save = (next: Focus | null) =>
    start(async () => {
      const result = await setCoverFocus(next).catch(() => ({ ok: false }));
      if (!result.ok) {
        setFailed(true);
        return;
      }
      setSaved(next ?? DEFAULT_FOCUS);
      setMoving(false);
    });

  const down = (event: PointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, from: draft };
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const from = drag.current;
    if (!from || from.id !== event.pointerId) return;
    setDraft(dragged(from.from, event.clientX - from.x, event.clientY - from.y, overflow()));
  };
  const up = () => {
    drag.current = null;
  };
  // The arrow keys move the photo the way it would be dragged, a little at a time.
  const key = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 10 : 2;
    const by: Record<string, [number, number]> = { ArrowUp: [0, step], ArrowDown: [0, -step], ArrowLeft: [step, 0], ArrowRight: [-step, 0] };
    if (by[event.key]) {
      event.preventDefault();
      setDraft(focusOf({ x: draft.x + by[event.key][0], y: draft.y + by[event.key][1] }));
    } else if (event.key === "Escape") setMoving(false);
    else if (event.key === "Enter") save(draft);
  };

  const image = (
    <>
      {/* 2px wider and taller on every side, inside the frame: a photo's own edge (a thin dark row
          left by cropping or editing) stays outside it, never a line along the frame. On a computer
          the frame grows with the window, from 560 to 680px tall, leaving room under it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={img}
        src={src}
        alt={alt}
        draggable={false}
        style={{ objectPosition: objectPosition(now) }}
        className="-m-[2px] h-[calc(62dvh_+_4px)] min-h-[calc(20rem_+_4px)] w-[calc(100%_+_4px)] max-w-none select-none object-cover md:h-[calc(clamp(560px,_100dvh_-_16rem,_680px)_+_4px)]"
      />
      <span className="scrim absolute inset-0" />
    </>
  );

  if (moving)
    return (
      <div className="relative">
        <div
          tabIndex={0}
          aria-label={labels.help}
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          onKeyDown={key}
          className="relative cursor-grab touch-none outline-none active:cursor-grabbing"
        >
          {image}
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 ring-4 ring-inset ring-white/80" />
        </div>
        <div className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-center gap-2 rounded-[18px] bg-paper/95 p-2 text-ink shadow-lg backdrop-blur md:inset-x-auto md:end-4 md:top-4">
          <p className="min-w-0 flex-1 basis-40 px-2 text-sm font-medium" role="status">
            {failed ? labels.failed : labels.help}
          </p>
          <button
            type="button"
            disabled={pending}
            onClick={() => save(draft)}
            className="rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper disabled:opacity-60"
          >
            {labels.save}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setDraft(DEFAULT_FOCUS)}
            className="rounded-full px-3 py-2 text-sm font-medium ring-1 ring-ink/15 disabled:opacity-60"
          >
            {labels.reset}
          </button>
          <button
            type="button"
            disabled={pending}
            onClick={() => setMoving(false)}
            className="rounded-full px-3 py-2 text-sm font-medium ring-1 ring-ink/15 disabled:opacity-60"
          >
            {labels.cancel}
          </button>
        </div>
      </div>
    );

  return (
    <div className="group relative">
      {href ? (
        <Link href={href} className="block">
          {image}
        </Link>
      ) : (
        <div>{image}</div>
      )}
      {canMove && (
        // Only for admins; on a computer it shows when the pointer is over the photo.
        <button
          type="button"
          onClick={begin}
          className="absolute end-3 top-3 z-10 rounded-full bg-paper/90 px-3 py-1.5 text-sm font-medium text-ink shadow backdrop-blur transition-opacity md:end-4 md:top-4 md:opacity-0 md:focus-visible:opacity-100 md:group-hover:opacity-100"
        >
          {labels.move}
        </button>
      )}
    </div>
  );
}
