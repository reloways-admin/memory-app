import { pageContext } from "@/lib/page";
import { nameFor } from "@/lib/names";
import { TitleRow } from "@/components/BackButton";
import { ChatImport } from "@/components/import/ChatImport";
import { aiEnabled, fakeAi } from "@/lib/ai";

/** The AI reads a long chat part by part: each call may take a while. */
export const maxDuration = 300;

export async function generateMetadata() {
  const { t } = await pageContext();
  return { title: t.chat.title };
}

/** Bringing a whole WhatsApp or Telegram chat export: photos, voice messages, moments (components/import/ChatImport.tsx). */
export default async function ChatImportPage() {
  const { settings, viewer, lang, t } = await pageContext();
  // Every way the person's name is written, to guess their name in the chat.
  const names = [settings.name, settings.fullName, ...Object.values(settings.names ?? {})].filter((value): value is string => !!value?.trim());
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.chat.title} back={{ href: "/add", label: t.add.allOptions }} />
      <p className="mt-2 mb-8 max-w-2xl text-soft">{t.chat.intro}</p>
      <ChatImport lang={lang} name={nameFor(settings, lang)} names={[...new Set(names)]} viewer={viewer.name} aiOn={aiEnabled() || fakeAi()} />
    </div>
  );
}
