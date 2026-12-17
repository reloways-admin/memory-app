/**
 * The email when someone replies to your note on the wall ("note"), answers your reply under a note
 * ("answer"), or comments on a memory you added (lib/reply-send.ts): who wrote, their words, what it
 * is on, one button to it; several together when they came within the hour. And the daily email
 * with the hearts (lib/heart-send.ts). No sign-in link: whoever isn't signed in on that device signs
 * in as always. At the foot, a link to stop these emails. No database here (tested).
 */
import type { Lang } from "@/lib/dates";

export type ReplyWhy = "note" | "answer";

type Text = {
  dir: "rtl" | "ltr";
  subject: (who: string, why: ReplyWhy) => string;
  title: (why: ReplyWhy) => string;
  by: (who: string) => string;
  onNote: (words: string) => string;
  button: string;
  signIn: string;
  footer: (place: string) => string;
  off: string;
};

const TEXT: Record<Lang, Text> = {
  de: {
    dir: "ltr",
    subject: (who, why) => (why === "note" ? `${who} hat auf deine Notiz geantwortet` : `${who} hat auf deinen Kommentar geantwortet`),
    title: (why) => (why === "note" ? "Eine Antwort auf deine Notiz" : "Eine Antwort auf deinen Kommentar"),
    by: (who) => `${who} schreibt:`,
    onNote: (words) => `Zur Notiz „${words}“`,
    button: "Zur Notiz",
    signIn: "Wenn du auf diesem Gerät noch nicht angemeldet bist, meldest du dich wie immer an.",
    footer: (place) => `Diese E-Mail kommt von der Seite mit den Erinnerungen an ${place}.`,
    off: "Diese E-Mails nicht mehr bekommen",
  },
  en: {
    dir: "ltr",
    subject: (who, why) => (why === "note" ? `${who} replied to your note` : `${who} answered your reply`),
    title: (why) => (why === "note" ? "A reply to your note" : "An answer to your reply"),
    by: (who) => `${who} wrote:`,
    onNote: (words) => `On the note “${words}”`,
    button: "To the note",
    signIn: "If you haven't signed in on this device yet, sign in as always.",
    footer: (place) => `This email comes from the site with the memories of ${place}.`,
    off: "Stop these emails",
  },
  he: {
    dir: "rtl",
    subject: (who, why) => (why === "note" ? `תגובה מאת ${who} לפתק שלך` : `תשובה מאת ${who} לתגובה שלך`),
    title: (why) => (why === "note" ? "תגובה חדשה לפתק שלך" : "תשובה לתגובה שלך"),
    by: (who) => `מאת ${who}:`,
    onNote: (words) => `על הפתק «${words}»`,
    button: "לפתק",
    signIn: "מי שעוד לא נכנס לאתר מהמכשיר הזה נכנס כרגיל.",
    footer: (place) => `המייל הזה נשלח מאתר הזיכרונות של ${place}.`,
    off: "להפסיק לקבל מיילים כאלה",
  },
};

/** The most of a reply's words the email shows; the rest is a tap away. */
export const MAIL_WORDS = 600;

