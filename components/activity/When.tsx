"use client";

import { useSyncExternalStore } from "react";
import type { Lang } from "@/lib/dates";

export const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };

const never = () => () => {};
/** Whether this renders in the browser: times and days are this device's own (the server's clock may be elsewhere). */
export function useOnClient(): boolean {
  return useSyncExternalStore(never, () => true, () => false);
}
/** This device's today ("2026-12-07"), or null on the server. */
export function useToday(): string | null {
  return useSyncExternalStore(never, () => new Date().toLocaleDateString("en-CA"), () => null);
}

/** A day and a span of time, in this device's own time. */
export function When({ lang, from, to }: { lang: Lang; from: string; to: string }) {
  if (!useOnClient()) return <span />;
  const start = new Date(from);
  const end = new Date(to);
  const day = start.toLocaleDateString(LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });
  const time = (date: Date) => date.toLocaleTimeString(LOCALE[lang], { hour: "2-digit", minute: "2-digit" });
  return <span>{time(start) === time(end) ? `${day}, ${time(start)}` : `${day}, ${time(start)}–${time(end)}`}</span>;
}
