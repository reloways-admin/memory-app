"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { fillMemory } from "@/app/actions";
import { dropDateGuess } from "@/app/date-guess-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { KnowMore } from "./KnowMore";
import { AudioPlayer } from "./AudioPlayer";

export type DatingItem = {
  id: string;
  picture: string | null;
  words: string;
  needPlace: boolean;
  /** A recording: listened to here, to know when it was. */
  audio?: { src: string; peaks: number[] | null; duration: number | null; own: boolean } | null;
  /** The AI's year, only a question, and why in the reader's language (app/date-guess-actions.ts). */
  guess?: { year: number; why: string | null } | null;
};

/**
 * "Help date them": the memories without a date, one at a time, large, with "when?" and, when it
 * has none, "where?" (components/KnowMore.tsx). Saved or "I don't know", the next one comes.
 * Made for the parents and grandparents who know when a photo was taken.
 */
export function HelpDating({ lang, items, places, born }: { lang: Lang; items: DatingItem[]; places: { id: string; name: string }[]; born: string | null }) {
  const t = MESSAGES[lang];
  const m = t.know;
  // By memory, not by place in the list: a saved date takes it out of the list when the page refreshes.
  const [passed, setPassed] = useState<Set<string>>(() => new Set());
  const [total] = useState(items.length);
  const left = items.filter((entry) => !passed.has(entry.id));
  const pass = (id: string) => setPassed((before) => new Set(before).add(id));
  const [declined, setDeclined] = useState<Set<string>>(() => new Set());
  const [pending, start] = useTransition();
  const router = useRouter();
  const item = left[0];
  const guess = item?.guess && !declined.has(item.id) ? item.guess : null;
  // The AI's year, taken: kept as "around" that year, then the next one comes.
  const take = (id: string, year: number) =>
    start(async () => {
      if ((await fillMemory({ id, date: String(year), approx: true })).ok) {
        pass(id);
        router.refresh();
      }
    });
  const decline = (id: string) =>
    start(async () => {
      setDeclined((before) => new Set(before).add(id));
      await dropDateGuess(id);
    });

  if (!item) {
    return (
      <div className="mt-8 rounded-[24px] bg-card p-10 text-center ring-1 ring-line">
        <p className="text-xl font-semibold">{m.done}</p>
        <Link href="/undated" className="btn-primary mt-6 inline-block rounded-full px-6 py-3 font-medium">
          {m.back}
        </Link>
      </div>
    );
  }

  return (
    <div className="mt-6">
      <p className="mb-3 text-sm text-soft tabular-nums">{m.progress(passed.size + 1, Math.max(total, passed.size + left.length))}</p>
      <div className="grid gap-6 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] md:items-start">
        <figure className="overflow-hidden rounded-[24px] bg-raised ring-1 ring-line">
          {item.audio ? (
            <div className="p-6 md:p-8">
              <AudioPlayer
                key={item.id}
                src={item.audio.src}
                peaks={item.audio.peaks}
                duration={item.audio.duration}
                own={item.audio.own}
                soft={item.audio.own}
                size="lg"
                labels={{ play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek }}
              />
              {item.words && <p dir="auto" className="mt-5 text-lg">{item.words}</p>}
            </div>
          ) : item.picture ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={item.picture} alt="" className="mx-auto max-h-[68vh] w-auto object-contain" />
          ) : (
            <div dir="auto" className="flex aspect-[4/3] items-center justify-center p-8 text-center text-lg">{item.words}</div>
          )}
          {item.picture && !item.audio && item.words && <figcaption dir="auto" className="border-t border-line px-4 py-3 text-sm">{item.words}</figcaption>}
        </figure>
        <div className="rounded-[24px] bg-card p-5 ring-1 ring-line">
          {/* The AI's suggestion, only a question: someone in the family says yes or no. */}
          {guess && (
            <div className="mb-5 rounded-[18px] bg-glow-soft/60 p-4 ring-1 ring-glow/30">
              <p className="font-semibold">{m.guessTitle(guess.year)}</p>
              {guess.why && (
                <p dir="auto" className="mt-1 text-sm text-soft">
                  {guess.why}
                </p>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" disabled={pending} onClick={() => take(item.id, guess.year)} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
                  {m.guessYes}
                </button>
                <button type="button" disabled={pending} onClick={() => decline(item.id)} className="rounded-full px-5 py-2 text-sm text-soft ring-1 ring-line hover:text-ink disabled:opacity-50">
                  {m.guessNo}
                </button>
              </div>
            </div>
          )}
          <KnowMore
            key={item.id}
            lang={lang}
            memoryId={item.id}
            needDate
            needPlace={item.needPlace}
            places={places}
            born={born}
            framed={false}
            onDone={() => pass(item.id)}
            onSkip={() => pass(item.id)}
          />
        </div>
      </div>
    </div>
  );
}
