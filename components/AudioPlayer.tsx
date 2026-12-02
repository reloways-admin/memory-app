"use client";

import { useEffect, useRef, useState } from "react";
import { formatDuration, quietPeaks } from "@/lib/audio";
import { playableUrl, playsNatively } from "@/lib/audio-browser";
import { PauseIcon, PlayIcon } from "./Icons";

/** Only one recording plays at a time: starting one pauses the one before. */
let current: HTMLAudioElement | null = null;

export type AudioLabels = { play: string; pause: string; cantPlay: string; download: string; seek: string };

const SIZES = {
  sm: { button: "h-9 w-9", icon: 14, bars: "h-6", gap: "gap-px", title: "text-[13px]" },
  md: { button: "h-11 w-11", icon: 17, bars: "h-8", gap: "gap-[1.5px] sm:gap-[2.5px]", title: "text-[15px]" },
  lg: { button: "h-16 w-16", icon: 24, bars: "h-14", gap: "gap-[2px] sm:gap-[3px]", title: "text-lg" },
} as const;

/**
 * A recording: a round play button (orange for the remembered person's own voice, ink for someone
 * telling about them), its waveform, which shows how far it has played and can be tapped to jump,
 * and its length. Nothing plays by itself; with `soft`, the first play starts quietly and rises.
 * The file is fetched only when played (preload="none"), so a page of recordings stays light.
 */
