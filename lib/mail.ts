import "server-only";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Lang } from "@/lib/dates";
import { isPublicDemo } from "@/lib/demo";

/**
 * Emails (a sign-in link, an invitation), sent through Brevo's API when BREVO_API_KEY and
 * BREVO_SENDER_EMAIL are set. On your own computer without them, each email is written to
 * data/outbox/ instead, so the flow can be tried. The key is never logged.
 */
export type MailConfig = { apiKey: string; senderEmail: string; senderName: string };

export function mailConfig(env: Record<string, string | undefined> = process.env): MailConfig | null {
  if (!env.BREVO_API_KEY || !env.BREVO_SENDER_EMAIL) return null;
  return { apiKey: env.BREVO_API_KEY, senderEmail: env.BREVO_SENDER_EMAIL, senderName: env.BREVO_SENDER_NAME || "Memories" };
}

/** Email sign-in is offered when mail can go out (or, locally, to the outbox); never in the public demo. */
export function emailSignInAvailable(): boolean {
  if (isPublicDemo()) return false;
  return !!mailConfig() || !process.env.VERCEL;
}

const MAIL: Record<Lang, { dir: "rtl" | "ltr"; signInSubject: (who: string) => string; signInTitle: string; signInText: string; inviteSubject: (who: string, by: string | null) => string; inviteTitle: (name: string) => string; inviteText: (who: string, by: string | null) => string; button: string; ignore: string; inviteIgnore: string }> = {
  he: {
    dir: "rtl",
    signInSubject: (who) => `קישור כניסה · ${who}`,
    signInTitle: "הקישור שלך לכניסה",
    signInText: "לחיצה על הכפתור מכניסה אותך במכשיר הזה. הקישור עובד פעם אחת, במשך 30 דקות.",
    inviteSubject: (who, by) => (by ? `הזמנה מאת ${by} · ${who}` : `הזמנה · ${who}`),
    inviteTitle: (name) => `שלום ${name}`,
    inviteText: (who, by) =>
      `${by ? `קיבלת הזמנה מאת ${by} למקום` : "הוזמנת למקום"} של התמונות, הסיפורים והזיכרונות של ${who}. זה הקישור האישי שלך, ולא צריך סיסמה.`,
    button: "להיכנס",
    ignore: "אם לא ביקשת את זה, אפשר להתעלם מהמייל.",
    inviteIgnore: "לא ציפית להזמנה הזו? אפשר פשוט להתעלם מהמייל.",
  },
  de: {
    dir: "ltr",
    signInSubject: (who) => `Dein Anmeldelink · ${who}`,
    signInTitle: "Dein Link zum Anmelden",
    signInText: "Ein Klick auf den Knopf meldet dich auf diesem Gerät an. Der Link gilt einmal, 30 Minuten lang.",
    inviteSubject: (who, by) => (by ? `${by} hat dich eingeladen · ${who}` : `Einladung · ${who}`),
    inviteTitle: (name) => `Hallo ${name}`,
    inviteText: (who, by) =>
      `${by ? `${by} hat dich an den Ort mit den Fotos, Geschichten und Erinnerungen an ${who} eingeladen.` : `Du bist eingeladen an den Ort mit den Fotos, Geschichten und Erinnerungen an ${who}.`} Das ist dein persönlicher Link, ein Passwort brauchst du nicht.`,
    button: "Eintreten",
    ignore: "Wenn du das nicht angefordert hast, kannst du diese E-Mail ignorieren.",
    inviteIgnore: "Du erwartest diese Einladung nicht? Dann kannst du die E-Mail einfach ignorieren.",
  },
  en: {
    dir: "ltr",
    signInSubject: (who) => `Your sign-in link · ${who}`,
    signInTitle: "Your link to sign in",
    signInText: "Pressing the button signs you in on this device. The link works once, for 30 minutes.",
    inviteSubject: (who, by) => (by ? `${by} invited you · ${who}` : `Invitation · ${who}`),
    inviteTitle: (name) => `Hello ${name}`,
    inviteText: (who, by) =>
      `${by ? `${by} invited you` : "You're invited"} to the place with the photos, stories and memories of ${who}. This is your personal link, and there is no password.`,
    button: "Come in",
    ignore: "If you didn't ask for this, you can ignore this email.",
    inviteIgnore: "Not expecting this? You can simply ignore this email.",
  },
};

