import "server-only";
import { cookies } from "next/headers";
import type { Lang } from "@/lib/dates";
import { isLang, MESSAGES, type Messages } from "./messages";

export const LANG_COOKIE = "memory_lang";

/**
 * English is the product's base language: a new place starts in it until its owner picks the
 * place's main language on /setup. Each person can change theirs on /me.
 */
export const DEFAULT_LANG: Lang = "en";

/**
 * The viewer's language: their own choice (saved on the member, set on "My settings", and in a
 * cookie for pages before sign-in), else the place's main language, else English.
 */
export async function viewerLang(memberLang?: string | null, defaultLang?: string | null): Promise<Lang> {
  if (isLang(memberLang)) return memberLang;
  const fromCookie = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(fromCookie)) return fromCookie;
  if (isLang(defaultLang)) return defaultLang;
  return DEFAULT_LANG;
}

export function messagesFor(lang: Lang): Messages {
  return MESSAGES[lang];
}
