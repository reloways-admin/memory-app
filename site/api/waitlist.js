// The waitlist of the product site's "Ready for you" page (ready.html), 2026-12-04: people who
// would like a place set up and looked after for them leave an address, so we can talk with them
// before anything is sold. Built like the launch list of the owner's other product: the address
// goes to Brevo as a double opt-in. Brevo mails a confirmation in the page's language and adds the
// address to the list only after it is confirmed; nothing is kept on this side.
//
// Settings (Vercel, project memory-app-site): BREVO_API_KEY, BREVO_LIST_ID, BREVO_SENDER_EMAIL,
// BREVO_SENDER_NAME (optional), SITE_URL (where the confirmation link leads back to). Without them
// the list is "off" and the page says it opens soon. The key is never logged, nor any address.
//
// Its limits: a hidden field for bots, same-site requests only, a small body, and, per running
// instance, a few requests an hour from one sender, one confirmation a day to an address and a cap
// on the day's emails. An instance's memory is not shared, so these are a first line only: the firm
// limit per sender is a Vercel Firewall rate-limit rule on /api/waitlist.

const API = "https://api.brevo.com/v3";
const LANGS = ["de", "en", "he"];
/** What the reader is most interested in (the four choices of the form). */
const WANTS = ["ready", "help", "self", "others"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const LIMITS = { senderPerHour: 5, addressPerDay: 1, emailsPerDay: 100, bodyBytes: 2000 };
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

/** Brevo's settings, or null when they are not all set. */
export function brevoConfig(env = process.env) {
  const listId = Number(env.BREVO_LIST_ID);
  if (!env.BREVO_API_KEY || !Number.isInteger(listId) || listId <= 0 || !env.BREVO_SENDER_EMAIL) return null;
  return {
    apiKey: env.BREVO_API_KEY,
    listId,
    senderEmail: env.BREVO_SENDER_EMAIL,
    senderName: env.BREVO_SENDER_NAME || "Erinnerungen",
    siteUrl: (env.SITE_URL || "https://memory-app-site.vercel.app").replace(/\/$/, ""),
  };
}

// ---- Limits, in this instance's memory ----

const seen = { sender: new Map(), address: new Map(), emails: [] };

/** Keeps the times of the last day only, and says how many fall within `ms` of now. */
function within(times, now, ms) {
  while (times.length && times[0] <= now - DAY) times.shift();
  return times.filter((t) => t > now - ms).length;
}
function note(map, key, now) {
  const times = map.get(key) || [];
  times.push(now);
  map.set(key, times);
  return times;
}
/** Forgets everything (for tests). */
export function resetLimits() {
  seen.sender.clear();
  seen.address.clear();
  seen.emails.length = 0;
}

// ---- The confirmation email ----

const MAIL = {
  de: {
    subject: "Bitte bestätigen: die Warteliste für einen fertigen Ort",
    title: "Ein Klick, und ihr steht auf der Liste",
    text: "Ihr möchtet hören, wann wir Orte für die Erinnerungen an einen Menschen fertig einrichten. Bitte bestätigt eure E-Mail-Adresse.",
    button: "E-Mail bestätigen",
    ignore: "Wenn ihr das nicht angefordert habt, ignoriert diese E-Mail. Dann passiert nichts.",
    dir: "ltr",
  },
  en: {
    subject: "Please confirm: the waitlist for a ready place",
    title: "One click and you are on the list",
    text: "You would like to hear when we set up places for the memories of someone you love. Please confirm your email address.",
    button: "Confirm my email",
    ignore: "If you did not ask for this, ignore this email and nothing will happen.",
    dir: "ltr",
  },
  he: {
    subject: "אישור הרשמה: רשימת ההמתנה למקום מוכן",
    title: "עוד לחיצה אחת ואתם ברשימה",
    text: "ביקשתם לשמוע מתי נקים מקומות מוכנים לזיכרונות של אדם אהוב. נא לאשר את כתובת המייל.",
    button: "לאשר את המייל",
    ignore: "אם לא ביקשתם את זה, אפשר להתעלם מהמייל, ושום דבר לא יקרה.",
    dir: "rtl",
  },
};

/** The confirmation email of a language: Brevo puts the link in {{ doubleoptin }}. */
export function confirmationHtml(lang, senderName) {
  const m = MAIL[lang];
  return `<!doctype html><html lang="${lang}" dir="${m.dir}"><body style="margin:0;background:#f7f7f5;font-family:Arial,Helvetica,sans-serif;color:#111111">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border:1px solid #e4e4df;border-radius:16px">
<tr><td style="padding:28px 28px 8px;font-size:15px;color:#5f5f5c" dir="${m.dir}"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#e8920c;vertical-align:middle"></span>&nbsp; ${senderName}</td></tr>
<tr><td style="padding:8px 28px 0;font-size:24px;font-weight:bold;line-height:1.25" dir="${m.dir}">${m.title}</td></tr>
<tr><td style="padding:14px 28px 0;font-size:16px;line-height:1.55;color:#5f5f5c" dir="${m.dir}">${m.text}</td></tr>
<tr><td style="padding:24px 28px" dir="${m.dir}"><a href="{{ doubleoptin }}" style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-weight:bold;border-radius:999px;padding:14px 24px">${m.button}</a></td></tr>
<tr><td style="padding:0 28px 28px;font-size:13px;color:#9b9b96" dir="${m.dir}">${m.ignore}</td></tr>
</table></td></tr></table></body></html>`;
}

// ---- Brevo ----

async function call(config, path, init = {}) {
  return fetch(`${API}${path}`, {
    ...init,
    headers: { "api-key": config.apiKey, "content-type": "application/json", accept: "application/json", ...(init.headers || {}) },
  });
}

const templateIds = new Map();
const templateName = (lang) => `Memories waitlist · confirm (${lang})`;

/** The confirmation template of a language: found by its name, or made now. */
async function confirmationTemplate(config, lang) {
  if (templateIds.has(lang)) return templateIds.get(lang);
  const listed = await call(config, "/smtp/templates?templateStatus=true&limit=100", { method: "GET" });
  if (!listed.ok) throw new Error(`Brevo templates: ${listed.status}`);
  const { templates = [] } = await listed.json();
  let id = templates.find((t) => t.name === templateName(lang))?.id;
  if (!id) {
    const made = await call(config, "/smtp/templates", {
      method: "POST",
      body: JSON.stringify({
        templateName: templateName(lang),
        subject: MAIL[lang].subject,
        sender: { name: config.senderName, email: config.senderEmail },
        htmlContent: confirmationHtml(lang, config.senderName),
        // Brevo's mark for a double opt-in template.
        tag: "optin",
        isActive: true,
      }),
    });
    if (!made.ok) throw new Error(`Brevo template: ${made.status}`);
    id = (await made.json()).id;
  }
  templateIds.set(lang, id);
  return id;
}

let attributesReady = false;
/** The two contact fields this list fills, made once (Brevo answers 400 when one is already there). */
async function ensureAttributes(config) {
  if (attributesReady) return;
  for (const name of ["MEMORIES_WANT", "MEMORIES_LANG"]) {
    const made = await call(config, `/contacts/attributes/normal/${name}`, { method: "POST", body: JSON.stringify({ type: "text" }) });
    if (!made.ok && made.status !== 400) throw new Error(`Brevo attribute: ${made.status}`);
  }
  attributesReady = true;
}

/** Whether the address is already confirmed on the list (then no second email is sent). */
async function onList(config, email) {
  const found = await call(config, `/contacts/${encodeURIComponent(email)}`, { method: "GET" });
  if (found.status === 404) return false;
  if (!found.ok) throw new Error(`Brevo contact: ${found.status}`);
  const { listIds = [] } = await found.json();
  return listIds.includes(config.listId);
}

// ---- The request ----

const answer = (status, body) => Response.json(body, { status });

/** The host of an Origin header; a malformed one is no host, so it counts as another site. */
function hostOf(origin) {
  try {
    return new URL(origin).host;
  } catch {
    return null;
  }
}

/** The form's request (Vercel passes the request only). */
export function POST(request) {
  return handle(request);
}

/**
 * Adds an address once (a second time is still "ok", so the page reveals nothing about others).
 * Answers { ok: true }, or { error: "invalid" | "busy" | "off" | "failed" | "not_allowed" }.
 */
export async function handle(request, env = process.env, now = Date.now()) {
  if (request.headers.get("sec-fetch-site") === "cross-site") return answer(403, { error: "not_allowed" });
  const origin = request.headers.get("origin");
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origin && origin !== "null" && hostOf(origin) !== host) return answer(403, { error: "not_allowed" });
  if (Number(request.headers.get("content-length") || 0) > LIMITS.bodyBytes) return answer(400, { error: "invalid" });

  const text = await request.text().catch(() => "");
  if (text.length > LIMITS.bodyBytes) return answer(400, { error: "invalid" });
  let body = null;
  try {
    body = JSON.parse(text);
  } catch {}
  if (!body || typeof body !== "object") return answer(400, { error: "invalid" });
  // A field people never see: a bot that fills it is told "ok", and nothing is sent.
  if (typeof body.website === "string" && body.website.trim()) return answer(200, { ok: true });

  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || email.length > 254 || !EMAIL.test(email)) return answer(400, { error: "invalid" });
  const lang = LANGS.includes(body.language) ? body.language : "de";
  const want = WANTS.includes(body.want) ? body.want : "ready";

  const config = brevoConfig(env);
  if (!config) return answer(503, { error: "off" });

  const sender = request.headers.get("x-real-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "";
  if (within(note(seen.sender, sender, now), now, HOUR) > LIMITS.senderPerHour) return answer(429, { error: "busy" });
  // One confirmation a day to an address: asked again, it is "ok" with no email.
  if (within(note(seen.address, email, now), now, DAY) > LIMITS.addressPerDay) return answer(200, { ok: true });
  seen.emails.push(now);
  if (within(seen.emails, now, DAY) > LIMITS.emailsPerDay) return answer(429, { error: "busy" });

  try {
    if (await onList(config, email)) return answer(200, { ok: true });
    await ensureAttributes(config);
    const templateId = await confirmationTemplate(config, lang);
    const sent = await call(config, "/contacts/doubleOptinConfirmation", {
      method: "POST",
      body: JSON.stringify({
        email,
        includeListIds: [config.listId],
        templateId,
        redirectionUrl: `${config.siteUrl}/ready?lang=${lang}&confirmed=1`,
        attributes: { MEMORIES_WANT: want, MEMORIES_LANG: lang },
      }),
    });
    if (!sent.ok) throw new Error(`Brevo double opt-in: ${sent.status}`);
    return answer(200, { ok: true });
  } catch (error) {
    // The reason only: never the address, never the key.
    console.error("waitlist failed:", error instanceof Error ? error.message : "unknown");
    return answer(502, { error: "failed" });
  }
}
