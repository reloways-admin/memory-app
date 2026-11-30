import { pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { inboxCounts } from "@/app/import-actions";
import { PhotoImport } from "@/components/import/PhotoImport";

export const metadata = { title: "+" };
// The AI sorts a few photos per call; give each call room.
export const maxDuration = 120;

/** Many photos at once: from a phone, a folder, or a Telegram chat. */
export default async function ImportPage() {
  const { lang, t } = await pageContext();
  const { waiting } = await inboxCounts();
  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
      <h1 className="font-display text-4xl font-medium">{t.import.title}</h1>
      <p className="mt-3 max-w-2xl text-soft">{t.import.intro}</p>
      <div className="mt-8">
        <PhotoImport lang={lang} aiOn={aiEnabled()} waiting={waiting} />
      </div>
    </div>
  );
}
