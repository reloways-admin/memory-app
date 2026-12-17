import type { ThreadItem } from "../thread";
import { type AnyPgColumn, boolean, doublePrecision, index, integer, jsonb, pgTable, primaryKey, serial, text, timestamp } from "drizzle-orm/pg-core";
import type { Spot } from "../geo-shape";

const createdAt = () => timestamp("created_at", { withTimezone: true }).defaultNow().notNull();

/**
 * The person this place remembers, in one row (id 1). Set on /setup, changed on /family.
 * Dates are free text in the same shape as a memory's date: "1961", "1961-05" or "1961-05-03".
 */
export const settings = pgTable("settings", {
  id: integer("id").primaryKey().default(1),
  name: text("name").notNull(),
  /** The name as each language writes it (Ruth, רות); `name` when one is missing. */
  names: jsonb("names").$type<Partial<Record<"he" | "de" | "en", string>>>().notNull().default({}),
  fullName: text("full_name"),
  born: text("born"),
  died: text("died"),
  about: text("about"),
  coverMemoryId: text("cover_memory_id"),
  /**
   * Where the main photo sits in its frame on the home page, as an admin dragged it (lib/cover-focus.ts):
   * { x, y } in percent. Null: the top middle. Choosing another main photo starts it over.
   */
  coverFocus: jsonb("cover_focus").$type<{ x: number; y: number }>(),
  /**
   * The photo at the top of invitation and sign-in emails: a square copy (m/<id>/invite.jpg) of a
   * photo an admin chose, and that photo's memory. The only photo that opens without signing in,
   * at an address nobody can guess (app/p/[file]/route.ts).
   */
  invitePhoto: text("invite_photo"),
  invitePhotoFrom: text("invite_photo_from"),
  /**
   * Who the family can write to on WhatsApp when they need help adding something (the "+" page,
   * members only), and the number in international form, digits only.
   */
  helperName: text("helper_name"),
  helperPhone: text("helper_phone"),
  defaultLang: text("default_lang").notNull().default("en"),
  /** Who runs the optional AI: "claude" or "openai" (lib/ai/provider.ts). Null: whichever key is set. */
  aiProvider: text("ai_provider"),
  /**
   * Which holidays the family keeps (lib/holidays.ts): "christian", "jewish", "muslim". Null until
   * an admin chooses: the German and Christian ones.
   */
  holidaySets: jsonb("holiday_sets").$type<string[]>(),
  /** The weekly email with what's new goes out (lib/news.ts): off until an admin turns it on. */
  newsOn: boolean("news_on").notNull().default(false),
  /** When it last went out (or found nothing new), so it goes at most once a week. */
  newsSentAt: timestamp("news_sent_at", { withTimezone: true }),
  /**
   * Finding people in the photos by their faces (lib/faces.ts): off until an admin turns it on.
   * Turning it off deletes every face pattern kept.
   */
  facesOn: boolean("faces_on").notNull().default(false),
  /**
   * The site names by itself, on every photo, the people it is very sure of by face (lib/face-sweep.ts),
   * kept as "not checked yet" and listed to be gone through (/faces). Off until an admin turns it on.
   */
  facesAuto: boolean("faces_auto").notNull().default(false),
  /**
   * The card of the person remembered among the people (app/subject-actions.ts): so their memories
   * gather on it, they can be found by face, and the selection's AI knows the photos they are in.
   */
  subjectPersonId: text("subject_person_id").references((): AnyPgColumn => people.id, { onDelete: "set null" }),
  /** The quiet selection is what everyone sees first (lib/calm.ts); the whole archive is a tap away. */
  calmOn: boolean("calm_on").notNull().default(false),
  /** Show "Set up by <owner>" on the door page (chosen on setup). */
  founderPublic: boolean("founder_public").notNull().default(true),
  /** The owner hid the "First steps" list on the home page. */
  onboardingDismissed: boolean("onboarding_dismissed").notNull().default(false),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * Everyone who can open the app. They get in with a personal link (/join/TOKEN): only the
 * token's hash is kept, so the link is shown once, when it is made. A new link replaces the old
 * one; a revoked member's link and devices stop working.
 */
export const members = pgTable("members", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** The name as each language writes it (מרים, Miriam), filled in by the AI (lib/translate-run.ts namesLater); `name` when one is missing. */
  names: jsonb("names").$type<Partial<Record<"he" | "de" | "en", string>>>().notNull().default({}),
  role: text("role", { enum: ["owner", "admin", "member"] }).notNull().default("member"),
  /** Lowercase. Lets the member sign in with Google or an email link, besides the personal link. */
  email: text("email").unique(),
  inviteHash: text("invite_hash").unique(),
  inviteCreatedAt: timestamp("invite_created_at", { withTimezone: true }),
  revokedAt: timestamp("revoked_at", { withTimezone: true }),
  lang: text("lang"),
  /**
   * For a member who never chose a language (`lang` empty): the language the place last showed them
   * (their device's or browser's, lib/page.ts), so the emails come in it too (lib/news.ts, lib/alerts.ts).
   */
  seenLang: text("seen_lang"),
  /** When the quiet selection is on (lib/calm.ts): an admin let this member see all the memories too. */
  fullView: boolean("full_view").notNull().default(false),
  /** Who made this member's invitation (shown on their invite page). */
  invitedBy: text("invited_by"),
  /** The profile photo Google gave at the last Google sign-in (an address on Google's servers). */
  picture: text("picture"),
  /** A photo the member chose here themselves ("m/<id>/face.jpg"); shown instead of Google's. */
  photo: text("photo"),
  /**
   * The member's own card on the People page, where their relation lives ("granddaughter",
   * "friend from school"). Set by the member (lib/my-card.ts), at the first visit or in My settings.
   */
  personId: text("person_id")
    .unique()
    .references((): AnyPgColumn => people.id, { onDelete: "set null" }),
  /** When the member answered (or put off) "How do you know …?" at their first visit. */
  relationAskedAt: timestamp("relation_asked_at", { withTimezone: true }),
  /** The weekly email with what's new (lib/news.ts): on until the member turns it off. */
  newsEmail: boolean("news_email").notNull().default(true),
  /** The member's own link to turn that email off without signing in (/news/off/<token>). */
  newsToken: text("news_token").unique(),
  /** For admins: an email when something new comes in (lib/alerts.ts). On until they turn it off. */
  alertEmail: boolean("alert_email").notNull().default(true),
  /**
   * An email when someone comments on what they added (a memory, a note on the wall) or answers their
   * reply (lib/reply-send.ts). On until they turn it off.
   */
  replyEmail: boolean("reply_email").notNull().default(true),
  /** When that email last went: at most one an hour; what comes meanwhile goes with the next one. */
  replyMailAt: timestamp("reply_mail_at", { withTimezone: true }),
  /** Once a day, an email with the hearts left on what they added or wrote (lib/heart-send.ts). On until they turn it off. */
  heartEmail: boolean("heart_email").notNull().default(true),
  /** When that email last went: the next one has the hearts left since. */
  heartMailAt: timestamp("heart_mail_at", { withTimezone: true }),
  /** When that email last went to this admin: the next one says what came in since then. */
  alertSentAt: timestamp("alert_sent_at", { withTimezone: true }),
  /** For admins: when they last opened "Updates" (app/updates): what came after is new, a number on the bell. */
  updatesSeenAt: timestamp("updates_seen_at", { withTimezone: true }),
  createdAt: createdAt(),
  lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
});

/** A sign-in link sent by email: single use, for 30 minutes. Only its hash is kept. */
export const loginTokens = pgTable("login_tokens", {
  id: text("id").primaryKey(),
  memberId: text("member_id")
    .notNull()
    .references(() => members.id, { onDelete: "cascade" }),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  usedAt: timestamp("used_at", { withTimezone: true }),
  /** From an invitation: the address this link confirms, saved on the member when it is used. */
  email: text("email"),
  createdAt: createdAt(),
});

/** A device that opened a member's link. The cookie holds the token; the row its hash. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("sessions_member").on(t.memberId)],
);

/** People who appear in the memories: family and friends (they need not be members). */
export const people = pgTable("people", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** The name as each language writes it (lib/local-names.ts): suggested by the AI, fixable by hand. */
  names: jsonb("names").$type<Partial<Record<"he" | "de" | "en", string>>>().notNull().default({}),
  relation: text("relation"),
  about: text("about"),
  /** "Don't find me by my face": their face is left out, and what was learned of it deleted. */
  faceOptOut: boolean("face_opt_out").notNull().default(false),
  /**
   * Their picture on the People page and beside their name (lib/portrait.ts): a square close-up cut
   * from one photo, m/<their id>/portrait-….jpg. The site picks their clearest face looking straight
   * ahead; a picture chosen by hand (`portraitManual`) stays until it is set back.
   */
  portrait: text("portrait"),
  /** The photo it was cut from (it opens for whoever may see that photo, lib/media-access.ts). */
  portraitFrom: text("portrait_from"),
  /** The face it shows, when cut around a face. */
  portraitFaceId: text("portrait_face_id"),
  portraitManual: boolean("portrait_manual").notNull().default(false),
  createdBy: text("created_by").references(() => members.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * Two cards of one person, made one (lib/people-merge.ts): the card that went into another, as it
 * was, so its words are kept and an old link to it still leads to the card it became part of.
 */
export const peopleMerged = pgTable("people_merged", {
  /** The card that went. */
  id: text("id").primaryKey(),
  /** The card it went into. */
  intoId: text("into_id").references((): AnyPgColumn => people.id, { onDelete: "set null" }),
  name: text("name").notNull(),
  names: jsonb("names").$type<Partial<Record<"he" | "de" | "en", string>>>().notNull().default({}),
  relation: text("relation"),
  about: text("about"),
  mergedBy: text("merged_by").references(() => members.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

export const places = pgTable("places", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  /** The place's name in each language (Lübeck, ליבק): suggested by the AI, fixable by hand. */
  names: jsonb("names").$type<Partial<Record<"he" | "de" | "en", string>>>().notNull().default({}),
  about: text("about"),
  lat: doublePrecision("lat"),
  lng: doublePrecision("lng"),
  createdBy: text("created_by").references(() => members.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/**
 * One memory: a photo with a few words, a video (kept here or linked), a story, or a recording.
 * The date has a precision (lib/dates.ts): a day, a month, a year (maybe "around"), or none.
 * year, month and day are kept apart so the timeline can group by them.
 * A photo is stored twice (full and thumb) as private files; `fullPath` and `thumbPath` are their
 * paths in the store (Vercel Blob online, data/media locally), served by app/media/[...path].
 */
export const memories = pgTable(
  "memories",
  {
    id: text("id").primaryKey(),
    kind: text("kind", { enum: ["photo", "video", "story", "audio", "chat"] }).notNull(),
    title: text("title"),
    text: text("text").notNull().default(""),
    precision: text("precision", { enum: ["day", "month", "year", "none"] }).notNull().default("none"),
    approx: boolean("approx").notNull().default(false),
    year: integer("year"),
    month: integer("month"),
    day: integer("day"),
    /** The exact moment a photo was taken (from the camera), to order a day's photos. */
    takenAt: timestamp("taken_at", { withTimezone: false }),
    placeId: text("place_id").references(() => places.id, { onDelete: "set null" }),
    /** The exact place (venue, address, its page on Google Maps; lib/geo-shape.ts). */
    spot: jsonb("spot").$type<Spot>(),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    fullPath: text("full_path"),
    thumbPath: text("thumb_path"),
    /** A Live Photo's few moving seconds (m/<id>/live.mov or .mp4), played on a long press. */
    clipPath: text("clip_path"),
    /**
     * The photo in high quality, for downloading only (m/<id>/best.jpg, up to 4032 px): kept from new
     * uploads whose photo is bigger than the one shown (fullPath, up to 2048 px). Null for older photos.
     */
    bestPath: text("best_path"),
    /** A video kept here (m/<id>/video.mov or .mp4), its frame in fullPath and thumbPath; else videoUrl links one. */
    videoPath: text("video_path"),
    /** A kept video's or recording's length in seconds. */
    duration: doublePrecision("duration"),
    /** A recording kept here (m/<id>/audio.m4a, .mp3, .wav, .ogg, .opus, .webm or .aac). */
    audioPath: text("audio_path"),
    /** A recording's waveform: 48 heights from 0 to 100, so its tile is drawn without loading the file. */
    peaks: jsonb("peaks").$type<number[]>(),
    /** A recording in the remembered person's own voice; false: someone telling about them. */
    ownVoice: boolean("own_voice").notNull().default(false),
    /** A voice message from a chat: who sent it (as the chat names them), the chat, and "whatsapp" or "telegram". */
    speaker: text("speaker"),
    chatName: text("chat_name"),
    chatApp: text("chat_app"),
    /** A recording's file fingerprint (SHA-256, 32 hex), so the same voice message comes in once. */
    fileHash: text("file_hash"),
    /** What is said in a recording, written down (by the AI, lib/ai/transcribe.ts, or by hand). */
    transcript: text("transcript"),
    /** A moment from a chat: its messages, photos and voice messages (lib/thread.ts). */
    thread: jsonb("thread").$type<ThreadItem[]>(),
    width: integer("width"),
    height: integer("height"),
    bytes: integer("bytes"),
    videoUrl: text("video_url"),
    /** Words that describe what is in it (from the AI or by hand), for search and for Ask. */
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    /** The AI's short description of a photo: never shown as the family's words, used by Ask. */
    aiNote: text("ai_note"),
    /** A photo's fingerprint (lib/import/phash.ts), so the same photo isn't brought in twice. */
    phash: text("phash"),
    authorId: text("author_id").references(() => members.id, { onDelete: "set null" }),
    /**
     * Hidden from the family (lib/memories.ts SHOWN): kept, but on no page except "Hidden" (app/hidden),
     * where whoever may change it shows it again or deletes it. Null: shown.
     */
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    hiddenBy: text("hidden_by").references(() => members.id, { onDelete: "set null" }),
    /**
     * The quiet selection (app/calm, lib/calm.ts): a few memories per year and event, the page everyone
     * sees first when the place turns it on. "suggested" by the AI and waiting for an admin, "in" (chosen),
     * "out" (left out, not suggested again); null: never looked at. Voice messages only by hand.
     */
    calm: text("calm", { enum: ["suggested", "in", "out", "personal"] }),
    /** The AI's few words why it suggested this one, for whoever approves. */
    calmWhy: text("calm_why"),
    /**
     * For a memory without a date: the year the AI thinks it is from (only a question: someone in the
     * family takes it or not, app/date-guess-actions.ts); 0 when it couldn't tell or the family said no.
     */
    dateGuess: integer("date_guess"),
    /** Its few words why, in Hebrew, German and English (a JSON object; lib/calm.ts: calmWhyIn reads it). */
    dateGuessWhy: text("date_guess_why"),
    /**
     * A photo of a photo (a print, a frame, an album page, a screen), as the AI saw it when it came in
     * (app/import-actions.ts publishInbox). The family can be asked which year it is from (/years).
     */
    reprint: boolean("reprint").notNull().default(false),
    /** A photo of a photo still on the day it was photographed again: the AI's year for the picture inside it (only a question). */
    insideYear: integer("inside_year"),
    /** Who in the family gave its year, when it came from their answer (/years, lib/years.ts): shown on its page. */
    yearBy: text("year_by").references(() => members.id, { onDelete: "set null" }),
    /**
     * Something very special, kept for a few people only (lib/calm.ts): the members who see it. It is
     * hidden from everyone else (hiddenAt set); null: as everything else.
     */
    onlyFor: text("only_for").array(),
    createdAt: createdAt(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("memories_ymd").on(t.year, t.month, t.day), index("memories_place").on(t.placeId)],
);

/**
 * Photos brought in together (many files, a folder, a chat export) wait here until the person
 * who brought them looks them over: nothing is shown to the family before that. The photo files
 * are already stored at their final paths (m/<id>/…), so publishing only moves the row.
 */
export const inbox = pgTable(
  "inbox",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** Where it came from: "files", "folder" or "telegram". */
    source: text("source").notNull(),
    fileName: text("file_name"),
    fullPath: text("full_path").notNull(),
    thumbPath: text("thumb_path").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    /** The camera's or the chat's clock, when known. */
    takenAt: timestamp("taken_at"),
    /** The date in the memory's own form ("1961", "1961-05", "1961-05-03"), or null. */
    date: text("date"),
    approx: boolean("approx").notNull().default(false),
    /** Where the date came from: "camera", "name", "chat" or "ai". */
    dateSource: text("date_source"),
    lat: doublePrecision("lat"),
    lng: doublePrecision("lng"),
    phash: text("phash"),
    /** The words sent with the photo in the chat, and who sent them. */
    chatText: text("chat_text"),
    chatFrom: text("chat_from"),
    /** The words that will go with the memory (suggested by the AI, changed by the person). */
    words: text("words").notNull().default(""),
    tags: jsonb("tags").$type<string[]>().notNull().default([]),
    aiNote: text("ai_note"),
    /** What the AI thinks it is when it isn't a memory: "screenshot", "document", "blurry" or "other". */
    flag: text("flag"),
    /**
     * Whether the family may want to look before everyone sees it (the AI's guess, never a decision):
     * "illness", "last_days", "body", "private_info", "conflict" or "other", with a few words why.
     */
    care: text("care"),
    careReason: text("care_reason"),
    /** Kept aside by the person: it stays here, unpublished, until they decide. */
    held: boolean("held").notNull().default(false),
    /**
     * A photo of a photo (a print, a frame, an album page, a screen), as the AI saw it. It keeps the
     * day it was taken; its camera place is only where it was photographed again.
     */
    reprint: boolean("reprint").notNull().default(false),
    /**
     * For a photo of a photo with a camera date: the AI's year for the picture inside, when it is
     * another year. The photo then waits under "look first", and one tap moves it there.
     */
    insideYear: integer("inside_year"),
    /** The few moving seconds an iPhone keeps with a Live Photo (m/<id>/live.mov), when brought in with it. */
    clipPath: text("clip_path"),
    /** The photo in high quality, for downloading (m/<id>/best.jpg); it goes with it into memories.bestPath. */
    bestPath: text("best_path"),
    /** The AI's 1–5 for how good the picture is to keep: the best of near-identical photos is suggested. */
    quality: integer("quality"),
    /** "photo", or "video": a video file brought in (m/<id>/video.mov), its frame as the photo. */
    kind: text("kind").notNull().default("photo"),
    videoPath: text("video_path"),
    /** A video's length in seconds. */
    duration: doublePrecision("duration"),
    /** A place and people chosen when bringing them in (a shared album), carried over on publishing. */
    placeId: text("place_id").references(() => places.id, { onDelete: "set null" }),
    personIds: jsonb("person_ids").$type<string[]>().notNull().default([]),
    aiDone: boolean("ai_done").notNull().default(false),
    /** Where the photo itself shows it was taken (a landmark, a skyline, a sign), as the AI saw it. */
    seenPlace: text("seen_place"),
    /**
     * The place this photo will be under (a town, an island…), in the place's main language: the
     * AI's suggestion from the camera's location, what is seen and photos taken close in time, or
     * the person's own. Its names in each language come with it. Becomes a place when published.
     */
    place: text("place"),
    placeNames: jsonb("place_names").$type<Partial<Record<"he" | "de" | "en", string>>>(),
    /** How the place was found: "location", "seen", "nearby" (photos close in time), or "person". */
    placeBasis: text("place_basis"),
    /** Whether a place has been looked for (by the AI, or set by the person). */
    placeDone: boolean("place_done").notNull().default(false),
    /** The exact place (venue, address, map link; lib/geo-shape.ts): from the camera's point, or chosen. */
    spot: jsonb("spot").$type<Spot>(),
    /** Whether the address at the camera's point has been looked for. */
    spotDone: boolean("spot_done").notNull().default(false),
    /** The person's ✓ (true) or ✗ (false), kept until published; null: as the AI left it. */
    chosen: boolean("chosen"),
    createdAt: createdAt(),
  },
  (t) => [index("inbox_owner").on(t.ownerId)],
);

/**
 * Voice messages brought in from a WhatsApp or Telegram chat export wait here, only for whoever
 * brought them, until they publish them (components/import/VoiceReview.tsx). Kept apart from the
 * photos' list: they need none of its steps (the AI's look, addresses, places). The files are
 * already at their final paths (m/<id>/audio.<ext>), so publishing only moves the row.
 */
export const voiceInbox = pgTable(
  "voice_inbox",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** "whatsapp" or "telegram". */
    chatApp: text("chat_app").notNull(),
    chatName: text("chat_name"),
    fileName: text("file_name"),
    audioPath: text("audio_path").notNull(),
    bytes: integer("bytes").notNull(),
    duration: doublePrecision("duration"),
    peaks: jsonb("peaks").$type<number[]>(),
    fileHash: text("file_hash"),
    /** When it was sent, by the chat's clock (kept as wall time in UTC, like a camera's). */
    sentAt: timestamp("sent_at"),
    /** Who sent it, as the chat names them, and whether that is the remembered person. */
    speaker: text("speaker"),
    ownVoice: boolean("own_voice").notNull().default(false),
    words: text("words").notNull().default(""),
    transcript: text("transcript"),
    createdAt: createdAt(),
  },
  (t) => [index("voice_inbox_owner").on(t.ownerId)],
);

/**
 * Moments the AI found in a chat (components/import/ChatImport.tsx), waiting only for whoever
 * brought them: a short conversation with its photos and voice messages, already stored at
 * m/<id>/…, until they publish it as a memory of kind "chat" or leave it out.
 */
export const momentInbox = pgTable(
  "moment_inbox",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    chatApp: text("chat_app").notNull(),
    chatName: text("chat_name"),
    /** The AI's title, in the bringer's language; changed by them. */
    title: text("title").notNull().default(""),
    /** Why the AI suggests it, in a few words. */
    why: text("why"),
    /** A moment the family may want to look at first (the hardest days), as the AI saw it. */
    care: boolean("care").notNull().default(false),
    sentAt: timestamp("sent_at"),
    thread: jsonb("thread").$type<ThreadItem[]>().notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("moment_inbox_owner").on(t.ownerId)],
);

/**
 * What a chat says about photos that are already here (or waiting in my own "To review"): the
 * same photo was found in a WhatsApp or Telegram export (components/import/ChatImport.tsx), and the
 * chat gives what the photo is missing: when it was sent (or taken, as the AI read the messages
 * around it), the words sent with it, a place. Waiting only for whoever brought the chat, until
 * they apply it (only what is missing is filled) or dismiss it.
 */
export const linkInbox = pgTable(
  "link_inbox",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** "memory" (published) or "inbox" (my own waiting photo), and its id. */
    targetKind: text("target_kind").notNull(),
    targetId: text("target_id").notNull(),
    chatApp: text("chat_app").notNull(),
    chatName: text("chat_name"),
    sentAt: timestamp("sent_at"),
    sender: text("sender"),
    /** The suggested date ("2019", "2019-08", "2019-08-12"), maybe "around", and why: "sent" or "chat" (read in the messages). */
    date: text("date"),
    approx: boolean("approx").notNull().default(false),
    dateBasis: text("date_basis"),
    words: text("words"),
    place: text("place"),
    why: text("why"),
    createdAt: createdAt(),
  },
  (t) => [index("link_inbox_owner").on(t.ownerId)],
);

/**
 * Events a chat tells about (a trip, a visit, a first date), found by the AI when the chat was
 * read: waiting for whoever brought the chat to name those days on the timeline, or to ask the
 * family about them (`asked`: shown to every member on /help/days, "were you there? photos?").
 */
export const eventInbox = pgTable(
  "event_inbox",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** "YYYY-MM-DD", the first and last day. */
    fromDay: text("from_day").notNull(),
    toDay: text("to_day").notNull(),
    name: text("name").notNull(),
    /** "trip", "visit", "celebration", "first" or "other". */
    kind: text("kind").notNull().default("other"),
    why: text("why"),
    place: text("place"),
    chatApp: text("chat_app").notNull(),
    chatName: text("chat_name"),
    asked: boolean("asked").notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("event_inbox_owner").on(t.ownerId)],
);

/**
 * Names for days that belong together on the timeline (a trip, a wedding), which the timeline
 * groups by itself (lib/events.ts). Kept by the group's first day, so a group keeps its name when
 * photos are added to it. Suggested by the AI or written by a member, in each language.
 */
export const eventTitles = pgTable("event_titles", {
  day: text("day").primaryKey(),
  title: text("title").notNull(),
  names: jsonb("names").$type<Partial<Record<"he" | "de" | "en", string>>>().notNull().default({}),
  /** "ai" when suggested, "member" when someone wrote it. */
  source: text("source").notNull().default("ai"),
  /**
   * For days away from home (lib/trips.ts): "trip" when a member kept them as one trip (its name
   * above), "not_trip" when they said it isn't one (those days are then grouped by date only).
   */
  kind: text("kind"),
  /** A holiday kept by name ("holiday" above): its last day, so its photos are one group to there. */
  until: text("until"),
  updatedBy: text("updated_by").references(() => members.id, { onDelete: "set null" }),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * A family's own days that come back every year (lib/holidays.ts): a birthday, the day two people
 * met. Added by a member, or found in a chat and waiting for a member's yes ("suggested").
 */
export const yearlyDays = pgTable("yearly_days", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  month: integer("month").notNull(),
  day: integer("day").notNull(),
  /** "birthday", "anniversary" or "other". */
  kind: text("kind").notNull().default("other"),
  /** "kept", or "suggested" (from a chat) until a member says yes. */
  status: text("status").notNull().default("kept"),
  /** "member" or "chat". */
  source: text("source").notNull().default("member"),
  /** Why a chat suggests it, in a few words. */
  why: text("why"),
  addedBy: text("added_by").references(() => members.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

/** Holidays a member said "not this" to ("christmas:2025-12-24"): not suggested again. */
export const holidaySkips = pgTable("holiday_skips", {
  key: text("key").primaryKey(),
  skippedBy: text("skipped_by").references(() => members.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const memoryPeople = pgTable(
  "memory_people",
  {
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.memoryId, t.personId] }), index("memory_people_person").on(t.personId)],
);

/**
 * "Not in this photo": what a member said while finding someone's photos (lib/find-person.ts),
 * so the same photo isn't offered for them again; and who left a photo's "Who's in the photo"
 * because no face of theirs is on it (lib/face-fix.ts: followFaces). `bySite`: the site took them
 * off by itself, from faces it matched surely; shown on the photo, to be put back.
 */
export const peopleNotIn = pgTable(
  "people_not_in",
  {
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    bySite: boolean("by_site").default(false).notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.memoryId, t.personId] })],
);

/**
 * Someone a member said is in a photo though no face of theirs is named there (they put them back,
 * kept them, or added them by hand): "Who's in the photo" keeps them when it follows the faces
 * (lib/face-fix.ts: followFaces).
 */
export const peopleKeptIn = pgTable(
  "people_kept_in",
  {
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.memoryId, t.personId] })],
);

/**
 * A face found on a photo (lib/faces.ts) by this site's own server (lib/face-server.ts): where it is
 * on the photo (0 to 1 of its width and height), its eyes, nose and mouth, and its pattern (512
 * numbers), which is never shown and never leaves this place. `personId` once a member said who it
 * is. Since 0.6.27 (migration 0051); the faces the first model found are kept in faces_first.
 */
export const faces = pgTable(
  "faces",
  {
    id: text("id").primaryKey(),
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    box: jsonb("box").$type<{ x: number; y: number; w: number; h: number }>().notNull(),
    /** Eyes, nose and mouth corners: ten numbers, as parts of the photo's width and height. */
    points: jsonb("points").$type<number[]>(),
    /**
     * 512 numbers as 4-byte floats, in base64 (lib/face-model.ts: encodePattern). None for a face
     * named on the first model's faces that the second didn't find: it keeps its name, and isn't compared.
     */
    pattern: text("pattern"),
    score: doublePrecision("score"),
    personId: text("person_id").references(() => people.id, { onDelete: "set null" }),
    namedBy: text("named_by").references(() => members.id, { onDelete: "set null" }),
    /** Named by the site itself, as very near the faces named by hand (app/face-actions.ts), until someone checks it. */
    auto: boolean("auto").notNull().default(false),
    /** A member said it's someone they don't know: never asked about, grouped or named by the site, and it holds nothing back. */
    ignored: boolean("ignored").notNull().default(false),
    /** Whether naming this face put the person in the photo's "Who's in it" (null: named before this was kept). */
    addedWho: boolean("added_who"),
    /** Unnamed faces that look alike share a group, asked about once: "Who is this?" (lib/face-sweep.ts). */
    groupId: text("group_id"),
    createdAt: createdAt(),
  },
  (t) => [index("faces_memory").on(t.memoryId), index("faces_person").on(t.personId), index("faces_group").on(t.groupId)],
);

/**
 * When the faces were last gone over as a whole (lib/face-sweep.ts): what they looked like then, so
 * the pass runs again only once something changed (a photo, a name, an answer). One row (id 1).
 */
export const faceSweeps = pgTable("face_sweeps", {
  id: integer("id").primaryKey().default(1),
  signature: text("signature").notNull(),
  sweptAt: timestamp("swept_at", { withTimezone: true }).defaultNow().notNull(),
});

/**
 * The photos already looked at for faces (also those with none), so each is looked at once. A look
 * that began and hasn't ended yet counts -1 faces (lib/face-job.ts).
 */
export const faceScans = pgTable("face_scans", {
  memoryId: text("memory_id")
    .primaryKey()
    .references(() => memories.id, { onDelete: "cascade" }),
  faces: integer("faces").notNull(),
  /** How long the look took, in milliseconds. */
  ms: integer("ms"),
  /** Why the photo couldn't be looked at, when it couldn't. */
  error: text("error"),
  createdAt: createdAt(),
});

/**
 * The faces found on photos while they are being added, before they are saved (app/api/faces/look):
 * kept for the one who adds them until the photos are saved (then they become faces), and deleted
 * after two days when they never were (lib/face-job.ts).
 */
export const faceWaits = pgTable(
  "face_waits",
  {
    id: text("id").primaryKey(),
    /** The id the photo will have once saved (app/actions.ts: prepareUploads). */
    uploadId: text("upload_id").notNull(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    box: jsonb("box").$type<{ x: number; y: number; w: number; h: number }>().notNull(),
    points: jsonb("points").$type<number[]>().notNull(),
    score: doublePrecision("score").notNull(),
    pattern: text("pattern").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("face_waits_upload").on(t.uploadId)],
);

/**
 * What the first face model (face-api in the browser, 128 numbers a face) found and was told, as it
 * was when the site moved to the second model (migration 0051). Kept, used by nothing; deleted with
 * the rest when faces are turned off, and a person's when they ask not to be found.
 */
export const facesFirst = pgTable(
  "faces_first",
  {
    id: text("id").primaryKey(),
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    box: jsonb("box").$type<{ x: number; y: number; w: number; h: number }>().notNull(),
    pattern: jsonb("pattern").$type<number[]>().notNull(),
    score: doublePrecision("score"),
    personId: text("person_id").references(() => people.id, { onDelete: "set null" }),
    namedBy: text("named_by").references(() => members.id, { onDelete: "set null" }),
    auto: boolean("auto").notNull().default(false),
    addedWho: boolean("added_who"),
    createdAt: createdAt(),
  },
  (t) => [index("faces_first_person").on(t.personId)],
);

/** The first model's "not them" answers, kept with its faces (faces_first). */
export const facesNotFirst = pgTable(
  "faces_not_first",
  {
    faceId: text("face_id")
      .notNull()
      .references(() => facesFirst.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.faceId, t.personId] })],
);

/** The photos the first model had looked at, kept with its faces (faces_first). */
export const faceScansFirst = pgTable("face_scans_first", {
  memoryId: text("memory_id")
    .primaryKey()
    .references(() => memories.id, { onDelete: "cascade" }),
  faces: integer("faces").notNull(),
  createdAt: createdAt(),
});

/**
 * The second face model's faces while it was tried quietly beside the first (0.6.26). Empty since
 * migration 0051 moved them into faces; kept until the move has been checked.
 */
export const faceTrials = pgTable(
  "face_trials",
  {
    id: text("id").primaryKey(),
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    box: jsonb("box").$type<{ x: number; y: number; w: number; h: number }>().notNull(),
    /** Eyes, nose and mouth corners: ten numbers, as parts of the photo's width and height. */
    points: jsonb("points").$type<number[]>().notNull(),
    score: doublePrecision("score").notNull(),
    /** 512 numbers as 4-byte floats, in base64 (lib/face-model.ts: encodePattern). */
    pattern: text("pattern").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("face_trials_memory").on(t.memoryId)],
);

/** The photos the second model looked at during its trial; moved into face_scans by migration 0051, like face_trials. */
export const faceTrialScans = pgTable("face_trial_scans", {
  memoryId: text("memory_id")
    .primaryKey()
    .references(() => memories.id, { onDelete: "cascade" }),
  faces: integer("faces").notNull(),
  /** How long the look took, in milliseconds. */
  ms: integer("ms"),
  /** Why the photo couldn't be looked at, when it couldn't. */
  error: text("error"),
  createdAt: createdAt(),
});

/** "Not them": a face a member said is not this person, so it isn't suggested for them again. */
export const facesNot = pgTable(
  "faces_not",
  {
    faceId: text("face_id")
      .notNull()
      .references(() => faces.id, { onDelete: "cascade" }),
    personId: text("person_id")
      .notNull()
      .references(() => people.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.faceId, t.personId] })],
);

