"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { suggestPerson, type SuggestState } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { LANGS, MESSAGES } from "@/lib/i18n/messages";

/**
 * A member's suggestion of someone to invite (app/suggest; app/actions.ts: suggestPerson): name,
 * email, the invitation's language and who they are. It goes to the admins; nothing is sent before
 * one of them approves it.
 */
export function SuggestForm({ lang, who }: { lang: Lang; who: string }) {
  const t = MESSAGES[lang].suggest;
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [theirs, setTheirs] = useState<string>(lang);
  const [relation, setRelation] = useState("");
  const [message, setMessage] = useState("");
  const [state, setState] = useState<SuggestState>(undefined);
  const [pending, start] = useTransition();
  const note = state && { sent: t.sent, error: t.error, email: t.errorEmail, taken: t.taken, tooMany: t.tooMany }[state.status];

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const result = await suggestPerson({ name, email, lang: theirs, relation, message });
          setState(result);
          if (result?.status === "sent") {
            setName("");
            setEmail("");
            setRelation("");
            setMessage("");
            router.refresh();
          }
        });
      }}
      className="mt-6 space-y-4 rounded-[22px] bg-card p-5 ring-1 ring-line md:p-6"
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <input dir="auto" value={name} onChange={(event) => setName(event.target.value)} placeholder={t.name} aria-label={t.name} maxLength={80} required className="field" />
        <input value={email} onChange={(event) => setEmail(event.target.value)} placeholder={t.email} aria-label={t.email} type="email" dir="ltr" maxLength={200} required className="field" />
      </div>
      <label className="block">
        <span className="mb-1 block text-sm text-soft">{t.who}</span>
        <input dir="auto" value={relation} onChange={(event) => setRelation(event.target.value)} placeholder={t.whoHint(who)} maxLength={200} className="field" />
      </label>
      <label className="block max-w-xs">
        <span className="mb-1 block text-sm text-soft">{t.lang}</span>
        <select value={theirs} onChange={(event) => setTheirs(event.target.value)} className="field">
          {LANGS.map((code) => (
            <option key={code} value={code}>
              {MESSAGES[code].langName}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm text-soft">{t.message}</span>
        <textarea dir="auto" value={message} onChange={(event) => setMessage(event.target.value)} rows={2} maxLength={1000} className="field" />
      </label>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={pending || !name.trim() || !email.trim()} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50">
          {t.send}
        </button>
        {note && (
          <p role="status" className={`text-sm ${state?.status === "sent" ? "font-medium" : "text-soft"}`}>
            {note}
          </p>
        )}
      </div>
    </form>
  );
}
