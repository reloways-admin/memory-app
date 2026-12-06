import type { Lang } from "./dates";

/** One language's part of a text written in two: its language and its words. */
export type Block = { lang: Lang; text: string };

/** How many letters each part needs, so a name or a word in the other letters doesn't split a text. */
const MIN_LETTERS = 20;

const GERMAN = /\b(der|die|das|und|ich|nicht|ist|mit|war|wir|ein|eine|auf|für|sehr|immer|mein|meine|dich|dir|ihn|du|von|dass|danke|sein|seine|auch)\b|[äöüß]/gi;
const ENGLISH = /\b(the|and|was|with|we|you|my|his|her|always|very|this|that|of|at|is|thank|for|your|from|be|our)\b/gi;

/** A part in Latin letters: German or English, by which has more of its everyday words (a German "in" doesn't make it English). */
function latinLang(text: string): Lang | null {
  const german = text.match(GERMAN)?.length ?? 0;
  const english = text.match(ENGLISH)?.length ?? 0;
  return german > english ? "de" : english > german ? "en" : null;
}

/**
 * A text written in two languages by whoever wrote it, each in its own lines: Hebrew, then the same
 * in German (or the other way round). Its parts, in their order, when it is one; else null. Hebrew
 * and Latin letters are told apart line by line; a Latin part is German or English by its words.
 * Two or three parts, each long enough and each in another language.
 */
export function languageBlocks(text: string): Block[] | null {
  const groups: { hebrew: boolean; lines: string[] }[] = [];
  for (const line of text.split("\n")) {
    const letters = line.replace(/[^\p{L}]/gu, "").length;
    const last = groups[groups.length - 1];
    if (!letters) {
      last?.lines.push(line);
      continue;
    }
    const hebrew = (line.match(/[֐-׿]/g) ?? []).length / letters > 0.5;
    if (last && last.hebrew === hebrew) last.lines.push(line);
    else groups.push({ hebrew, lines: [line] });
  }
  if (groups.length < 2 || groups.length > 3) return null;
  const blocks: Block[] = [];
  for (const group of groups) {
    const words = group.lines.join("\n").trim();
    const lang = group.hebrew ? "he" : latinLang(words);
    if (!lang || words.replace(/[^\p{L}]/gu, "").length < MIN_LETTERS) return null;
    blocks.push({ lang, text: words });
  }
  return new Set(blocks.map((block) => block.lang)).size === blocks.length ? blocks : null;
}

/** The part of a two-language text in the reader's language, if it has one. */
export function readerBlock(text: string, lang: Lang): string | null {
  return languageBlocks(text)?.find((block) => block.lang === lang)?.text ?? null;
}

/** What is translated for a reader whose language the text doesn't have: its first part only, so the translation isn't twice the same. */
export function mainBlock(text: string): string {
  return languageBlocks(text)?.[0]?.text ?? text;
}