export const comments = pgTable(
  "comments",
  {
    id: text("id").primaryKey(),
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    memberId: text("member_id").references(() => members.id, { onDelete: "set null" }),
    text: text("text").notNull(),
    createdAt: createdAt(),
    /** When its writer last changed it ("edited" shows beside it). */
    editedAt: timestamp("edited_at", { withTimezone: true }),
    /** Written as personal: seen in the personal area only (the writer, admins and whoever sees everything): lib/calm.ts. */
    personal: boolean("personal").notNull().default(false),
  },
  (t) => [index("comments_memory").on(t.memoryId)],
);

/** One heart per member per memory. */
export const hearts = pgTable(
  "hearts",
  {
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.memoryId, t.memberId] })],
);

/** One heart per member per comment: shown with names under it, never a count (components/Comments.tsx). */
export const commentHearts = pgTable(
  "comment_hearts",
  {
    commentId: text("comment_id")
      .notNull()
      .references(() => comments.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.memberId] })],
);

/**
 * The wall: words without a photo, apart from the timeline (a note to him, a thought, a line
 * of longing). Not dated to his life: dated by when they were written.
 */
export const notes = pgTable(
  "notes",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id").references(() => members.id, { onDelete: "set null" }),
    text: text("text").notNull(),
    /** Written as personal: only in the personal area (the writer, admins and whoever sees everything), not on the selection (lib/calm.ts). */
    personal: boolean("personal").notNull().default(false),
    createdAt: createdAt(),
    /** Put right after it was written (app/actions.ts editNote): when (shown on the note as "edited"), and by whom (its writer or an admin; kept, not shown). */
    editedAt: timestamp("edited_at", { withTimezone: true }),
    editedBy: text("edited_by").references(() => members.id, { onDelete: "set null" }),
  },
  (t) => [index("notes_created").on(t.createdAt)],
);

