import { asc, eq } from "drizzle-orm";
import { currentMember } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { googleEnabled } from "@/lib/google";
import { mailConfig } from "@/lib/mail";
import { aiEnabled, availableProviders, PROVIDER_NAME } from "@/lib/ai/provider";
import { geoProvider } from "@/lib/geo";

export const metadata = { title: "Privacy" };

/**
 * What this place keeps, where, and who sees it, in plain words. Open to anyone (it is linked from
 * the doors and from Google's sign-in screen). Only the services this copy actually uses appear.
 */
export default async function PrivacyPage() {
  const db = await getDb();
  const [settings, viewer] = await Promise.all([getSettings(db), currentMember()]);
  const lang = await viewerLang(viewer?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  const p = t.privacy;
  const founder =
    settings?.founderPublic === false
      ? null
      : ((await db.select({ name: members.name }).from(members).where(eq(members.role, "owner")).orderBy(asc(members.createdAt)).limit(1))[0]?.name ?? null);
  const providers = aiEnabled() ? availableProviders().map((provider) => PROVIDER_NAME[provider]).join(" / ") : null;

  const sections: [string, string][] = [
    [p.whoTitle, p.who(founder)],
    [p.keptTitle, p.kept],
    [p.whereTitle, p.where],
    ...(googleEnabled() ? ([[p.googleTitle, p.google]] as [string, string][]) : []),
    ...(mailConfig() ? ([[p.mailTitle, p.mail]] as [string, string][]) : []),
    ...(providers ? ([[p.aiTitle, p.ai(providers)]] as [string, string][]) : []),
    ...(geoProvider() ? ([[p.mapsTitle, p.maps(geoProvider() === "google" ? "Google Maps" : "OpenStreetMap")]] as [string, string][]) : []),
    [p.noneTitle, p.none],
    [p.deleteTitle, p.delete],
  ];

  return (
    <article className="pt-4 pb-10">
      <h1 className="font-display text-5xl">{p.title}</h1>
      <p className="mt-5 text-lg text-soft">{p.intro(nameFor(settings, lang) || t.app.defaultName)}</p>
      <div className="mt-10 space-y-7">
        {sections.map(([title, body]) => (
          <section key={title}>
            <h2 className="text-lg font-semibold">{title}</h2>
            <p className="mt-1.5 leading-relaxed text-ink/85">{body}</p>
          </section>
        ))}
      </div>
    </article>
  );
}
