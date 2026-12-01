"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { markTrip } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** Days away from home among the waiting photos (lib/trips.ts), as app/inbox/page.tsx sees them. */
export type TripSuggestion = {
  /** The first day: the trip is kept under it. */
  day: string;
  range: string;
  count: number;
  thumbs: string[];
  /** A name from its places and months, to keep or change. */
  suggested: string;
  /** What a member already said: kept as one trip (with its name), or not a trip. */
  saved: { kind: "trip"; name: string } | { kind: "not_trip" } | null;
};

/**
 * "Trips" on "To review": each run of days away is suggested as one holiday, with a name to keep or
 * change. Kept, it is one group with that name on the timeline (lib/events.ts); "not a trip"
 * leaves those days grouped by date only. Either can be taken back.
 */
export function TripsSection({ lang, home, trips }: { lang: Lang; home: string; trips: TripSuggestion[] }) {
  const m = MESSAGES[lang].import.trips;
  return (
    <section className="rounded-[24px] bg-card p-4 ring-1 ring-line md:p-5">
      <h2 className="text-lg font-semibold tracking-tight">
        {m.title} <span className="text-sm font-normal text-soft tabular-nums">{trips.length}</span>
      </h2>
      <p className="mt-1 max-w-2xl text-sm text-soft">{m.help(home)}</p>
      <div className="mt-4 grid gap-3 md:grid-cols-2">
        {trips.map((trip) => (
          <TripCard key={trip.day} lang={lang} trip={trip} />
        ))}
      </div>
    </section>
  );
}

function TripCard({ lang, trip }: { lang: Lang; trip: TripSuggestion }) {
  const t = MESSAGES[lang];
  const m = t.import.trips;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [name, setName] = useState(trip.saved?.kind === "trip" ? trip.saved.name : trip.suggested);
  const [editing, setEditing] = useState(false);
  const save = (title: string | null) =>
    start(async () => {
      await markTrip(trip.day, title);
      setEditing(false);
      router.refresh();
    });

  if (trip.saved?.kind === "not_trip") {
    return (
      <article className="flex flex-wrap items-center justify-between gap-3 self-start rounded-[20px] bg-paper px-4 py-3 text-sm ring-1 ring-line">
        <span className="text-soft">
          {trip.range} · {m.notTrip}
        </span>
        <button type="button" disabled={pending} onClick={() => save("")} className="text-soft underline underline-offset-4 hover:text-ink">
          {m.undo}
        </button>
      </article>
    );
  }

  const kept = trip.saved?.kind === "trip" && !editing;
  return (
    <article className={`rounded-[20px] p-4 ring-1 ${kept ? "bg-glow-soft/40 ring-glow/30" : "bg-paper ring-line"}`}>
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span className="rounded-full bg-glow-soft px-2.5 py-0.5 font-medium text-ink">{m.tag}</span>
        <span className="text-soft tabular-nums">
          {trip.range} · {m.count(trip.count)}
        </span>
      </p>
      <div className="mt-3 flex gap-1.5 overflow-hidden" aria-hidden="true">
        {trip.thumbs.map((src) => (
          // eslint-disable-next-line @next/next/no-img-element
          <img key={src} src={src} alt="" loading="lazy" className="h-14 w-14 shrink-0 rounded-lg object-cover" />
        ))}
      </div>
      {kept ? (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <p className="font-semibold">
              <span aria-hidden="true">✓ </span>
              <bdi>{trip.saved?.kind === "trip" ? trip.saved.name : name}</bdi>
            </p>
            <p className="text-xs text-soft">{m.kept}</p>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <button type="button" onClick={() => setEditing(true)} className="text-soft hover:text-ink">
              {t.common.edit}
            </button>
            <button type="button" disabled={pending} onClick={() => save("")} className="text-soft hover:text-ink">
              {m.undo}
            </button>
          </div>
        </div>
      ) : (
        <form
          className="mt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) save(name);
          }}
        >
          <label className="text-xs font-medium text-soft" htmlFor={`trip-${trip.day}`}>
            {m.name}
          </label>
          <input
            id={`trip-${trip.day}`}
            value={name}
            maxLength={80}
            onChange={(event) => setName(event.target.value)}
            className="mt-1 w-full rounded-xl bg-card px-3 py-2 ring-1 ring-line outline-none focus:ring-2 focus:ring-glow"
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="submit" disabled={pending || !name.trim()} className="btn-primary rounded-full px-4 py-2 text-sm font-medium disabled:opacity-40">
              {m.keep}
            </button>
            <button type="button" disabled={pending} onClick={() => save(null)} className="rounded-full px-4 py-2 text-sm text-soft ring-1 ring-line hover:text-ink">
              {m.notTrip}
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
