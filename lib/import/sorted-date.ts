/**
 * The date a waiting photo keeps after the AI has looked at it (app/import-actions.ts):
 * - a date that is already there stays, also for a photo of a photo (a print, a frame, a screen):
 *   it is the day it was taken. When the AI thinks the picture inside is from another year, that
 *   year is kept aside to ask about (insideYear), never put in by itself;
 * - a photo without a date gets the AI's estimate, as "around" that year.
 * A date the person set themselves, or one from a chat, is never replaced.
 */
export type WaitingDate = { date: string | null; approx: boolean; dateSource: string | null };

export function sortedDate(
  row: WaitingDate,
  answer: { reprint: boolean; estimatedYear: number | null } | undefined,
): WaitingDate & { reprint: boolean; insideYear: number | null } {
  const reprint = !!answer?.reprint && (row.dateSource === "camera" || row.dateSource === "name" || row.dateSource === null);
  const year = answer?.estimatedYear ?? null;
  if (!row.date && year) return { date: String(year), approx: true, dateSource: "ai", reprint, insideYear: null };
  const insideYear = reprint && row.date && year && String(year) !== row.date.slice(0, 4) ? year : null;
  return { ...row, reprint, insideYear };
}

/**
 * The AI's year an old photo keeps once it is a memory (app/import-actions.ts publishInbox), so the
 * family can be asked about it (lib/years.ts): the year beside its camera day, or the year it was put
 * on when it came without a date. None once someone gave the date, or for any other photo.
 */
export function keptInsideYear(row: { reprint: boolean; insideYear: number | null; dateSource: string | null }, year: number | null): number | null {
  if (!row.reprint) return null;
  return row.insideYear ?? (row.dateSource === "ai" ? year : null);
}
