/**
 * The weekly email with what's new (lib/news.ts): how many memories came in this week and of
 * which kind, who added them, the days that got a name, and the new comments; one button to the
 * place, and a link to stop getting it. No photos in it (they are private). No database here (tested).
 */
import type { Lang } from "@/lib/dates";

export type News = {
  photos: number;
  voices: number;
  stories: number;
  moments: number;
  comments: number;
  /** Who added this week's memories, the most first. */
  authors: { name: string; n: number }[];
  /** Days that got a name this week ("Gran Canaria · Januar 2026"), in the reader's language. */
  named: string[];
};

export const newsTotal = (news: News) => news.photos + news.voices + news.stories + news.moments;

/** At most once a week: a little less than seven days, so the weekly run never just misses it. */
export function dueForNews(last: Date | null, now: Date): boolean {
  return !last || now.getTime() - last.getTime() >= 6.5 * 86_400_000;
}

type Text = {
  dir: "rtl" | "ltr";
  subject: (who: string, n: number) => string;
  title: string;
  intro: (who: string) => string;
  photos: (n: number) => string;
  voices: (n: number) => string;
  stories: (n: number) => string;
  moments: (n: number) => string;
  comments: (n: number) => string;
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
    title: "Was diese Woche dazugekommen ist",
    intro: (who) => `Zu den Erinnerungen an ${who} ist diese Woche dazugekommen:`,
    photos: (n) => (n === 1 ? "1 Foto oder Video" : `${n} Fotos und Videos`),
    voices: (n) => (n === 1 ? "1 Aufnahme oder Sprachnachricht" : `${n} Aufnahmen und Sprachnachrichten`),
    stories: (n) => (n === 1 ? "1 Geschichte" : `${n} Geschichten`),
    moments: (n) => (n === 1 ? "1 Moment aus einem Chat" : `${n} Momente aus Chats`),
    comments: (n) => (n === 1 ? "1 neuer Kommentar" : `${n} neue Kommentare`),
    by: (list) => `Hinzugefügt von ${list}`,
    named: (list) => `Tage mit einem neuen Namen: ${list}`,
    button: "Ansehen",
    footer: "Diese E-Mail kommt einmal pro Woche, nur wenn etwas Neues dazugekommen ist.",
    off: "Nicht mehr bekommen",
  },
  en: {
    dir: "ltr",
    subject: (who, n) => `This week: ${n === 1 ? "1 new memory" : `${n} new memories`} · ${who}`,
    title: "What was added this week",
    intro: (who) => `Added to the memories of ${who} this week:`,
    photos: (n) => (n === 1 ? "1 photo or video" : `${n} photos and videos`),
    voices: (n) => (n === 1 ? "1 recording or voice message" : `${n} recordings and voice messages`),
    stories: (n) => (n === 1 ? "1 story" : `${n} stories`),
    moments: (n) => (n === 1 ? "1 moment from a chat" : `${n} moments from chats`),
    comments: (n) => (n === 1 ? "1 new comment" : `${n} new comments`),
    by: (list) => `Added by ${list}`,
    named: (list) => `Days with a new name: ${list}`,
    button: "Have a look",
    footer: "This email comes once a week, only when something new was added.",
    off: "Stop getting it",
  },
  he: {
    dir: "rtl",
    subject: (who, n) => `השבוע ${n === 1 ? "נוסף זיכרון אחד" : `נוספו ${n} זיכרונות`} · ${who}`,
    title: "מה נוסף השבוע",
    intro: (who) => `לזיכרונות של ${who} נוספו השבוע:`,
    photos: (n) => (n === 1 ? "תמונה או סרטון אחד" : `${n} תמונות וסרטונים`),
    voices: (n) => (n === 1 ? "הקלטה או הודעה קולית אחת" : `${n} הקלטות והודעות קוליות`),
    stories: (n) => (n === 1 ? "סיפור אחד" : `${n} סיפורים`),
    moments: (n) => (n === 1 ? "רגע אחד מצ׳אט" : `${n} רגעים מצ׳אטים`),
    comments: (n) => (n === 1 ? "תגובה חדשה אחת" : `${n} תגובות חדשות`),
    by: (list) => `הוסיפו: ${list}`,
    named: (list) => `ימים שקיבלו שם: ${list}`,
    button: "לראות",
    footer: "המייל הזה מגיע פעם בשבוע, רק כשמשהו חדש נוסף.",
    off: "להפסיק לקבל אותו",
  },
};

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

/** The week's email in one language, with the place's link and the reader's own link to stop it. */
export function newsEmail(lang: Lang, who: string, news: News, url: string, offUrl: string): { subject: string; html: string; lines: string[] } {
  const m = TEXT[lang];
  const lines = [
    news.photos ? m.photos(news.photos) : "",
    news.voices ? m.voices(news.voices) : "",
    news.stories ? m.stories(news.stories) : "",
    news.moments ? m.moments(news.moments) : "",
    news.comments ? m.comments(news.comments) : "",
  ].filter(Boolean);
  const notes = [
    news.authors.length ? m.by(news.authors.slice(0, 6).map((author) => `${author.name} (${author.n})`).join(", ")) : "",
    news.named.length ? m.named(news.named.slice(0, 5).join(" · ")) : "",
  ].filter(Boolean);
  const side = m.dir === "rtl" ? "right" : "left";
  const html = `<!doctype html><html lang="${lang}" dir="${m.dir}"><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e6e2;border-radius:20px">
<tr><td style="padding:28px 28px 4px;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(who)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:26px;font-weight:bold;letter-spacing:-0.5px" dir="${m.dir}">${escape(m.title)}</td></tr>
<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.55;color:#5f5f5c" dir="${m.dir}">${escape(m.intro(who))}</td></tr>
<tr><td style="padding:8px 28px 0" dir="${m.dir}"><ul style="margin:0;padding-${side}:20px;font-size:17px;line-height:1.7;color:#111">${lines.map((line) => `<li>${escape(line)}</li>`).join("")}</ul></td></tr>
${notes.map((note) => `<tr><td style="padding:10px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(note)}</td></tr>`).join("\n")}
<tr><td style="padding:24px 28px" dir="${m.dir}"><a href="${escape(url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:14px 28px">${escape(m.button)}</a></td></tr>
<tr><td style="padding:0 28px 28px;font-size:13px;line-height:1.5;color:#9b9b96" dir="${m.dir}">${escape(m.footer)} <a href="${escape(offUrl)}" style="color:#9b9b96">${escape(m.off)}</a></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: m.subject(who, newsTotal(news)), html, lines };
}
