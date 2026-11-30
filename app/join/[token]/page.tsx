import { memberForInvite } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { enterWithInvite } from "@/app/actions";
import { nameFor } from "@/lib/names";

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

  if (!member || invalidParam) {
    return (
      <div className="pt-10 text-center">
        <h1 className="font-display text-3xl">{who}</h1>
        <p className="mt-6 text-soft">{t.join.invalid}</p>
      </div>
    );
  }

  return (
    <div className="rise pt-10 text-center">
      <p className="text-sm tracking-[0.2em] text-soft uppercase">{who}</p>
      <h1 className="mt-6 font-display text-4xl">{t.join.welcome(member.name)}</h1>
      <p className="mx-auto mt-4 max-w-sm text-soft">{t.join.body(who)}</p>
      <form action={enterWithInvite} className="mt-10">
        <input type="hidden" name="token" value={token} />
        <button type="submit" className="btn-primary rounded-full px-8 py-3 text-lg font-medium">
          {t.join.enter}
        </button>
      </form>
    </div>
  );
}
