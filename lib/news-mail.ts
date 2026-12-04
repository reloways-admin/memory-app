/**
 * The weekly email with what's new in the shared album (lib/news.ts), as its reader can see it.
 * With a look at it (`preview`): who added photos and videos, with small photos of those an admin
 * put in the selection (each at its own address for 30 days, app/p/w/[token]); stories with their
 * first words; recordings; chat moments; notes on the wall; comments; the memory with the most
 * hearts; each with a link straight to it. Without one: how many of each, and who added them.
 * One button to the place, and a link to stop getting it. No database here (tested).
 */
import type { Lang } from "@/lib/dates";

export type News = {
  photos: number;
  videos: number;
  voices: number;
  stories: number;
  moments: number;
  comments: number;
  hearts: number;
  /** Notes on the wall. */
  wall: number;
  /** Who added this week's memories and notes, the most first. */
  authors: { name: string; n: number }[];
  /** Days that got a name this week ("Gran Canaria · Januar 2026"), in the reader's language. */
  named: string[];
  /** A look at what came in, with links (lib/news.ts whatsNew with `preview`). */
  preview?: NewsPreview;
};

type Kind = "photo" | "video" | "story" | "audio" | "chat";

/** A few of each, the newest first; ids are memories (/m/ID). */
export type NewsPreview = {
  /** Who added photos and videos, the most first; `first` is their newest, `shots` small photos ("/p/w/…", `tall`: height ÷ width). */
  albums: { author: string; photos: number; videos: number; first: string; shots: { id: string; src: string; video: boolean; tall: number | null }[] }[];
  stories: { id: string; title: string | null; text: string; author: string | null }[];
  voices: { id: string; title: string | null; seconds: number | null; author: string | null }[];
  moments: { id: string; title: string | null; author: string | null }[];
  notes: { text: string; author: string | null }[];
  /** On which memory (its id, title and kind), what was said, and who said it. */
  comments: { id: string; title: string | null; kind: string; text: string; author: string | null }[];
  /** The memory with the most new hearts. */
  loved: { id: string; title: string | null; kind: string } | null;
};

/** The new memories (the subject's number, and Manage's "this week so far"). */
export const newsTotal = (news: News) => news.photos + news.videos + news.voices + news.stories + news.moments;

/** Anything new: the email goes out when this isn't 0, also for a week of only comments or hearts. */
export const newsCount = (news: News) => newsTotal(news) + news.wall + news.comments + news.hearts;

/** At most once a week: a little less than seven days, so the weekly run never just misses it. */
export function dueForNews(last: Date | null, now: Date): boolean {
  return !last || now.getTime() - last.getTime() >= 6.5 * 86_400_000;
}

type Text = {
  dir: "rtl" | "ltr";
  subject: (who: string, n: number) => string;
  /** The subject of a week with no new memories, only notes, comments or hearts. */
  quiet: (who: string) => string;
  title: string;
  intro: (who: string) => string;
  photos: (n: number) => string;
  videos: (n: number) => string;
  voices: (n: number) => string;
  stories: (n: number) => string;
  moments: (n: number) => string;
  wall: (n: number) => string;
  comments: (n: number) => string;
  hearts: (n: number) => string;
  by: (list: string) => string;
  named: (list: string) => string;
  button: string;
  footer: string;
  off: string;
};

