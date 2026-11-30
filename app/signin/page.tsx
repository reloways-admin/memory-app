import { eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { currentMember, REQUEST_COOKIE } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { accessRequests } from "@/lib/db/schema";
import { hashToken } from "@/lib/ids";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { enterApproved, forgetRequest } from "@/app/actions";
import { RequestForm } from "@/components/RequestForm";
import { SignInOptions } from "@/components/SignInOptions";
import { googleEnabled } from "@/lib/google";
import { emailSignInAvailable } from "@/lib/mail";
import { productUrl } from "@/lib/product";

/**
 * The door, for a device that isn't signed in: who this place is for, how to get in, and a
 * request to come in. A device that already asked sees where its request stands.
 */
export default async function SigninPage({ searchParams }: PageProps<"/signin">) {
  const googleFailed = (await searchParams).google === "failed";
  const db = await getDb();
  const [settings, viewer] = await Promise.all([getSettings(db), currentMember()]);
  if (!settings) redirect("/setup");
  if (viewer) redirect("/");
  const lang = await viewerLang(null, settings.defaultLang);
  const t = messagesFor(lang);
  const token = (await cookies()).get(REQUEST_COOKIE)?.value;
  const request = token
    ? (await db.select({ status: accessRequests.status, name: accessRequests.name }).from(accessRequests).where(eq(accessRequests.tokenHash, hashToken(token))).limit(1))[0]
    : undefined;

  return (
    <div className="rise pt-6 text-center">
      <p className="font-display text-5xl md:text-6xl">{nameFor(settings, lang)}</p>
      <h1 className="mt-10 text-lg font-semibold">{t.signin.title}</h1>
      <p className="mx-auto mt-2 max-w-sm text-soft">{googleEnabled() ? t.signin.body : t.signin.bodyNoGoogle}</p>

      <div className="mx-auto mt-8 max-w-sm text-start">
        <SignInOptions lang={lang} google={googleEnabled()} email={emailSignInAvailable()} googleFailed={googleFailed} />
      </div>

      <div className="mx-auto mt-10 max-w-sm text-start">
        {request?.status === "approved" ? (
          <div className="rounded-[20px] bg-card p-6 text-center ring-1 ring-line">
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
          <p className="rounded-[20px] bg-card p-6 text-center text-soft ring-1 ring-line">{t.requests.waiting}</p>
        ) : (
          <>
            {request?.status === "declined" && <p className="mb-4 text-center text-sm text-soft">{t.requests.declined}</p>}
            <RequestForm lang={lang} />
          </>
        )}
      </div>

      {productUrl() && (
        <a href={productUrl()!} className="mt-14 inline-block text-xs font-medium text-faint hover:text-ink">
          {t.signin.makeOwn}
        </a>
      )}
    </div>
  );
}