/** One heart per member per note on the wall: shown with names under it, never a count (components/NoteReplies.tsx). */
export const noteHearts = pgTable(
  "note_hearts",
  {
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.memberId] })],
);

/**
 * A reply under a note on the wall: seen by whoever sees the note (lib/note-replies.ts), so it has
 * no "personal" of its own. Gone with its note. An answer to a reply has `parentId`: it shows under
 * that reply, one step in, as on Facebook; an answer to an answer goes under the same reply.
 */
export const noteComments = pgTable(
  "note_comments",
  {
    id: text("id").primaryKey(),
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    memberId: text("member_id").references(() => members.id, { onDelete: "set null" }),
    /** The reply this answers (never itself an answer: one step in only). Its answers go with it. */
    parentId: text("parent_id").references((): AnyPgColumn => noteComments.id, { onDelete: "cascade" }),
    /** Whose reply or answer this answers: they get the email about it (lib/reply-send.ts). */
    toMemberId: text("to_member_id").references(() => members.id, { onDelete: "set null" }),
    text: text("text").notNull(),
    createdAt: createdAt(),
    /** When its writer last changed it ("edited" shows beside it). */
    editedAt: timestamp("edited_at", { withTimezone: true }),
  },
  (t) => [index("note_comments_note").on(t.noteId)],
);

