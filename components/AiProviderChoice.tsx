"use client";

import { useTransition } from "react";
import { setAiProvider } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

const NAMES = { claude: "Claude (Anthropic)", openai: "GPT (OpenAI)" } as const;

/** The admins' choice of who runs the AI, offered when both keys are set. */
export function AiProviderChoice({
  lang,
  available,
  active,
}: {
  lang: Lang;
  available: ("claude" | "openai")[];
  active: "claude" | "openai";
}) {
  const t = MESSAGES[lang];
  const [pending, start] = useTransition();
  if (available.length < 2) return <p>{t.family.aiOnly(NAMES[active])}</p>;
  return (
    <div>
      <p className="font-medium text-ink">{t.family.aiProvider}</p>
      <p className="mt-1">{t.family.aiProviderHelp}</p>
      <div className="mt-3 inline-flex rounded-full bg-raised p-1">
        {available.map((provider) => (
          <button
            key={provider}
            type="button"
            disabled={pending}
            aria-pressed={provider === active}
            onClick={() => start(() => setAiProvider(provider))}
            className={`rounded-full px-4 py-1.5 text-sm font-medium ${provider === active ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
          >
            {NAMES[provider]}
          </button>
        ))}
      </div>
    </div>
  );
}
