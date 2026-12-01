"use client";

import { useState, useTransition } from "react";
import { setLanguage, updateMyEmail, updateMyName } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { LANGS, MESSAGES } from "@/lib/i18n/messages";

/** The parts of My settings: the interface language, my name, my email address (each tab shows some). */
export function MySettings({
  lang,
  name: initial,
  email: initialEmail,
  show,
}: {
  lang: Lang;
  name: string;
  email: string;
  show: ("language" | "name" | "email")[];
}) {
  const t = MESSAGES[lang];
  const [name, setName] = useState(initial);
  const [saved, setSaved] = useState(false);
  const [email, setEmail] = useState(initialEmail);
  const [emailNote, setEmailNote] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="mt-8 space-y-10">
      {show.includes("language") && (
        <section>
          <h2 className="text-lg font-semibold">{t.me.language}</h2>
          <p className="mt-1 text-sm text-soft">{t.me.languageHelp}</p>
          <div className="mt-4 grid grid-cols-3 gap-2">
            {LANGS.map((code) => (
              <button
                key={code}
                type="button"
                disabled={pending}
                aria-pressed={code === lang}
                onClick={() => start(() => setLanguage(code))}
                className={`rounded-2xl px-3 py-4 text-center font-medium ring-1 transition-colors ${
                  code === lang ? "bg-ink text-paper ring-ink" : "bg-card ring-line hover:ring-ink/40"
                }`}
              >
                {MESSAGES[code].langName}
              </button>
            ))}
          </div>
        </section>
      )}

      {show.includes("name") && (
        <section>
          <h2 className="text-lg font-semibold">{t.me.name}</h2>
          <p className="mt-1 text-sm text-soft">{t.me.nameHelp}</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setSaved(false);
              start(async () => setSaved((await updateMyName(name)).ok));
            }}
            className="mt-4 flex gap-2"
          >
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={80} className="field" />
            <button type="submit" disabled={pending || !name.trim()} className="btn-primary shrink-0 rounded-full px-5 font-medium disabled:opacity-50">
              {t.common.save}
            </button>
          </form>
          {saved && <p className="mt-2 text-sm text-soft">{t.common.saved}</p>}
        </section>
      )}

      {show.includes("email") && (
        <section>
          <h2 className="text-lg font-semibold">{t.me.email}</h2>
          <p className="mt-1 text-sm text-soft">{t.me.emailHelp}</p>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              setEmailNote(null);
              start(async () => {
                const result = await updateMyEmail(email);
                setEmailNote(result.ok ? t.common.saved : result.error === "taken" ? t.me.emailTaken : t.signin.invalidEmail);
              });
            }}
            className="mt-4 flex gap-2"
          >
            <input value={email} onChange={(event) => setEmail(event.target.value)} type="email" dir="ltr" maxLength={200} className="field" />
            <button type="submit" disabled={pending} className="btn-primary shrink-0 rounded-full px-5 font-medium disabled:opacity-50">
              {t.common.save}
            </button>
          </form>
          {emailNote && <p className="mt-2 text-sm text-soft">{emailNote}</p>}
        </section>
      )}
    </div>
  );
}