/** One heart per member per reply under a note, as on a memory's comments. */
export const noteCommentHearts = pgTable(
  "note_comment_hearts",
  {
    commentId: text("comment_id")
      .notNull()
      .references(() => noteComments.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.memberId] })],
);

/**
 * A small photo in the weekly email (lib/news.ts): email apps load it without signing in, so each
 * gets an address nobody can guess (/p/w/TOKEN.jpg, app/p/w/[token]/route.ts) for 30 days. Only
 * the token's hash is kept. It opens the photo's small size only, and only while the photo is
 * shown and in the selection.
 */
export const mailPhotos = pgTable(
  "mail_photos",
  {
    tokenHash: text("token_hash").primaryKey(),
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("mail_photos_expires").on(t.expiresAt)],
);

/**
 * Someone without a personal link asks to come in. Their device keeps a token (cookie); once an
 * admin approves, that device can come in with no link to send. Only the token's hash is kept.
 */
export const accessRequests = pgTable(
  "access_requests",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    relation: text("relation"),
    message: text("message"),
    /** From a Google sign-in by someone not yet invited: given to the member on approval. */
    email: text("email"),
    tokenHash: text("token_hash").notNull().unique(),
    /** A member's suggestion of someone to invite (app/suggest), not someone asking themselves: who suggested them. */
    suggestedBy: text("suggested_by").references(() => members.id, { onDelete: "set null" }),
    /** The language of the invitation a suggestion asks for (he, de or en). */
    lang: text("lang"),
    status: text("status", { enum: ["pending", "approved", "declined"] }).notNull().default("pending"),
    memberId: text("member_id").references(() => members.id, { onDelete: "set null" }),
    decidedBy: text("decided_by").references(() => members.id, { onDelete: "set null" }),
    decidedAt: timestamp("decided_at", { withTimezone: true }),
    createdAt: createdAt(),
  },
  (t) => [index("access_requests_status").on(t.status)],
);

