/**
 * The name a photo gets when someone downloads it (components/PhotoViewer.tsx): its date as far as
 * it is known, then its title, so downloads sort by time and say what they are
 * ("1979-06-14 Am Meer.jpg"). Characters a file name cannot hold become spaces; with
 * neither date nor title, the memory's id. No database here (tested).
 */
export function downloadName(memory: {
  id: string;
  title: string | null;
  precision: "day" | "month" | "year" | "none";
  year: number | null;
  month: number | null;
  day: number | null;
  fullPath: string | null;
}): string {
  const pad = (n: number | null) => String(n ?? 1).padStart(2, "0");
  const date =
    memory.year === null || memory.precision === "none"
      ? ""
      : memory.precision === "year"
        ? String(memory.year)
        : memory.precision === "month"
          ? `${memory.year}-${pad(memory.month)}`
          : `${memory.year}-${pad(memory.month)}-${pad(memory.day)}`;
  const name = [date, memory.title ?? ""]
    .join(" ")
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 90)
    .trim();
  const ext = /\.([a-z0-9]{2,5})$/i.exec(memory.fullPath ?? "")?.[1]?.toLowerCase() ?? "jpg";
  return `${name || memory.id}.${ext}`;
}
