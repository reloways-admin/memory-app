/**
 * A memory's date, as exact as the family knows it: a day, a month, a year (maybe "around"),
 * or none. Kept as numbers (year, month, day) so the timeline groups by them.
 */
export type Precision = "day" | "month" | "year" | "none";

export type DateParts = {
  precision: Precision;
  approx: boolean;
  year: number | null;
  month: number | null;
  day: number | null;
};

export const NO_DATE: DateParts = { precision: "none", approx: false, year: null, month: null, day: null };

/**
 * The family's clock. When something was written (a story, a note, a comment) is shown by the day
 * where the family lives, not by the server's clock (UTC): a letter saved just after midnight
 * belongs to the new day. Another family sets its own place here.
 */
export const SITE_TIME_ZONE = "Europe/Berlin";

const MIN_YEAR = 1800;

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

/**
 * Reads "2014", "2014-03" or "2014-03-12" (what a date field holds). Anything else, or a date
 * after `today`, is no date. "~" in front, or `approx`, marks a year as "around".
 */
export function parseDate(value: string | null | undefined, approx = false, today = new Date()): DateParts {
  const text = (value ?? "").trim();
  const around = approx || text.startsWith("~");
  const match = /^~?\s*(\d{4})(?:-(\d{1,2})(?:-(\d{1,2}))?)?$/.exec(text);
  if (!match) return NO_DATE;
  const year = Number(match[1]);
  const month = match[2] ? Number(match[2]) : null;
  const day = match[3] ? Number(match[3]) : null;
  if (year < MIN_YEAR || year > today.getFullYear()) return NO_DATE;
  if (month !== null && (month < 1 || month > 12)) return NO_DATE;
  if (day !== null && month !== null && (day < 1 || day > daysIn(year, month))) return NO_DATE;
  if (day !== null && month !== null) return { precision: "day", approx: false, year, month, day };
  if (month !== null) return { precision: "month", approx: false, year, month, day: null };
  return { precision: "year", approx: around, year, month: null, day: null };
}

/** The value a date field shows: "2014-03-12", "2014-03", "2014" or "". */
export function dateValue(parts: Pick<DateParts, "year" | "month" | "day" | "precision">): string {
  if (parts.precision === "none" || parts.year === null) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  if (parts.precision === "year" || parts.month === null) return String(parts.year);
  if (parts.precision === "month" || parts.day === null) return `${parts.year}-${pad(parts.month)}`;
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** The date a camera wrote (its own clock, no time zone), as day parts. */
export function fromCameraDate(date: Date): DateParts {
  return {
    precision: "day",
    approx: false,
    year: date.getFullYear(),
    month: date.getMonth() + 1,
    day: date.getDate(),
  };
}

export type Lang = "he" | "de" | "en";

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };

const AROUND: Record<Lang, string> = { he: "בערך", de: "um", en: "around" };

export function monthName(month: number, lang: Lang, style: "long" | "short" = "long"): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { month: style, timeZone: "UTC" }).format(
    new Date(Date.UTC(2000, month - 1, 1)),
  );
}

export function weekdayName(year: number, month: number, day: number, lang: Lang): string {
  return new Intl.DateTimeFormat(LOCALE[lang], { weekday: "long", timeZone: "UTC" }).format(
    new Date(Date.UTC(year, month - 1, day)),
  );
}

/** "12 March 2014", "March 2014", "2014", "around 2014", or null when there is no date. */
export function formatDate(parts: Pick<DateParts, "precision" | "approx" | "year" | "month" | "day">, lang: Lang): string | null {
  if (parts.precision === "none" || parts.year === null) return null;
  const locale = LOCALE[lang];
  if (parts.precision === "day" && parts.month !== null && parts.day !== null) {
    return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(
      new Date(Date.UTC(parts.year, parts.month - 1, parts.day)),
    );
  }
  if (parts.precision === "month" && parts.month !== null) {
    return new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(
      new Date(Date.UTC(parts.year, parts.month - 1, 1)),
    );
  }
  return parts.approx ? `${AROUND[lang]} ${parts.year}` : String(parts.year);
}

/**
 * "12–18 August", "30 August – 2 September" or "3 May" for days given as "YYYY-MM-DD". The spaces
 * around the dash are plain ones: the server's and the browser's date libraries put different
 * thin spaces there, and a page that reads differently in the browser is drawn again from scratch.
 */
export function formatDayRange(from: string, to: string, lang: Lang): string {
  const format = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "long", timeZone: "UTC" });
  const start = new Date(`${from}T00:00:00Z`);
  const text = from === to ? format.format(start) : format.formatRange(start, new Date(`${to}T00:00:00Z`));
  return text.replace(/[\u2009\u202f\u00a0]/g, " ");
}

/** "1961 – 2025" from the settings' free-text dates; null if neither is a date. */
export function lifeSpan(born: string | null, died: string | null): string | null {
  const b = parseDate(born).year;
  const d = parseDate(died).year;
  if (b === null && d === null) return null;
  return `${b ?? "?"} – ${d ?? ""}`.trim();
}

/** The age in a year, when the birth year is known. */
export function ageIn(year: number, born: string | null): number | null {
  const b = parseDate(born).year;
  if (b === null || year < b) return null;
  return year - b;
}

/** The decades to pick a date from: from the one someone was born in (or 1940) to now. */
export function decadesFrom(born: string | null | undefined, now = new Date().getFullYear()): number[] {
  const year = Number(/\d{4}/.exec(born ?? "")?.[0]);
  const first = Number.isFinite(year) && year >= 1850 ? Math.floor(year / 10) * 10 : 1940;
  const list: number[] = [];
  for (let decade = first; decade <= now; decade += 10) list.push(decade);
  return list;
}