const TEXT: Record<Lang, Text> = {
  de: {
    dir: "ltr",
    subject: (who, n) => `Diese Woche ${n === 1 ? "1 neue Erinnerung" : `${n} neue Erinnerungen`} · ${who}`,
    quiet: (who) => `Neu diese Woche · ${who}`,
    title: "Was diese Woche dazugekommen ist",
    intro: (who) => `Zu den Erinnerungen an ${who} ist diese Woche dazugekommen:`,
    photos: (n) => (n === 1 ? "1 Foto" : `${n} Fotos`),
    videos: (n) => (n === 1 ? "1 Video" : `${n} Videos`),
    voices: (n) => (n === 1 ? "1 Aufnahme oder Sprachnachricht" : `${n} Aufnahmen und Sprachnachrichten`),
    stories: (n) => (n === 1 ? "1 Geschichte" : `${n} Geschichten`),
    moments: (n) => (n === 1 ? "1 Moment aus einem Chat" : `${n} Momente aus Chats`),
    wall: (n) => (n === 1 ? "1 Notiz an der Pinnwand" : `${n} Notizen an der Pinnwand`),
    comments: (n) => (n === 1 ? "1 neuer Kommentar" : `${n} neue Kommentare`),
    hearts: (n) => (n === 1 ? "1 neues Herz" : `${n} neue Herzen`),
    by: (list) => `Hinzugefügt von ${list}`,
    named: (list) => `Tage mit einem neuen Namen: ${list}`,
    button: "Ansehen",
    footer: "Diese E-Mail kommt einmal pro Woche, nur wenn etwas Neues dazugekommen ist.",
    off: "Nicht mehr bekommen",
  },
  en: {
    dir: "ltr",
    subject: (who, n) => `This week: ${n === 1 ? "1 new memory" : `${n} new memories`} · ${who}`,
    quiet: (who) => `New this week · ${who}`,
    title: "What was added this week",
    intro: (who) => `Added to the memories of ${who} this week:`,
    photos: (n) => (n === 1 ? "1 photo" : `${n} photos`),
    videos: (n) => (n === 1 ? "1 video" : `${n} videos`),
    voices: (n) => (n === 1 ? "1 recording or voice message" : `${n} recordings and voice messages`),
    stories: (n) => (n === 1 ? "1 story" : `${n} stories`),
    moments: (n) => (n === 1 ? "1 moment from a chat" : `${n} moments from chats`),
    wall: (n) => (n === 1 ? "1 note on the wall" : `${n} notes on the wall`),
    comments: (n) => (n === 1 ? "1 new comment" : `${n} new comments`),
    hearts: (n) => (n === 1 ? "1 new heart" : `${n} new hearts`),
    by: (list) => `Added by ${list}`,
    named: (list) => `Days with a new name: ${list}`,
    button: "Have a look",
    footer: "This email comes once a week, only when something new was added.",
    off: "Stop getting it",
  },
  he: {
    dir: "rtl",
    subject: (who, n) => `השבוע ${n === 1 ? "נוסף זיכרון אחד" : `נוספו ${n} זיכרונות`} · ${who}`,
    quiet: (who) => `מה חדש השבוע · ${who}`,
    title: "מה נוסף השבוע",
    intro: (who) => `לזיכרונות של ${who} נוספו השבוע:`,
    photos: (n) => (n === 1 ? "תמונה אחת" : `${n} תמונות`),
    videos: (n) => (n === 1 ? "סרטון אחד" : `${n} סרטונים`),
    voices: (n) => (n === 1 ? "הקלטה או הודעה קולית אחת" : `${n} הקלטות והודעות קוליות`),
    stories: (n) => (n === 1 ? "סיפור אחד" : `${n} סיפורים`),
    moments: (n) => (n === 1 ? "רגע אחד מצ׳אט" : `${n} רגעים מצ׳אטים`),
    wall: (n) => (n === 1 ? "פתק אחד בקיר הפתקים" : `${n} פתקים בקיר הפתקים`),
    comments: (n) => (n === 1 ? "תגובה חדשה אחת" : `${n} תגובות חדשות`),
    hearts: (n) => (n === 1 ? "לב חדש אחד" : `${n} לבבות חדשים`),
    by: (list) => `הוסיפו: ${list}`,
    named: (list) => `ימים שקיבלו שם: ${list}`,
    button: "לראות",
    footer: "המייל הזה מגיע פעם בשבוע, רק כשמשהו חדש נוסף.",
    off: "להפסיק לקבל אותו",
  },
};

type Look = {
  heads: { albums: string; stories: string; voices: string; moments: string; wall: string; comments: string; hearts: string };
  /** What an item without a title is called. */
  untitled: Record<Kind, string>;
  /** On which memory a comment or the hearts are. */
  on: (title: string | null, kind: string) => string;
  and: (next: string) => string;
  by: (name: string) => string;
  quote: (text: string) => string;
  see: string;
  /** The link under small photos when there are more than shown. */
  seeAll: (n: number) => string;
  read: string;
  listen: string;
  open: string;
  toWall: string;
  /** The button at the end, under the look. */
  all: string;
  /** Photos and videos from people beyond the few shown. */
  others: (n: number) => string;
  plus: (more: string) => string;
  most: (on: string) => string;
  arrow: string;
};

