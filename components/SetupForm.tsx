"use client";

import { useActionState, useState } from "react";
import { setupPlace } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { LANGS, MESSAGES } from "@/lib/i18n/messages";

export function SetupForm({ lang: initial, needsSecret }: { lang: Lang; needsSecret: boolean }) {
  const [lang, setLang] = useState<Lang>(initial);
  const t = MESSAGES[lang];
  const [state, action, pending] = useActionState(setupPlace, undefined);
  return (
    <form action={action} className="mt-8 space-y-4" dir={t.dir}>
      <label className="block">
        <span className="mb-1 block text-sm text-soft">{t.setup.lang}</span>
        <select name="lang" value={lang} onChange={(event) => setLang(event.target.value as Lang)} className="field">
          {LANGS.map((code) => (
            <option key={code} value={code}>
              {MESSAGES[code].langName}
            </option>
          ))}
        </select>
        <span className="mt-1 block text-xs text-faint">{t.setup.langHelp}</span>
      </label>
      {needsSecret && (
        <label className="block">
          <span className="mb-1 block text-sm text-soft">{t.setup.secret}</span>
          <input name="secret" type="password" autoComplete="off" required className="field" />
          <span className="mt-1 block text-xs text-faint">{t.setup.secretHelp}</span>
        </label>
      )}
      <label className="block">
        <span className="mb-1 block text-sm text-soft">{t.setup.yourName}</span>
        <input name="yourName" required maxLength={80} className="field" />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm text-soft">{t.setup.theirName}</span>
        <input name="theirName" required maxLength={80} className="field font-display text-lg" />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block">
          <span className="mb-1 block text-sm text-soft">{t.setup.born}</span>
          <input name="born" maxLength={20} placeholder="1961" dir="ltr" className="field" />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm text-soft">{t.setup.died}</span>
          <input name="died" maxLength={20} placeholder="2025" dir="ltr" className="field" />
        </label>
      </div>
      {state?.error === "secret" && <p className="text-sm text-red-600">{t.setup.wrongSecret}</p>}
      {state?.error === "already" && <p className="text-sm text-red-600">{t.setup.already}</p>}
      {state?.error === "missing" && <p className="text-sm text-red-600">{t.common.error}</p>}
      <button type="submit" disabled={pending} className="btn-primary rounded-full px-8 py-3 font-medium disabled:opacity-50">
        {t.setup.start}
      </button>
    </form>
  );
}
