/**
 * The email to admins when something new comes in (lib/alerts.ts): how many memories and notes on
 * the wall, who added them, and who asks to come in; one button straight to what came in (or to the requests),
 * and a link to stop getting it. No photos in it (they are private). No database here (tested).
 */
import type { Lang } from "@/lib/dates";

export type Arrivals = {
  photos: number;
  videos: number;
  voices: number;
  stories: number;
  moments: number;
  /** Notes on the wall. */
  wall: number;
  /** Who added them, the most first. */
  authors: { name: string; n: number }[];
  /** Who asks to come in and waits for an admin. */
  requests: { name: string; relation: string | null }[];
};

export const arrivalsTotal = (news: Arrivals) => news.photos + news.videos + news.voices + news.stories + news.moments + news.wall;

/** At most one email an hour to each admin: what comes in meanwhile goes with the next one. */
export const ALERT_GAP = 3_600_000;

export function alertDue(last: Date | null, now: Date): boolean {
  return !last || now.getTime() - last.getTime() >= ALERT_GAP;
}

type Text = {
  dir: "rtl" | "ltr";
  added: (n: number) => string;
  asked: (n: number) => string;
  /** Joins the two parts of the subject; Hebrew writes "ו-" before a number. */
  and: (next: string) => string;
  title: string;
  intro: (who: string) => string;
  photos: (n: number) => string;
  videos: (n: number) => string;
  voices: (n: number) => string;
  stories: (n: number) => string;
  moments: (n: number) => string;
  wall: (n: number) => string;
  by: (list: string) => string;
  requests: string;
  look: string;
  answer: string;
  footer: string;
  off: string;
};

const TEXT: Record<Lang, Text> = {
  de: {
    dir: "ltr",
    added: (n) => (n === 1 ? "1 neue Erinnerung" : `${n} neue Erinnerungen`),
    asked: (n) => (n === 1 ? "1 neue Anfrage zum Beitreten" : `${n} neue Anfragen zum Beitreten`),
    and: () => " und ",
    title: "Gerade dazugekommen",
    intro: (who) => `Zu den Erinnerungen an ${who} ist dazugekommen:`,
    photos: (n) => (n === 1 ? "1 Foto" : `${n} Fotos`),
    videos: (n) => (n === 1 ? "1 Video" : `${n} Videos`),
    voices: (n) => (n === 1 ? "1 Aufnahme oder Sprachnachricht" : `${n} Aufnahmen und Sprachnachrichten`),
    stories: (n) => (n === 1 ? "1 Geschichte" : `${n} Geschichten`),
    moments: (n) => (n === 1 ? "1 Moment aus einem Chat" : `${n} Momente aus Chats`),
    wall: (n) => (n === 1 ? "1 Notiz an der Pinnwand" : `${n} Notizen an der Pinnwand`),
    by: (list) => `Hinzugefügt von ${list}`,
    requests: "Möchten dazukommen und warten auf euch:",
    look: "Ansehen",
    answer: "Zu den Anfragen",
    footer: "Diese E-Mail bekommen die Admins des Ortes, höchstens einmal pro Stunde, nie für das, was du selbst hinzufügst.",
    off: "Nicht mehr bekommen",
  },
  en: {
    dir: "ltr",
    added: (n) => (n === 1 ? "1 new memory" : `${n} new memories`),
    asked: (n) => (n === 1 ? "1 new request to join" : `${n} new requests to join`),
    and: () => " and ",
    title: "Just came in",
    intro: (who) => `Added to the memories of ${who}:`,
    photos: (n) => (n === 1 ? "1 photo" : `${n} photos`),
    videos: (n) => (n === 1 ? "1 video" : `${n} videos`),
    voices: (n) => (n === 1 ? "1 recording or voice message" : `${n} recordings and voice messages`),
    stories: (n) => (n === 1 ? "1 story" : `${n} stories`),
    moments: (n) => (n === 1 ? "1 moment from a chat" : `${n} moments from chats`),
    wall: (n) => (n === 1 ? "1 note on the wall" : `${n} notes on the wall`),
    by: (list) => `Added by ${list}`,
    requests: "Asking to come in, waiting for you:",
    look: "Have a look",
    answer: "See the requests",
    footer: "The place's admins get this email, at most once an hour, never for what you add yourself.",
    off: "Stop getting it",
  },
  he: {
    dir: "rtl",
    added: (n) => (n === 1 ? "נוסף זיכרון חדש" : `נוספו ${n} זיכרונות חדשים`),
    asked: (n) => (n === 1 ? "בקשה חדשה להצטרף" : `${n} בקשות חדשות להצטרף`),
    and: (next) => (/^\d/.test(next) ? " ו-" : " ו"),
    title: "מה נכנס עכשיו",
    intro: (who) => `לזיכרונות של ${who} נוספו:`,
    photos: (n) => (n === 1 ? "תמונה אחת" : `${n} תמונות`),
    videos: (n) => (n === 1 ? "סרטון אחד" : `${n} סרטונים`),
    voices: (n) => (n === 1 ? "הקלטה או הודעה קולית אחת" : `${n} הקלטות והודעות קוליות`),
    stories: (n) => (n === 1 ? "סיפור אחד" : `${n} סיפורים`),
    moments: (n) => (n === 1 ? "רגע אחד מצ׳אט" : `${n} רגעים מצ׳אטים`),
    wall: (n) => (n === 1 ? "פתק אחד בקיר הפתקים" : `${n} פתקים בקיר הפתקים`),
    by: (list) => `הוסיפו: ${list}`,
    requests: "מבקשים להצטרף ומחכים לך:",
    look: "לראות",
    answer: "לבקשות",
    footer: "המייל הזה מגיע למנהלים של המקום, לכל היותר פעם בשעה, ואף פעם לא על מה שהוספת בעצמך.",
    off: "להפסיק לקבל אותו",
  },
};

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/**
 * The email in one language. `url` is where its button leads (lib/alerts.ts: arrivalsPath), `requestsUrl` the requests page (Manage), and
 * `offUrl` the admin's own link to stop it.
 */