const LOOK: Record<Lang, Look> = {
  de: {
    heads: { albums: "Fotos und Videos", stories: "Geschichten", voices: "Aufnahmen", moments: "Momente aus Chats", wall: "An der Pinnwand", comments: "Kommentare", hearts: "Herzen" },
    untitled: { photo: "Foto", video: "Video", story: "Geschichte", audio: "Aufnahme", chat: "Moment aus einem Chat" },
    on: (title, kind) =>
      title ? `zu „${title}“` : `zu ${({ photo: "einem Foto", video: "einem Video", story: "einer Geschichte", audio: "einer Aufnahme", chat: "einem Chat-Moment" } as Record<string, string>)[kind] ?? "einer Erinnerung"}`,
    and: () => " und ",
    by: (name) => `von ${name}`,
    quote: (text) => `„${text}“`,
    see: "Ansehen",
    seeAll: (n) => `Alle ${n} ansehen`,
    read: "Weiterlesen",
    listen: "Anhören",
    open: "Öffnen",
    toWall: "Zur Pinnwand",
    all: "Alles ansehen",
    others: (n) => `Und ${n} von anderen`,
    plus: (more) => `Dazu ${more}`,
    most: (on) => `die meisten ${on}`,
    arrow: "›",
  },
  en: {
    heads: { albums: "Photos and videos", stories: "Stories", voices: "Recordings", moments: "Chat moments", wall: "On the wall", comments: "Comments", hearts: "Hearts" },
    untitled: { photo: "Photo", video: "Video", story: "Story", audio: "Recording", chat: "Chat moment" },
    on: (title, kind) =>
      title ? `on “${title}”` : `on ${({ photo: "a photo", video: "a video", story: "a story", audio: "a recording", chat: "a chat moment" } as Record<string, string>)[kind] ?? "a memory"}`,
    and: () => " and ",
    by: (name) => `by ${name}`,
    quote: (text) => `“${text}”`,
    see: "Have a look",
    seeAll: (n) => `See all ${n}`,
    read: "Read on",
    listen: "Listen",
    open: "Open",
    toWall: "To the wall",
    all: "See everything",
    others: (n) => `And ${n} more from others`,
    plus: (more) => `Plus ${more}`,
    most: (on) => `most of them ${on}`,
    arrow: "›",
  },
  he: {
    heads: { albums: "תמונות וסרטונים", stories: "סיפורים", voices: "הקלטות", moments: "רגעים מצ׳אטים", wall: "בקיר הפתקים", comments: "תגובות", hearts: "לבבות" },
    untitled: { photo: "תמונה", video: "סרטון", story: "סיפור", audio: "הקלטה", chat: "רגע מצ׳אט" },
    on: (title, kind) =>
      title ? `על „${title}”` : `על ${({ photo: "תמונה", video: "סרטון", story: "סיפור", audio: "הקלטה", chat: "רגע מצ׳אט" } as Record<string, string>)[kind] ?? "זיכרון"}`,
    and: (next) => (/^\d/.test(next) ? " ו-" : " ו"),
    by: (name) => `מאת ${name}`,
    quote: (text) => `„${text}”`,
    see: "לראות",
    seeAll: (n) => `לראות את כל ה-${n}`,
    read: "להמשיך לקרוא",
    listen: "להאזין",
    open: "לפתוח",
    toWall: "לקיר",
    all: "לראות הכול",
    others: (n) => `ועוד ${n} מאנשים אחרים`,
    plus: (more) => `ועוד ${more}`,
    most: (on) => `הכי הרבה ${on}`,
    arrow: "‹",
  },
};

