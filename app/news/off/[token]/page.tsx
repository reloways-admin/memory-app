import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { NewsOff } from "@/components/NewsOff";

export const metadata = { title: "✉", robots: { index: false } };

/**
 * The weekly email's own "stop getting it" link: open without signing in. It asks first (mail
 * programs open links to check them), then turns the email off for that member only.
 */
export default async function NewsOffPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const [settings, member] = await Promise.all([
    getSettings(db),
    /^[A-Za-z0-9_-]{40,64}$/.test(token) ? db.select({ lang: members.lang, on: members.newsEmail }).from(members).where(eq(members.newsToken, token)).limit(1).then((rows) => rows[0] ?? null) : null,
  ]);
  const lang = await viewerLang(member?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  return (
    <div className="mx-auto max-w-md px-4 py-16 text-center">
      <p className="text-sm text-soft">{settings ? nameFor(settings, lang) : ""}</p>
      <h1 className="mt-2 text-2xl font-semibold">{t.news.title}</h1>
      {member ? <NewsOff lang={lang} token={token} done={!member.on} /> : <p className="mt-4 text-soft">{t.news.offBad}</p>}
    </div>
  );
}
