/**
 * A year someone in the family gave when asked (lib/years.ts) is shown as theirs («the year from
 * Lena», memories.yearBy) only while it is still their year: once anyone puts a date by hand, it is
 * that person's date, and the name goes (app/actions.ts updateMemory, fillMemory; app/link-actions.ts).
 * No database here (tested).
 */
type DateParts = { precision: string; approx: boolean; year: number | null; month: number | null; day: number | null };

/** Whether a date put by hand differs from the one the memory has. */
export function dateMoved(before: DateParts, after: DateParts): boolean {
  return before.precision !== after.precision || before.approx !== after.approx || before.year !== after.year || before.month !== after.month || before.day !== after.day;
}

/**
 * Whether «the year from …» still fits the memory's date: an answer puts a year "about" that year
 * (precision "year"). A date with a month or a day was put by hand afterwards (also before the name
 * went with such edits: 2026-12-08), so it is not theirs.
 */
export function yearByShown(date: { precision: string }): boolean {
  return date.precision === "year";
}

/** On the family's answers: the date the photo has now, when someone changed it after the answer; else null. */
export function changedLater<T extends DateParts>(answerYear: number, now: T): T | null {
  return now.precision !== "year" || now.year !== answerYear ? now : null;
}

/**
 * What to call a photo in a list: its title, or else the first line of its words (many photos have
 * words and no title), cut to a line. Null when it has neither.
 */
export function photoName(card: { title: string | null; text: string }): string | null {
  const title = card.title?.trim();
  if (title) return title;
  const line = card.text.split("\n").map((part) => part.trim()).find(Boolean);
  if (!line) return null;
  return line.length > 80 ? `${line.slice(0, 79).trimEnd()}…` : line;
}