/**
 * A text translated once and kept for everyone: a memory's title or words, a comment, a note.
 * `sourceHash` is the hash of the text it was made from: when the text changes, it is made again.
 */
export const translations = pgTable(
  "translations",
  {
    // A plain text column: the kinds are lib/translate.ts's TEXT_KINDS (waiting words included), kept here in step.
    kind: text("kind", {
      enum: [
        "memory.title",
        "memory.text",
        "memory.transcript",
        "memory.message",
        "memory.tags",
        "comment",
        "note",
        "note.comment",
        "person.relation",
        "person.about",
        "place.about",
        "link.words",
        "link.why",
        "moment.title",
        "moment.why",
        "moment.message",
        "event.name",
        "event.why",
        "inbox.words",
        "inbox.care",
        "voice.transcript",
      ],
    }).notNull(),
    sourceId: text("source_id").notNull(),
    lang: text("lang", { enum: ["he", "de", "en"] }).notNull(),
    sourceHash: text("source_hash").notNull(),
    sourceLang: text("source_lang"),
    text: text("text").notNull(),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.kind, t.sourceId, t.lang] })],
);

/**
 * A slideshow: photos (and stories, as text slides) chosen from the memories, in an order the
 * family sets, each with its words (the memory's own, or words changed for this show only).
 * Played full screen, e.g. at a gathering.
 */
