"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type SyntheticEvent } from "react";
import { createPortal } from "react-dom";
import { LivePhoto } from "@/components/LivePhoto";

export type ViewerLabels = {
  /** The full-screen view, for screen readers ("Photo, full screen"). */
  title: string;
  close: string;
  zoomIn: string;
  zoomOut: string;
  more: string;
  download: string;
  /** Saving to the phone's photos goes through its share sheet ("Save to Photos or share"). */
  save: string;
  /** Sharing the memory's own address ("Share a link"), and what shows once it is copied. */
  shareLink?: string;
  copied?: string;
};

/**
 * A memory's photo (app/m/[id]): one tap opens it full screen over the page, the whole photo on
 * the screen. Two fingers, a trackpad pinch, a double tap (a click with a mouse) or + / − zoom in
 * and out; one finger
 * moves a zoomed photo; pulling it down (not zoomed), ×, Esc or the phone's back closes it. The
 * "…" button downloads it, and on a phone also saves it to the photos (through the share sheet).
 * A Live Photo still plays on a long press, as before (components/LivePhoto.tsx).
 */
export function OpenablePhoto({
  src,
  clip,
  alt,
  width,
  height,
  className,
  style,
  badgeClassName,
  openClassName,
  liveLabel,
  openLabel,
  downloadName,
  labels,
  playOnce = false,
}: {
  src: string;
  clip: string | null;
  alt: string;
  width?: number;
  height?: number;
  className?: string;
  style?: CSSProperties;
  /** Where LIVE sits (components/LivePhoto.tsx). */
  badgeClassName?: string;
  /** The tappable box around the photo (components/LivePhoto.tsx). */
  openClassName?: string;
  liveLabel: string;
  openLabel: string;
  /** The file's name when downloaded ("1979-06-14 Am Meer.jpg"). */
  downloadName: string;
  labels: ViewerLabels;
  /** A Live Photo plays once by itself when it appears (components/LivePhoto.tsx). */
  playOnce?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapper = useRef<HTMLDivElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    // Back to the photo it came from, for the keyboard.
    wrapper.current?.querySelector<HTMLButtonElement>("button[aria-label]")?.focus({ preventScroll: true });
  }, []);
  return (
    <div ref={wrapper} className="contents">
      <LivePhoto
        src={src}
        clip={clip}
        alt={alt}
        width={width}
        height={height}
        className={className}
        style={style}
        badgeClassName={badgeClassName}
        label={liveLabel}
        onOpen={() => setOpen(true)}
        openLabel={openLabel}
        openClassName={openClassName}
        playOnce={playOnce}
      />
      {open && <PhotoViewer src={src} alt={alt} width={width} height={height} downloadName={downloadName} labels={labels} onClose={close} />}
    </div>
  );
}

const MAX = 5;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

type Gesture =
  | { kind: "pan"; sx: number; sy: number; x0: number; y0: number }
  | { kind: "pinch"; d0: number; s0: number; mx0: number; my0: number; x0: number; y0: number }
  | { kind: "pull"; sy: number };

