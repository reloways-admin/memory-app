import { pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { geoProvider } from "@/lib/geo";
import { inboxCounts } from "@/app/import-actions";
import { TitleRow } from "@/components/BackButton";
import { PhotoImport } from "@/components/import/PhotoImport";

export const metadata = { title: "+" };
export const maxDuration = 120;

/** Many photos at once: from a phone, a folder, or a Telegram chat. */
export default async function ImportPage() {
  const { lang, t } = await pageContext();
  const { waiting } = await inboxCounts();
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
      <TitleRow title={t.import.title} back={{ href: "/add", label: t.add.allOptions }} />
      <p className="mt-3 max-w-2xl text-soft">{t.import.intro}</p>
      <div className="mt-8">
        <PhotoImport lang={lang} aiOn={aiEnabled()} geoOn={geoProvider() !== null} waiting={waiting} />
      </div>
    </div>
  );
}
