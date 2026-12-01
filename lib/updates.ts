import { z } from "zod";
import pkg from "../package.json";
import type { Lang } from "@/lib/dates";

/**
 * New versions of the app. Each place runs its own copy (a GitHub fork, deployed by Vercel), so a
 * new version reaches it only when its admin brings it in. Manage reads the original's public
 * `updates.json` (nothing is sent with it) and, when it lists a newer version, says what changed
 * and how to update: "Sync fork" on GitHub, after which Vercel builds the new version by itself.
 */

/** This copy's version. A push that changes the app raises it and adds it to updates.json. */
export const APP_VERSION: string = pkg.version;

/** Where the original code lives. `UPDATES_FROM=owner/repo` follows another copy instead. */
export const SOURCE_REPO = "reloways-admin/memory-app";

function sourceRepo(env: Record<string, string | undefined>): string {
  const own = env.UPDATES_FROM?.trim();
  return own && /^[\w.-]+\/[\w.-]+$/.test(own) ? own : SOURCE_REPO;
}

const releaseSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  date: z.string().max(20),
  notes: z.object({
    he: z.array(z.string().max(300)).max(12).optional(),
    de: z.array(z.string().max(300)).max(12).optional(),
    en: z.array(z.string().max(300)).max(12).optional(),
  }),
});
export type Release = z.infer<typeof releaseSchema>;

/** -1, 0 or 1, comparing "1.2.10" and "1.2.9" by number, part by part. */
export function compareVersions(a: string, b: string): number {
  const left = a.split(".").map(Number);
  const right = b.split(".").map(Number);
  for (let i = 0; i < Math.max(left.length, right.length); i++) {
    const diff = (left[i] || 0) - (right[i] || 0);
    if (diff) return diff > 0 ? 1 : -1;
  }
  return 0;
}

/** The versions in a release list that are newer than `current`, newest first. Bad entries are skipped. */
export function newerReleases(list: unknown, current: string): Release[] {
  const entries = Array.isArray(list) ? list : z.object({ versions: z.array(z.unknown()) }).safeParse(list).data?.versions ?? [];
  return entries
    .map((entry) => releaseSchema.safeParse(entry).data)
    .filter((release): release is Release => !!release && compareVersions(release.version, current) > 0)
    .sort((a, b) => compareVersions(b.version, a.version));
}

/** A release's lines in the reader's language, else English, else whatever it has. */
export function notesIn(release: Release, lang: Lang): string[] {
  return release.notes[lang] ?? release.notes.en ?? release.notes.he ?? release.notes.de ?? [];
}

export type UpdateWay =
  | { kind: "fork"; url: string } // a GitHub copy deployed by Vercel: "Sync fork" there
  | { kind: "git"; command: string } // anywhere else: pull from the original by hand
  | { kind: "source" }; // this is the original itself: nothing to bring in

/** How this copy takes a new version, from what Vercel tells the running app about its Git source. */
export function updateWay(env: Record<string, string | undefined>): UpdateWay {
  const source = sourceRepo(env);
  const owner = env.VERCEL_GIT_REPO_OWNER;
  const slug = env.VERCEL_GIT_REPO_SLUG;
  if (env.VERCEL_GIT_PROVIDER === "github" && owner && slug) {
    if (`${owner}/${slug}`.toLowerCase() === source.toLowerCase()) return { kind: "source" };
    return { kind: "fork", url: `https://github.com/${encodeURIComponent(owner)}/${encodeURIComponent(slug)}` };
  }
  return { kind: "git", command: `git pull https://github.com/${source} main` };
}

/**
 * The versions this copy hasn't got yet, read from the original's updates.json (at most every few
 * hours, a few seconds at most). Null when the check is off, it is the original, or GitHub can't be
 * reached: Manage then just shows nothing.
 */
export async function pendingUpdates(env: Record<string, string | undefined> = process.env) {
  if (env.UPDATE_CHECK === "off") return null;
  const way = updateWay(env);
  if (way.kind === "source") return null;
  try {
    const response = await fetch(`https://raw.githubusercontent.com/${sourceRepo(env)}/main/updates.json`, {
      next: { revalidate: 6 * 60 * 60 },
      signal: AbortSignal.timeout(4000),
    });
    if (!response.ok) return null;
    const releases = newerReleases(await response.json(), APP_VERSION);
    return releases.length ? { releases, way } : null;
  } catch {
    return null;
  }
}
