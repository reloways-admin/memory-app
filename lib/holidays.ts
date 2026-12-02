/**
 * Days that come back every year: the holidays a family keeps (Christian and German, Jewish,
 * Muslim: the family chooses which) and its own days (a birthday, the day two people met). Photos
 * taken on them are suggested as one named group on "To review" ("Christmas 2025", "Ruth's
 * birthday 2025"), and a member says yes, changes the name, or says no. Kept, the group shows with
 * that name on the timeline (lib/events.ts).
 * The Jewish and Muslim dates come from the calendars the browser and the server already know
 * (Intl). No database and no network here (tested).
 */
import type { Lang } from "@/lib/dates";

export const HOLIDAY_SETS = ["christian", "jewish", "muslim"] as const;
export type HolidaySet = (typeof HOLIDAY_SETS)[number];
/** Until a family chooses, the German and Christian holidays. */
export const DEFAULT_SETS: HolidaySet[] = ["christian"];

type Names = Record<Lang, string>;

/** One holiday in one year: its days ("YYYY-MM-DD", both included) and its name in each language. */
export type Holiday = {
  /** Stable for the holiday and the year it starts in: "christmas:2025-12-24". */
  key: string;
  id: string;
  set: HolidaySet | "own";
  from: string;
  to: string;
  names: Names;
};

/** A family's own day that comes back every year. */
export type YearlyDay = {
  id: string;
  title: string;
  month: number;
  day: number;
  kind: "birthday" | "anniversary" | "other";
  /** The title in each language, when it is known in each (the remembered person's birthday). */
  names?: Names;
};

const NAMES: Record<string, Names> = {
  new_year: { de: "Silvester", en: "New Year's Eve", he: "סילבסטר" },
  valentine: { de: "Valentinstag", en: "Valentine's Day", he: "ולנטיין" },
  easter: { de: "Ostern", en: "Easter", he: "פסחא" },
  may_day: { de: "1. Mai", en: "May Day", he: "האחד במאי" },
  ascension: { de: "Himmelfahrt", en: "Ascension Day", he: "חג העלייה" },
  pentecost: { de: "Pfingsten", en: "Pentecost", he: "חג השבועות הנוצרי" },
  unity: { de: "Tag der Deutschen Einheit", en: "German Unity Day", he: "יום האחדות הגרמנית" },
  nikolaus: { de: "Nikolaus", en: "St Nicholas' Day", he: "יום ניקולאוס" },
  christmas: { de: "Weihnachten", en: "Christmas", he: "חג המולד" },
  rosh_hashana: { de: "Rosch ha-Schana", en: "Rosh Hashanah", he: "ראש השנה" },
  yom_kippur: { de: "Jom Kippur", en: "Yom Kippur", he: "יום כיפור" },
  sukkot: { de: "Sukkot", en: "Sukkot", he: "סוכות" },
  hanukkah: { de: "Chanukka", en: "Hanukkah", he: "חנוכה" },
  purim: { de: "Purim", en: "Purim", he: "פורים" },
  pesach: { de: "Pessach", en: "Passover", he: "פסח" },
  shavuot: { de: "Schawuot", en: "Shavuot", he: "שבועות" },
  eid_fitr: { de: "Zuckerfest", en: "Eid al-Fitr", he: "עיד אל-פיטר" },
  eid_adha: { de: "Opferfest", en: "Eid al-Adha", he: "עיד אל-אדחא" },
};

const DAY = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (time: number) => new Date(time).toISOString().slice(0, 10);
const at = (year: number, month: number, day: number) => Date.UTC(year, month - 1, day);

/** Easter Sunday (Gregorian), by the anonymous Gregorian computus. */
export function easter(year: number): string {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return `${year}-${pad(month)}-${pad(day)}`;
}

function span(id: string, set: Holiday["set"], from: number, days: number): Holiday {
  return { key: `${id}:${iso(from)}`, id, set, from: iso(from), to: iso(from + (days - 1) * DAY), names: NAMES[id] };
}

function christian(year: number): Holiday[] {
  const sunday = Date.parse(`${easter(year)}T00:00:00Z`);
  return [
    span("valentine", "christian", at(year, 2, 14), 1),
    span("easter", "christian", sunday - 2 * DAY, 4),
    span("may_day", "christian", at(year, 5, 1), 1),
    span("ascension", "christian", sunday + 39 * DAY, 1),
    span("pentecost", "christian", sunday + 49 * DAY, 2),
    span("unity", "christian", at(year, 10, 3), 1),
    span("nikolaus", "christian", at(year, 12, 6), 1),
    span("christmas", "christian", at(year, 12, 24), 3),
    span("new_year", "christian", at(year, 12, 31), 2),
  ];
}

/** A calendar's day and month for each day of the year (and a little around it), by Intl. */
function calendarDays(year: number, calendar: string): { time: number; day: number; month: string }[] {
  let format: Intl.DateTimeFormat;
  try {
    format = new Intl.DateTimeFormat(`en-u-ca-${calendar}`, { timeZone: "UTC", day: "numeric", month: "long" });
  } catch {
    return [];
  }
  const out: { time: number; day: number; month: string }[] = [];
  // One day past the year's end: a holiday whose evening before is 31 December.
  for (let time = at(year, 1, 1) - 3 * DAY; time <= at(year, 12, 31) + DAY; time += DAY) {
    const parts = format.formatToParts(new Date(time + DAY / 2));
    const month = parts.find((part) => part.type === "month")?.value ?? "";
    const day = Number(parts.find((part) => part.type === "day")?.value);
    out.push({ time, day, month });
  }
  return out;
}

