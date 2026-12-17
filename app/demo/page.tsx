import { notFound, redirect } from "next/navigation";
import { currentMember } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { DEMO_ROLE_ORDER, isDemo, roleOf } from "@/lib/demo";
import { demoReady } from "@/lib/demo-reset";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { enterDemo } from "@/app/demo-actions";
import { LangChoice } from "@/components/LangSwitch";
import { LifeLine } from "@/components/LifeLine";
import { invitePhotoUrl } from "@/lib/page";
import { productUrl } from "@/lib/product";
import { isLang } from "@/lib/i18n/messages";

/**
 * The demo's door (lib/demo.ts): choose who to be in the sample place, an admin, family who see
 * everything, or family who see only the selection, and come in. Shown first in the public demo;
 * the role can be changed here at any time (the demo banner links to it).
 * The product's own page links here in its reader's language (/demo?lang=he): kept on this device
 * first (app/api/demo/lang), so the whole demo speaks it, then the door without the question.
 */
export default async function DemoDoor({ searchParams }: PageProps<"/demo">) {
  if (!isDemo()) notFound();
  const asked = (await searchParams).lang;
  if (typeof asked === "string" && isLang(asked)) redirect(`/api/demo/lang?to=${asked}`);
  const db = await getDb();
  await demoReady(db);
  const [settings, viewer] = await Promise.all([getSettings(db), currentMember()]);
  if (!settings) redirect("/");
  const lang = await viewerLang(null, settings.defaultLang);
  const t = messagesFor(lang);
  const now = viewer ? roleOf(viewer.id) : null;
  const name = nameFor(settings, lang);
  const product = productUrl();

  return (
    <div className="rise pt-4">
      <div className="mb-6">
        <LangChoice lang={lang} label={t.nav.language} />
      </div>
      <LifeLine eyebrow={t.demo.banner} name={name} born={settings.born} died={settings.died} photo={invitePhotoUrl(settings.invitePhoto)} />
      <div className="mx-auto mt-10 max-w-xl">
        <h1 className="text-center font-display text-2xl font-semibold">{t.demo.doorTitle(name)}</h1>
        <p className="mx-auto mt-2 max-w-md text-center text-soft">{t.demo.doorLead}</p>
        <ul className="mt-8 grid gap-3">
          {DEMO_ROLE_ORDER.map((role) => (
            <li key={role}>
              <form action={enterDemo.bind(null, role)} className="flex items-center gap-4 rounded-[24px] bg-card p-5 shadow-[var(--shadow)] ring-1 ring-line">
                <div className="min-w-0 flex-1">
                  <p className="font-semibold">{t.demo.roles[role].title}</p>
                  <p className="mt-1 text-sm text-soft">{t.demo.roles[role].help}</p>
                </div>
                <button type="submit" className={`shrink-0 rounded-full px-5 py-2.5 text-sm font-medium ${now === role ? "ring-1 ring-line" : "btn-primary"}`}>
                  {t.demo.enter}
                </button>
              </form>
            </li>
          ))}
        </ul>
        <p className="mt-6 text-center text-xs text-faint">
          {t.demo.noUploads} {t.demo.resets} {t.demo.aiPrepared}
        </p>
        {product && (
          <p className="mt-3 text-center text-xs font-medium">
            <a href={product} className="text-soft underline underline-offset-2 hover:text-ink">
              {t.signin.makeOwn}
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
