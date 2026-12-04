import type { CalmCandidate, CalmGroup } from "@/lib/ai";
import type { TimeEvent } from "@/lib/events";

/**
 * The quiet selection: a few memories per year and event, chosen with care, which everyone sees
 * first when the place turns it on (settings.calmOn); the whole archive stays a tap away. Asked
 * for by the family, to have something modest. The AI suggests a few photos per event and per
 * year, an admin takes or leaves each; voice messages and anything else are added by hand only.
 */

/** This device's choice of what to see first: "calm" (the selection) or "all" (everything). */
export const VIEW_COOKIE = "memory_view";
export type View = "calm" | "all";

/**
 * Who sees what when the selection is on: an admin everything (the selection only when chosen on
 * the device); someone an admin let see everything ("full") the selection first, all the memories a
 * tap away; everyone else ("family") only the selection: no other page opens for them.
 */
export type CalmAccess = "admin" | "full" | "family";

/** Whether this viewer sees the selection first: only when the place has it on and something is in it. */
export function seesCalm(ready: boolean, access: CalmAccess, chosen: string | undefined): boolean {
  if (!ready) return false;
  if (access === "admin") return chosen === "calm";
  if (access === "full") return chosen !== "all";
  return true;
}

/** Whether this viewer sees nothing but the selection (and their own settings). */
export function onlyCalm(ready: boolean, access: CalmAccess): boolean {
  return ready && access === "family";
}

/**
 * Where a memory stands: "in" the selection; "suggested" (by the AI, or shared "for everyone" by
 * someone who is not an admin, for an admin to take); "out" (left out by an admin); "personal"
 * (shared as personal: only in the personal area, never suggested); none (not looked at yet).
 */
export type Calm = "suggested" | "in" | "out" | "personal";

/** Sharing: for everyone (the selection) or personal (the personal area: the sharer, admins and whoever sees everything). */
export type Where = "all" | "personal";

/** Whether the selection shows it: chosen, or words the family wrote that nobody kept personal or took out. */
export function inSelection(card: { calm: Calm | null; kind: string }): boolean {
  return card.calm === "in" || (card.kind === "story" && card.calm === null);
}

/** Who is looking, for seesMemory: an admin, someone who sees only the selection (`closed`), or neither. */
export type Reach = { id: string; admin: boolean; closed: boolean };

/**
 * Whether this viewer may see a memory and its files: the rule of a memory's own page
 * (app/m/[id]/page.tsx), for every other way in (a photo's address, an action called by its id).
 * An admin sees all; anyone their own and what is kept for them; nobody else a hidden one; and
 * someone who sees only the selection, only what it shows.
 */
export function seesMemory(
  reach: Reach,
  card: { authorId: string | null; hiddenAt: Date | null; onlyFor: string[] | null; calm: Calm | null; kind: string },
): boolean {
  if (reach.admin || card.authorId === reach.id || !!card.onlyFor?.includes(reach.id)) return true;
  if (card.hiddenAt) return false;
  return !reach.closed || inSelection(card);
}

/**
 * What sharing sets (the family asked for it): "personal" keeps it in the personal area; "for everyone"
 * puts words straight in, and an admin's photos, videos and voices too; anyone else's wait for an
 * admin to take them (suggested, with who shared them).
 */
export function calmForShare(where: Where, kind: string, admin: boolean): Calm {
  if (where === "personal") return "personal";
  return admin || kind === "story" ? "in" : "suggested";
}

/** Where a memory is now, for the choice on its page: for everyone, waiting for an admin, personal, or kept for a few. */
export function whereNow(card: { calm: Calm | null; kind: string; onlyFor: string[] | null }): "all" | "waiting" | "personal" | "only" {
  if (card.onlyFor?.length) return "only";
  if (inSelection(card)) return "all";
  if (card.calm === "suggested") return "waiting";
  return "personal";
}

/** A photo that could be suggested, with what the AI may read about it. */
export type CalmPhoto = {
  id: string;
  year: number | null;
  day: string | null;
  title: string | null;
  text: string;
  tags: string[];
  people: string[];
  hearts: number;
  comments: number;
  /** The AI's own earlier look at the picture (what it shows), when there is one. */
  look?: string | null;
};

/** The AI's few words why, in the reader's language: kept in all three (a JSON object), or as written before. */
export function calmWhyIn(raw: string | null, lang: "he" | "de" | "en"): string | null {
  if (!raw) return null;
  if (raw.startsWith("{")) {
    try {
      const parsed = JSON.parse(raw) as Partial<Record<"he" | "de" | "en", unknown>>;
      const text = [parsed[lang], parsed.en, parsed.de, parsed.he].find((value): value is string => typeof value === "string" && !!value.trim());
      if (text) return text.trim();
    } catch {
      // Written before, as plain words.
    }
  }
  return raw;
}

