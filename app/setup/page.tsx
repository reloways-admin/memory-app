import { getDb } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { SetupForm } from "@/components/SetupForm";

/** The very first visit: who this place is for, and its owner. Closed once it exists. */
export default async function SetupPage() {
  const db = await getDb();
  const existing = await db.select({ id: members.id }).from(members).limit(1);
  const lang = await viewerLang();
  const t = messagesFor(lang);
  if (existing.length > 0) {
    return <p className="pt-10 text-center text-soft">{t.setup.already}</p>;
  }
  const needsSecret = !!process.env.SETUP_SECRET || !!process.env.VERCEL;
  return (
    <div className="pt-6">
      <h1 className="font-display text-4xl">{t.setup.title}</h1>
      <p className="mt-3 text-soft">{t.setup.intro}</p>
      <SetupForm lang={lang} needsSecret={needsSecret} />
    </div>
  );
}