/** The first words of a text, cut at a word, on one line. */
export function firstWords(text: string, max: number): string {
  const line = text.replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  const cut = line.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:!?–-]+$/, "")}…`;
}

/** 134 seconds → "2:14". */
function clock(seconds: number): string {
  const total = Math.round(seconds);
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** The look at what came in: a few of each, with a link straight to each, in the reader's language. */
function previewRows(lang: Lang, news: News, look: NewsPreview, url: string): string {
  const m = TEXT[lang];
  const l = LOOK[lang];
  const dir = m.dir;
  const end = dir === "rtl" ? "left" : "right";
  const memory = (id: string) => `${url}/m/${encodeURIComponent(id)}`;
  const head = (text: string) => `<tr><td style="padding:24px 28px 0;font-size:14px;font-weight:bold;color:#5f5f5c" dir="${dir}">${escape(text)}</td></tr>`;
  const row = (inner: string, top = 8) => `<tr><td style="padding:${top}px 28px 0;font-size:16px;line-height:1.5;color:#111" dir="${dir}">${inner}</td></tr>`;
  const go = (href: string, label: string) => `<a href="${escape(href)}" style="color:#111;font-weight:bold;font-size:15px">${escape(label)} ${l.arrow}</a>`;
  const soft = (text: string) => `<span style="color:#5f5f5c">${escape(text)}</span>`;
  const more = (text: string) => row(soft(text), 6);
  const parts: string[] = [];

  if (news.photos + news.videos > 0 && look.albums.length) {
    parts.push(head(l.heads.albums));
    let shown = 0;
    for (const album of look.albums) {
      shown += album.photos + album.videos;
      const what = [album.photos ? m.photos(album.photos) : "", album.videos ? m.videos(album.videos) : ""].filter(Boolean);
      const counted = what.length === 2 ? `${what[0]}${l.and(what[1])}${what[1]}` : what[0];
      parts.push(row(`<b>${escape(album.author)}</b> · ${escape(counted)}`, 10));
      const all = album.photos + album.videos;
      if (album.shots.length) {
        // Side by side, and onto a second line on a narrow screen (no table: it would widen the email).
        const shots = album.shots.map((shot) => {
          const height = shot.tall ? ` height="${Math.round(84 * Math.min(Math.max(shot.tall, 0.5), 2))}"` : "";
          return `<a href="${escape(memory(shot.id))}" style="display:inline-block;vertical-align:top;margin-${end}:6px;margin-bottom:6px;text-decoration:none"><img src="${escape(url + shot.src)}" width="84"${height} alt="${escape(l.untitled[shot.video ? "video" : "photo"])}" style="display:block;width:84px;max-width:84px;border:0;border-radius:10px"></a>`;
        });
        parts.push(`<tr><td style="padding:10px 28px 0;font-size:0;line-height:0" dir="${dir}">${shots.join("")}</td></tr>`);
      }
      parts.push(row(go(memory(album.first), album.shots.length && all > album.shots.length ? l.seeAll(all) : l.see), album.shots.length ? 2 : 6));
    }
    const others = news.photos + news.videos - shown;
    if (others > 0) parts.push(more(l.others(others)));
  }

  if (news.stories > 0 && look.stories.length) {
    parts.push(head(l.heads.stories));
    for (const story of look.stories) {
      parts.push(row(`<b>${escape(story.title || l.untitled.story)}</b>${story.author ? ` · ${soft(l.by(story.author))}` : ""}`, 10));
      const words = firstWords(story.text, 160);
      if (words) parts.push(row(`<span style="color:#5f5f5c;font-size:15px">${escape(l.quote(words))}</span>`, 4));
      parts.push(row(go(memory(story.id), l.read), 4));
    }
    if (news.stories > look.stories.length) parts.push(more(l.plus(m.stories(news.stories - look.stories.length))));
  }

  if (news.voices > 0 && look.voices.length) {
    parts.push(head(l.heads.voices));
    for (const voice of look.voices) {
      const long = voice.seconds ? ` <span dir="ltr" style="color:#5f5f5c">(${clock(voice.seconds)})</span>` : "";
      parts.push(row(`<b>${escape(voice.title || l.untitled.audio)}</b>${voice.author ? ` · ${soft(l.by(voice.author))}` : ""}${long}`, 10));
      parts.push(row(go(memory(voice.id), l.listen), 4));
    }
    if (news.voices > look.voices.length) parts.push(more(l.plus(m.voices(news.voices - look.voices.length))));
  }

  if (news.moments > 0 && look.moments.length) {
    parts.push(head(l.heads.moments));
    for (const moment of look.moments) {
      parts.push(row(`<b>${escape(moment.title || l.untitled.chat)}</b>${moment.author ? ` · ${soft(l.by(moment.author))}` : ""}`, 10));
      parts.push(row(go(memory(moment.id), l.open), 4));
    }
    if (news.moments > look.moments.length) parts.push(more(l.plus(m.moments(news.moments - look.moments.length))));
  }

  if (news.wall > 0 && look.notes.length) {
    parts.push(head(l.heads.wall));
    for (const note of look.notes) {
      parts.push(
        `<tr><td style="padding:8px 28px 0" dir="${dir}"><div style="background:#faf7ef;border-radius:12px;padding:10px 14px;font-size:15px;line-height:1.55;color:#111">${escape(l.quote(firstWords(note.text, 200)))}${note.author ? ` ${soft(`· ${note.author}`)}` : ""}</div></td></tr>`,
      );
    }
    if (news.wall > look.notes.length) parts.push(more(l.plus(m.wall(news.wall - look.notes.length))));
    parts.push(row(go(`${url}/wall`, l.toWall), 8));
  }

  if (news.comments > 0 && look.comments.length) {
    parts.push(head(l.heads.comments));
    for (const said of look.comments) {
      const who = said.author ? `<b>${escape(said.author)}</b> ` : "";
      parts.push(
        row(`${who}<a href="${escape(memory(said.id))}" style="color:#111">${escape(l.on(said.title, said.kind))}</a>: ${escape(l.quote(firstWords(said.text, 140)))}`, 10),
      );
    }
    if (news.comments > look.comments.length) parts.push(more(l.plus(m.comments(news.comments - look.comments.length))));
  }

  if (news.hearts > 0) {
    parts.push(head(l.heads.hearts));
    const top = look.loved ? ` · <a href="${escape(memory(look.loved.id))}" style="color:#111">${escape(l.most(l.on(look.loved.title, look.loved.kind)))}</a>` : "";
    parts.push(row(`♥ ${escape(m.hearts(news.hearts))}${top}`, 10));
  }

  return parts.join("\n");
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** The week's email in one language, with the place's link and the reader's own link to stop it. */
export function newsEmail(lang: Lang, who: string, news: News, url: string, offUrl: string): { subject: string; html: string; lines: string[] } {
  const m = TEXT[lang];
  const lines = [
    news.photos ? m.photos(news.photos) : "",
    news.videos ? m.videos(news.videos) : "",
    news.voices ? m.voices(news.voices) : "",
    news.stories ? m.stories(news.stories) : "",
    news.moments ? m.moments(news.moments) : "",
    news.wall ? m.wall(news.wall) : "",
    news.comments ? m.comments(news.comments) : "",
    news.hearts ? m.hearts(news.hearts) : "",
  ].filter(Boolean);
  const notes = [
    news.authors.length ? m.by(news.authors.slice(0, 6).map((author) => `${author.name} (${author.n})`).join(", ")) : "",
    news.named.length ? m.named(news.named.slice(0, 5).join(" · ")) : "",
  ].filter(Boolean);
  const side = m.dir === "rtl" ? "right" : "left";
  const noteRow = (note: string) => `<tr><td style="padding:10px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(note)}</td></tr>`;
  const body = news.preview
    ? [previewRows(lang, news, news.preview, url), news.named.length ? noteRow(m.named(news.named.slice(0, 5).join(" · "))) : ""].filter(Boolean).join("\n")
    : `<tr><td style="padding:8px 28px 0" dir="${m.dir}"><ul style="margin:0;padding-${side}:20px;font-size:17px;line-height:1.7;color:#111">${lines.map((line) => `<li>${escape(line)}</li>`).join("")}</ul></td></tr>
${notes.map(noteRow).join("\n")}`;
  const html = `<!doctype html><html lang="${lang}" dir="${m.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e6e2;border-radius:20px">
<tr><td style="padding:28px 28px 4px;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(who)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:26px;font-weight:bold;letter-spacing:-0.5px" dir="${m.dir}">${escape(m.title)}</td></tr>
<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.55;color:#5f5f5c" dir="${m.dir}">${escape(m.intro(who))}</td></tr>
${body}
<tr><td style="padding:28px 28px 24px" dir="${m.dir}"><a href="${escape(url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:14px 28px">${escape(news.preview ? LOOK[lang].all : m.button)}</a></td></tr>
<tr><td style="padding:0 28px 28px;font-size:13px;line-height:1.5;color:#9b9b96" dir="${m.dir}">${escape(m.footer)} <a href="${escape(offUrl)}" style="color:#9b9b96">${escape(m.off)}</a></td></tr>
</table></td></tr></table></body></html>`;
  const total = newsTotal(news);
  return { subject: total ? m.subject(who, total) : m.quiet(who), html, lines };
}
