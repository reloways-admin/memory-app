"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { isLang, MESSAGES } from "@/lib/i18n/messages";

/**
 * Shown when a page fails, in the viewer's language: read from the page itself (<html lang>),
 * since this part runs in the browser and can't ask the server.
 */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  const lang = useSyncExternalStore(
    () => () => {},
    () => (isLang(document.documentElement.lang) ? document.documentElement.lang : "en"),
    () => "en" as const,
  );
  const t = MESSAGES[lang];
  return (
    <div dir={t.dir} className="mx-auto flex min-h-[60dvh] max-w-md flex-col items-center justify-center px-6 text-center">
      <span className="mb-6 flex h-14 w-14 items-center justify-center rounded-2xl bg-raised text-2xl" aria-hidden="true">
        ⟳
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">{t.errors.title}</h1>
      <p className="mt-3 text-soft">{t.errors.body}</p>
      <div className="mt-8 flex items-center gap-3">
        <button type="button" onClick={reset} className="btn-primary rounded-full px-6 py-2.5 font-medium">
          {t.errors.retry}
        </button>
        <Link href="/" className="rounded-full px-4 py-2.5 font-medium text-soft hover:text-ink">
          {t.common.home}
        </Link>
      </div>
    </div>
  );
}