export function AudioPlayer({
  src,
  peaks,
  duration,
  own,
  title,
  size = "md",
  tone = "light",
  soft = false,
  labels,
  className = "",
}: {
  src: string;
  peaks: number[] | null;
  duration: number | null;
  own: boolean;
  title?: string | null;
  size?: keyof typeof SIZES;
  /** "dark": on the dark sheet over the timeline. */
  tone?: "light" | "dark";
  soft?: boolean;
  labels: AudioLabels;
  className?: string;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const fade = useRef<number | null>(null);
  const seekTo = useRef<number | null>(null);
  const started = useRef(false);
  // WhatsApp and Telegram voice messages (.opus, .ogg) where the browser can't play them (Safari): decoded here once.
  const ogg = /\.(opus|ogg)(\?|$)/i.test(src);
  const decoded = useRef<string | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "playing" | "paused" | "failed">("idle");
  const [time, setTime] = useState(0);
  const [length, setLength] = useState(duration && Number.isFinite(duration) ? duration : 0);
  const s = SIZES[size];
  const bars = peaks?.length ? peaks : quietPeaks();
  const progress = length > 0 ? Math.min(1, time / length) : 0;
  const active = state === "playing" || state === "loading";

  useEffect(
    () => () => {
      if (fade.current) cancelAnimationFrame(fade.current);
      if (current === audio.current) current = null;
      if (decoded.current) URL.revokeObjectURL(decoded.current);
    },
    [],
  );

  /** Swaps in a decoded copy the browser can play; false when there is none. */
  async function decodeHere(): Promise<boolean> {
    const element = audio.current;
    if (!element || decoded.current) return false;
    setState("loading");
    const url = await playableUrl(src, "audio/ogg");
    if (!url || url === src) return false;
    decoded.current = url;
    element.src = url;
    element.load();
    return true;
  }

  async function play(at?: number) {
    const element = audio.current;
    if (!element) return;
    if (current && current !== element) current.pause();
    current = element;
    if (at !== undefined) {
      if (element.readyState >= 1) element.currentTime = at;
      else seekTo.current = at;
      setTime(at);
    }
    if (soft && !started.current) element.volume = 0;
    if (state === "idle") setState("loading");
    if (ogg && !decoded.current && !playsNatively("audio/ogg") && !(await decodeHere())) return setState("failed");
    try {
      await element.play();
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      // Paused again before it began: nothing went wrong.
      if (name === "AbortError") return;
      if (name === "NotSupportedError" && ogg && (await decodeHere())) return void element.play().catch(() => setState("failed"));
      setState(name === "NotAllowedError" ? "paused" : "failed");
    }
  }

  /** The first play of their own voice rises from silence over a second and a half. */
  function riseSoftly() {
    const element = audio.current;
    if (!element || !soft || started.current) return;
    started.current = true;
    const begin = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, (now - begin) / 1500);
      element.volume = t * t;
      fade.current = t < 1 ? requestAnimationFrame(step) : null;
    };
    fade.current = requestAnimationFrame(step);
  }

  function seekFrom(clientX: number, box: DOMRect) {
    if (!length) return;
    const at = Math.max(0, Math.min(1, (clientX - box.left) / box.width)) * length;
    if (active) {
      if (audio.current) audio.current.currentTime = at;
      setTime(at);
    } else void play(at);
  }

  const onDark = tone === "dark";
  const button = own
    ? "bg-glow text-glow-ink hover:brightness-105"
    : onDark
      ? "bg-white text-black hover:bg-white/90"
      : "bg-ink text-paper hover:bg-ink/85";
  const played = own ? "bg-glow" : onDark ? "bg-white" : "bg-ink";
  const rest = onDark ? "bg-white/25" : "bg-ink/15";
  const shown = state === "idle" ? formatDuration(length || duration) : `${formatDuration(time)}${length ? ` / ${formatDuration(length)}` : ""}`;

  return (
    <div className={`flex min-w-0 items-center gap-3.5 ${className}`}>
      <audio
        ref={audio}
        src={src}
        preload="none"
        onLoadedMetadata={(event) => {
          const element = event.currentTarget;
          if (Number.isFinite(element.duration) && element.duration > 0 && !duration) setLength(element.duration);
          if (seekTo.current !== null) {
            element.currentTime = seekTo.current;
            seekTo.current = null;
          }
        }}
        onTimeUpdate={(event) => setTime(event.currentTarget.currentTime)}
        onPlaying={() => {
          setState("playing");
          riseSoftly();
        }}
        onWaiting={() => setState("loading")}
        onPause={() => setState((now) => (now === "failed" ? now : "paused"))}
        onEnded={() => {
          setState("idle");
          setTime(0);
        }}
        onError={() => setState("failed")}
      />
      <button
        type="button"
        onClick={() => (active ? audio.current?.pause() : void play())}
        aria-label={active ? labels.pause : labels.play}
        disabled={state === "failed"}
        className={`${s.button} grid shrink-0 place-items-center rounded-full transition disabled:opacity-40 ${button} ${state === "loading" ? "animate-pulse" : ""}`}
      >
        {active ? <PauseIcon size={s.icon} /> : <PlayIcon size={s.icon} className="translate-x-[1px]" />}
      </button>
      <div className="min-w-0 flex-1">
        {title && <p dir="auto" className={`mb-1 truncate font-medium ${s.title}`}>{title}</p>}
        {state === "failed" ? (
          <p className={`text-sm ${onDark ? "text-white/70" : "text-soft"}`}>
            {labels.cantPlay}{" "}
            <a href={src} download className="underline underline-offset-2">
              {labels.download}
            </a>
          </p>
        ) : (
          <div className="flex items-center gap-3">
            {/* The waveform runs left to right in every language, like the video player's bar. */}
            <div
              dir="ltr"
              role="slider"
              tabIndex={0}
              aria-label={labels.seek}
              aria-valuemin={0}
              aria-valuemax={Math.round(length)}
              aria-valuenow={Math.round(time)}
              aria-valuetext={shown}
              onPointerDown={(event) => seekFrom(event.clientX, event.currentTarget.getBoundingClientRect())}
              onKeyDown={(event) => {
                const element = audio.current;
                if (!element || !length) return;
                const by = event.key === "ArrowRight" ? 5 : event.key === "ArrowLeft" ? -5 : 0;
                if (by) {
                  event.preventDefault();
                  const at = Math.max(0, Math.min(length, element.currentTime + by));
                  element.currentTime = at;
                  setTime(at);
                }
              }}
              className={`flex ${s.bars} min-w-0 flex-1 cursor-pointer touch-none items-center overflow-hidden ${s.gap} rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2`}
            >
              {bars.map((height, index) => (
                <span
                  key={index}
                  style={{ height: `${Math.max(10, height)}%` }}
                  className={`min-w-0 flex-1 rounded-full transition-colors duration-150 ${(index + 0.5) / bars.length <= progress ? played : rest}`}
                />
              ))}
            </div>
            <span className={`shrink-0 text-xs tabular-nums ${onDark ? "text-white/70" : "text-soft"}`} dir="ltr">
              {shown}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}

/** The waveform alone, for a tile that opens the recording (nothing to press inside it). */
export function Waveform({ peaks, own, className = "" }: { peaks: number[] | null; own: boolean; className?: string }) {
  const bars = peaks?.length ? peaks : quietPeaks();
  return (
    <span dir="ltr" aria-hidden="true" className={`flex items-center gap-px overflow-hidden ${className}`}>
      {bars.map((height, index) => (
        <span key={index} style={{ height: `${Math.max(12, height)}%` }} className={`min-w-0 flex-1 rounded-full ${own ? "bg-glow/70" : "bg-ink/35"}`} />
      ))}
    </span>
  );
}