function PhotoViewer({
  src,
  alt,
  width,
  height,
  downloadName,
  labels,
  onClose,
}: {
  src: string;
  alt: string;
  width?: number;
  height?: number;
  downloadName: string;
  labels: ViewerLabels;
  onClose: () => void;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const shade = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const view = useRef({ s: 1, x: 0, y: 0, pull: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture | null>(null);
  const down = useRef<{ t: number; x: number; y: number; moved: boolean } | null>(null);
  const lastTap = useRef<{ t: number; x: number; y: number } | null>(null);
  const pushed = useRef(false);
  const [zoom, setZoom] = useState<"min" | "mid" | "max">("min");
  const [menu, setMenu] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [copied, setCopied] = useState(false);

  /** The memory's own address (app/m/[id]): the phone's share sheet, or copied where there is none. */
  async function shareLink() {
    setMenu(false);
    const url = window.location.href.split("#")[0];
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ url });
      } catch {
        // Closed without choosing: nothing to do.
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // No clipboard here: the address bar still holds the link.
    }
  }

  /** Show the photo where `view` says; smoothly for a button or a double tap, at once under a finger. */
  const apply = useCallback((smooth: boolean) => {
    const element = image.current;
    if (!element) return;
    const { s, x, y, pull } = view.current;
    element.style.transition = smooth ? "transform 220ms cubic-bezier(.2,.8,.2,1)" : "none";
    element.style.transform = `translate3d(${x}px, ${y + pull}px, 0) scale(${s})`;
    if (shade.current) shade.current.style.opacity = String(1 - Math.min(0.7, Math.abs(pull) / 360));
    setZoom(s <= 1.001 ? "min" : s >= MAX - 0.001 ? "max" : "mid");
  }, []);

  /** How far a zoomed photo may move: its edges never come inside the screen. */
  const limit = useCallback((s: number) => {
    const box = stage.current?.getBoundingClientRect();
    const element = image.current;
    if (!box || !element) return { x: 0, y: 0 };
    return { x: Math.max(0, (element.offsetWidth * s - box.width) / 2), y: Math.max(0, (element.offsetHeight * s - box.height) / 2) };
  }, []);

  /** Zoom to `next`, keeping the point under (px, py) where it is on the screen. */
  const zoomAt = useCallback(
    (next: number, px: number, py: number, smooth: boolean) => {
      const box = stage.current?.getBoundingClientRect();
      if (!box) return;
      const { s, x, y } = view.current;
      const to = clamp(next, 1, MAX);
      const cx = px - (box.left + box.width / 2);
      const cy = py - (box.top + box.height / 2);
      const edge = limit(to);
      view.current.s = to;
      view.current.x = to === 1 ? 0 : clamp(cx - (to / s) * (cx - x), -edge.x, edge.x);
      view.current.y = to === 1 ? 0 : clamp(cy - (to / s) * (cy - y), -edge.y, edge.y);
      apply(smooth);
    },
    [apply, limit],
  );

  const zoomCenter = useCallback(
    (factor: number) => {
      const box = stage.current?.getBoundingClientRect();
      if (box) zoomAt(view.current.s * factor, box.left + box.width / 2, box.top + box.height / 2, true);
    },
    [zoomAt],
  );

  const panBy = useCallback(
    (dx: number, dy: number) => {
      const edge = limit(view.current.s);
      view.current.x = clamp(view.current.x + dx, -edge.x, edge.x);
      view.current.y = clamp(view.current.y + dy, -edge.y, edge.y);
      apply(false);
    },
    [apply, limit],
  );

  // × and pulling down go back in the browser's history, so the phone's back closes it the same way.
  const close = useCallback(() => {
    // Once only: a second Esc before the browser has gone back closes it here, not the page behind it.
    if (pushed.current) {
      pushed.current = false;
      window.history.back();
    } else onClose();
  }, [onClose]);

  // Open: a history step of its own (the same address), the page held still, the focus on ×.
  useEffect(() => {
    const state = window.history.state as { photoViewer?: boolean } | null;
    if (!state?.photoViewer) window.history.pushState({ ...(state ?? {}), photoViewer: true }, "", window.location.href);
    pushed.current = true;
    const onPop = () => {
      pushed.current = false;
      // The address did not change: no page moves in (components/RouteTransition.tsx).
      delete document.documentElement.dataset.nav;
      onClose();
    };
    window.addEventListener("popstate", onPop);
    const root = document.documentElement;
    const overflow = root.style.overflow;
    root.style.overflow = "hidden";
    closeButton.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("popstate", onPop);
      root.style.overflow = overflow;
    };
  }, [onClose]);

  // A trackpad pinch (or Ctrl and the wheel) zooms at the pointer; scrolling moves a zoomed photo.
  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (event.ctrlKey) zoomAt(view.current.s * Math.exp(-event.deltaY * 0.01), event.clientX, event.clientY, false);
      else if (view.current.s > 1.001) panBy(-event.deltaX, -event.deltaY);
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    return () => element.removeEventListener("wheel", onWheel);
  }, [zoomAt, panBy]);

  // Keys: Esc closes (the menu first), + and − zoom, 0 shows it whole, the arrows move a zoomed photo.
  // They are heard first and kept here: behind it, the timeline would close or move through time.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (/^(Escape|\+|=|-|_|0|Arrow.*)$/.test(event.key)) event.stopImmediatePropagation();
      if (event.key === "Escape") {
        event.preventDefault();
        if (menu) setMenu(false);
        else close();
      } else if (event.key === "+" || event.key === "=") zoomCenter(2);
      else if (event.key === "-" || event.key === "_") zoomCenter(0.5);
      else if (event.key === "0") zoomCenter(0);
      else if (event.key.startsWith("Arrow") && view.current.s > 1.001) {
        event.preventDefault();
        const step = 60;
        panBy(event.key === "ArrowLeft" ? step : event.key === "ArrowRight" ? -step : 0, event.key === "ArrowUp" ? step : event.key === "ArrowDown" ? -step : 0);
      } else if (event.key === "Tab") {
        // The focus stays inside while it is open.
        const items = [...(dialog.current?.querySelectorAll<HTMLElement>("button:not([disabled])") ?? [])];
        if (!items.length) return;
        const at = items.indexOf(document.activeElement as HTMLElement);
        const next = event.shiftKey ? (at <= 0 ? items.length - 1 : at - 1) : at === items.length - 1 ? 0 : at + 1;
        event.preventDefault();
        items[next].focus();
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [menu, close, zoomCenter, panBy]);

  // The menu's "save to photos" needs the file before the tap: a phone shares only right after one.
  useEffect(() => {
    if (!menu || file || typeof navigator.canShare !== "function") return;
    let gone = false;
    fetch(src)
      .then((response) => (response.ok ? response.blob() : null))
      .then((blob) => {
        if (!blob || gone) return;
        const made = new File([blob], downloadName, { type: blob.type || "image/jpeg" });
        if (navigator.canShare({ files: [made] })) setFile(made);
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [menu, file, src, downloadName]);

  function download() {
    setMenu(false);
    // A link made here and not put on the page: the page's own link handling never sees it.
    const link = document.createElement("a");
    link.href = src;
    link.download = downloadName;
    link.click();
  }

  async function save() {
    if (!file) return;
    setMenu(false);
    try {
      await navigator.share({ files: [file] });
    } catch {
      // Closed without choosing: nothing to do.
    }
  }

  function middle() {
    const [a, b] = [...pointers.current.values()];
    return { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2 };
  }

  function begin(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    setMenu(false);
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // A pointer the browser no longer tracks: the gesture works without holding it.
    }
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const { s, x, y } = view.current;
    if (pointers.current.size === 1) {
      down.current = { t: performance.now(), x: event.clientX, y: event.clientY, moved: false };
      gesture.current =
        s > 1.001
          ? { kind: "pan", sx: event.clientX, sy: event.clientY, x0: x, y0: y }
          : event.pointerType === "mouse"
            ? null
            : { kind: "pull", sy: event.clientY };
    } else if (pointers.current.size === 2) {
      const m = middle();
      if (down.current) down.current.moved = true;
      view.current.pull = 0;
      gesture.current = { kind: "pinch", d0: m.d, s0: s, mx0: m.mx, my0: m.my, x0: x, y0: y };
    }
  }

  function move(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const d = down.current;
    if (d && !d.moved && Math.hypot(event.clientX - d.x, event.clientY - d.y) > 8) d.moved = true;
    const g = gesture.current;
    if (!g) return;
    if (g.kind === "pinch" && pointers.current.size >= 2) {
      const box = stage.current!.getBoundingClientRect();
      const m = middle();
      const to = clamp(g.s0 * (m.d / g.d0), 1, MAX);
      const cx = box.left + box.width / 2;
      const cy = box.top + box.height / 2;
      const edge = limit(to);
      view.current.s = to;
      view.current.x = to === 1 ? 0 : clamp(m.mx - cx - (to / g.s0) * (g.mx0 - cx - g.x0), -edge.x, edge.x);
      view.current.y = to === 1 ? 0 : clamp(m.my - cy - (to / g.s0) * (g.my0 - cy - g.y0), -edge.y, edge.y);
      apply(false);
    } else if (g.kind === "pan") {
      const edge = limit(view.current.s);
      view.current.x = clamp(g.x0 + event.clientX - g.sx, -edge.x, edge.x);
      view.current.y = clamp(g.y0 + event.clientY - g.sy, -edge.y, edge.y);
      apply(false);
    } else if (g.kind === "pull") {
      view.current.pull = event.clientY - g.sy;
      apply(false);
    }
  }

  function end(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.delete(event.pointerId)) return;
    const g = gesture.current;
    if (pointers.current.size === 1) {
      // One finger left after a pinch: it goes on moving the photo.
      const [rest] = [...pointers.current.values()];
      gesture.current = view.current.s > 1.001 ? { kind: "pan", sx: rest.x, sy: rest.y, x0: view.current.x, y0: view.current.y } : null;
      return;
    }
    if (pointers.current.size > 0) return;
    gesture.current = null;
    if (g?.kind === "pull") {
      if (Math.abs(view.current.pull) > 110) {
        close();
        return;
      }
      view.current.pull = 0;
      apply(true);
    }
    // A click, or a double tap on a phone: zoom in where it was, or back to the whole photo.
    const d = down.current;
    down.current = null;
    if (event.type !== "pointerup" || !d || d.moved || performance.now() - d.t > 350) return;
    if (event.pointerType === "mouse") {
      zoomAt(view.current.s > 1.001 ? 1 : 2.5, event.clientX, event.clientY, true);
      return;
    }
    const now = performance.now();
    const last = lastTap.current;
    if (last && now - last.t < 320 && Math.hypot(event.clientX - last.x, event.clientY - last.y) < 40) {
      lastTap.current = null;
      if (view.current.s > 1.001) zoomAt(1, event.clientX, event.clientY, true);
      else zoomAt(2.5, event.clientX, event.clientY, true);
    } else lastTap.current = { t: now, x: event.clientX, y: event.clientY };
  }

  const stop = (event: SyntheticEvent) => event.stopPropagation();
  const bar = "grid h-11 w-11 place-items-center rounded-full bg-white/12 text-white backdrop-blur-md hover:bg-white/20 disabled:opacity-35";

  return createPortal(
    // React passes events up through the portal to the page's own handlers (the timeline's swipe to
    // the next memory): they end here.
    <div
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-label={labels.title}
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
      onClick={stop}
      className="time-fade fixed inset-0 z-[200] text-white"
    >
      {/* The fade is on the whole view: an animation on the photo or the shade would hold their own movement. */}
      <div ref={shade} className="absolute inset-0 bg-black" />
      <div
        ref={stage}
        onPointerDown={begin}
        onPointerMove={move}
        onPointerUp={end}
        onPointerCancel={end}
        className={`absolute inset-0 flex touch-none select-none items-center justify-center overflow-hidden ${zoom === "min" ? "cursor-zoom-in" : "cursor-zoom-out active:cursor-grabbing"}`}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          ref={image}
          src={src}
          alt={alt}
          width={width}
          height={height}
          draggable={false}
          className="h-auto max-h-full w-auto max-w-full object-contain will-change-transform [-webkit-touch-callout:none]"
        />
      </div>

      <div className="pointer-events-none absolute inset-x-0 top-0 flex items-start justify-between gap-2 px-3 pt-[max(12px,env(safe-area-inset-top))] md:px-5 md:pt-5">
        <button ref={closeButton} type="button" onClick={close} aria-label={labels.close} title={labels.close} className={`pointer-events-auto text-2xl leading-none ${bar}`}>
          ×
        </button>
        <div className="pointer-events-auto relative flex items-center gap-2">
          <button type="button" onClick={() => zoomCenter(0.5)} disabled={zoom === "min"} aria-label={labels.zoomOut} title={labels.zoomOut} className={bar}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 12h12" />
            </svg>
          </button>
          <button type="button" onClick={() => zoomCenter(2)} disabled={zoom === "max"} aria-label={labels.zoomIn} title={labels.zoomIn} className={bar}>
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <path d="M6 12h12M12 6v12" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => setMenu((was) => !was)}
            aria-haspopup="menu"
            aria-expanded={menu}
            aria-label={labels.more}
            title={labels.more}
            className={bar}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="5.5" cy="12" r="1.7" />
              <circle cx="12" cy="12" r="1.7" />
              <circle cx="18.5" cy="12" r="1.7" />
            </svg>
          </button>
          {menu && (
            <div role="menu" className="absolute end-0 top-full mt-2 min-w-56 overflow-hidden rounded-[16px] bg-neutral-900/90 py-1.5 shadow-2xl ring-1 ring-white/10 backdrop-blur-xl">
              <button type="button" role="menuitem" onClick={download} className="flex w-full items-center gap-3 px-4 py-3 text-start text-[15px] hover:bg-white/10 focus-visible:bg-white/10">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14" />
                </svg>
                {labels.download}
              </button>
              {file && (
                <button type="button" role="menuitem" onClick={save} className="flex w-full items-center gap-3 px-4 py-3 text-start text-[15px] hover:bg-white/10 focus-visible:bg-white/10">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 15V4M8 7.5l4-3.5 4 3.5M6 11v8.5h12V11" />
                  </svg>
                  {labels.save}
                </button>
              )}
              {labels.shareLink && (
                <button type="button" role="menuitem" onClick={shareLink} className="flex w-full items-center gap-3 px-4 py-3 text-start text-[15px] hover:bg-white/10 focus-visible:bg-white/10">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />
                  </svg>
                  {labels.shareLink}
                </button>
              )}
            </div>
          )}
          {copied && labels.copied && (
            <span role="status" className="absolute end-0 top-full mt-2 whitespace-nowrap rounded-full bg-neutral-900/90 px-3.5 py-2 text-sm text-white ring-1 ring-white/10">
              {labels.copied}
            </span>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
