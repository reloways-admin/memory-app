import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentMember, REQUEST_COOKIE } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { accessRequests, members } from "@/lib/db/schema";
import { hashToken } from "@/lib/ids";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { enterApproved, forgetRequest } from "@/app/actions";
import { LifeLine } from "@/components/LifeLine";
import { RequestForm } from "@/components/RequestForm";
import { SignInOptions } from "@/components/SignInOptions";
import { googleEnabled } from "@/lib/google";
import { emailSignInAvailable } from "@/lib/mail";
import { productUrl } from "@/lib/product";
import { LangChoice } from "@/components/LangSwitch";
import { isPublicDemo } from "@/lib/demo";
import { invitePhotoUrl } from "@/lib/page";

/**
 * The door, for a device that isn't signed in: who this place is for and who set it up, the
 * ways in, and (folded away) a request to come in. A device that already asked sees where its
 * request stands instead.
 */
export default async function SigninPage({ searchParams }: PageProps<"/signin">) {
  if (isPublicDemo()) redirect("/demo");
  const googleFailed = (await searchParams).google === "failed";
  const db = await getDb();
  const [settings, viewer] = await Promise.all([getSettings(db), currentMember()]);
  if (!settings) redirect("/setup");
  if (viewer) redirect("/");
  const lang = await viewerLang(null, settings.defaultLang);
  const t = messagesFor(lang);
  const token = (await cookies()).get(REQUEST_COOKIE)?.value;
  const [request, founder] = await Promise.all([
    token
      ? db
          .select({ status: accessRequests.status, name: accessRequests.name })
          .from(accessRequests)
          .where(eq(accessRequests.tokenHash, hashToken(token)))
          .limit(1)
          .then((rows) => rows[0])
      : undefined,
    settings.founderPublic
      ? db
          .select({ name: members.name })
          .from(members)
          .where(eq(members.role, "owner"))
          .orderBy(asc(members.createdAt))
          .limit(1)
          .then((rows) => rows[0]?.name)
      : undefined,
  ]);
  const google = googleEnabled();
  const email = emailSignInAvailable();

  return (
    <div className="rise pt-4">
      {/* The three languages in plain sight, before anything else (components/LangSwitch.tsx). */}
      <div className="mb-6">
        <LangChoice lang={lang} label={t.nav.language} />
      </div>
      {/* Their photo above the name: the one chosen for invitations, the only one that opens without signing in (app/p/[file]). */}
      <LifeLine eyebrow={settings.died ? t.signin.inMemory : t.signin.placeFor} name={nameFor(settings, lang)} born={settings.born} died={settings.died} photo={invitePhotoUrl(settings.invitePhoto)} />
      {founder && <p className="mt-6 text-center text-sm text-faint">{t.signin.founder(founder)}</p>}

      <div className="mx-auto mt-12 max-w-sm">
        {request?.status === "approved" ? (
          <div className="rounded-[24px] bg-card p-7 text-center shadow-[var(--shadow)] ring-1 ring-line">
            <p className="font-medium">{t.requests.approvedFor(request.name)}</p>
            <form action={enterApproved}>
              <button type="submit" className="btn-primary mt-5 rounded-full px-8 py-3 font-medium">
                {t.join.enter}
              </button>
            </form>
            <form action={forgetRequest}>
              <button type="submit" className="mt-3 text-sm text-soft hover:text-ink">
                {t.requests.notMe}
              </button>
            </form>
          </div>
        ) : request?.status === "pending" ? (
          <div className="flex items-center gap-3 rounded-[24px] bg-card p-6 ring-1 ring-line">
            <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-glow shadow-[0_0_10px_var(--glow)]" />
            <p className="text-soft">{t.requests.waiting}</p>
          </div>
        ) : (
          <>
            <section className="rounded-[24px] bg-card p-6 shadow-[var(--shadow)] ring-1 ring-line">
              <h1 className="text-lg font-semibold">{t.signin.title}</h1>
              <p className="mt-1.5 text-sm text-soft">
                {google && email ? t.signin.body : google ? t.signin.bodyGoogleOnly : email ? t.signin.bodyNoGoogle : t.signin.bodyLinkOnly}
              </p>
              {(google || email) && (
                <div className="mt-5">
                  <SignInOptions lang={lang} google={google} email={email} googleFailed={googleFailed} />
                </div>
              )}
            </section>
            {request?.status === "declined" && <p className="mt-6 text-center text-sm text-soft">{t.requests.declined}</p>}
            <details className="group mt-4 rounded-[24px] ring-1 ring-line open:bg-card">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-[24px] px-6 py-4 font-medium [&::-webkit-details-marker]:hidden">
                {t.requests.ask}
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0 text-soft transition-transform group-open:rotate-180">
                  <path d="m6 9 6 6 6-6" />
                </svg>
              </summary>
              <div className="px-6 pb-6">
                <RequestForm lang={lang} bare />
              </div>
            </details>
          </>
        )}
      </div>

      <p className="mt-16 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-medium text-faint">
        <a href="/privacy" className="hover:text-ink">
          {t.privacy.link}
        </a>
        {productUrl() && (
          <a href={productUrl()!} className="hover:text-ink">
            {t.signin.makeOwn}
          </a>
        )}
      </p>
    </div>
  );
}
