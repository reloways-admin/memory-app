/**
 * The email when someone replies to your note on the wall ("note"), or answers your reply under a
 * note ("answer") (lib/reply-send.ts, components/NoteReplies.tsx): who wrote, their words, the note's
 * first words, one button to the note. No sign-in link: whoever isn't signed in on that device signs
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

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}
