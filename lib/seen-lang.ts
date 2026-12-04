import { and, eq, isNull, ne, or } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";

/**
 * Remembers the language the place showed a member who never chose one (their device's or browser's),
 * so the emails come in it too. A member who chose a language keeps it; nothing is written when the
 * language is already the one remembered.
 */
export async function rememberSeenLang(db: Db, memberId: string, lang: Lang): Promise<void> {
  await db
    .update(members)
    .set({ seenLang: lang })
    .where(and(eq(members.id, memberId), isNull(members.lang), or(isNull(members.seenLang), ne(members.seenLang, lang))));
}

/** The language of a member's emails: the one they chose, else the one the place last showed them, else the place's. */
export function mailLang(member: { lang: string | null; seenLang: string | null }, place: Lang): Lang {
  if (isLang(member.lang)) return member.lang;
  if (isLang(member.seenLang)) return member.seenLang;
  return place;
}