/** Keywords and words that mark a screenshot, a document or a message rather than a moment. */
const NOT_A_MOMENT = /screen ?shot|bildschirm|dokument|document|chat|nachricht|message|text|quittung|rechnung|receipt|ticket|צילום מסך|מסמך|הודעה/i;

/** A selfie: often the two of them, or him, close and smiling. */
const SELFIE = /selfie|סלפי/i;
/** A trip: travels, nature, the sea, the mountains, a city away. */
const TRIP = /\b(trip|travel|journey|vacation|holiday|hike|hiking|beach|sea|ocean|mountains?|lake|island|road ?trip|reise|urlaub|ausflug|wandern|wanderung|strand|meer|berge?|insel)\b|טיול|חופשה|חוף|אגם|נסיעה/i;

/** The first word of a name, to find the chooser among the people named ("Lena" in "Lena Weber"). */
const firstWord = (name: string) => name.trim().split(/\s+/)[0]?.toLowerCase() ?? "";

/**
 * How likely a photo is a good one to offer: people named, hearts, comments, words; more for a
 * selfie, for the person remembered in it (`subject`: their card's names, app/subject-actions.ts),
 * for the chooser in it with them (`favour`: the chooser's name), and for a trip; less for a
 * screenshot or a document.
 */
export function calmScore(photo: CalmPhoto, favour: string[] = [], subject: string[] = []): number {
  const words = `${photo.title ?? ""} ${photo.text} ${photo.tags.join(" ")} ${photo.look ?? ""}`;
  const wanted = new Set(favour.map(firstWord).filter(Boolean));
  const together = photo.people.some((name) => wanted.has(firstWord(name)));
  const them = new Set(subject.map((name) => name.trim().toLowerCase()).filter(Boolean));
  const shown = photo.people.some((name) => them.has(name.trim().toLowerCase()));
  return (
    photo.people.length * 2 +
    photo.hearts * 2 +
    photo.comments +
    (photo.title || photo.text.trim() ? 1 : 0) +
    (SELFIE.test(words) ? 4 : 0) +
    (together ? 4 : 0) +
    (shown ? 3 : 0) +
    (TRIP.test(words) ? 2 : 0) -
    (NOT_A_MOMENT.test(words) ? 6 : 0)
  );
}

/** How many to choose from a group of this size: an event 1 to 6, the rest of a year 1 to 10. */
export function calmPick(size: number, event: boolean): number {
  if (event) return size >= 40 ? 6 : size >= 20 ? 5 : size >= 10 ? 4 : size >= 5 ? 3 : size >= 2 ? 2 : 1;
  if (size < 2) return 1;
  return Math.max(2, Math.min(10, Math.round(size / 8)));
}

/**
 * A year's groups for the AI: each event that starts in it, then the rest of the year, each with
 * its best photos by calmScore (at most 20 for an event, 36 for the rest) and how many to pick.
 */
export function calmGroups(
  year: number,
  photos: CalmPhoto[],
  events: TimeEvent[],
  keptName: (event: TimeEvent) => string | null,
  favour: string[] = [],
  subject: string[] = [],
): CalmGroup[] {
  const inYear = photos.filter((photo) => photo.year === year);
  if (inYear.length === 0) return [];
  const byId = new Map(inYear.map((photo) => [photo.id, photo]));
  const used = new Set<string>();
  const candidate = (photo: CalmPhoto): CalmCandidate => ({
    id: photo.id,
    day: photo.day,
    people: photo.people,
    words: [photo.title, photo.text].filter((part) => part?.trim()).join(" · "),
    tags: photo.tags,
    hearts: photo.hearts,
    look: photo.look?.replace(/\s+/g, " ").trim().slice(0, 240) || null,
  });
  const best = (list: CalmPhoto[], most: number) => [...list].sort((a, b) => calmScore(b, favour, subject) - calmScore(a, favour, subject)).slice(0, most);
  const groups: CalmGroup[] = [];
  for (const event of events) {
    const members = event.ids.flatMap((id) => byId.get(id) ?? []);
    if (members.length === 0) continue;
    for (const photo of members) used.add(photo.id);
    groups.push({
      key: `event:${event.key}`,
      name: keptName(event),
      days: event.from === event.to ? event.from : `${event.from} – ${event.to}`,
      pick: calmPick(event.ids.length, true),
      candidates: best(members, 20).map(candidate),
    });
  }
  const rest = inYear.filter((photo) => !used.has(photo.id));
  if (rest.length > 0) groups.push({ key: `year:${year}`, name: null, days: String(year), pick: calmPick(rest.length, false), candidates: best(rest, 36).map(candidate) });
  return groups;
}
