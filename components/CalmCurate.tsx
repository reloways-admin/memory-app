"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { calmPickYears, calmYearPhotos, calmYears, chooseView, setCalm, setCalmOn, setFullView, suggestCalmYear, type PickTile } from "@/app/calm-actions";
import { Avatar } from "./Avatar";
import { HoverLive } from "./HoverLive";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { CheckIcon, VoiceIcon } from "./Icons";

export type CurateTile = {
  id: string;
  year: number | null;
  kind: "photo" | "video" | "audio" | "story" | "chat";
  thumb: string | null;
  words: string;
  date: string | null;
  /** The AI's few words why it suggested this one. */
  why: string | null;
  /** A Live Photo's seconds (they play on hover). */
  clip?: string | null;
};

/** By year, newest first; undated last. */
function byYear(tiles: CurateTile[]): [string, CurateTile[]][] {
  const years = new Map<string, CurateTile[]>();
  for (const tile of tiles) {
    const key = tile.year ? String(tile.year) : "·";
    years.set(key, [...(years.get(key) ?? []), tile]);
  }
  return [...years.entries()].sort(([a], [b]) => (a === "·" ? 1 : b === "·" ? -1 : Number(b) - Number(a)));
}

/**
 * Choosing the quiet selection (lib/calm.ts): on or off for everyone, the AI asked year by year
 * (each year one call, with the progress shown), its suggestions to take or leave out, and what is
 * in the selection now, each one to take out again.
 */
export type CuratePerson = { id: string; name: string; admin: boolean; fullView: boolean; face: string | null };