/** The email in the reader's language. `url` opens the note; `offUrl` stops these emails. */
export function replyEmail(
  lang: Lang,
  input: { why: ReplyWhy; who: string; place: string; words: string; note: string; url: string; offUrl: string },
): { subject: string; html: string } {
  const m = TEXT[lang];
  const said = input.words.trim();
  const words = said.length > MAIL_WORDS ? `${said.slice(0, MAIL_WORDS).trimEnd()}…` : said;
  const html = `<!doctype html><html lang="${lang}" dir="${m.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e6e2;border-radius:20px">
<tr><td style="padding:28px 28px 4px;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(input.place)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:26px;font-weight:bold;letter-spacing:-0.5px" dir="${m.dir}">${escape(m.title(input.why))}</td></tr>
<tr><td style="padding:16px 28px 0;font-size:14px;font-weight:bold;color:#5f5f5c" dir="${m.dir}">${escape(m.by(input.who))}</td></tr>
<tr><td style="padding:8px 28px 0" dir="${m.dir}"><div dir="auto" style="background:#f7f3ea;border-radius:14px;padding:14px 16px;font-size:16px;line-height:1.55">${escape(words).replace(/\n/g, "<br>")}</div></td></tr>
<tr><td style="padding:10px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(m.onNote(input.note))}</td></tr>
<tr><td style="padding:24px 28px 8px" dir="${m.dir}"><a href="${escape(input.url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:14px 28px">${escape(m.button)}</a></td></tr>
<tr><td style="padding:4px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(m.signIn)}</td></tr>
<tr><td style="padding:20px 28px 28px;font-size:13px;line-height:1.5;color:#9b9b96" dir="${m.dir}">${escape(m.footer(input.place))}<br><a href="${escape(input.offUrl)}" style="color:#9b9b96">${escape(m.off)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: m.subject(input.who, input.why), html };
}

/** What was commented on: a memory of one kind, or a note on the wall. */
export type ReplyOn = "photo" | "video" | "story" | "audio" | "chat" | "note";

/** One comment in the email: on something the reader added ("memory", "note"), or an answer to their reply ("answer"). */
export type ReplyItem = { why: ReplyWhy | "memory"; on: ReplyOn; who: string; words: string; target: string; url: string };

type Things = {
  /** "your photo", as the end of "X commented on …" / "A comment on …". */
  subject: (who: string, on: ReplyOn) => string;
  title: (on: ReplyOn) => string;
  /** "On the photo “…”", or with no words to show, "On your photo". */
  on: (on: ReplyOn, words: string) => string;
  button: (on: ReplyOn) => string;
  many: (n: number) => string;
  manyTitle: string;
  answer: (words: string) => string;
  open: string;
};

const THINGS: Record<Lang, Things> = {
  de: {
    subject: (who, on) => `${who} hat ${({ photo: "dein Foto", video: "dein Video", story: "deine Geschichte", audio: "deine Aufnahme", chat: "deinen Chat", note: "deine Notiz" })[on]} kommentiert`,
    title: (on) => `Ein Kommentar zu ${({ photo: "deinem Foto", video: "deinem Video", story: "deiner Geschichte", audio: "deiner Aufnahme", chat: "deinem Chat", note: "deiner Notiz" })[on]}`,
    on: (on, words) => {
      const what = { photo: "Foto", video: "Video", story: "Geschichte", audio: "Aufnahme", chat: "Chat", note: "Notiz" }[on];
      const to = on === "story" || on === "audio" || on === "note" ? "Zur" : "Zum";
      return words ? `${to} ${what} „${words}“` : `Zu ${on === "story" || on === "audio" || on === "note" ? "deiner" : "deinem"} ${what}`;
    },
    button: (on) => ({ photo: "Zum Foto", video: "Zum Video", story: "Zur Geschichte", audio: "Zur Aufnahme", chat: "Zum Chat", note: "Zur Notiz" })[on],
    many: (n) => `${n} neue Kommentare`,
    manyTitle: "Neue Kommentare für dich",
    answer: (words) => `Als Antwort auf deinen Kommentar zur Notiz „${words}“`,
    open: "Ansehen",
  },
  en: {
    subject: (who, on) => `${who} commented on your ${on === "audio" ? "recording" : on}`,
    title: (on) => `A comment on your ${on === "audio" ? "recording" : on}`,
    on: (on, words) => {
      const what = on === "audio" ? "recording" : on;
      return words ? `On the ${what} “${words}”` : `On your ${what}`;
    },
    button: (on) => `To the ${on === "audio" ? "recording" : on}`,
    many: (n) => `${n} new comments`,
    manyTitle: "New comments for you",
    answer: (words) => `Answering your reply on the note “${words}”`,
    open: "See it",
  },
  he: {
    subject: (who, on) => `תגובה מאת ${who} ${({ photo: "לתמונה", video: "לסרטון", story: "לסיפור", audio: "להקלטה", chat: "לשיחה", note: "לפתק" })[on]} שלך`,
    title: (on) => `תגובה חדשה ${({ photo: "לתמונה", video: "לסרטון", story: "לסיפור", audio: "להקלטה", chat: "לשיחה", note: "לפתק" })[on]} שלך`,
    on: (on, words) => {
      const what = { photo: "התמונה", video: "הסרטון", story: "הסיפור", audio: "ההקלטה", chat: "השיחה", note: "הפתק" }[on];
      return words ? `על ${what} «${words}»` : `על ${what} ששיתפת`;
    },
    button: (on) => ({ photo: "לתמונה", video: "לסרטון", story: "לסיפור", audio: "להקלטה", chat: "לשיחה", note: "לפתק" })[on],
    many: (n) => `${n} תגובות חדשות`,
    manyTitle: "תגובות חדשות בשבילך",
    answer: (words) => `בתשובה לתגובה שלך על הפתק «${words}»`,
    open: "לראות",
  },
};

/** A thing's first words for the email: its title, or the start of its words. */
export function targetWords(title: string | null | undefined, text: string | null | undefined): string {
  const words = (title?.trim() || text?.trim() || "").replace(/\s+/g, " ");
  return words.length > 60 ? `${words.slice(0, 60).trimEnd()}…` : words;
}

/**
 * The email with what came to someone since their last one (lib/reply-send.ts): one comment as
 * before (who, their words, what it is on, a button), or several, each with who, the words, what
 * it is on and a link to it. In the reader's language; the link to stop these emails at the foot.
 */
export function repliesEmail(lang: Lang, input: { place: string; items: ReplyItem[]; offUrl: string }): { subject: string; html: string } {
  const m = TEXT[lang];
  const th = THINGS[lang];
  const one = input.items.length === 1 ? input.items[0] : null;
  if (one && one.why !== "memory" && one.on === "note") {
    return replyEmail(lang, { why: one.why, who: one.who, place: input.place, words: one.words, note: one.target, url: one.url, offUrl: input.offUrl });
  }
  const short = (said: string) => {
    const words = said.trim();
    return words.length > MAIL_WORDS ? `${words.slice(0, MAIL_WORDS).trimEnd()}…` : words;
  };
  const about = (item: ReplyItem) => (item.why === "answer" ? th.answer(item.target) : th.on(item.on, item.target));
  const block = (item: ReplyItem, link: boolean) => `
<tr><td style="padding:16px 28px 0;font-size:14px;font-weight:bold;color:#5f5f5c" dir="${m.dir}">${escape(m.by(item.who))}</td></tr>
<tr><td style="padding:8px 28px 0" dir="${m.dir}"><div dir="auto" style="background:#f7f3ea;border-radius:14px;padding:14px 16px;font-size:16px;line-height:1.55">${escape(short(item.words)).replace(/\n/g, "<br>")}</div></td></tr>
<tr><td style="padding:10px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(about(item))}${link ? ` · <a href="${escape(item.url)}" style="color:#111;font-weight:bold">${escape(th.open)}</a>` : ""}</td></tr>`;
  const title = one ? (one.why === "memory" ? th.title(one.on) : m.title(one.why)) : th.manyTitle;
  const subject = one ? (one.why === "memory" ? th.subject(one.who, one.on) : m.subject(one.who, one.why)) : th.many(input.items.length);
  const html = `<!doctype html><html lang="${lang}" dir="${m.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e6e2;border-radius:20px">
<tr><td style="padding:28px 28px 4px;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(input.place)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:26px;font-weight:bold;letter-spacing:-0.5px" dir="${m.dir}">${escape(title)}</td></tr>
${input.items.map((item) => block(item, !one)).join("")}
${one ? `<tr><td style="padding:24px 28px 8px" dir="${m.dir}"><a href="${escape(one.url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:14px 28px">${escape(one.on === "note" ? m.button : th.button(one.on))}</a></td></tr>` : ""}
<tr><td style="padding:${one ? 4 : 22}px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(m.signIn)}</td></tr>
<tr><td style="padding:20px 28px 28px;font-size:13px;line-height:1.5;color:#9b9b96" dir="${m.dir}">${escape(m.footer(input.place))}<br><a href="${escape(input.offUrl)}" style="color:#9b9b96">${escape(m.off)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject, html };
}

/** One thing's hearts in the daily email: who, and on what of theirs. */
export type HeartItem = { on: ReplyOn | "comment"; names: string[]; target: string; url: string };

type HeartText = {
  subject: (n: number) => string;
  title: string;
  intro: string;
  on: (on: HeartItem["on"], words: string) => string;
  open: string;
  off: string;
};

const HEARTS: Record<Lang, HeartText> = {
  de: {
    subject: (n) => (n === 1 ? "Ein neues Herz" : `${n} neue Herzen`),
    title: "Herzen von heute",
    intro: "Für das, was du geteilt oder geschrieben hast:",
    on: (on, words) => (on === "comment" ? `zu deinem Kommentar „${words}“` : THINGS.de.on(on, words).replace(/^Zu(m|r)? /, (start) => start.toLowerCase())),
    open: "Ansehen",
    off: "Diese tägliche E-Mail nicht mehr bekommen",
  },
  en: {
    subject: (n) => (n === 1 ? "A new heart" : `${n} new hearts`),
    title: "Today's hearts",
    intro: "On what you shared or wrote:",
    on: (on, words) => (on === "comment" ? `on your comment “${words}”` : THINGS.en.on(on, words).replace(/^On/, "on")),
    open: "See it",
    off: "Stop this daily email",
  },
  he: {
    subject: (n) => (n === 1 ? "לב חדש" : `${n} לבבות חדשים`),
    title: "הלבבות של היום",
    intro: "על מה ששיתפת או כתבת:",
    on: (on, words) => (on === "comment" ? `על התגובה שלך «${words}»` : THINGS.he.on(on, words)),
    open: "לראות",
    off: "להפסיק לקבל את המייל היומי הזה",
  },
};

/** "Ruth, Lena and Daniel" in the reader's language. */
export function namesList(lang: Lang, names: string[]): string {
  return new Intl.ListFormat({ he: "he", de: "de", en: "en" }[lang], { style: "long", type: "conjunction" }).format(names);
}

/** The daily email with the hearts left since the last one (lib/heart-send.ts): who, on what, a link to each. */
export function heartsEmail(lang: Lang, input: { place: string; items: HeartItem[]; offUrl: string }): { subject: string; html: string } {
  const m = TEXT[lang];
  const h = HEARTS[lang];
  const count = input.items.reduce((sum, item) => sum + item.names.length, 0);
  const rows = input.items
    .map(
      (item) =>
        `<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.55" dir="${m.dir}"><span style="color:#e8920c">♥</span> <b>${escape(namesList(lang, item.names))}</b><br><span style="font-size:14px;color:#5f5f5c">${escape(h.on(item.on, item.target))} · <a href="${escape(item.url)}" style="color:#111;font-weight:bold">${escape(h.open)}</a></span></td></tr>`,
    )
    .join("\n");
  const html = `<!doctype html><html lang="${lang}" dir="${m.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e6e2;border-radius:20px">
<tr><td style="padding:28px 28px 4px;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(input.place)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:26px;font-weight:bold;letter-spacing:-0.5px" dir="${m.dir}">${escape(h.title)}</td></tr>
<tr><td style="padding:12px 28px 0;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(h.intro)}</td></tr>
${rows}
<tr><td style="padding:22px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(m.signIn)}</td></tr>
<tr><td style="padding:20px 28px 28px;font-size:13px;line-height:1.5;color:#9b9b96" dir="${m.dir}">${escape(m.footer(input.place))}<br><a href="${escape(input.offUrl)}" style="color:#9b9b96">${escape(h.off)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: h.subject(count), html };
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}
