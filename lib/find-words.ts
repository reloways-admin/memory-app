/**
 * Finding someone's photos (app/people/[id]/find): which words to look for, and how well a photo
 * fits them. Their name in the family's words under a photo says most; for an animal, the AI's
 * words about the photo ("Hund", "dog", "כלב") say it may be them, never which one: the family
 * decides. No database here (tested).
 */

export const ANIMAL_WORDS: Record<"dog" | "cat", string[]> = {
  dog: ["dog", "dogs", "puppy", "hund", "hunde", "welpe", "hündin", "כלב", "כלבה", "כלבים", "כלבלב", "גור"],
  cat: ["cat", "cats", "kitten", "katze", "katzen", "kater", "kätzchen", "חתול", "חתולה", "חתולים", "גור חתולים"],
};

/** A dog or a cat, from the words of their relation ("Hund", "his dog", "הכלבה שלו"). */
export function animalOf(relation: string | null | undefined): "dog" | "cat" | null {
  const text = (relation ?? "").toLocaleLowerCase();
  if (/hund|hündin|dog|puppy|welpe|כלב/.test(text)) return "dog";
  if (/katze|kater|cat|kitten|חתול/.test(text)) return "cat";
  return null;
}

/** The person's names, and for an animal its kind's words; or the words a member typed instead. */
export function searchWords(person: { name: string; names?: Partial<Record<string, string>> | null; relation?: string | null }, typed?: string | null): { names: string[]; words: string[] } {
  const names = [...new Set([person.name, ...Object.values(person.names ?? {})].map((name) => (name ?? "").trim()).filter((name) => name.length >= 2))];
  const custom = (typed ?? "")
    .split(/[,،;]+/)
    .map((word) => word.trim())
    .filter((word) => word.length >= 2)
    .slice(0, 12);
  if (custom.length) return { names, words: custom };
  const animal = animalOf(person.relation);
  return { names, words: animal ? ANIMAL_WORDS[animal] : [] };
}

const HEBREW = /[֐-׿]/;
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Whether the words hold this word at the start of one of theirs ("Hunde" for "hund", not "bello"
 * in "Rebellion"); in Hebrew also after a prefix letter or two ("הכלב", "וכלבה").
 */
export function hasWord(text: string | null | undefined, word: string): boolean {
  if (!text || !word) return false;
  const prefix = HEBREW.test(word) ? "[הובלמשכ]{0,2}" : "";
  return new RegExp(`(^|[^\\p{L}\\p{N}])${prefix}${escape(word)}`, "iu").test(text);
}

/** How well a photo fits: its name in the family's words 3, a word among the AI's tags 2, in its description 1. */
export function fit(memory: { title: string | null; text: string; aiNote: string | null; tags: string[] }, names: string[], words: string[]): number {
  const family = `${memory.title ?? ""} ${memory.text}`;
  if (names.some((name) => hasWord(family, name))) return 3;
  if (words.some((word) => memory.tags.some((tag) => hasWord(tag, word)) || hasWord(family, word))) return 2;
  if (words.some((word) => hasWord(memory.aiNote, word))) return 1;
  return 0;
}
