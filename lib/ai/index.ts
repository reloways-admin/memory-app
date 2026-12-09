import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { aiCalls, settings } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { claudeGenerate } from "./claude";
import { openaiGenerate } from "./openai";
import { AiError, aiEnabled, availableProviders, demoAi, fakeAi, pickProvider, PROVIDER_NAME, type GenerateInput, type Provider } from "./provider";
import { demoAsk, demoCalm, demoFillShow, demoNames, demoPhotoSuggestions, demoShowIdeas, demoTranslate, demoYears } from "./demo";
import { claudeModel } from "./claude";
import { openaiModel } from "./openai";
import { guessLang } from "@/lib/lang-guess";

/**
 * The AI's tasks: photo suggestions, Ask, translation. Each is one structured answer from the
 * provider the family chose (Claude or GPT), made only by a button, and recorded with its cost.
 */
export { AiError, aiEnabled, availableProviders, fakeAi, PROVIDER_NAME };
export type { Provider };

const LANG_NAME: Record<Lang, string> = { he: "Hebrew", de: "German", en: "English" };

/**
 * Dollars per million tokens: input, output, cache read, cache write. Claude's from Anthropic's
 * price list; a model not listed here is recorded with its tokens and no cost.
 */
const PRICES: Record<string, [number, number, number, number]> = {
  "claude-opus-5-5": [4, 20, 0.2, 5],
  "claude-sonnet-5-5": [2, 10, 0.1, 2.5],
  "claude-haiku-5-5": [0.1, 0.5, 0.01, 0.125],
};

function costOf(model: string, usage: { input: number; output: number; cacheRead: number; cacheWrite: number }): number {
  const price = PRICES[model] ?? Object.entries(PRICES).find(([name]) => model.startsWith(name))?.[1];
  if (!price) return 0;
  const [input, output, read, write] = price;
  return (usage.input * input + usage.output * output + usage.cacheRead * read + usage.cacheWrite * write) / 1_000_000;
}

/** The provider this place uses now: its admins' choice, among the keys that are set. */
export async function activeProvider(db: Db): Promise<Provider | null> {
  const rows = await db.select({ choice: settings.aiProvider }).from(settings).where(eq(settings.id, 1)).limit(1);
  return pickProvider(rows[0]?.choice);
}

async function generate<T>(db: Db, kind: string, input: GenerateInput<T>, memberId: string | null): Promise<T> {
  const provider = await activeProvider(db);
  if (!provider) throw new AiError("The AI is not connected.");
  const result = provider === "openai" ? await openaiGenerate(input) : await claudeGenerate(input);
  // Billed even when the answer is not usable, so recorded first.
  await db.insert(aiCalls).values({
    kind,
    model: result.model,
    inputTokens: result.usage.input,
    outputTokens: result.usage.output,
    cacheReadTokens: result.usage.cacheRead,
    cacheWriteTokens: result.usage.cacheWrite,
    costUsd: costOf(result.model, result.usage),
    ok: !result.refused && result.value !== null,
    memberId,
  });
  if (result.refused) throw new AiError("The AI declined this request.");
  if (result.truncated) throw new AiError("The answer was cut off.");
  if (result.value === null) throw new AiError("The answer did not have the expected shape.");
  return result.value;
}

const RULES = `Rules that always apply:
- Never identify a real person from their face or appearance, and never guess anyone's name. Only use names that the family wrote.
- Never invent facts, events, dates or feelings. When something is not known, say so.
- Write warmly and simply, the way a family member would, without clichés or grand words.`;

export type PlaceContext = {
  name: string;
  born: string | null;
  died: string | null;
  people: string[];
  places: string[];
};

function about(context: PlaceContext): string {
  return `${context.born ? `${context.name} was born: ${context.born}.` : ""}${context.died ? ` Died: ${context.died}.` : ""}`;
}

// ---------------------------------------------------------------------------------------------
// Photo suggestions: words, an estimated year, keywords and a short description.

const photoSuggestionSchema = z.object({
  photos: z.array(
    z.object({
      index: z.number().int(),
      words: z.string().describe("A few words a family member might write under the photo, in the requested language. Empty if the photo already has words."),
      estimated_year: z.number().int().nullable().describe("Only for photos without a date: the most likely year, from clothes, colours, film look, objects. Null if there is no reasonable basis."),
      keywords: z.array(z.string()).describe("3 to 6 short keywords in the requested language: setting, activity, season, objects."),
      description: z.string().describe("One or two plain sentences in English describing what is visible, for search. No names, no guesses about who people are, no guessed illness or diagnosis."),
    }),
  ),
});

export type PhotoSuggestion = { index: number; words: string; estimatedYear: number | null; keywords: string[]; description: string };

export type PhotoInput = {
  index: number;
  /** A small JPEG (about 512 px), base64, no "data:" prefix. */
  jpegBase64: string;
  words: string;
  date: string | null;
};

export async function suggestForPhotos(
  db: Db,
  photos: PhotoInput[],
  context: PlaceContext,
  lang: Lang,
  memberId: string | null,
): Promise<PhotoSuggestion[]> {
  if (demoAi()) return demoPhotoSuggestions(photos, lang);
  const system = `You help a family keep the memories of ${context.name} in a private memorial album.
${about(context)}
For each photo you get its index, the words the family already wrote (maybe none) and its date (maybe none).
Write suggested words in ${LANG_NAME[lang]} only for photos without words: a few simple words about the moment (what is happening, where it seems to be), never names of people.
Estimate a year only for photos without a date, and only when the photo gives a real basis.
A photo of a photo (a print on a table, in a hand or in a frame, an album page, a screen) carries the date it was photographed again, not the date of the picture inside: say so, and estimate the year of the picture inside it the same careful way. An old photo brought in again counts as one too when it was scanned, cropped or cleaned up so that no paper shows: it looks like film or a print from before phone cameras (grain, faded or shifted colours, a studio backdrop, clothes and hair of that time) and it has no date. Say so for it as well; a phone photo that only lacks a date is not one.
Rate each photo's quality from 1 to 5, so the family can keep the best of several near-identical shots of one moment.
Also say whether the family may want to look at a photo before everyone sees it (a hospital or other medical setting, the last days, nudity, private papers, distress). You only point it out; the family decides, and nothing is hidden or deleted because of you.
Describe only what is visible ("in a hospital", "a hospital bed", "a drip stand"). Never guess an illness, a diagnosis, a cause or why someone is in a hospital, in the words, the reasons, the keywords or the description: a stay in a hospital may be an operation, a check-up or a visit, not an illness.
${RULES}`;
  const parts: GenerateInput<unknown>["parts"] = [];
  for (const photo of photos) {
    parts.push({ type: "text", text: `Photo ${photo.index}. Words: ${photo.words.trim() || "(none)"}. Date: ${photo.date || "(none)"}.` });
    parts.push({ type: "image", jpegBase64: photo.jpegBase64 });
  }
  parts.push({ type: "text", text: `Answer for every photo index: ${photos.map((photo) => photo.index).join(", ")}.` });
  const answer = await generate(db, "photo_suggestions", { light: true, name: "photo_suggestions", system, parts, schema: photoSuggestionSchema, effort: "low" }, memberId);
  const thisYear = new Date().getFullYear();
  return answer.photos.map((photo) => ({
    index: photo.index,
    words: photo.words.trim(),
    estimatedYear: photo.estimated_year && photo.estimated_year >= 1850 && photo.estimated_year <= thisYear ? photo.estimated_year : null,
    keywords: photo.keywords.map((keyword) => keyword.trim()).filter(Boolean).slice(0, 8),
    description: photo.description.trim(),
  }));
}