/** Holidays by another calendar: [id, its month(s), its first day, how many days, whether the evening before belongs to it]. */
const JEWISH: [string, string[], number, number, boolean][] = [
  ["rosh_hashana", ["Tishri"], 1, 2, true],
  ["yom_kippur", ["Tishri"], 10, 1, true],
  ["sukkot", ["Tishri"], 15, 9, true],
  ["hanukkah", ["Kislev"], 25, 8, true],
  ["purim", ["Adar", "Adar II"], 14, 1, true],
  ["pesach", ["Nisan"], 15, 8, true],
  ["shavuot", ["Sivan"], 6, 2, true],
];
const MUSLIM: [string, string[], number, number, boolean][] = [
  ["eid_fitr", ["Shawwal"], 1, 3, false],
  ["eid_adha", ["Dhuʻl-Hijjah", "Dhu'l-Hijjah", "Dhul-Hijjah"], 10, 4, false],
];

function byCalendar(year: number, calendar: string, set: HolidaySet, list: typeof JEWISH): Holiday[] {
  const days = calendarDays(year, calendar);
  const out: Holiday[] = [];
  for (const [id, months, first, length, eve] of list) {
    for (const entry of days) {
      if (entry.day !== first || !months.includes(entry.month)) continue;
      const from = entry.time - (eve ? DAY : 0);
      if (new Date(from).getUTCFullYear() !== year) continue;
      out.push(span(id, set, from, length + (eve ? 1 : 0)));
    }
  }
  return out;
}

/** The holidays of these sets that start in this year. */
export function holidaysIn(year: number, sets: readonly HolidaySet[] = DEFAULT_SETS): Holiday[] {
  const out: Holiday[] = [];
  if (sets.includes("christian")) out.push(...christian(year));
  if (sets.includes("jewish")) out.push(...byCalendar(year, "hebrew", "jewish", JEWISH));
  if (sets.includes("muslim")) out.push(...byCalendar(year, "islamic-umalqura", "muslim", MUSLIM));
  return out.sort((a, b) => a.from.localeCompare(b.from));
}

/** A family's own day in one year, as a one-day holiday (29 February: 28 February in other years). */
export function ownDayIn(year: number, own: YearlyDay): Holiday {
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const day = own.month === 2 && own.day === 29 && !leap ? 28 : own.day;
  const from = `${year}-${pad(own.month)}-${pad(day)}`;
  return { key: `own-${own.id}:${from}`, id: `own-${own.id}`, set: "own", from, to: from, names: own.names ?? { de: own.title, en: own.title, he: own.title } };
}

/** "Christmas 2025", "Ruth's birthday 2025": a name to keep or change. */
export function holidayName(holiday: Holiday, lang: Lang): string {
  return `${holiday.names[lang]} ${holiday.from.slice(0, 4)}`;
}

export type HolidayGroup = {
  holiday: Holiday;
  /** The first day that has photos: the name is kept under it. */
  first: string;
  ids: string[];
};

/**
 * The holidays and own days that have photos among these: at least three photos for a holiday,
 * one for a family's own day. Photos on days already kept otherwise (a trip away, a group with a
 * name) are left to that.
 */
export function holidayGroups(
  items: { id: string; day: string | null }[],
  options: { sets: readonly HolidaySet[]; own?: YearlyDay[]; taken?: (day: string) => boolean },
): HolidayGroup[] {
  const dated = items.filter((item): item is { id: string; day: string } => !!item.day && /^\d{4}-\d{2}-\d{2}$/.test(item.day)).sort((a, b) => a.day.localeCompare(b.day));
  if (dated.length === 0) return [];
  const years = [...new Set(dated.map((item) => Number(item.day.slice(0, 4))))];
  const holidays = years.flatMap((year) => [...holidaysIn(year, options.sets), ...(options.own ?? []).map((own) => ownDayIn(year, own))]);
  // New Year's Eve runs into the next year; a Jewish holiday may start late in the year before.
  for (const year of years) for (const holiday of holidaysIn(year - 1, options.sets)) if (holiday.to.slice(0, 4) === String(year)) holidays.push(holiday);
  const out: HolidayGroup[] = [];
  const seen = new Set<string>();
  for (const holiday of holidays.sort((a, b) => a.from.localeCompare(b.from))) {
    if (seen.has(holiday.key)) continue;
    seen.add(holiday.key);
    const on = dated.filter((item) => item.day >= holiday.from && item.day <= holiday.to && !options.taken?.(item.day));
    if (on.length < (holiday.set === "own" ? 1 : 3)) continue;
    out.push({ holiday, first: on[0].day, ids: on.map((item) => item.id) });
  }
  return out;
}

/** "Klaus' Geburtstag", "Ruths Geburtstag", "Ruth's birthday", "יום ההולדת של רות". */
export function birthdayOf(names: Names): Names {
  const de = /[sßxz]$/i.test(names.de) ? `${names.de}' Geburtstag` : `${names.de}s Geburtstag`;
  return { de, en: `${names.en}'s birthday`, he: `יום ההולדת של ${names.he}` };
}

/** "YYYY-MM-DD" or a date written as the family wrote it ("7.5.1987"): its month and day, if it has both. */
export function monthAndDay(value: string | null | undefined): { month: number; day: number } | null {
  if (!value) return null;
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(value.trim());
  if (m) return valid(Number(m[2]), Number(m[3]));
  m = /^(\d{1,2})[./](\d{1,2})[./](\d{2,4})$/.exec(value.trim());
  if (m) return valid(Number(m[2]), Number(m[1]));
  return null;
}

function valid(month: number, day: number) {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 ? { month, day } : null;
}
