/**
 * The email to someone asked which year old photos are from (app/year-actions.ts askYears, lib/years.ts):
 * who asks, how many photos, one button to the list (/years). No photos in it (they are private) and
 * no sign-in link: whoever isn't signed in on that device signs in as always. No database here (tested).
 */
import type { Lang } from "@/lib/dates";

type Text = {
  dir: "rtl" | "ltr";
  subject: (asker: string) => string;
  title: string;
  text: (asker: string, count: number, who: string) => string;
  button: string;
  signIn: string;
  footer: (who: string, asker: string) => string;
};

const TEXT: Record<Lang, Text> = {
  de: {
    dir: "ltr",
    subject: (asker) => `Eine Frage von ${asker}: Aus welchem Jahr sind diese Fotos?`,
    title: "Aus welchem Jahr sind diese Fotos?",
    text: (asker, count, who) =>
      `${asker} fragt dich nach ${count === 1 ? "einem alten Foto" : `${count} alten Fotos`} von ${who}. Bei jedem steht schon ein Jahr: Ändere nur, was nicht stimmt, und schick am Ende einmal ab.`,
    button: "Zu den Fotos",
    signIn: "Wenn du auf diesem Gerät noch nicht angemeldet bist, meldest du dich wie immer an.",
    footer: (who, asker) => `Diese E-Mail kommt von der Seite mit den Erinnerungen an ${who}, weil ${asker} dich gefragt hat.`,
  },
  en: {
    dir: "ltr",
    subject: (asker) => `A question from ${asker}: which year are these photos from?`,
    title: "Which year are these photos from?",
    text: (asker, count, who) =>
      `${asker} is asking you about ${count === 1 ? "an old photo" : `${count} old photos`} of ${who}. Each already has a year: change only what isn't right, and send once at the end.`,
    button: "To the photos",
    signIn: "If you haven't signed in on this device yet, sign in as always.",
    footer: (who, asker) => `This email comes from the site with the memories of ${who}, because ${asker} asked you.`,
  },
  he: {
    dir: "rtl",
    subject: (asker) => `שאלה מאת ${asker}: מאיזו שנה התמונות האלה?`,
    title: "מאיזו שנה התמונות האלה?",
    text: (asker, count, who) =>
      `שאלה מאת ${asker} על ${count === 1 ? "תמונה ישנה אחת" : `${count} תמונות ישנות`} של ${who}. ליד כל אחת כבר כתובה שנה: משנים רק מה שלא נכון, ושולחים פעם אחת בסוף.`,
    button: "לתמונות",
    signIn: "מי שעוד לא נכנס לאתר מהמכשיר הזה נכנס כרגיל.",
    footer: (who, asker) => `המייל הזה נשלח מאתר הזיכרונות של ${who}, לבקשת ${asker}.`,
  },
};

/** The email in the language of the person asked; `url` goes to their list of photos (/years). */
export function yearAskEmail(lang: Lang, input: { asker: string; who: string; count: number; url: string }): { subject: string; html: string } {
  const m = TEXT[lang];
  const html = `<!doctype html><html lang="${lang}" dir="${m.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e6e2;border-radius:20px">
<tr><td style="padding:28px 28px 4px;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(input.who)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:26px;font-weight:bold;letter-spacing:-0.5px" dir="${m.dir}">${escape(m.title)}</td></tr>
<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.55;color:#5f5f5c" dir="${m.dir}">${escape(m.text(input.asker, input.count, input.who))}</td></tr>
<tr><td style="padding:24px 28px 8px" dir="${m.dir}"><a href="${escape(input.url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:14px 28px">${escape(m.button)}</a></td></tr>
<tr><td style="padding:4px 28px 0;font-size:14px;line-height:1.5;color:#5f5f5c" dir="${m.dir}">${escape(m.signIn)}</td></tr>
<tr><td style="padding:20px 28px 28px;font-size:13px;line-height:1.5;color:#9b9b96" dir="${m.dir}">${escape(m.footer(input.who, input.asker))}</td></tr>
</table></td></tr></table></body></html>`;
  return { subject: m.subject(input.asker), html };
}

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}