// ---------------------------------------------------------------------------------------------
// Ask: a question about the memories, answered only from them, with the memories it used.

const answerSchema = z.object({
  answer: z.string().describe("The answer in the requested language, a few short paragraphs at most."),
  memory_ids: z.array(z.string()).describe("The ids of the memories the answer is based on, most relevant first, at most 12."),
});

export type AskAnswer = { answer: string; memoryIds: string[] };

export async function askMemories(
  db: Db,
  question: string,
  corpus: string,
  context: PlaceContext,
  lang: Lang,
  memberId: string | null,
): Promise<AskAnswer> {
  if (demoAi()) return demoAsk(question, corpus, lang);
  // The instructions and the memories go first and are cached: the next questions within a few
  // minutes read them at a fraction of the price. The question comes last.
  const system = `You answer questions from family and friends about the memories of ${context.name}, kept in a private album.
${about(context)}
Answer only from the memories below. Connect them where it helps: people who appear together, places, times, ages. Mention dates and places the way the memories give them.
If the memories don't hold the answer, say so kindly and suggest what someone could add.
Answer in ${LANG_NAME[lang]}. Quote the family's own words where they fit.
${RULES}

Each memory is one line: [id] date | place | people | kind | the family's words | keywords | what is visible in the photo.

<memories>
${corpus}
</memories>`;
  const answer = await generate(
    db,
    "ask",
    { name: "answer", system, cacheSystem: true, parts: [{ type: "text", text: question }], schema: answerSchema, effort: "medium" },
    memberId,
  );
  return { answer: answer.answer.trim(), memoryIds: answer.memory_ids.slice(0, 12) };
}

// ---------------------------------------------------------------------------------------------
// Translation: the family's own words, faithfully, between Hebrew, German and English.

const translationSchema = z.object({
  items: z.array(
    z.object({
      key: z.string(),
      source_lang: z.enum(["he", "de", "en", "other"]),
      translation: z.string(),
    }),
  ),
});

export type Translated = { key: string; sourceLang: string; text: string };

export async function translateBatch(
  db: Db,
  items: { key: string; text: string }[],
  lang: Lang,
  personName: string,
  memberId: string | null,
): Promise<Translated[]> {
  if (items.length === 0) return [];
  if (demoAi()) return demoTranslate(items, guessLang);
  if (fakeAi()) {
    // The demo on your own computer: no translation, only the language it would be in, to try the screens.
    return items.map((item) => ({ key: item.key, sourceLang: guessLang(item.text) ?? "de", text: `(${LANG_NAME[lang]}) ${item.text}` }));
  }
  const system = `You translate short texts that family and friends wrote in a private memorial album for ${personName || "someone they loved"}.
Translate each text into ${LANG_NAME[lang]}, faithfully and warmly, the way the writer would have said it in that language.
Keep line breaks, keep the meaning and the tone, add nothing and explain nothing. Keep emojis.
Names of people and places: write them as they sound, in the target language's script, never swapped for a local name of the same origin.
${personName ? `In ${LANG_NAME[lang]}, the person remembered is written ${personName}.` : ""}
If a text is already in ${LANG_NAME[lang]}, return it unchanged.
Answer for every key, with the language the text was written in.`;
  const text = items.map((item) => `<text key="${item.key}">\n${item.text}\n</text>`).join("\n\n");
  const answer = await generate(db, "translate", { light: true, name: "translations", system, parts: [{ type: "text", text }], schema: translationSchema, effort: "low" }, memberId);
  const wanted = new Set(items.map((item) => item.key));
  return answer.items
    .filter((item) => wanted.has(item.key) && item.translation.trim())
    .map((item) => ({ key: item.key, sourceLang: item.source_lang, text: item.translation.trim() }));
}

// ---------------------------------------------------------------------------------------------
// Names in each language: places by the name each language uses, people only in its letters.

const namesSchema = z.object({
  items: z.array(z.object({ key: z.string(), he: z.string(), de: z.string(), en: z.string() })),
});

export type LocalNames = { key: string; names: Record<Lang, string> };

export async function localizeNames(
  db: Db,
  items: { key: string; kind: "person" | "place"; name: string }[],
  memberId: string | null,
): Promise<LocalNames[]> {
  if (items.length === 0) return [];
  if (demoAi()) return demoNames(items);
  const system = `You write the names of people and places from a private family memorial album in Hebrew, German and English.
A place: the name that language usually uses for it (München: Munich in English, מינכן in Hebrew; Lübeck: ליבק in Hebrew). A place with no usual name in a language is written as it sounds, in that language's letters.
A person: never a different name and never a translation of its meaning. Only the same name written as it sounds in that language's letters (Lena: לנה in Hebrew; שירה: Shira in German and English). German and English both use Latin letters, so a name already in Latin letters stays exactly as written in both.
A family word that is not a name (Oma, Tante Lisa, סבתא) is translated as a family would say it (Oma: Grandma, סבתא).
Keep the spelling the family used in its own language exactly. Add nothing and explain nothing. Answer for every key.`;
  const text = items.map((item) => `<${item.kind} key="${item.key}">${item.name}</${item.kind}>`).join("\n");
  const answer = await generate(db, "names", { light: true, name: "names", system, parts: [{ type: "text", text }], schema: namesSchema, effort: "low" }, memberId);
  const wanted = new Set(items.map((item) => item.key));
  return answer.items
    .filter((item) => wanted.has(item.key) && item.he.trim() && item.de.trim() && item.en.trim())
    .map((item) => ({ key: item.key, names: { he: item.he.trim().slice(0, 120), de: item.de.trim().slice(0, 120), en: item.en.trim().slice(0, 120) } }));
}

// ---------------------------------------------------------------------------------------------
// Sorting photos brought in together (lib/import): words, a year when there is no date, and
// whether it is a memory at all or a screenshot, a document or a failed shot.

