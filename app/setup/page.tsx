import { getDb } from "@/lib/db/client";
import { members } from "@/lib/db/schema";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { SetupForm } from "@/components/SetupForm";
import { redirect } from "next/navigation";
import { isPublicDemo } from "@/lib/demo";

/** The very first visit: who this place is for, and its owner. Closed once it exists. */
export default async function SetupPage() {
  // The public demo is set up by itself (lib/demo-reset.ts): its door instead.
  if (isPublicDemo()) redirect("/demo");
  const db = await getDb();
  const existing = await db.select({ id: members.id }).from(members).limit(1);
  const lang = await viewerLang();
  const t = messagesFor(lang);
  if (existing.length > 0) {
    return <p className="pt-10 text-center text-soft">{t.setup.already}</p>;
  }
  const needsSecret = !!process.env.SETUP_SECRET || !!process.env.VERCEL;
  return <SetupForm lang={lang} needsSecret={needsSecret} />;
}