export const slideshows = pgTable("slideshows", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  /** Seconds per slide. */
  seconds: integer("seconds").notNull().default(6),
  showWords: boolean("show_words").notNull().default(true),
  showDates: boolean("show_dates").notNull().default(true),
  /** A slow zoom on each photo. */
  motion: boolean("motion").notNull().default(true),
  /**
   * Movement (lib/show-movement.ts): a Live photo's few seconds play once and stop on the photo,
   * a kept video plays a short piece and stops; false: photos only, every slide still.
   */
  movement: boolean("movement").notNull().default(true),
  /** The closing card (the name and "with love") after the last slide; false: it ends with the last slide. */
  endCard: boolean("end_card").notNull().default(true),
  /**
   * Who sees it: "private" (only its maker, while it is being prepared), "chosen" (its maker and the
   * members in slideshow_people, who may also change it), or "all". A new one starts private.
   */
  visibility: text("visibility").notNull().default("private"),
  /** Words on the opening card, under the title (a dedication, a few lines); null: the title only. */
  opening: text("opening"),
  /** The place's main photo (settings.coverMemoryId) on the opening card, beside its words. */
  openingPhoto: boolean("opening_photo").notNull().default(false),
  /** A slide pinned as the first, or as the last: it stays there through "by time", shuffling and the AI. */
  firstId: text("first_id").references(() => memories.id, { onDelete: "set null" }),
  lastId: text("last_id").references(() => memories.id, { onDelete: "set null" }),
  createdBy: text("created_by").references(() => members.id, { onDelete: "set null" }),
  createdAt: createdAt(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

/** The members a slideshow's maker chose to see it and work on it with them ("chosen"). */
export const slideshowPeople = pgTable(
  "slideshow_people",
  {
    slideshowId: text("slideshow_id")
      .notNull()
      .references(() => slideshows.id, { onDelete: "cascade" }),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
  },
  (t) => [primaryKey({ columns: [t.slideshowId, t.memberId] })],
);

export const slideshowItems = pgTable(
  "slideshow_items",
  {
    slideshowId: text("slideshow_id")
      .notNull()
      .references(() => slideshows.id, { onDelete: "cascade" }),
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    /** Words for this show only; null = the memory's own words. */
    caption: text("caption"),
  },
  (t) => [primaryKey({ columns: [t.slideshowId, t.memoryId] }), index("slideshow_items_order").on(t.slideshowId, t.position)],
);

/** Every call to Claude, with its tokens and cost, so the family sees what the AI costs. */
export const aiCalls = pgTable("ai_calls", {
  id: serial("id").primaryKey(),
  kind: text("kind").notNull(),
  model: text("model").notNull(),
  inputTokens: integer("input_tokens").notNull().default(0),
  outputTokens: integer("output_tokens").notNull().default(0),
  cacheReadTokens: integer("cache_read_tokens").notNull().default(0),
  cacheWriteTokens: integer("cache_write_tokens").notNull().default(0),
  costUsd: doublePrecision("cost_usd").notNull().default(0),
  ok: boolean("ok").notNull().default(true),
  memberId: text("member_id").references(() => members.id, { onDelete: "set null" }),
  createdAt: createdAt(),
});

/** A memory's date before a family answer moved it (lib/years.ts), to take the answer back. */
export type YearBefore = {
  precision: "day" | "month" | "year" | "none";
  approx: boolean;
  year: number | null;
  month: number | null;
  day: number | null;
  takenAt: string | null;
  insideYear: number | null;
  yearBy: string | null;
};

/**
 * Asking someone in the family which year photos of printed photos are from (/years, lib/years.ts):
 * one row per person asked. They go through all the photos in one list, change what isn't right,
 * and send once at the end. Nothing on the site changes before that (sentAt).
 */
export const yearAsks = pgTable(
  "year_asks",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    askedBy: text("asked_by").references(() => members.id, { onDelete: "set null" }),
    createdAt: createdAt(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
  },
  (t) => [index("year_asks_member").on(t.memberId)],
);

/** One photo in an ask: the year shown with it, the answer while it is being written, and what sending it did. */
export const yearAnswers = pgTable(
  "year_answers",
  {
    askId: text("ask_id")
      .notNull()
      .references(() => yearAsks.id, { onDelete: "cascade" }),
    memoryId: text("memory_id")
      .notNull()
      .references(() => memories.id, { onDelete: "cascade" }),
    position: integer("position").notNull().default(0),
    /** The year shown with it when asked: its own, or the AI's for the picture inside; null: none yet. */
    shownYear: integer("shown_year"),
    /** "same" (the shown year is right), "changed" (to year), "unknown"; null: not touched (sent as "same" when it shows a year). */
    answer: text("answer", { enum: ["same", "changed", "unknown"] }),
    year: integer("year"),
    /**
     * After sending: "applied" (the memory has this year now), "kept" (it already had it), "conflict"
     * (someone else's answer gave another year: an admin chooses), "undone" (an admin took it back),
     * "lost" (an admin chose another answer). Null: not sent, or "don't know".
     */
    outcome: text("outcome", { enum: ["applied", "kept", "conflict", "undone", "lost"] }),
    /** The memory's date before this answer moved it, to take it back. */
    before: jsonb("before").$type<YearBefore>(),
  },
  (t) => [primaryKey({ columns: [t.askId, t.memoryId] }), index("year_answers_memory").on(t.memoryId)],
);

export type Member = typeof members.$inferSelect;
export type Memory = typeof memories.$inferSelect;
export type Person = typeof people.$inferSelect;
export type Place = typeof places.$inferSelect;
export type Settings = typeof settings.$inferSelect;

/** Addresses already found for a point (about 10 m), so a place photographed often is asked for once. */
export const geoCache = pgTable("geo_cache", {
  key: text("key").primaryKey(),
  spot: jsonb("spot").$type<Spot | null>(),
  createdAt: createdAt(),
});

/**
 * The public demo's own state (lib/demo-reset.ts): when it last went back to its first state, and
 * which demo files are stored. One row; used only in demo mode, empty everywhere else.
 */
export const demoState = pgTable("demo_state", {
  id: integer("id").primaryKey(),
  resetAt: timestamp("reset_at", { withTimezone: true }).notNull(),
  filesKey: text("files_key"),
});
