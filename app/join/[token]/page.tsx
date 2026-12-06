import { memberForInvite } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { googleEnabled } from "@/lib/google";
import { emailSignInAvailable } from "@/lib/mail";
import { JoinOptions } from "@/components/JoinOptions";
import { LifeLine } from "@/components/LifeLine";
import { LangChoice } from "@/components/LangSwitch";

export const metadata = { referrer: "no-referrer" as const };

/**
 * A personal link. Opening it only shows buttons: link previews in chat apps open links too, and
 * must not sign anyone in. The invited person comes in with Google or an email address (an account
 * for every device), or only on this device.
 */
export default async function JoinPage({ params, searchParams }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const query = await searchParams;
  const invalidParam = query.invalid;
  const db = await getDb();
  const [member, settings] = await Promise.all([memberForInvite(db, token), getSettings(db)]);
  const lang = await viewerLang(member?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  const who = nameFor(settings, lang) || t.app.defaultName;
  const eyebrow = settings?.died ? t.signin.inMemory : t.signin.placeFor;
  // The photo chosen for invitations, at its own address that opens without signing in.
  const photoId = settings?.invitePhoto?.match(/^m\/([a-z0-9]{8,20})\/invite\.jpg$/)?.[1];
  const photo = photoId ? `/p/${photoId}.jpg` : null;

  // The page in the invited person's language and its direction (members.lang, chosen when inviting),
  // also when their browser's language is another one.
  if (!member || invalidParam) {
    return (
      <div lang={lang} dir={t.dir} className="pt-4">
        <div className="mb-6">
          <LangChoice lang={lang} label={t.nav.language} />
        </div>
        <LifeLine eyebrow={eyebrow} name={who} born={settings?.born ?? null} died={settings?.died ?? null} size="md" photo={photo} />
        <p className="mx-auto mt-12 max-w-sm rounded-[24px] bg-card p-6 text-center text-soft ring-1 ring-line">{t.join.invalid}</p>
      </div>
    );
  }

  return (
    <div lang={lang} dir={t.dir} className="rise pt-4">
      {/* The three languages in plain sight, above the photo (components/LangSwitch.tsx). */}
      <div className="mb-6">
        <LangChoice lang={lang} label={t.nav.language} />
      </div>
      <LifeLine eyebrow={eyebrow} name={who} born={settings?.born ?? null} died={settings?.died ?? null} photo={photo} />
      <section className="mx-auto mt-12 max-w-sm rounded-[24px] bg-card p-7 text-center shadow-[var(--shadow)] ring-1 ring-line">
        <h1 dir="auto" className="text-2xl font-semibold tracking-tight">
          {t.join.welcome(member.name)}
        </h1>
        <p className="mt-2 text-soft">{member.invitedBy ? t.join.invitedBy(member.invitedBy, who) : t.join.body(who)}</p>
        <JoinOptions lang={lang} token={token} google={googleEnabled()} email={emailSignInAvailable()} googleTaken={query.google === "taken"} />
        <p className="mt-5 text-xs text-faint">{t.join.noPassword}</p>
      </section>
      <p className="mt-10 text-center text-xs font-medium text-faint">
        <a href="/privacy" className="hover:text-ink">
          {t.privacy.link}
        </a>
      </p>
    </div>
  );
}
