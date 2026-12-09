import type { Lang } from "@/lib/dates";

/**
 * The public demo's AI (lib/demo.ts): prepared answers, never a provider and never a cost. Every
 * AI button works and answers something true to the demo, in the reader's language, and says it
 * is the demo's. The demo's own words come with their translations already (demo/content.ts), so
 * a translation asked here is only for a visitor's own words, which stay as they were written.
 */

const NOTE: Record<Lang, string> = {
  he: "בדמו ה-AI נותן תשובות מוכנות מראש.",
  de: "In der Demo gibt die KI vorbereitete Antworten.",
  en: "In the demo the AI gives prepared answers.",
};

/** Words of a question worth looking for: three letters or more, without the most common small words. */
function wordsOf(text: string): string[] {
  const small = new Set(["the", "and", "was", "were", "when", "with", "what", "who", "where", "der", "die", "das", "und", "wann", "wer", "wie", "mit", "war", "את", "של", "עם", "מתי", "איפה", "מה"]);
  return [...new Set(text.toLocaleLowerCase().split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 3 && !small.has(word)))];
}

/** Ask: the memories whose lines share the most words with the question (lib/corpus.ts lines). */
export function demoAsk(question: string, corpus: string, lang: Lang): { answer: string; memoryIds: string[] } {
  const words = wordsOf(question);
  const scored = corpus
    .split("\n")
    .map((line) => {
      const id = line.match(/^\[([a-z0-9]+)\]/)?.[1];
      const text = line.toLocaleLowerCase();
      return { id, score: words.filter((word) => text.includes(word)).length };
    })
    .filter((row): row is { id: string; score: number } => !!row.id && row.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);
  const found: Record<Lang, string> = {
    he: scored.length ? "אלה הזיכרונות שהכי קרובים לשאלה שלך:" : "לא מצאתי זיכרונות שמתאימים לשאלה. אפשר לנסות מילים אחרות, למשל „ים”, „חג המולד” או „לנה”.",
    de: scored.length ? "Das sind die Erinnerungen, die am besten zu deiner Frage passen:" : "Dazu habe ich keine Erinnerungen gefunden. Versuch andere Wörter, etwa „Meer“, „Weihnachten“ oder „Lena“.",
    en: scored.length ? "These are the memories closest to your question:" : "I found no memories for that. Try other words, like “sea”, “Christmas” or “Lena”.",
  };
  return { answer: `${found[lang]}\n\n${NOTE[lang]}`, memoryIds: scored.map((row) => row.id) };
}

/** Suggestions for photos: none for the words (the demo's photos have theirs), and a short note. */
export function demoPhotoSuggestions(photos: { index: number }[], lang: Lang) {
  return photos.map((photo) => ({ index: photo.index, words: "", estimatedYear: null, keywords: [] as string[], description: NOTE[lang] }));
}

/** The selection: the first photos of each group as the family laid them out, with a reason in three languages. */
export function demoCalm(groups: { candidates: { id: string }[]; pick: number }[]) {
  const why = { he: "נבחרה כדוגמה בדמו.", de: "In der Demo als Beispiel gewählt.", en: "Chosen as an example in the demo." };
  return groups.flatMap((group) => group.candidates.slice(0, group.pick).map((candidate) => ({ id: candidate.id, why })));
}

/** A year for photos without a date: a prepared guess when the demo has one, else none. */
export function demoYears(photos: { index: number; id?: string }[], prepared: Record<string, number>) {
  return photos.map((photo) => {
    const year = photo.id ? (prepared[photo.id] ?? null) : null;
    return {
      index: photo.index,
      year,
      why: year
        ? { he: `ניחוש מוכן מראש של הדמו: בערך ${year}.`, de: `Eine vorbereitete Schätzung der Demo: um ${year}.`, en: `A prepared guess of the demo: around ${year}.` }
        : { he: "בדמו אין ניחוש לתמונה הזאת.", de: "Für dieses Foto hat die Demo keine Schätzung.", en: "The demo has no guess for this photo." },
    };
  });
}

/** Slideshow ideas: a few memories that share people with the show, in time order, and a word of advice. */
export function demoShowIdeas(
  show: { title: string; slides: { id: string; date: string | null; people: string[] }[]; candidates: { id: string; date: string | null; people: string[] }[] },
  lang: Lang,
) {
  const names = new Set(show.slides.flatMap((slide) => slide.people));
  const add = show.candidates.filter((candidate) => candidate.people.some((name) => names.has(name))).slice(0, 4);
  const why: Record<Lang, string> = { he: "אותם אנשים כמו בשקופיות.", de: "Dieselben Menschen wie auf den Folien.", en: "The same people as on the slides." };
  const order = [...show.slides, ...add].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999")).map((memory) => memory.id);
  return { add: add.map((memory) => ({ id: memory.id, why: why[lang] })), order, title: show.title, advice: NOTE[lang] };
}

/** Photos to fill a slideshow: the first ones of the list, which comes spread over the years (lib/show-fill.ts). */
export function demoFillShow(show: { candidates: { id: string }[]; count: number }) {
  return show.candidates.slice(0, show.count).map((memory) => memory.id);
}

/** Names of people and places in three languages: as they were written (the demo's own come prepared). */
export function demoNames(items: { key: string; name: string }[]) {
  return items.map((item) => ({ key: item.key, names: { he: item.name, de: item.name, en: item.name } }));
}

/** A visitor's own words "translated": they stay as written. */
export function demoTranslate(items: { key: string; text: string }[], guess: (text: string) => string | null) {
  return items.map((item) => ({ key: item.key, sourceLang: guess(item.text) ?? "de", text: item.text }));
}
