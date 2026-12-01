import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/lib/db/client";
import { aiCalls, settings } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { claudeGenerate } from "./claude";
import { openaiGenerate } from "./openai";
import { AiError, aiEnabled, availableProviders, pickProvider, PROVIDER_NAME, type GenerateInput, type Provider } from "./provider";

/**
 * The AI's tasks: photo suggestions, Ask, translation. Each is one structured answer from the
 * provider the family chose (Claude or GPT), made only by a button, and recorded with its cost.
 */
export { AiError, aiEnabled, availableProviders, PROVIDER_NAME };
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
  const system = `You help a family keep the memories of ${context.name} in a private memorial album.
${about(context)}
For each photo you get its index, the words the family already wrote (maybe none) and its date (maybe none).
Write suggested words in ${LANG_NAME[lang]} only for photos without words: a few simple words about the moment (what is happening, where it seems to be), never names of people.
Estimate a year only for photos without a date, and only when the photo gives a real basis.
A photo of a photo (a print on a table, in a hand or in a frame, an album page, a screen) carries the date it was photographed again, not the date of the picture inside: say so, and estimate the year of the picture inside it the same careful way.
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
  const answer = await generate(db, "photo_suggestions", { name: "photo_suggestions", system, parts, schema: photoSuggestionSchema, effort: "low" }, memberId);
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
  const system = `You translate short texts that family and friends wrote in a private memorial album for ${personName || "someone they loved"}.
Translate each text into ${LANG_NAME[lang]}, faithfully and warmly, the way the writer would have said it in that language.
Keep line breaks, keep the meaning and the tone, add nothing and explain nothing. Keep emojis.
Names of people and places: write them as they sound, in the target language's script, never swapped for a local name of the same origin.
${personName ? `In ${LANG_NAME[lang]}, the person remembered is written ${personName}.` : ""}
If a text is already in ${LANG_NAME[lang]}, return it unchanged.
Answer for every key, with the language the text was written in.`;
  const text = items.map((item) => `<text key="${item.key}">\n${item.text}\n</text>`).join("\n\n");
  const answer = await generate(db, "translate", { name: "translations", system, parts: [{ type: "text", text }], schema: translationSchema, effort: "low" }, memberId);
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
  const system = `You write the names of people and places from a private family memorial album in Hebrew, German and English.
A place: the name that language usually uses for it (München: Munich in English, מינכן in Hebrew; Lübeck: ליבק in Hebrew). A place with no usual name in a language is written as it sounds, in that language's letters.
A person: never a different name and never a translation of its meaning. Only the same name written as it sounds in that language's letters (Lena: לנה in Hebrew; שירה: Shira in German and English). German and English both use Latin letters, so a name already in Latin letters stays exactly as written in both.
A family word that is not a name (Oma, Tante Lisa, סבתא) is translated as a family would say it (Oma: Grandma, סבתא).
Keep the spelling the family used in its own language exactly. Add nothing and explain nothing. Answer for every key.`;
  const text = items.map((item) => `<${item.kind} key="${item.key}">${item.name}</${item.kind}>`).join("\n");
  const answer = await generate(db, "names", { name: "names", system, parts: [{ type: "text", text }], schema: namesSchema, effort: "low" }, memberId);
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
        .describe("True when the picture mainly shows another picture: a printed photo held or lying somewhere, a framed photo, an album page, a slide, or a photo on a screen. Its date is then only the day it was photographed again."),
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
A photo of a photo (a print on a table, in a hand or in a frame, an album page, a screen) carries the date it was photographed again, not the date of the picture inside: say so, and estimate the year of the picture inside it the same careful way.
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
  const answer = await generate(db, "import_sort", { name: "sorted_photos", system, parts, schema: sortSchema, effort: "low" }, memberId);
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
};

export async function nameEvents(db: Db, items: EventToName[], context: PlaceContext, memberId: string | null): Promise<LocalNames[]> {
  if (items.length === 0) return [];
  const system = `You name groups of photos in a private family memorial album for ${context.name}, in Hebrew, German and English.
${about(context)}
Each group is a few days that belong together: a trip, a wedding, a holiday. You get its dates, its place when known and the words the family wrote under its photos.
When a group comes with a given name, write that same name in each language: keep its meaning and keep names of people and places as the family wrote them, only in each language's letters.
Otherwise suggest a short, plain name of two to five words, as a family member would say it ("Summer on Sylt", "Lena's wedding"). Use only what the words, the place and the dates show; never guess who someone is. Without enough to go on, use the place and the season, or the month.
No quotes, no dates in numbers, no emoji. Answer for every key.`;
  const text = items
    .map((item) => {
      const lines = [`<group key="${item.key}" from="${item.from}" to="${item.to}"${item.place ? ` place="${item.place}"` : ""}>`];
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
