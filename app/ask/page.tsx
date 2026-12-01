import { totalCount } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { activeProvider, aiEnabled, PROVIDER_NAME } from "@/lib/ai";
import { AskBox } from "@/components/AskBox";
import { TitleRow } from "@/components/BackButton";

export default async function AskPage() {
  const { db, lang, t } = await pageContext();
  const [total, provider] = await Promise.all([totalCount(db), activeProvider(db)]);
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <TitleRow title={t.ask.title} back={{ href: "/", label: t.common.back }} />
      <p className="mt-3 max-w-prose text-soft">{t.ask.intro}</p>
      <div className="mt-8">
        {!aiEnabled() ? (
          <p className="rounded-2xl border border-line bg-card p-5 text-soft">{t.ask.off}</p>
        ) : total === 0 ? (
          <p className="rounded-2xl border border-line bg-card p-5 text-soft">{t.ask.none}</p>
        ) : (
          <AskBox lang={lang} />
        )}
      </div>
      {provider && <p className="mt-8 text-xs text-faint">{t.ask.privacy(PROVIDER_NAME[provider])}</p>}
    </div>
  );
}