export function alertEmail(
  lang: Lang,
  who: string,
  news: Arrivals,
  urls: { url: string; requestsUrl: string; offUrl: string },
): { subject: string; html: string; lines: string[] } {
  const m = TEXT[lang];
  const total = arrivalsTotal(news);
  const lines = [
    news.photos ? m.photos(news.photos) : "",
    news.videos ? m.videos(news.videos) : "",
    news.voices ? m.voices(news.voices) : "",
    news.stories ? m.stories(news.stories) : "",
    news.moments ? m.moments(news.moments) : "",
    news.wall ? m.wall(news.wall) : "",
  ].filter(Boolean);
  const parts = [total ? m.added(total) : "", news.requests.length ? m.asked(news.requests.length) : ""].filter(Boolean);
  const subject = parts.length === 2 ? `${parts[0]}${m.and(parts[1])}${parts[1]}` : parts[0] ?? "";
  const side = m.dir === "rtl" ? "right" : "left";
  const list = (items: string[]) =>
    `<tr><td style="padding:8px 28px 0" dir="${m.dir}"><ul style="margin:0;padding-${side}:20px;font-size:17px;line-height:1.7;color:#111">${items.map((item) => `<li>${escape(item)}</li>`).join("")}</ul></td></tr>`;
  const note = (text: string) => `<tr><td style="padding:10px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(text)}</td></tr>`;
  const button = (href: string, label: string) =>
    `<a href="${escape(href)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:14px 28px">${escape(label)}</a>`;
  const people = news.requests.slice(0, 8).map((request) => (request.relation ? `${request.name} (${request.relation})` : request.name));
  const html = `<!doctype html><html lang="${lang}" dir="${m.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e6e2;border-radius:20px">
<tr><td style="padding:28px 28px 4px;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(who)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:26px;font-weight:bold;letter-spacing:-0.5px" dir="${m.dir}">${escape(m.title)}</td></tr>
${total ? `<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.55;color:#5f5f5c" dir="${m.dir}">${escape(m.intro(who))}</td></tr>\n${list(lines)}` : ""}
${total && news.authors.length ? note(m.by(news.authors.slice(0, 6).map((author) => `${author.name} (${author.n})`).join(", "))) : ""}
${people.length ? `<tr><td style="padding:${total ? "20px" : "12px"} 28px 0;font-size:16px;line-height:1.55;color:#5f5f5c" dir="${m.dir}">${escape(m.requests)}</td></tr>\n${list(people)}` : ""}
<tr><td style="padding:24px 28px" dir="${m.dir}">${total ? button(urls.url, m.look) : button(urls.requestsUrl, m.answer)}${total && people.length ? `&nbsp; <a href="${escape(urls.requestsUrl)}" style="color:#111;font-weight:bold">${escape(m.answer)}</a>` : ""}</td></tr>
<tr><td style="padding:0 28px 28px;font-size:13px;line-height:1.5;color:#9b9b96" dir="${m.dir}">${escape(m.footer)} <a href="${escape(urls.offUrl)}" style="color:#9b9b96">${escape(m.off)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: `${subject} · ${who}`, html, lines };
}
