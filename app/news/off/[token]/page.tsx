import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { NewsOff } from "@/components/NewsOff";

export const metadata = { title: "✉", robots: { index: false } };

/**
 * The emails' own "stop getting it" link: open without signing in. It asks first (mail programs
 * open links to check them), then turns that email off for that member only: the weekly email
 * with what's new, with "?what=alerts" an admin's email when something new comes in, or with
 * "?what=replies" the email when someone comments on what they added or answers them (lib/reply-send.ts),
 * or with "?what=hearts" the daily email with the hearts (lib/heart-send.ts).
 */
export default async function NewsOffPage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ what?: string }> }) {
  const { token } = await params;
  const asked = (await searchParams).what;
  const what = asked === "alerts" || asked === "replies" || asked === "hearts" ? asked : "news";
  const db = await getDb();
  const [settings, member] = await Promise.all([
    getSettings(db),
    /^[A-Za-z0-9_-]{40,64}$/.test(token)
      ? db
          .select({ lang: members.lang, news: members.newsEmail, alerts: members.alertEmail, replies: members.replyEmail, hearts: members.heartEmail })
          .from(members)
          .where(eq(members.newsToken, token))
          .limit(1)
          .then((rows) => rows[0] ?? null)
      : null,
  ]);
  const lang = await viewerLang(member?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="text-sm text-soft">{settings ? nameFor(settings, lang) : ""}</p>
      <h1 className="mt-2 text-2xl font-semibold">{what === "news" ? t.news.title : t[what].title}</h1>
      {member ? <NewsOff lang={lang} token={token} what={what} done={!member[what]} /> : <p className="mt-4 text-soft">{t.news.offBad}</p>}
    </div>
  );
}
