import { and, desc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { eventTitles, holidaySkips, yearlyDays } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { formatDayRange, type Lang } from "@/lib/dates";
import { birthdayOf, DEFAULT_SETS, HOLIDAY_SETS, holidayGroups, holidayName, monthAndDay, type HolidaySet, type YearlyDay } from "@/lib/holidays";
import { nameFor } from "@/lib/names";

type SettingsLike = { name: string; names: Partial<Record<Lang, string>>; born: string | null; holidaySets?: string[] | null };

/** The holidays this family keeps: as an admin chose, or the German and Christian ones. */
export function holidaySetsOf(settings: SettingsLike | null | undefined): HolidaySet[] {
  const chosen = settings?.holidaySets?.filter((set): set is HolidaySet => (HOLIDAY_SETS as readonly string[]).includes(set));
  return chosen ?? DEFAULT_SETS;
}

/** The family's own days that are kept, with the remembered person's birthday when their birth date is known. */
export async function ownDaysOf(db: Db, settings: SettingsLike | null | undefined): Promise<YearlyDay[]> {
  const rows = await db.select().from(yearlyDays).where(eq(yearlyDays.status, "kept")).limit(200);
  const own: YearlyDay[] = rows.map((row) => ({ id: row.id, title: row.title, month: row.month, day: row.day, kind: row.kind as YearlyDay["kind"] }));
  const born = monthAndDay(settings?.born);
  if (settings && born) {
    const names = { he: nameFor(settings, "he"), de: nameFor(settings, "de"), en: nameFor(settings, "en") };
    own.unshift({ id: "born", title: birthdayOf(names).en, month: born.month, day: born.day, kind: "birthday", names: birthdayOf(names) });
  }
  return own;
}

/** A holiday or own day with photos, as "To review" and /help/days show it (components/import/HolidaysSection.tsx). */
export type HolidaySuggestion = {
  /** The holiday in its year: "christmas:2025-12-24", "own-born:2025-05-07". */
  key: string;
  /** The first day with photos (the name is kept under it), and the holiday's last day. */
  first: string;
  until: string;
  set: HolidaySet | "own";
  range: string;
  count: number;
  thumbs: string[];
  /** All its photos, so "To review" can show each with ✓ / ✗ (components/import/HolidaysSection.tsx). */
  ids: string[];
  suggested: string;
  /** Its name, once a member kept it. */
  saved: string | null;
};

/**
 * The holidays and own days among these photos, with a name to keep or change: those a member
 * kept (with their name, when `withSaved`), never those a member said "not this" to.
 */
export async function holidaySuggestions(
  db: Db,
  settings: SettingsLike | null | undefined,
  photos: { id: string; day: string | null; thumb: string | null }[],
  options: { lang: Lang; taken?: (day: string) => boolean; withSaved: boolean },
): Promise<HolidaySuggestion[]> {
  const [own, skipped, kept] = await Promise.all([
    ownDaysOf(db, settings),
    db.select({ key: holidaySkips.key }).from(holidaySkips),
    db.select({ day: eventTitles.day, title: eventTitles.title, names: eventTitles.names, until: eventTitles.until }).from(eventTitles).where(eq(eventTitles.kind, "holiday")),
  ]);
  const skip = new Set(skipped.map((row) => row.key));
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  return holidayGroups(photos, { sets: holidaySetsOf(settings), own, taken: options.taken }).flatMap((group) => {
    const { holiday } = group;
    if (skip.has(holiday.key)) return [];
    const mark = kept.find((row) => row.day >= holiday.from && row.day <= holiday.to);
    if (mark && !options.withSaved) return [];
    return [
      {
        key: holiday.key,
        first: mark?.day ?? group.first,
        until: holiday.to,
        set: holiday.set,
        range: formatDayRange(group.first, holiday.to, options.lang),
        count: group.ids.length,
        thumbs: group.ids.slice(0, 6).flatMap((id) => byId.get(id)?.thumb ?? []),
        ids: group.ids,
        suggested: holidayName(holiday, options.lang),
        saved: mark ? mark.names?.[options.lang] || mark.title : null,
      },
    ];
  });
}

/** Own days a chat suggested, waiting for a member's yes (/help/days). */
export async function suggestedYearlyDays(db: Db) {
  return db.select().from(yearlyDays).where(and(eq(yearlyDays.status, "suggested"))).orderBy(desc(yearlyDays.createdAt)).limit(50);
}

/** The family's own days, as members kept them (/help/days). */
export async function keptYearlyDays(db: Db) {
  return db.select().from(yearlyDays).where(eq(yearlyDays.status, "kept")).orderBy(yearlyDays.month, yearlyDays.day).limit(200);
}

/**
 * Days a chat shows coming back every year (lib/ai findChatMoments): suggested for a member's
 * yes, once each (the same month, day and title are not suggested twice).
 */
export async function suggestYearlyDays(db: Db, memberId: string, days: { day: string; title: string; kind: "birthday" | "anniversary" | "other"; why: string }[]): Promise<number> {
  if (days.length === 0) return 0;
  const existing = await db.select({ month: yearlyDays.month, day: yearlyDays.day, kind: yearlyDays.kind }).from(yearlyDays);
  let added = 0;
  for (const item of days) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(item.day)) continue;
    const month = Number(item.day.slice(5, 7));
    const day = Number(item.day.slice(8, 10));
    if (existing.some((row) => row.month === month && row.day === day && row.kind === item.kind)) continue;
    await db.insert(yearlyDays).values({ id: newId(), title: item.title.slice(0, 60), month, day, kind: item.kind, status: "suggested", source: "chat", why: item.why.slice(0, 300) || null, addedBy: memberId });
    existing.push({ month, day, kind: item.kind });
    added++;
  }
  return added;
}
