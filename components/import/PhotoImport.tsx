"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { filesFromDrop, filesFromInput, type PickedFile } from "@/lib/import/phash-browser";
import { bringPhotos, EMPTY_STATS, type PhotoStats } from "./bring-photos";
import { importSteps, StepsCard } from "./Steps";

type Stage = "choose" | "working" | "done";
type Stats = PhotoStats;
const EMPTY = EMPTY_STATS;

/**
 * Many photos at once: picked on a phone, a folder on a computer, or a Telegram export. Each
 * photo is read and made small here, skipped when it is already in the place, uploaded, and put
 * in the bringer's "To review" list. That is step 1 (components/import/Steps.tsx); the rest (the
 * AI's look, the addresses, the places, then the person) all happen on "To review", one at a time.
 */
export function PhotoImport({ lang, aiOn, geoOn, waiting }: { lang: Lang; aiOn: boolean; geoOn: boolean; waiting: number }) {
  const t = MESSAGES[lang];
  const m = t.import;
  const [stage, setStage] = useState<Stage>("choose");
  const [stats, setStats] = useState<Stats>(EMPTY);
  const [phase, setPhase] = useState<"reading" | "uploading">("reading");
  const [over, setOver] = useState(false);
  const steps = importSteps(aiOn, geoOn);

  // Leaving or reloading the page stops the upload: the browser asks first.
  useEffect(() => {
    if (stage !== "working") return;
    const ask = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [stage]);
  const photosInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);

  async function bringIn(picked: PickedFile[]) {
    if (picked.length === 0) return;
    setStage("working");
    setPhase("reading");
    await bringPhotos(picked, {
      bigQuestion: t.add.bestBig,
      onStats: (counts, phase) => {
        setStats(counts);
        setPhase(phase);
      },
    });
    setStage("done");
  }

  const chips = (
    <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-soft">
      <span>{m.found(stats.found)}</span>
      {stats.duplicates > 0 && <span>{m.duplicates(stats.duplicates)}</span>}
      {stats.unreadable > 0 && <span>{m.unreadable(stats.unreadable)}</span>}
      {stats.fromChat > 0 && <span>{m.fromChat(stats.fromChat)}</span>}
      {stats.clips > 0 && <span>{m.clips(stats.clips)}</span>}
      {stats.videos > 0 && <span>{m.videos(stats.videos)}</span>}
      {stats.heic > 0 && <span className="basis-full font-medium text-ink">{m.heic(stats.heic)}</span>}
    </p>
  );

  return (
    <div>
      {waiting > 0 && stage === "choose" && (
        <Link href="/inbox" className="mb-6 flex items-center justify-between gap-3 rounded-[18px] bg-glow-soft px-5 py-4 font-medium">
          <span className="flex items-center gap-2.5">
            <span className="h-2 w-2 rounded-full bg-glow shadow-[0_0_10px_var(--glow)]" />
            {m.waiting(waiting)}
          </span>
          <span className="text-sm">{m.review} →</span>
        </Link>
      )}

      {stage === "choose" && (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={async (event) => {
            event.preventDefault();
            setOver(false);
            void bringIn(await filesFromDrop(event.dataTransfer.items));
          }}
          className={`rounded-[28px] border-2 border-dashed px-6 py-12 text-center transition-colors ${over ? "border-glow bg-glow-soft" : "border-line bg-card"}`}
        >
          <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" className="mx-auto text-soft" aria-hidden="true">
            <rect x="3" y="5" width="18" height="14" rx="3" />
            <circle cx="9" cy="10" r="1.6" />
            <path d="m21 16-4.5-4.5L8 20" />
          </svg>
          <p className="mx-auto mt-4 max-w-sm text-lg font-semibold">{over ? m.dropActive : m.drop}</p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button type="button" onClick={() => photosInput.current?.click()} className="btn-primary rounded-full px-6 py-3 font-medium">
              {m.choosePhotos}
            </button>
            <button
              type="button"
              onClick={() => folderInput.current?.click()}
              className="hidden rounded-full bg-paper px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30 [@media(pointer:fine)]:inline-block"
            >
              {m.chooseFolder}
            </button>
          </div>
          <input ref={photosInput} type="file" accept="image/*,video/*,.json,.mov,.mp4,.m4v" multiple hidden onChange={(event) => void bringIn(filesFromInput(event.target.files))} />
          <input
            ref={folderInput}
            type="file"
            multiple
            hidden
            {...({ webkitdirectory: "" } as Record<string, string>)}
            onChange={(event) => void bringIn(filesFromInput(event.target.files))}
          />
        </div>
      )}

      {stage === "working" && (
        <StepsCard
          lang={lang}
          steps={steps}
          current="upload"
          progress={{ done: stats.uploaded, all: stats.toUpload }}
          working
          what={
            <>
              {phase === "reading" && stats.uploaded === 0 ? <p className="font-medium text-ink">{m.reading}…</p> : null}
              <p>{m.steps.what.upload}</p>
              {chips}
            </>
          }
        >
          <p className="font-medium">{m.steps.keepOpenUpload}</p>
        </StepsCard>
      )}

      {stage === "done" &&
        (stats.uploaded > 0 ? (
          <StepsCard lang={lang} steps={steps} current="upload" progress={{ done: stats.uploaded, all: stats.uploaded }} working={false} title={m.done(stats.uploaded)} what={chips}>
            <div className="flex flex-wrap items-center gap-3">
              <Link href="/inbox" className="btn-primary rounded-full px-7 py-3 font-medium">
                {m.steps.next(2)}{" "}
                <span aria-hidden="true" className="inline-block rtl:-scale-x-100">
                  →
                </span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setStage("choose");
                  setStats(EMPTY);
                }}
                className="rounded-full px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30"
              >
                {m.more}
              </button>
            </div>
            <p className="mt-3 text-soft">{m.steps.nextHelp(m.reviewTitle)}</p>
          </StepsCard>
        ) : (
          <section className="rounded-[28px] bg-card p-8 text-center shadow-[var(--shadow)] ring-1 ring-line">
            <p className="text-2xl font-semibold tracking-tight">{m.doneNone}</p>
            <div className="flex justify-center">{chips}</div>
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              {waiting > 0 && (
                <Link href="/inbox" className="btn-primary rounded-full px-7 py-3 font-medium">
                  {m.review}
                </Link>
              )}
              <button
                type="button"
                onClick={() => {
                  setStage("choose");
                  setStats(EMPTY);
                }}
                className="rounded-full px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/30"
              >
                {m.more}
              </button>
            </div>
          </section>
        ))}

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">{m.howTitle}</h2>
        <div className="mt-5 grid gap-4 sm:grid-cols-2">
          <article className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <h3 className="font-semibold">{m.phoneTitle}</h3>
            <p className="mt-1.5 text-sm text-soft">{m.phoneSteps}</p>
          </article>
          <article className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <h3 className="font-semibold">{m.computerTitle}</h3>
            <p className="mt-1.5 text-sm text-soft">{m.computerSteps}</p>
          </article>
          <article className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <h3 className="font-semibold">{m.telegramTitle}</h3>
            <ol className="mt-2 list-inside list-decimal space-y-1 text-sm text-soft marker:text-faint">
              {m.telegramSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <p className="mt-3 text-sm">{m.telegramWhy}</p>
          </article>
          <article className="rounded-[20px] bg-card p-5 ring-1 ring-line">
            <h3 className="font-semibold">{m.googleTitle}</h3>
            <p className="mt-1.5 text-sm text-soft">{m.googleSteps}</p>
            <Link href="/add?kind=google" className="mt-3 inline-block text-sm font-medium underline underline-offset-4">
              {m.googleLink}
            </Link>
          </article>
        </div>
      </section>

      <section className="mt-12 rounded-[24px] bg-raised/60 p-6">
        <h2 className="font-semibold">{m.afterTitle}</h2>
        <ol className="mt-3 space-y-2.5">
          {m.after.map((line, i) =>
            !aiOn && i === 2 ? (
              <li key={i} className="flex gap-3 text-sm text-soft">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card text-xs font-semibold tabular-nums ring-1 ring-line">{i + 1}</span>
                {m.afterNoAi}
              </li>
            ) : (
              <li key={i} className="flex gap-3 text-sm">
                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-card text-xs font-semibold tabular-nums ring-1 ring-line">{i + 1}</span>
                {line}
              </li>
            ),
          )}
        </ol>
      </section>
    </div>
  );
}
