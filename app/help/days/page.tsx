import Link from "next/link";
import { pageContext, mediaUrl } from "@/lib/page";
import { timeItems } from "@/lib/time";
import { dayKey, findEvents, keptTitle } from "@/lib/events";
import { formatDayRange } from "@/lib/dates";
import { familyAsks } from "@/app/connect-actions";
import { TitleRow } from "@/components/BackButton";
import { NameDays } from "@/components/NameDays";
import { HolidaysSection } from "@/components/import/HolidaysSection";
import { YearlyDays } from "@/components/YearlyDays";
import { holidaySetsOf, holidaySuggestions, keptYearlyDays, suggestedYearlyDays } from "@/lib/holiday-data";
import { monthAndDay } from "@/lib/holidays";
import { isAdmin } from "@/lib/auth";
import { nameFor } from "@/lib/names";

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t.connect.helpTitle };
}

/**
 * Asking the family: groups of days without a name (everyone's photos that belong together, as the
 * timeline groups them), and events from someone's chat put to everyone: "were you there? photos?".
 * Any member may name them; whoever was there can add their photos. With them, the holidays and
 * the family's own days that have photos (lib/holidays.ts), and the family's own days themselves.
 */
export default async function HelpDaysPage() {
  const { db, lang, t, settings, viewer } = await pageContext();
  const c = t.connect;
  const [{ items, titles }, asks, keptDays, suggestedDays] = await Promise.all([timeItems(db, lang, undefined, viewer), familyAsks(), keptYearlyDays(db), suggestedYearlyDays(db)]);
  const byId = new Map(items.map((item) => [item.id, item]));
  const groups = findEvents(items, titles).sort((a, b) => b.from.localeCompare(a.from));
  const unnamed = groups.filter((event) => !keptTitle(event, titles)).slice(0, 30);
  // Holidays with photos that have no name yet: days in a trip or a named group are left to it.
  const covered = groups.filter((event) => event.countries.length > 0 || keptTitle(event, titles));
  const holidays = await holidaySuggestions(
    db,
    settings,
    items.map((item) => ({ id: item.id, day: item.kind === "photo" || item.kind === "video" ? dayKey(item) : null, thumb: item.thumb })),
    { lang, withSaved: false, taken: (day) => covered.some((event) => day >= event.from && day <= event.to) },
  );
  const sets = holidaySetsOf(settings);
  const born = monthAndDay(settings.born);
  // Names the AI guessed: is that right? Anyone may confirm or correct them.
  const guessed = groups
    .flatMap((event) => {
      const kept = keptTitle(event, titles);
      return kept && kept.title.source === "ai" ? [{ event, day: kept.day, name: kept.title.names?.[lang] || kept.title.title }] : [];
    })
    .slice(0, 30);

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
      <TitleRow title={c.helpTitle} back={{ href: "/", label: t.common.back }} />
      <p className="mt-2 max-w-2xl text-soft">{c.helpIntro}</p>

      {asks.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-xl font-semibold">{c.asksTitle}</h2>
          <ul className="space-y-4">
            {asks.map((ask) => (
              <li key={ask.id} className="rounded-[20px] bg-card p-5 ring-1 ring-line">
                <p className="text-xs text-soft">
                  {[c.kinds[ask.kind] ?? c.kinds.other, formatDayRange(ask.fromDay, ask.toDay, lang), ask.place].filter(Boolean).join(" · ")}
                </p>
                <p className="mt-1 text-[15.5px]">
                  <bdi>{c.askLine(ask.name)}</bdi>
                </p>
                {ask.photos.thumbs.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {ask.photos.thumbs.map((thumb, i) => (
                      <a key={thumb} href={`/m/${ask.photos.ids[i]}`} target="_blank" rel="noopener" className="block rounded-[10px] hover:ring-2 hover:ring-ink/40">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={mediaUrl(thumb) ?? ""} alt="" className="h-16 w-16 rounded-[10px] object-cover" />
                      </a>
                    ))}
                  </div>
                )}
                <Link href="/add?kind=photos" className="mt-3 inline-block rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
                  {c.addPhotos}
                </Link>
                <NameDays lang={lang} day={ask.fromDay} suggestion={{ id: ask.id, name: ask.name }} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="mt-8">
        <HolidaysSection lang={lang} items={holidays.slice(0, 30)} sets={sets} canChoose={isAdmin(viewer)} title={t.holidays.unnamedTitle} />
      </div>

      {guessed.length > 0 && (
        <section className="mt-8">
          <h2 className="mb-3 text-xl font-semibold">{c.guessedTitle}</h2>
          <ul className="space-y-4">
            {guessed.map(({ event, day, name }) => (
              <li key={event.key} className="rounded-[20px] bg-card p-5 ring-1 ring-line">
                <p className="text-xs text-soft">
                  <bdi>{[formatDayRange(event.from, event.to, lang), event.place, event.authors.map((author) => author.name).join(", ")].filter(Boolean).join(" · ")}</bdi>
                </p>
                <p className="mt-1 text-[15.5px]">
                  <bdi>{c.guessedLine(name)}</bdi>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {event.ids
                    .slice(0, 8)
                    .flatMap((id) => byId.get(id)?.thumb ?? [])
                    .map((thumb) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={thumb} src={thumb} alt="" className="h-16 w-16 rounded-[10px] object-cover" />
                    ))}
                </div>
                <NameDays lang={lang} day={day} initial={name} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="mt-8">
        <h2 className="mb-3 text-xl font-semibold">{c.unnamedTitle}</h2>
        {unnamed.length === 0 ? (
          <p className="text-soft">{c.nothing}</p>
        ) : (
          <ul className="space-y-4">
            {unnamed.map((event) => (
              <li key={event.key} className="rounded-[20px] bg-card p-5 ring-1 ring-line">
                <p className="text-xs text-soft">
                  <bdi>{[formatDayRange(event.from, event.to, lang), event.place, event.authors.map((author) => author.name).join(", ")].filter(Boolean).join(" · ")}</bdi>
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {event.ids
                    .slice(0, 8)
                    .flatMap((id) => byId.get(id)?.thumb ?? [])
                    .map((thumb) => (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img key={thumb} src={thumb} alt="" className="h-16 w-16 rounded-[10px] object-cover" />
                    ))}
                </div>
                <NameDays lang={lang} day={event.key} />
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="mt-8">
        <YearlyDays
          lang={lang}
          kept={keptDays.map(({ id, title, month, day, kind }) => ({ id, title, month, day, kind }))}
          suggested={suggestedDays.map(({ id, title, month, day, kind, why }) => ({ id, title, month, day, kind, why }))}
          bornNote={born ? t.holidays.bornNote(nameFor(settings, lang)) : null}
        />
      </div>
    </div>
  );
}
