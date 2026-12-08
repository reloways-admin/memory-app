import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { after } from "next/server";
import { getDb, type Db } from "@/lib/db/client";
import { members, people, places } from "@/lib/db/schema";
import { aiEnabled, localizeNames, translateBatch } from "@/lib/ai";
import type { Lang } from "@/lib/dates";
import { LANGS } from "@/lib/i18n/messages";
import { cachedTranslations, refKey, translateMissing, type TextRef } from "@/lib/translate";

/**
 * Translating without anyone waiting: right after a text is saved, into all three languages;
 * and when someone reads a text that has no translation in their language yet, for the next
 * time. Runs after the answer has gone out (next/server `after`). Failures are only logged
 * (never the texts themselves): the original always shows, and the next reader tries again.
 */
export function translateLater(refs: TextRef[], memberId: string | null, langs: readonly Lang[] = LANGS): void {
  if (refs.length === 0 || !aiEnabled()) return;
  after(async () => {
    const db = await getDb();
    for (const lang of langs) {
      try {
        await translateMissing(db, refs, lang, (items, target, personName) => translateBatch(db, items, target, personName, memberId));
      } catch (error) {
        console.error(`[translate] ${lang}: ${error instanceof Error ? error.message : "failed"}`);
      }
    }
  });
}

/**
 * For a page: the translations already kept in the reader's language (a text already in that
 * language maps to itself). Whatever is still missing is made after the page has gone out, into
 * all three languages.
 */
export async function keptTranslations(
  db: Db,
  refs: TextRef[],
  lang: Lang,
  memberId: string | null,
  /** Texts the caller already holds, by refKey (lib/translate.ts cardSources): not read again. */
  known?: Map<string, string>,
): Promise<Record<string, string>> {
  if (refs.length === 0) return {};
  const kept = await cachedTranslations(db, refs, lang, known);
  // Made for the next reader, in all three languages: a translation is always kept in he, de and en.
  // Each missing text is asked for at most once in a while on this server, so pages read while a long
  // run is still translating don't pay for the same texts again (it happened: 2026-12-07).
  const now = Date.now();
  const missing = refs.filter((ref) => {
    const key = refKey(ref);
    if (kept.has(key) || now - (askedForReaders.get(key) ?? 0) < ASK_AGAIN_AFTER) return false;
    askedForReaders.set(key, now);
    return true;
  });
  if (askedForReaders.size > 50_000) askedForReaders.clear();
  translateLater(missing, memberId);
  return Object.fromEntries(kept);
}

/** When a page last asked for each missing translation on this server (keptTranslations). */
const askedForReaders = new Map<string, number>();
/** A missing translation a page asked for is asked again only after this long (a run may still be making it). */
const ASK_AGAIN_AFTER = 30 * 60_000;

let lastNamesRun = 0;

/**
 * People and places without their names in each language get them from the AI, a few dozen at a
 * time, after the answer has gone out: right away when one is added or renamed (`now`), and for
 * older ones from any page, at most every ten minutes per server. A name fixed by hand, or
 * changed meanwhile, is never overwritten.
 */
export function namesLater(memberId: string | null, now = true): void {
  if (!aiEnabled()) return;
  if (!now && Date.now() - lastNamesRun < 10 * 60_000) return;
  lastNamesRun = Date.now();
  after(async () => {
    try {
      const db = await getDb();
      // Members too: whoever wrote a note or a memory shows by name in every language (lib/local-names.ts localMemberName).
      const [ppl, plc, mem] = await Promise.all([
        db.select({ id: people.id, name: people.name }).from(people).where(sql`${people.names} = '{}'::jsonb`).limit(40),
        db.select({ id: places.id, name: places.name }).from(places).where(sql`${places.names} = '{}'::jsonb`).limit(40),
        db.select({ id: members.id, name: members.name }).from(members).where(sql`${members.names} = '{}'::jsonb`).limit(40),
      ]);
      const items = [
        ...ppl.map((row) => ({ key: `person:${row.id}`, kind: "person" as const, name: row.name })),
        ...plc.map((row) => ({ key: `place:${row.id}`, kind: "place" as const, name: row.name })),
        ...mem.map((row) => ({ key: `member:${row.id}`, kind: "person" as const, name: row.name })),
      ];
      if (items.length === 0) return;
      const asked = new Map(items.map((item) => [item.key, item.name]));
      for (const item of await localizeNames(db, items, memberId)) {
        const [kind, id] = item.key.split(":");
        const name = asked.get(item.key)!;
        if (kind === "person") {
          await db.update(people).set({ names: item.names }).where(and(eq(people.id, id), eq(people.name, name), sql`${people.names} = '{}'::jsonb`));
        } else if (kind === "member") {
          await db.update(members).set({ names: item.names }).where(and(eq(members.id, id), eq(members.name, name), sql`${members.names} = '{}'::jsonb`));
        } else {
          await db.update(places).set({ names: item.names }).where(and(eq(places.id, id), eq(places.name, name), sql`${places.names} = '{}'::jsonb`));
        }
      }
    } catch (error) {
      console.error(`[names] ${error instanceof Error ? error.message : "failed"}`);
    }
  });
}
