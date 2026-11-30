import { googleEnabled } from "@/lib/google";
import { GoogleLogo } from "@/components/GoogleLogo";
import { eq } from "drizzle-orm";
import { members } from "@/lib/db/schema";
import { pageContext } from "@/lib/page";
import { MySettings } from "@/components/MySettings";
import { signOut } from "@/app/actions";

/** My settings: my name as others see it, the language of the interface, and my ways in. */
export default async function MePage({ searchParams }: PageProps<"/me">) {
  const googleResult = (await searchParams).google;
  const { db, viewer, lang, t } = await pageContext();
  const me = (await db.select({ email: members.email }).from(members).where(eq(members.id, viewer.id)).limit(1))[0];
  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:px-8">
      <h1 className="font-display text-5xl">{t.me.title}</h1>
      <MySettings lang={lang} name={viewer.name} email={me?.email ?? ""} />
      {googleEnabled() && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold">{t.me.google}</h2>
          <p className="mt-1 text-sm text-soft">{t.me.googleHelp}</p>
          <a
            href="/auth/google?link=me"
            className="mt-3 inline-flex items-center gap-3 rounded-full bg-card px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/40"
          >
            <GoogleLogo />
            {t.me.googleConnect}
          </a>
          {googleResult === "linked" && <p className="mt-2 text-sm text-soft">{t.me.googleLinked}</p>}
          {googleResult === "taken" && <p className="mt-2 text-sm text-red-600">{t.me.emailTaken}</p>}
        </section>
      )}
      <form action={signOut} className="mt-12 border-t border-line pt-6">
        <button type="submit" className="text-sm font-medium text-soft hover:text-ink">
          {t.nav.signOut}
        </button>
      </form>
    </div>
  );
}
