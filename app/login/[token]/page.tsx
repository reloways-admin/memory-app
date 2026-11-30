import { and, eq, gt, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import { loginTokens, members } from "@/lib/db/schema";
import { hashToken } from "@/lib/ids";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { enterWithEmailLink } from "@/app/actions";

export const metadata = { referrer: "no-referrer" as const };

/**
 * A sign-in link from an email. Opening it only shows a button (mail scanners open links too and
 * must not use it up); pressing it signs this device in and uses the link.
 */
export default async function LoginPage({ params }: PageProps<"/login/[token]">) {
  const { token } = await params;
  const db = await getDb();
  const row = (
    await db
      .select({ name: members.name, lang: members.lang })
      .from(loginTokens)
      .innerJoin(members, eq(members.id, loginTokens.memberId))
      .where(and(eq(loginTokens.id, hashToken(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, new Date()), isNull(members.revokedAt)))
      .limit(1)
  )[0];
  const settings = await getSettings(db);
  const lang = await viewerLang(row?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  const who = nameFor(settings, lang) || t.app.defaultName;
  if (!row) {
    return (
      <div className="pt-10 text-center">
        <p className="font-display text-4xl">{who}</p>
        <p className="mx-auto mt-6 max-w-sm text-soft">{t.signin.linkExpired}</p>
      </div>
    );
  }
  return (
    <div className="rise pt-10 text-center">
      <p className="text-sm font-medium text-soft">{who}</p>
      <h1 className="mt-4 font-display text-5xl">{t.join.welcome(row.name)}</h1>
      <form action={enterWithEmailLink} className="mt-10">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="btn-primary rounded-full px-8 py-3 text-lg font-medium">
          {t.join.enter}
        </button>
      </form>
    </div>
  );
}
