import type { Lang } from "@/lib/dates";

const GERMAN = /\b(der|die|das|und|ich|nicht|ist|mit|war|wir|ein|eine|auf|für|sehr|immer|mein|meine|dich|ihn)\b|[äöüß]/i;
const ENGLISH = /\b(the|and|was|with|we|you|my|his|her|always|very|this|that|of|at|is|in)\b/i;

/** A quick guess of a text's language, to skip asking for what is already there. Null if unsure. */
export function guessLang(text: string): Lang | null {
  const letters = text.replace(/[^\p{L}]/gu, "");
  if (!letters) return null;
  const hebrew = (text.match(/[֐-׿]/g) ?? []).length;
  if (hebrew / letters.length > 0.5) return "he";
  if (hebrew > 0) return null;
  const german = GERMAN.test(text);
  const english = ENGLISH.test(text);
  if (german && !english) return "de";
  if (english && !german) return "en";
  return null;
}