const sortSchema = z.object({
  photos: z.array(
    z.object({
      index: z.number().int(),
      kind: z
        .enum(["memory", "screenshot", "document", "blurry", "other"])
        .describe("memory: a real photo of people, places or moments. screenshot: a phone or computer screen. document: a receipt, ticket, form, page of text. blurry: too blurred or dark to keep. other: memes, stock images, random objects, and coffee, food, drinks or things with no person in the picture and no clear meaning."),
      words: z.string().describe("For a memory: a few simple words a family member might write under it, in the requested language, drawing on the chat message when there is one. Empty when nothing sensible can be said, and for anything that isn't a memory."),
      quality: z
        .number()
        .int()
        .min(1)
        .max(5)
        .describe("How good it is as a photo to keep, among several of the same moment: 5 sharp, well lit, eyes open, faces seen, a good moment; 3 fine; 1 blurred, very dark, eyes closed, cut off."),
      photo_of_photo: z
        .boolean()
        .describe("True when the picture is an old photo brought in again: a printed photo held or lying somewhere, a framed photo, an album page, a slide, a photo on a screen, or a scan or cleaned-up copy of an old print without a date (film look, faded colours). Its date, if it has one, is then only the day it was brought in again."),
      estimated_year: z.number().int().nullable().describe("For photos without a date, and for a photo of a photo (the picture inside it): the most likely year, from clothes, colours, film look, objects. Null without a real basis."),
      keywords: z.array(z.string()).describe("3 to 6 short keywords in the requested language: setting, activity, season, objects."),
      description: z.string().describe("One or two plain sentences in English describing what is visible, for search. No names, no guesses about who people are, no guessed illness or diagnosis."),
      seen_place: z
        .string()
        .nullable()
        .describe(
          "Where this is, only from what the photo itself shows: a landmark, a well-known building or bridge, a city skyline, a recognisable beach, mountain, lake or landscape, a sign or name on a shop, station or street. In English, as exact as the photo allows (e.g. 'Brandenburg Gate, Berlin', 'Mount Etna seen from a town'). The camera location, when given, may help to recognise it. Null when nothing in the photo shows where it is (a room, a face, a plain beach or forest).",
        ),
      care: z
        .enum(["none", "illness", "last_days", "body", "private_info", "conflict", "other"])
        .describe(
          "Whether a grieving family may want to look at this photo before everyone in the album sees it. illness: a hospital or another medical setting, a hospital bed, medical equipment, a visible injury (what is seen, never a guessed illness or diagnosis). last_days: very near the end of life, a deathbed, a funeral, a coffin, a grave. body: nudity, underwear, an intimate moment. private_info: readable private details such as an ID, bank or medical papers, private messages. conflict: crying, anger, an argument, someone embarrassed or in distress. other: anything else a family might not want shown to all. none: an ordinary photo. When unsure between none and another, choose the other: the family decides.",
        ),
      care_reason: z.string().describe("When care is not none: a few plain words in the requested language saying only what you saw, e.g. a hospital bed, never an illness or a diagnosis. Empty when care is none."),
    }),
  ),
});

export type CareKind = "illness" | "last_days" | "body" | "private_info" | "conflict" | "other";

export type SortedPhoto = {
  index: number;
  kind: "memory" | "screenshot" | "document" | "blurry" | "other";
  words: string;
  estimatedYear: number | null;
  /** A photo of a photo (a print, a frame, a screen): its date is not the memory's. */
  reprint: boolean;
  /** 1–5: how good it is to keep, to pick the best of near-identical photos. */
  quality: number;
  keywords: string[];
  description: string;
  /** The AI's guess that the family may want to look first, with its few words why; null for an ordinary photo. */
  care: CareKind | null;
  careReason: string;
  /** Where the photo itself shows it is, or null. */
  seenPlace: string | null;
};

export type ImportedPhotoInput = {
  index: number;
  /** A small JPEG, base64, no "data:" prefix. */
  jpegBase64: string;
  date: string | null;
  /** The words sent with the photo in a chat, and who sent them. */
  chatText: string | null;
  chatFrom: string | null;
  /** The picture is one frame of a video. */
  video?: boolean;
  /** The camera's location, "lat,lng", when it has one (not for a photo of a photo). */
  location?: string | null;
};

export async function sortImportedPhotos(
  db: Db,
  photos: ImportedPhotoInput[],
  context: PlaceContext,
  lang: Lang,
  memberId: string | null,
): Promise<SortedPhoto[]> {
  const system = `You help a family sort photos they brought into a private memorial album for ${context.name}.
${about(context)}
${context.people.length ? `People the family has named: ${context.people.join(", ")}.` : ""}
For each photo you get its index, its date (maybe none) and, when it came from a chat, the message sent with it.
Decide what kind of picture it is, and for real memories suggest a few words in ${LANG_NAME[lang]}.
Use the chat message when it says what is happening; you may use a name from it, but never decide who someone is from their face.
Estimate a year only for photos without a date, and only when the photo gives a real basis.
A photo of a photo (a print on a table, in a hand or in a frame, an album page, a screen) carries the date it was photographed again, not the date of the picture inside: say so, and estimate the year of the picture inside it the same careful way. An old photo brought in again counts as one too when it was scanned, cropped or cleaned up so that no paper shows: it looks like film or a print from before phone cameras (grain, faded or shifted colours, a studio backdrop, clothes and hair of that time) and it has no date. Say so for it as well; a phone photo that only lacks a date is not one.
Also say whether the family may want to look at a photo before everyone sees it (a hospital or other medical setting, the last days, nudity, private papers, distress). You only point it out; the family decides, and nothing is hidden or deleted because of you.
Describe only what is visible ("in a hospital", "a hospital bed", "a drip stand"). Never guess an illness, a diagnosis, a cause or why someone is in a hospital, in the words, the reasons, the keywords or the description: a stay in a hospital may be an operation, a check-up or a visit, not an illness.
${RULES}`;
  const parts: GenerateInput<unknown>["parts"] = [];
  for (const photo of photos) {
    const chat = photo.chatText ? ` Chat message${photo.chatFrom ? ` from ${photo.chatFrom}` : ""}: "${photo.chatText}".` : "";
    const where = photo.location ? ` Camera location: ${photo.location}.` : "";
    parts.push({ type: "text", text: `Photo ${photo.index}${photo.video ? " (one frame of a video)" : ""}. Date: ${photo.date || "(none)"}.${where}${chat}` });
    parts.push({ type: "image", jpegBase64: photo.jpegBase64 });
  }
  parts.push({ type: "text", text: `Answer for every photo index: ${photos.map((photo) => photo.index).join(", ")}.` });
  const answer = await generate(db, "import_sort", { light: true, name: "sorted_photos", system, parts, schema: sortSchema, effort: "low" }, memberId);
  const thisYear = new Date().getFullYear();
  return answer.photos.map((photo) => ({
    index: photo.index,
    kind: photo.kind,
    words: photo.kind === "memory" ? photo.words.trim().slice(0, 1000) : "",
    estimatedYear: photo.estimated_year && photo.estimated_year >= 1850 && photo.estimated_year <= thisYear ? photo.estimated_year : null,
    reprint: photo.photo_of_photo === true,
    quality: Math.min(5, Math.max(1, Math.round(photo.quality || 3))),
    keywords: photo.keywords.map((keyword) => keyword.trim()).filter(Boolean).slice(0, 8),
    description: photo.description.trim().slice(0, 1000),
    care: photo.care === "none" ? null : photo.care,
    careReason: photo.care === "none" ? "" : photo.care_reason.trim().slice(0, 200),
    seenPlace: photo.seen_place?.trim().slice(0, 200) || null,
  }));
}

