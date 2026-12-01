/**
 * The date a waiting photo keeps after the AI has looked at it (app/import-actions.ts):
 * - a date that is already there stays, unless the photo is a photo of a photo (a print, a frame,
 *   a screen): then the camera's or the file's date is only the day it was photographed again, so
 *   it gives way to the AI's estimate of the picture inside, or to no date;
 * - a photo without a date gets the AI's estimate, as "around" that year.
 * A date the person set themselves, or one from a chat, is never replaced.
 */
export type WaitingDate = { date: string | null; approx: boolean; dateSource: string | null };

export function sortedDate(row: WaitingDate, answer: { reprint: boolean; estimatedYear: number | null } | undefined): WaitingDate & { reprint: boolean } {
  const reprint = !!answer?.reprint && (row.dateSource === "camera" || row.dateSource === "name" || row.dateSource === null);
  const year = answer?.estimatedYear ? String(answer.estimatedYear) : null;
  if (reprint) return year ? { date: year, approx: true, dateSource: "ai", reprint } : { date: null, approx: false, dateSource: null, reprint };
  if (!row.date && year) return { date: year, approx: true, dateSource: "ai", reprint: false };
  return { ...row, reprint: false };
}
