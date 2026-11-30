import { memberForInvite } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { enterWithInvite } from "@/app/actions";
import { nameFor } from "@/lib/names";
import { LifeLine } from "@/components/LifeLine";

export const metadata = { referrer: "no-referrer" as const };

/**
 * A personal link. Opening it only shows a button: link previews in chat apps open links too,
 * and must not sign anyone in. Pressing the button starts a session on this device.
 */
export default async function JoinPage({ params, searchParams }: PageProps<"/join/[token]">) {
  const { token } = await params;
  const invalidParam = (await searchParams).invalid;
  const db = await getDb();
  const [member, settings] = await Promise.all([memberForInvite(db, token), getSettings(db)]);
  const lang = await viewerLang(member?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  const who = nameFor(settings, lang) || t.app.defaultName;
  const eyebrow = settings?.died ? t.signin.inMemory : t.signin.placeFor;

  if (!member || invalidParam) {
    return (
      <div className="pt-4">
        <LifeLine eyebrow={eyebrow} name={who} born={settings?.born ?? null} died={settings?.died ?? null} size="md" />
        <p className="mx-auto mt-12 max-w-sm rounded-[24px] bg-card p-6 text-center text-soft ring-1 ring-line">{t.join.invalid}</p>
      </div>
    );
  }

  return (
    <div className="rise pt-4">
      <LifeLine eyebrow={eyebrow} name={who} born={settings?.born ?? null} died={settings?.died ?? null} />
      <section className="mx-auto mt-12 max-w-sm rounded-[24px] bg-card p-7 text-center shadow-[var(--shadow)] ring-1 ring-line">
        <h1 dir="auto" className="text-2xl font-semibold tracking-tight">
          {t.join.welcome(member.name)}
        </h1>
        <p className="mt-2 text-soft">{member.invitedBy ? t.join.invitedBy(member.invitedBy, who) : t.join.body(who)}</p>
        <form action={enterWithInvite} className="mt-7">
          <input type="hidden" name="token" value={token} />
          <button type="submit" className="btn-primary w-full rounded-full px-8 py-3.5 text-lg font-medium">
            {t.join.enter}
          </button>
        </form>
        <p className="mt-4 text-xs text-faint">{t.join.noPassword}</p>
      </section>
    </div>
  );
}