// ---------------------------------------------------------------------------------------------
// Where photos brought in together were taken (lib/import/places.ts): a place for each, from
// everything known about it. Text only: no photo is sent again.

const placesSchema = z.object({
  places: z
    .array(
      z.object({
        key: z.string().describe("A short key for this place, used by the photos below."),
        name: z.string().describe("The place's name in the album's main language, or a known place's name exactly as given."),
        he: z.string().describe("Its usual name in Hebrew (else as it sounds, in Hebrew letters)."),
        de: z.string().describe("Its usual name in German."),
        en: z.string().describe("Its usual name in English."),
      }),
    )
    .describe("Every place the photos below are in, each once."),
  photos: z.array(
    z.object({
      id: z.string(),
      place: z.string().nullable().describe("The key of its place, or null when nothing says where it was."),
      basis: z
        .enum(["location", "seen", "nearby"])
        .describe("location: from the camera's location. seen: from what is seen in it or its words. nearby: from photos with a location taken within a few hours of it."),
    }),
  ),
});

export type SuggestedPlace = { id: string; name: string; names: { he: string; de: string; en: string }; basis: "location" | "seen" | "nearby" };

export async function suggestPlaces(
  db: Db,
  input: { lines: string[]; ids: string[]; known: string[] },
  context: PlaceContext,
  mainLang: Lang,
  memberId: string | null,
): Promise<SuggestedPlace[]> {
  if (input.ids.length === 0) return [];
  const system = `You say where photos were taken, for a private family memorial album for ${context.name}, so that photos from the same place come together under one place.
${about(context)}
Each photo is one line, in the order they were taken: [id] when | the camera's location (latitude,longitude) or none | the address a map service found at that point | what is seen in it that shows where it is | what it looks like | the family's words | a chat message sent with it.
Use everything you are given:
- The camera's location, with the address found there, is the strongest: name the town or city it is in or right beside (the address says which). Outside towns, the island, national park, mountain, lake or stretch of coast people would name.
- What is seen in the photo and the family's words confirm the place, and without a location they can name it.
- A photo without a location taken within a few hours of photos with one, with nothing saying otherwise, is in the same place: basis "nearby".
- Otherwise give it no place. Never decide from people or faces, and never from a look that could be anywhere (a beach, a forest, a room, a street).
- A photo of a printed photo: only what is seen in the picture inside it, never its camera location or photos near it in time.
How exact: the place people would name when telling the memory: the town or city (Berlin, Taormina, Maspalomas), a big city as the city and not its district, the same place for every photo in it. A well-known spot outside towns may be its own place (Mount Etna).
${input.known.length ? `Places the album already has (reuse one exactly, by its first name, when a photo is in it):
${input.known.join("\n")}` : "The album has no places yet."}
A new place's name is written in ${LANG_NAME[mainLang]}, the album's main language, as the family would write it.
${RULES}`;
  const answer = await generate(
    db,
    "import_places",
    { name: "photo_places", system, parts: [{ type: "text", text: `${input.lines.join("\n")}\n\nAnswer for every id: ${input.ids.join(", ")}.` }], schema: placesSchema, effort: "low" },
    memberId,
  );
  const byKey = new Map(answer.places.map((place) => [place.key, place]));
  const wanted = new Set(input.ids);
  const out: SuggestedPlace[] = [];
  for (const photo of answer.photos) {
    const place = photo.place ? byKey.get(photo.place) : null;
    const name = place?.name.trim().slice(0, 120);
    if (!wanted.has(photo.id) || !place || !name) continue;
    out.push({
      id: photo.id,
      name,
      names: { he: place.he.trim().slice(0, 120), de: place.de.trim().slice(0, 120), en: place.en.trim().slice(0, 120) },
      basis: photo.basis,
    });
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Names for days that belong together on the timeline (lib/events.ts): suggested from the
// memories' own words, or the name a member wrote, in each language.

const eventNamesSchema = z.object({
  items: z.array(z.object({ key: z.string(), he: z.string(), de: z.string(), en: z.string() })),
});

export type EventToName = {
  key: string;
  /** The name a member wrote: only written in the other languages. Absent: suggest one. */
  given?: string;
  from: string;
  to: string;
  place: string | null;
  words: string[];
  /** Holidays or the family's own days within these days (lib/holidays.ts), in English. */
  holidays?: string[];
};

export async function nameEvents(db: Db, items: EventToName[], context: PlaceContext, memberId: string | null): Promise<LocalNames[]> {
  if (items.length === 0) return [];
  // The demo's days come named (demo/content.ts); others stay unnamed, for the family to name.
  if (demoAi()) return [];
  const system = `You name groups of photos in a private family memorial album for ${context.name}, in Hebrew, German and English.
${about(context)}
Each group is a few days that belong together: a trip, a wedding, a holiday. You get its dates, its place when known, the holidays or family days that fall on them, and the words the family wrote under its photos.
When a group comes with a given name, write that same name in each language: keep its meaning and keep names of people and places as the family wrote them, only in each language's letters.
Otherwise suggest a short, plain name of two to five words, as a family member would say it ("Summer on Sylt", "Lena's wedding"). Use only what the words, the place and the dates show; never guess who someone is. Without enough to go on, use the place and the season, or the month.
No quotes, no dates in numbers, no emoji. Answer for every key.`;
  const text = items
    .map((item) => {
      const lines = [`<group key="${item.key}" from="${item.from}" to="${item.to}"${item.place ? ` place="${item.place}"` : ""}${item.holidays?.length ? ` holidays="${item.holidays.join(", ")}"` : ""}>`];
      if (item.given) lines.push(`Given name: ${item.given}`);
      else for (const words of item.words.slice(0, 12)) lines.push(`- ${words.replace(/\s+/g, " ").slice(0, 200)}`);
      lines.push("</group>");
      return lines.join("\n");
    })
    .join("\n");
  const answer = await generate(db, "event_names", { name: "event_names", system, parts: [{ type: "text", text }], schema: eventNamesSchema, effort: "low" }, memberId);
  const wanted = new Set(items.map((item) => item.key));
  return answer.items
    .filter((item) => wanted.has(item.key) && item.he.trim() && item.de.trim() && item.en.trim())
    .map((item) => ({ key: item.key, names: { he: item.he.trim().slice(0, 80), de: item.de.trim().slice(0, 80), en: item.en.trim().slice(0, 80) } }));
}


// ---------------------------------------------------------------------------------------------
// Ideas for a slideshow: which memories to add, an order that tells the story, a title.

const showIdeasSchema = z.object({
  add: z
    .array(z.object({ id: z.string(), why: z.string() }))
    .describe("Up to 12 memories worth adding, the strongest first, each with a few words why, in the requested language. Never one already in the slideshow."),
  order: z.array(z.string()).describe("Every id of the slideshow after adding, in an order that tells its story: mostly by time, with a strong opening and a gentle ending."),
  title: z.string().describe("A short warm title for the slideshow in the requested language, or empty to keep the current one."),
  advice: z.string().describe("One or two plain sentences for whoever makes it, in the requested language: what is missing or what would help."),
});

export type ShowMemory = {
  id: string;
  kind: "photo" | "story";
  date: string | null;
  words: string;
  people: string[];
  place: string | null;
  /** What is visible in a photo (the AI's own note when it came in), for choosing. */
  seen: string | null;
};

export type ShowIdeas = { add: { id: string; why: string }[]; order: string[]; title: string; advice: string };

function showLine(memory: ShowMemory): string {
  const parts = [
    memory.date ?? "no date",
    memory.kind,
    memory.people.length ? `people: ${memory.people.join(", ")}` : "",
    memory.place ? `place: ${memory.place}` : "",
    memory.words ? `words: ${memory.words.replace(/\s+/g, " ").slice(0, 140)}` : "",
    memory.seen ? `seen: ${memory.seen.replace(/\s+/g, " ").slice(0, 120)}` : "",
  ].filter(Boolean);
  return `[${memory.id}] ${parts.join(" | ")}`;
}

export async function suggestForShow(
  db: Db,
  show: { title: string; slides: ShowMemory[]; candidates: ShowMemory[] },
  context: PlaceContext,
  lang: Lang,
  memberId: string | null,
): Promise<ShowIdeas> {
  if (demoAi()) return demoShowIdeas(show, lang);
  const system = `You help a family make a slideshow in a private memorial album for ${context.name}.
${about(context)}
You get the slideshow's title, its slides in order, and other memories it could use (photos and stories).
Suggest up to 12 memories to add that make the slideshow fuller and truer to its title: different times of life, different people, strong and tender moments, photos with people before photos without. If the title is about one time, person or place, stay with it.
Then give an order for all its slides, the current ones and the ones you suggest, that tells the story: mostly by time, opening with a moment that draws people in and ending gently.
Use only the ids given. Never invent facts or guess who someone is. Write the reasons, the title and the advice in ${LANG_NAME[lang]}.
${RULES}`;
  const text = [
    `Title: ${show.title}`,
    `Slides now (${show.slides.length}):`,
    ...show.slides.map(showLine),
    `Memories it could use (${show.candidates.length}):`,
    ...show.candidates.map(showLine),
  ].join("\n");
  const answer = await generate(db, "show_ideas", { name: "show_ideas", system, parts: [{ type: "text", text }], schema: showIdeasSchema, effort: "low" }, memberId);
  const inShow = new Set(show.slides.map((memory) => memory.id));
  const known = new Set(show.candidates.map((memory) => memory.id));
  const add = answer.add.filter((item) => known.has(item.id) && !inShow.has(item.id)).slice(0, 12);
  const all = new Set([...inShow, ...add.map((item) => item.id)]);
  const order = [...new Set(answer.order)].filter((id) => all.has(id));
  return {
    add: add.map((item) => ({ id: item.id, why: item.why.trim().slice(0, 200) })),
    order,
    title: answer.title.trim().slice(0, 120),
    advice: answer.advice.trim().slice(0, 400),
  };
}

// Filling a slideshow to a length: which photos to add, around the ones already in it.

const showFillSchema = z.object({
  pick: z.array(z.string()).describe("The ids of the photos chosen, as many as asked for, the strongest first."),
});

/**
 * Photos to add so a slideshow runs as long as the family wants (app/actions.ts: fillShow): the AI
 * chooses `count` of the candidates, around the slides already in it. It sees each photo as one line
 * (date, people, place, words, what is seen), never the photo itself. Returns known ids only, each once.
 */
export async function fillForShow(
  db: Db,
  show: { title: string; slides: ShowMemory[]; candidates: ShowMemory[]; count: number },
  context: PlaceContext,
  memberId: string | null,
): Promise<string[]> {
  if (demoAi()) return demoFillShow(show);
  const system = `You help a family make a slideshow in a private memorial album for ${context.name}.
${about(context)}
You get the slideshow's title, the slides the family already put in it, and photos it could use, one line each.
Choose exactly ${show.count} photos to add, so the slideshow runs as long as the family wants. They chose the slides already in it on purpose: build around them, in their spirit and the title's.
Choose a full, warm picture of a life: spread over the years, many different people, photos with people before photos without, faces and moments before places and things. Not many from the same day or event: when several are alike, choose one.
Leave out photos whose note shows a hospital or another medical setting, a funeral or a grave, or someone in distress, unless the slideshow is about that.
Use only the ids given.
${RULES}`;
  const text = [
    `Title: ${show.title}`,
    `Slides now (${show.slides.length}):`,
    ...show.slides.map(showLine),
    `Photos it could use (${show.candidates.length}):`,
    ...show.candidates.map(showLine),
    `Choose ${show.count}.`,
  ].join("\n");
  const answer = await generate(db, "show_fill", { name: "show_fill", system, parts: [{ type: "text", text }], schema: showFillSchema, effort: "low" }, memberId);
  const known = new Set(show.candidates.map((memory) => memory.id));
  return [...new Set(answer.pick)].filter((id) => known.has(id)).slice(0, show.count);
}

// ---------------------------------------------------------------------------------------------
// Moments from a chat: the AI reads a stretch of a conversation between the remembered person and
// the one who brought it, and points to the moments worth keeping, by the messages' numbers only.

export type ChatLine = { i: number; at: string | null; from: string; text: string; media: "photo" | "voice" | "video" | "other" | null };

const momentSchema = z.object({
  moments: z.array(
    z.object({
      first: z.number().int().describe("The number of the moment's first message."),
      last: z.number().int().describe("The number of its last message."),
      title: z.string().describe("Up to 8 plain words in the requested language, only from what is written."),
      why: z.string().describe("One short sentence in the requested language: what makes it worth keeping."),
      care: z.boolean().describe("True for moments from hard times (a hospital, the last days, a quarrel, grief), so the family looks first."),
    }),
  ),
  places: z
    .array(
      z.object({
        day: z.string().describe("YYYY-MM-DD"),
        place: z.string().describe("The town or place where one of them was that day, only as the messages say it ('we are in Helsinki', a sent location)."),
        why: z.string().describe("A few words in the requested language: which message says it."),
      }),
    )
    .describe("Where they were on which days, only when a message says it. Empty when none do."),
  events: z
    .array(
      z.object({
        from: z.string().describe("YYYY-MM-DD, the first day."),
        to: z.string().describe("YYYY-MM-DD, the last day (the same for one day)."),
        name: z.string().describe("Up to 6 plain words in the requested language, e.g. 'Trip to Sicily', 'First date'. Only from what is written."),
        kind: z.enum(["trip", "visit", "celebration", "first", "other"]),
        place: z.string().nullable().describe("Where it was, if the messages say it."),
        why: z.string().describe("One short sentence in the requested language: which messages tell about it."),
      }),
    )
    .describe("Events the messages clearly tell about: trips, visits, celebrations, first times. Few, and only real ones."),
  yearly: z
    .array(
      z.object({
        day: z.string().describe("YYYY-MM-DD: a day the messages show it falls on (a birthday wished that day, 'today three months ago we met')."),
        title: z.string().describe("Up to 5 plain words in the requested language, with the person's name as the chat writes it, e.g. 'Ruth's birthday', 'The day we met'."),
        kind: z.enum(["birthday", "anniversary", "other"]),
        why: z.string().describe("One short sentence in the requested language: which message shows it."),
      }),
    )
    .describe("Days that come back every year, only when a message clearly shows the date: birthdays (whose), the day two people met, other anniversaries. Empty when none."),
});

export type ChatMoment = { first: number; last: number; title: string; why: string; care: boolean };
export type ChatPlace = { day: string; place: string; why: string };
export type ChatEvent = { from: string; to: string; name: string; kind: "trip" | "visit" | "celebration" | "first" | "other"; place: string | null; why: string };
export type ChatYearly = { day: string; title: string; kind: "birthday" | "anniversary" | "other"; why: string };
export type ChatReading = { moments: ChatMoment[]; places: ChatPlace[]; events: ChatEvent[]; yearly: ChatYearly[] };

/** One line per message for the AI: its number, day and time, sender, words and what it carries. */
export function chatLineText(line: ChatLine): string {
  const when = line.at ? line.at.slice(0, 16).replace("T", " ") : "?";
  const carries = line.media === "photo" ? " [photo]" : line.media === "voice" ? " [voice message]" : line.media === "video" ? " [video]" : "";
  return `#${line.i} ${when} ${line.from}: ${line.text.replace(/\s+/g, " ").slice(0, 1200)}${carries}`;
}

/** MEMORY_AI=fake: days on which both wrote, as made-up moments, to try the screens. */
function fakeMoments(lines: ChatLine[], lang: Lang): ChatMoment[] {
  const byDay = new Map<string, ChatLine[]>();
  for (const line of lines) byDay.set(line.at?.slice(0, 10) ?? "", [...(byDay.get(line.at?.slice(0, 10) ?? "") ?? []), line]);
  return [...byDay.entries()]
    .filter(([day, list]) => day && new Set(list.map((line) => line.from)).size > 1 && list.length >= 2)
    .slice(0, 4)
    .map(([day, list]) => ({
      first: list[0].i,
      last: list[Math.min(list.length, 12) - 1].i,
      title: lang === "he" ? `הדגמה: ${day}` : lang === "de" ? `Demo: ${day}` : `Demo: ${day}`,
      why: lang === "he" ? "הצעה לדוגמה, בלי AI." : lang === "de" ? "Ein Beispiel, ohne KI." : "A sample suggestion, without AI.",
      care: false,
    }));
}

export async function findChatMoments(
  db: Db,
  lines: ChatLine[],
  who: { personChat: string; meChat: string },
  context: PlaceContext,
  lang: Lang,
  memberId: string | null,
): Promise<ChatReading> {
  if (lines.length === 0) return { moments: [], places: [], events: [], yearly: [] };
  if (fakeAi()) {
    const moments = fakeMoments(lines, lang);
    const day = (i: number) => lines.find((line) => line.i === i)?.at?.slice(0, 10) ?? null;
    // "bei Haifa", "in Sylt": enough to try the place suggestions without an AI.
    const places = lines.flatMap((line) => {
      const found = /\b(?:in|bei|aus|at|from)\s+([A-ZÄÖÜ][\p{L}-]{2,})/u.exec(line.text);
      return found && line.at ? [{ day: line.at.slice(0, 10), place: found[1], why: lang === "he" ? "הדגמה, בלי AI." : lang === "de" ? "Demo, ohne KI." : "Demo, without AI." }] : [];
    });
    // "Alles Gute zum Geburtstag", "happy birthday": enough to try the yearly days without an AI.
    const yearly = lines.flatMap((line) =>
      /geburtstag|birthday|יום הולדת/i.test(line.text) && line.at
        ? [{ day: line.at.slice(0, 10), title: lang === "he" ? `יום הולדת (${line.from})` : lang === "de" ? `Geburtstag (${line.from})` : `Birthday (${line.from})`, kind: "birthday" as const, why: lang === "he" ? "הדגמה, בלי AI." : lang === "de" ? "Demo, ohne KI." : "Demo, without AI." }]
        : [],
    );
    return {
      moments,
      places,
      yearly: yearly.slice(0, 3),
      events: moments.flatMap((moment) => (day(moment.first) ? [{ from: day(moment.first)!, to: day(moment.last) ?? day(moment.first)!, name: moment.title, kind: "other" as const, place: null, why: moment.why }] : [])),
    };
  }
  const system = `You help a family keep the memories of ${context.name}. ${about(context)}
You read part of a chat between "${who.personChat}" (that is ${context.name}, the person remembered) and "${who.meChat}" (a family member, who brought this chat). Each message is one line: its number, day, time, sender and words; [photo] or [voice message] marks what it carried.

Suggest the moments worth keeping for the family, to read, see and hear later.
- A moment is a run of consecutive messages (from "first" to "last"), usually within one day, at most 30 messages.
- Choose what will mean something later: what ${context.name} told or explained, stories, love and care, humour, plans and trips, milestones, things they often said, photos or voice messages whose words give them meaning.
- Leave out plain logistics ("ok", "on my way", "call me") unless they are part of a bigger moment.
- Few and good: at most about one moment for every 50 messages, and none when nothing stands out.
- title and why in ${LANG_NAME[lang]}. Never quote or rewrite the messages: only point to them by their numbers.
- Mark care for moments from hard times, so the family looks at them first.
- Also note where they were on which days (places), and the events the messages clearly tell about (trips, visits, celebrations, first times), each with its days.
- And the days that come back every year, when a message clearly shows the date: a birthday wished on the day, the day they met. Never guess a date.

${RULES}`;
  const result = await generate(
    db,
    "chat_moments",
    { name: "chat_moments", system, parts: [{ type: "text", text: lines.map(chatLineText).join("\n") }], schema: momentSchema, effort: "medium" },
    memberId,
  );
  const known = new Set(lines.map((line) => line.i));
  const isDay = (value: string) => /^\d{4}-\d{2}-\d{2}$/.test(value);
  return {
    moments: result.moments
      .filter((moment) => known.has(moment.first) && known.has(moment.last) && moment.last >= moment.first && moment.last - moment.first <= 60)
      .map((moment) => ({ ...moment, title: moment.title.trim().slice(0, 120), why: moment.why.trim().slice(0, 300) })),
    places: result.places.filter((place) => isDay(place.day) && place.place.trim()).map((place) => ({ day: place.day, place: place.place.trim().slice(0, 120), why: place.why.trim().slice(0, 300) })),
    events: result.events
      .filter((event) => isDay(event.from) && isDay(event.to) && event.to >= event.from && event.name.trim())
      .map((event) => ({ ...event, name: event.name.trim().slice(0, 80), place: event.place?.trim().slice(0, 120) || null, why: event.why.trim().slice(0, 300) })),
    yearly: result.yearly
      .filter((day) => isDay(day.day) && day.title.trim())
      .map((day) => ({ ...day, title: day.title.trim().slice(0, 60), why: day.why.trim().slice(0, 300) })),
  };
}

/** About how many calls and dollars reading this many characters of chat takes, with the provider in use. */
export async function chatReadingCost(db: Db, chars: number, calls: number): Promise<number | null> {
  const provider = await activeProvider(db);
  if (!provider) return null;
  const model = provider === "openai" ? openaiModel() : claudeModel();
  const cost = costOf(model, { input: Math.ceil(chars / 3.2) + calls * 1200, output: calls * 1500, cacheRead: 0, cacheWrite: 0 });
  return cost > 0 ? cost : null;
}

// ---------------------------------------------------------------------------------------------
// Photos already here, found again in a chat: the AI reads the messages around each one and says
// what they tell about it (when it was taken, a few words, the place), only from what is written.

export type PhotoInChat = { key: string; sentAt: string | null; sender: string; caption: string; around: string[] };
export type PhotoFromChat = { key: string; taken: string | null; approx: boolean; words: string; place: string | null; why: string };

const aroundSchema = z.object({
  photos: z.array(
    z.object({
      key: z.string(),
      taken: z.string().nullable().describe("When the photo was taken: 'YYYY', 'YYYY-MM' or 'YYYY-MM-DD', only if the messages say or clearly show it ('today', 'yesterday', 'last summer', 'from 1975'). Null if they don't."),
      approx: z.boolean().describe("True if 'taken' is only known roughly (around that year)."),
      words: z.string().describe("A few words to go under the photo, in the requested language, from what the messages say about it. Empty if they say nothing about it."),
      place: z.string().nullable().describe("The town or place the photo was taken, only if the messages name it. Null otherwise."),
      why: z.string().describe("One short sentence in the requested language: which messages this comes from."),
    }),
  ),
});

export async function photosFromChat(db: Db, photos: PhotoInChat[], context: PlaceContext, lang: Lang, memberId: string | null): Promise<PhotoFromChat[]> {
  if (photos.length === 0) return [];
  if (fakeAi()) {
    return photos.map((photo) => ({
      key: photo.key,
      taken: photo.sentAt?.slice(0, 10) ?? null,
      approx: false,
      words: photo.caption,
      place: null,
      why: lang === "he" ? "הדגמה, בלי AI." : lang === "de" ? "Demo, ohne KI." : "Demo, without AI.",
    }));
  }
  const system = `You help a family keep the memories of ${context.name}. ${about(context)}
Each photo below is already in the family's place, without a date or words. It was found again in a chat, sent on the day shown. You get the messages around it (one per line: number, day, time, sender, words; [photo] marks a photo, >>> marks this photo).
For each photo say only what the messages tell: when it was taken (often the day it was sent, when they say "today" or it is plainly fresh; earlier when they say so), a few words for it, and the place only when the messages say this photo was taken there ("we're at…", "here at…", a place named with the photo itself). A place they plan to go to, are on the way to, will meet at, or only talk about is not where the photo was taken: then give no place. Never guess beyond the messages.
Words and why in ${LANG_NAME[lang]}.

${RULES}`;
  const text = photos.map((photo) => `<photo key="${photo.key}" sent="${photo.sentAt ?? "?"}" by="${photo.sender}">\n${photo.around.join("\n")}\n</photo>`).join("\n\n");
  const result = await generate(db, "chat_photos", { name: "chat_photos", system, parts: [{ type: "text", text }], schema: aroundSchema, effort: "low" }, memberId);
  const keys = new Set(photos.map((photo) => photo.key));
  return result.photos
    .filter((photo) => keys.has(photo.key))
    .map((photo) => ({
      ...photo,
      taken: photo.taken && /^\d{4}(-\d{2}(-\d{2})?)?$/.test(photo.taken) ? photo.taken : null,
      words: photo.words.trim().slice(0, 1000),
      place: photo.place?.trim().slice(0, 120) || null,
      why: photo.why.trim().slice(0, 300),
    }));
}

// ---------------------------------------------------------------------------------------------
// The quiet selection (lib/calm.ts): a few photos per event and per year, chosen with care.

// ---------------------------------------------------------------------------------------------
// When a photo without a date was taken: only a question the family answers (app/date-guess-actions.ts).

const dateGuessSchema = z.object({
  photos: z.array(
    z.object({
      index: z.number().int(),
      year: z.number().int().nullable().describe("The most likely year the photo was taken, or null when the photo gives no real basis."),
      why: z
        .object({ he: z.string(), de: z.string(), en: z.string() })
        .describe("A few words why, the same in Hebrew, German and English. Empty when the year is null."),
    }),
  ),
});

export type DateGuessInput = {
  index: number;
  /** The memory, for the public demo's prepared guesses (lib/ai/demo.ts). */
  id?: string;
  /** A small JPEG, base64, no "data:" prefix. */
  jpegBase64: string;
  words: string;
  people: string[];
  place: string | null;
};
export type DateGuess = { index: number; year: number | null; why: CalmWhy };

/**
 * The year each photo without a date was most likely taken, from what it shows: how old the people
 * in it look, clothes and hair, the photo itself (a print, a film scan, a phone photo), places and
 * things. Only a suggestion: nothing is dated until someone in the family takes it.
 */
export async function guessYears(db: Db, photos: DateGuessInput[], context: PlaceContext, memberId: string | null): Promise<DateGuess[]> {
  if (photos.length === 0) return [];
  const bornYear = Number(context.born?.slice(0, 4)) || null;
  const diedYear = Number(context.died?.slice(0, 4)) || null;
  const last = diedYear ?? new Date().getFullYear();
  if (demoAi()) {
    const { DEMO } = await import("@/demo/content");
    const prepared = Object.fromEntries((DEMO.memories as { id: string; guess?: number }[]).flatMap((memory) => (memory.guess ? [[memory.id, memory.guess]] : [])));
    return demoYears(photos, prepared);
  }
  if (fakeAi()) {
    // The demo on your own computer: a made-up year in the middle of the life, to try the screens.
    const year = bornYear ? Math.min(last, bornYear + 30) : 2000;
    return photos.map((photo) => ({ index: photo.index, year, why: { he: "הדגמה, בלי AI.", de: "Demo, ohne KI.", en: "Demo, without AI." } }));
  }
  const system = `You help a family find when photos of ${context.name} were taken; these photos have no date.
${about(context)}
For each photo you get its index, the words the family wrote (maybe none), the people named in it and a place (maybe none), then the photo.
Estimate the year it was most likely taken, from what you see: how old the people look${bornYear ? ` (${context.name} was born in ${bornYear})` : ""}, clothes and hair, the photo itself (a print, a film scan, its colours, a phone photo), places and things in it.
A photo of a photo (a print on a table, in a hand or a frame, an album page, a screen): estimate the picture inside it.
Give a year only when the photo gives a real basis; otherwise null. Never earlier than 1900 or later than ${last}.
Never guess an illness, a diagnosis or why someone is in a hospital.
Your answer is only a suggestion: the family decides. Say why in a few plain words, the same in Hebrew, German and English.

${RULES}`;
  const parts: GenerateInput<unknown>["parts"] = [];
  for (const photo of photos) {
    parts.push({
      type: "text",
      text: `Photo ${photo.index}. Words: ${photo.words.trim().slice(0, 300) || "(none)"}. People: ${photo.people.join(", ") || "(none)"}. Place: ${photo.place || "(none)"}.`,
    });
    parts.push({ type: "image", jpegBase64: photo.jpegBase64 });
  }
  parts.push({ type: "text", text: `Answer for every photo index: ${photos.map((photo) => photo.index).join(", ")}.` });
  const answer = await generate(db, "date_guess", { name: "date_guess", system, parts, schema: dateGuessSchema, effort: "low" }, memberId);
  const asked = new Set(photos.map((photo) => photo.index));
  const short = (text: string) => text.trim().slice(0, 200);
  return answer.photos
    .filter((photo) => asked.has(photo.index))
    .map((photo) => ({
      index: photo.index,
      year: photo.year !== null && photo.year >= 1900 && photo.year <= last ? photo.year : null,
      why: { he: short(photo.why.he), de: short(photo.why.de), en: short(photo.why.en) },
    }));
}

const calmSchema = z.object({
  picks: z.array(
    z.object({
      id: z.string(),
      why: z
        .object({ he: z.string(), de: z.string(), en: z.string() })
        .describe("A few words why this one, the same in Hebrew, German and English."),
    }),
  ),
});

export type CalmCandidate = { id: string; day: string | null; people: string[]; words: string; tags: string[]; hearts: number; look?: string | null };
/** Why the AI suggests one, in all three languages (the family reads three). */
export type CalmWhy = { he: string; de: string; en: string };
/** An event (its name and days) or the rest of a year, with how many to choose at most. */
export type CalmGroup = { key: string; name: string | null; days: string; pick: number; candidates: CalmCandidate[] };

export async function chooseCalm(db: Db, groups: CalmGroup[], context: PlaceContext, lang: Lang, memberId: string | null, chooser = ""): Promise<{ id: string; why: CalmWhy }[]> {
  const filled = groups.filter((group) => group.candidates.length > 0 && group.pick > 0);
  if (filled.length === 0) return [];
  if (demoAi()) return demoCalm(filled);
  if (fakeAi()) {
    // The demo on your own computer: the first ones of each group, to try the screens.
    const why = { he: "הדגמה, בלי AI.", de: "Demo, ohne KI.", en: "Demo, without AI." };
    return filled.flatMap((group) => group.candidates.slice(0, group.pick).map((candidate) => ({ id: candidate.id, why })));
  }
  const system = `You help a family keep the memories of ${context.name}. ${about(context)}
His parents asked for something modest: a quiet page that honours him. Below are groups of photos: an event (with its name and days) or the rest of a year. For each group choose up to the number given in "pick": the full number when enough photos fit, fewer when few do.
Some are short videos (keyword "video"); a sweet short video is as welcome as a photo.
Prefer sweet and beautiful photos: him smiling, selfies he took, ${chooser ? `the two of them together, him and ${chooser} (who is choosing, and was close to him), ` : ""}cute moments from trips and travels, him with family and friends, beautiful places, warm everyday moments. Tender is welcome; too personal is not.
Leave out: parties and drinking, intimate or private moments (bed, undressed, kissing), anything about hospitals or illness, screenshots, documents and messages, near-duplicates of a photo already chosen, and anything that could be hard for his parents to see.
You see each photo only through its date, the people named in it (${context.name} among them when the family marked him in it), its words, an earlier description of the picture when there is one ("look"), its keywords and how many hearts the family gave it. When nothing tells you what a photo shows, leave it out.
Answer with the chosen ids and a few words why each, the same words in Hebrew, German and English.

${RULES}`;
  const line = (candidate: CalmCandidate) =>
    [
      candidate.id,
      candidate.day ?? "?",
      candidate.people.join(", ") || "-",
      candidate.words.replace(/\s+/g, " ").slice(0, 200) || "-",
      candidate.look?.slice(0, 240) || "-",
      candidate.tags.join(", ") || "-",
      `♥${candidate.hearts}`,
    ].join(" | ");
  const text = filled
    .map((group) => `<group key="${group.key}" pick="${group.pick}" days="${group.days}"${group.name ? ` name="${group.name.replace(/"/g, "'")}"` : ""}>\nid | day | people | words | look | keywords | hearts\n${group.candidates.map(line).join("\n")}\n</group>`)
    .join("\n\n");
  const result = await generate(db, "calm", { name: "calm_selection", system, parts: [{ type: "text", text }], schema: calmSchema, effort: "low" }, memberId);
  // Only ids that were offered, and never more than a group's own number.
  const groupOf = new Map(filled.flatMap((group) => group.candidates.map((candidate) => [candidate.id, group] as const)));
  const taken = new Map<string, number>();
  const out: { id: string; why: CalmWhy }[] = [];
  for (const pick of result.picks) {
    const group = groupOf.get(pick.id);
    if (!group || out.some((other) => other.id === pick.id)) continue;
    const count = taken.get(group.key) ?? 0;
    if (count >= group.pick) continue;
    taken.set(group.key, count + 1);
    const short = (text: string) => text.trim().slice(0, 200);
    out.push({ id: pick.id, why: { he: short(pick.why.he), de: short(pick.why.de), en: short(pick.why.en) } });
  }
  return out;
}
