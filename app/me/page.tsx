import { googleEnabled } from "@/lib/google";
import { GoogleLogo } from "@/components/GoogleLogo";
import { eq } from "drizzle-orm";
import { members } from "@/lib/db/schema";
import { pageContext } from "@/lib/page";
import { MySettings } from "@/components/MySettings";
import { MyPhoto } from "@/components/MyPhoto";
import { MyRelation } from "@/components/MyRelation";
import { myCard } from "@/lib/my-card";
import { nameFor } from "@/lib/names";
import { faceUrl } from "@/lib/face";
import { signOut } from "@/app/actions";
import { TitleRow } from "@/components/BackButton";
import { PageTabs } from "@/components/PageTabs";
import { NewsToggle } from "@/components/NewsToggle";
import { ThemeChoice } from "@/components/ThemeSwitch";
import { THEME_COOKIE, themeOf } from "@/lib/theme";
import { cookies } from "next/headers";

const TABS = ["me", "language", "signin"] as const;
type Tab = (typeof TABS)[number];

/**
 * My settings, in tabs across the width as on Manage: me (my photo, my name, who I am to the
 * person remembered), the language of the interface, and my ways in (email, Google, signing out).
 */
export default async function MePage({ searchParams }: PageProps<"/me">) {
  const params = await searchParams;
  const googleResult = params.google;
  const tab: Tab = TABS.find((name) => name === params.tab) ?? (googleResult ? "signin" : "me");
  const { db, viewer, settings, lang, t } = await pageContext({ quiet: true });
  const me = (await db.select({ email: members.email, newsEmail: members.newsEmail }).from(members).where(eq(members.id, viewer.id)).limit(1))[0];
  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:px-8">
      <TitleRow title={t.me.title} className="font-display text-5xl" back={{ href: "/", label: t.common.back }} />
      <PageTabs
        label={t.me.title}
        active={tab}
        tabs={TABS.map((name) => ({ key: name, label: t.me.tabs[name], href: name === "me" ? "/me" : `/me?tab=${name}` }))}
      />

      {tab === "me" && (
        <>
          <MyPhoto lang={lang} name={viewer.name} face={faceUrl(viewer)} own={!!viewer.photo} />
          <MySettings lang={lang} name={viewer.name} email={me?.email ?? ""} show={["name"]} />
          <MyRelation lang={lang} who={nameFor(settings, lang)} card={await myCard(db, viewer.id, viewer.name)} variant="settings" />
        </>
      )}

      {tab === "language" && (
        <>
          <MySettings lang={lang} name={viewer.name} email={me?.email ?? ""} show={["language"]} />
          {/* Light or dark, on this device (components/ThemeSwitch.tsx). */}
          <ThemeChoice initial={themeOf((await cookies()).get(THEME_COOKIE)?.value)} labels={t.theme} />
        </>
      )}

      {tab === "signin" && (
        <>
          <MySettings lang={lang} name={viewer.name} email={me?.email ?? ""} show={["email"]} />
          {me?.email && <NewsToggle lang={lang} on={me.newsEmail} />}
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
        </>
      )}
    </div>
  );
}