function escape(text: string): string {
  return text.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]!);
}

function html(lang: Lang, who: string, title: string, text: string, url: string, closing = MAIL[lang].ignore, photo: string | null = null): string {
  const m = MAIL[lang];
  // The photo chosen for emails (app/p/[file]/route.ts), round, above the name.
  const face = photo
    ? `<tr><td align="${m.dir === "rtl" ? "right" : "left"}" style="padding:28px 28px 0"><img src="${escape(photo)}" width="88" height="88" alt="${escape(who)}" style="display:inline-block;width:88px;height:88px;border-radius:44px;border:0"></td></tr>`
    : "";
  return `<!doctype html><html lang="${lang}" dir="${m.dir}"><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#fff;border:1px solid #e6e6e2;border-radius:20px">
${face}<tr><td style="padding:${photo ? "14px" : "28px"} 28px 4px;font-size:14px;color:#5f5f5c" dir="${m.dir}">${escape(who)}</td></tr>
<tr><td style="padding:6px 28px 0;font-size:26px;font-weight:bold;letter-spacing:-0.5px" dir="${m.dir}">${escape(title)}</td></tr>
<tr><td style="padding:12px 28px 0;font-size:16px;line-height:1.55;color:#5f5f5c" dir="${m.dir}">${escape(text)}</td></tr>
<tr><td style="padding:24px 28px" dir="${m.dir}"><a href="${escape(url)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:bold;border-radius:999px;padding:14px 28px">${m.button}</a></td></tr>
<tr><td style="padding:0 28px 28px;font-size:13px;color:#9b9b96" dir="${m.dir}">${escape(closing)}</td></tr>
</table></td></tr></table></body></html>`;
}

/** Any email made here (the weekly news, lib/news.ts), through Brevo, or locally to data/outbox/. */
export function sendHtml(to: string, subject: string, body: string): Promise<boolean> {
  return send(to, subject, body);
}

async function send(to: string, subject: string, body: string): Promise<boolean> {
  // The public demo is open to anyone (lib/demo.ts): it never sends an email, even with a mail key set there by mistake.
  if (isPublicDemo()) return false;
  const config = mailConfig();
  if (!config) {
    if (process.env.VERCEL) return false;
    // Locally: the email goes to data/outbox/, to try the flow without sending anything.
    const dir = path.join(process.cwd(), "data", "outbox");
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${Date.now()}.html`), `<!-- to: ${escape(to)} · ${escape(subject)} -->\n${body}`);
    return true;
  }
  const response = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": config.apiKey, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({
      sender: { email: config.senderEmail, name: config.senderName },
      to: [{ email: to }],
      subject,
      htmlContent: body,
    }),
  });
  return response.ok;
}

export function sendSignInLink(to: string, lang: Lang, who: string, url: string, photo: string | null = null): Promise<boolean> {
  const m = MAIL[lang];
  return send(to, m.signInSubject(who), html(lang, who, m.signInTitle, m.signInText, url, m.ignore, photo));
}

/** An invitation, with the name of who invited (as on the invitation page), in the place's language. */
export function sendInvitation(to: string, lang: Lang, who: string, name: string, url: string, by: string | null = null, photo: string | null = null): Promise<boolean> {
  const m = MAIL[lang];
  return send(to, m.inviteSubject(who, by), html(lang, who, m.inviteTitle(name), m.inviteText(who, by), url, m.inviteIgnore, photo));
}

/** The invitation as it would be sent, for a preview (scripts, tests). */
export function invitationPreview(lang: Lang, who: string, name: string, by: string | null, photo: string | null = null): { subject: string; html: string } {
  const m = MAIL[lang];
  return { subject: m.inviteSubject(who, by), html: html(lang, who, m.inviteTitle(name), m.inviteText(who, by), "https://example.org/join/preview", m.inviteIgnore, photo) };
}