export function CalmCurate({ lang, on, suggested, chosen, people }: { lang: Lang; on: boolean; suggested: CurateTile[]; chosen: CurateTile[]; people: CuratePerson[] }) {
  // Its words come with it here: some of them are functions, which a page can't hand over.
  const labels = MESSAGES[lang].calm;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [progress, setProgress] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const choose = (ids: string[], state: "in" | "out" | "none") =>
    start(async () => {
      await setCalm(ids, state);
      router.refresh();
    });

  const askAi = async () => {
    setBusy(true);
    setNote(null);
    const years = await calmYears();
    let total = 0;
    for (const [index, { year }] of years.entries()) {
      setProgress(labels.suggesting(year, index + 1, years.length));
      const result = await suggestCalmYear(year, lang).catch(() => ({ ok: false as const, error: "failed" }));
      if (result.ok) total += result.suggested;
    }
    setProgress(null);
    setNote(labels.suggested(total));
    setBusy(false);
    router.refresh();
  };

  const tileView = (tile: CurateTile, actions: React.ReactNode) => (
    <li key={tile.id} className="overflow-hidden rounded-[18px] bg-card ring-1 ring-line">
      <Link href={`/m/${tile.id}`} target="_blank" rel="noopener" className="relative block bg-print">
        {tile.thumb && tile.kind === "photo" && <HoverLive clip={tile.clip} />}
        {tile.thumb ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={tile.thumb} alt="" loading="lazy" className="aspect-square w-full object-cover" />
        ) : (
          <span className="flex aspect-square w-full flex-col bg-glow-soft p-3 text-start">
            {tile.kind === "audio" && <VoiceIcon size={16} className="mb-1 text-glow" />}
            <span dir="auto" className="line-clamp-5 text-xs leading-snug text-ink/85">
              {tile.words}
            </span>
          </span>
        )}
      </Link>
      <div className="space-y-1 p-2.5">
        {tile.thumb && tile.words && (
          <p dir="auto" className="line-clamp-2 text-xs leading-snug text-ink/85">
            {tile.words}
          </p>
        )}
        {tile.date && <p className="text-[11px] text-faint">{tile.date}</p>}
        {tile.why && (
          <p dir="auto" className="line-clamp-3 text-[11px] italic leading-snug text-soft">
            {tile.why}
          </p>
        )}
        <div className="flex flex-wrap gap-1.5 pt-1">{actions}</div>
      </div>
    </li>
  );

  return (
    <div className="pb-16">
      {/* On or off, for everyone. */}
      <section className="mt-8 flex flex-wrap items-center gap-4 rounded-[22px] bg-card p-5 ring-1 ring-line">
        <p className="min-w-0 flex-1 basis-60 font-medium">{on ? labels.on : labels.off}</p>
        <button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await setCalmOn(!on);
              router.refresh();
            })
          }
          className={`rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-60 ${on ? "text-soft ring-1 ring-line hover:text-ink" : "btn-primary"}`}
        >
          {on ? labels.turnOff : labels.turnOn}
        </button>
        {/* How it looks to everyone invited: before it is on, only for this admin (lib/calm-access.ts: preview). */}
        {chosen.length > 0 && (
          <button
            type="button"
            disabled={pending}
            onClick={() => start(() => chooseView("calm"))}
            className="rounded-full px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30 disabled:opacity-60"
          >
            {on ? labels.look : labels.preview}
          </button>
        )}
      </section>

      {/* Who sees everything: everyone invited sees the selection; only those turned on here see all the memories too. */}
      <section className="mt-6 rounded-[22px] bg-card p-5 ring-1 ring-line">
        <h2 className="font-semibold">{labels.whoSeesAll}</h2>
        <p className="mt-1 max-w-2xl text-sm text-soft">{labels.whoSeesAllHelp}</p>
        <ul className="mt-3 divide-y divide-line">
          {people.map((person) => (
            <li key={person.id} className="flex items-center gap-3 py-2.5">
              <Avatar name={person.name} src={person.face} size={34} />
              <span className="min-w-0 flex-1">
                <bdi className="block truncate font-medium">{person.name}</bdi>
                <span className="block text-xs text-faint">{person.admin ? labels.admin : person.fullView ? labels.seesAll : labels.seesSelection}</span>
              </span>
              {!person.admin && (
                <button
                  type="button"
                  role="switch"
                  aria-checked={person.fullView}
                  aria-label={`${person.name}: ${labels.seesAll}`}
                  disabled={pending}
                  onClick={() =>
                    start(async () => {
                      await setFullView(person.id, !person.fullView);
                      router.refresh();
                    })
                  }
                  className={`relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-60 ${person.fullView ? "bg-emerald-600" : "bg-line"}`}
                >
                  <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${person.fullView ? "start-6" : "start-1"}`} />
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* The AI's suggestions: nothing goes in before it is taken. */}
      <section className="mt-6 rounded-[22px] bg-card p-5 ring-1 ring-line">
        <p className="max-w-2xl text-sm text-soft">{labels.suggestHelp}</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" disabled={busy} onClick={() => void askAi()} className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium disabled:opacity-60">
            {labels.suggest}
          </button>
          {progress && <span className="text-sm tabular-nums text-soft">{progress}</span>}
          {note && <span className="text-sm text-soft">{note}</span>}
        </div>
      </section>

      <AddOwn lang={lang} />

      {suggested.length > 0 && (
        <section className="mt-12">
          <h2 className="text-xl font-semibold tracking-tight">{labels.waiting(suggested.length)}</h2>
          {byYear(suggested).map(([year, tiles]) => (
            <div key={year} className="mt-6">
              <div className="mb-3 flex items-baseline justify-between gap-3">
                <h3 className="font-display text-2xl">{year}</h3>
                <button type="button" disabled={pending} onClick={() => choose(tiles.map((tile) => tile.id), "in")} className="text-sm text-soft hover:text-ink disabled:opacity-50">
                  {labels.takeAll}
                </button>
              </div>
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                {tiles.map((tile) =>
                  tileView(
                    tile,
                    <>
                      <button type="button" disabled={pending} onClick={() => choose([tile.id], "out")} className="rounded-full bg-raised px-3 py-1.5 text-xs font-medium text-soft hover:text-ink disabled:opacity-50">
                        {labels.leave}
                      </button>
                      <button type="button" disabled={pending} onClick={() => choose([tile.id], "in")} className="inline-flex items-center gap-1 rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-paper disabled:opacity-50">
                        <CheckIcon size={13} />
                        {labels.take}
                      </button>
                    </>,
                  ),
                )}
              </ul>
            </div>
          ))}
        </section>
      )}

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">{labels.chosen(chosen.length)}</h2>
        <p className="mt-1 text-sm text-soft">{labels.howToAdd}</p>
        {chosen.length === 0 && <p className="mt-6 text-soft">{labels.empty}</p>}
        {byYear(chosen).map(([year, tiles]) => (
          <div key={year} className="mt-6">
            <h3 className="mb-3 font-display text-2xl">{year}</h3>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
              {tiles.map((tile) =>
                tileView(
                  tile,
                  <button type="button" disabled={pending} onClick={() => choose([tile.id], "out")} className="rounded-full bg-raised px-3 py-1.5 text-xs font-medium text-soft hover:text-ink disabled:opacity-50">
                    {labels.remove}
                  </button>,
                ),
              )}
            </ul>
          </div>
        ))}
      </section>
    </div>
  );
}

/**
 * Adding photos by hand: a year, its photos not in the selection (and not kept
 * personal by whoever shared them), tap the beautiful ones, add them. Ones the AI didn't suggest too.
 */
function AddOwn({ lang }: { lang: Lang }) {
  const labels = MESSAGES[lang].calm;
  const router = useRouter();
  const [years, setYears] = useState<number[] | null>(null);
  const [year, setYear] = useState<number | null>(null);
  const [tiles, setTiles] = useState<PickTile[] | null>(null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set());
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const openYears = async () => {
    setLoading(true);
    setYears(await calmPickYears().catch(() => []));
    setLoading(false);
  };
  const openYear = async (chosen: number) => {
    setYear(chosen);
    setTiles(null);
    setPicked(new Set());
    setNote(null);
    setLoading(true);
    setTiles(await calmYearPhotos(chosen, lang).catch(() => []));
    setLoading(false);
  };
  const add = () =>
    start(async () => {
      const ids = [...picked];
      if (!ids.length || !(await setCalm(ids, "in")).ok) return;
      setTiles((before) => (before ?? []).filter((tile) => !picked.has(tile.id)));
      setPicked(new Set());
      setNote(labels.added(ids.length));
      router.refresh();
    });

  return (
    <section className="mt-6 rounded-[22px] bg-card p-5 ring-1 ring-line">
      <h2 className="font-semibold">{labels.addOwn}</h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{labels.addOwnHelp}</p>
      {years === null ? (
        <button type="button" disabled={loading} onClick={() => void openYears()} className="mt-4 rounded-full px-5 py-2.5 text-sm font-medium ring-1 ring-line hover:ring-ink/30 disabled:opacity-60">
          {loading ? labels.addOwnLoading : labels.addOwn}
        </button>
      ) : (
        <div className="mt-4 flex flex-wrap gap-1.5">
          {years.map((option) => (
            <button
              key={option}
              type="button"
              aria-pressed={year === option}
              onClick={() => void openYear(option)}
              className={`rounded-full px-3 py-1.5 text-sm tabular-nums ${year === option ? "bg-ink text-paper" : "bg-raised text-soft hover:text-ink"}`}
            >
              {option}
            </button>
          ))}
        </div>
      )}
      {year !== null && loading && <p className="mt-4 text-sm text-soft">{labels.addOwnLoading}</p>}
      {year !== null && tiles && tiles.length === 0 && !loading && <p className="mt-4 text-sm text-soft">{labels.addOwnNone}</p>}
      {tiles && tiles.length > 0 && (
        <>
          <ul className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
            {tiles.map((tile) => {
              const on = picked.has(tile.id);
              return (
                <li key={tile.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={tile.words || tile.date || tile.id}
                    onClick={() =>
                      setPicked((before) => {
                        const next = new Set(before);
                        if (next.has(tile.id)) next.delete(tile.id);
                        else next.add(tile.id);
                        return next;
                      })
                    }
                    className={`relative block w-full overflow-hidden rounded-[14px] bg-print ring-2 transition ${on ? "ring-ink" : "ring-transparent hover:ring-line"}`}
                  >
                    {tile.thumb && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={tile.thumb} alt="" loading="lazy" className={`aspect-square w-full object-cover transition ${on ? "opacity-80" : ""}`} />
                    )}
                    <HoverLive clip={tile.clip} />
                    {on && (
                      <span className="absolute end-1.5 top-1.5 grid h-6 w-6 place-items-center rounded-full bg-ink text-paper">
                        <CheckIcon size={14} />
                      </span>
                    )}
                    {tile.date && <span className="absolute inset-x-0 bottom-0 bg-black/45 px-1.5 py-0.5 text-start text-[10px] text-white">{tile.date}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
          <div className="safe-bottom sticky bottom-4 z-10 mt-4 flex flex-wrap items-center gap-3">
            <button type="button" disabled={pending || picked.size === 0} onClick={add} className="btn-primary rounded-full px-5 py-2.5 text-sm font-medium shadow-[var(--shadow-lift)] disabled:opacity-50">
              {labels.addOwnAdd(picked.size)}
            </button>
          </div>
        </>
      )}
      {note && (
        <p role="status" className="mt-3 text-sm font-medium text-soft">
          {note}
        </p>
      )}
    </section>
  );
}
