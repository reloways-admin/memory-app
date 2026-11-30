import { eq } from "drizzle-orm";
import { members } from "@/lib/db/schema";
import { pageContext } from "@/lib/page";
import { MySettings } from "@/components/MySettings";
import { signOut } from "@/app/actions";

/** My settings: my name as others see it, and the language of the interface. */
export default async function MePage() {
  const { db, viewer, lang, t } = await pageContext();
  const me = (await db.select({ email: members.email }).from(members).where(eq(members.id, viewer.id)).limit(1))[0];
  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:px-8">
      <h1 className="font-display text-5xl">{t.me.title}</h1>
      <MySettings lang={lang} name={viewer.name} email={me?.email ?? ""} />
      <form action={signOut} className="mt-12 border-t border-line pt-6">
        <button type="submit" className="text-sm font-medium text-soft hover:text-ink">
          {t.nav.signOut}
        </button>
      </form>
    </div>
  );
}
