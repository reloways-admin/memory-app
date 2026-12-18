"use client";

import { useActionState } from "react";
import { requestAccess, type RequestState } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** A request to come in. `bare`: without its own card and heading (inside the door's fold-out). */
export function RequestForm({ lang, bare = false }: { lang: Lang; bare?: boolean }) {
  const t = MESSAGES[lang];
  const [state, action, pending] = useActionState<RequestState, FormData>(requestAccess, undefined);
  if (state?.status === "sent") {
    return <p className="rounded-[20px] bg-card p-6 text-center ring-1 ring-line">{t.requests.sent}</p>;
  }
  return (
    <form action={action} className={bare ? "space-y-3" : "space-y-3 rounded-[20px] bg-card p-5 ring-1 ring-line"}>
      {!bare && <h2 className="font-semibold">{t.requests.ask}</h2>}
      <p className="text-sm text-soft">{t.requests.askIntro}</p>
      <input name="name" required maxLength={80} placeholder={t.requests.name} className="field" />
      <input name="relation" maxLength={200} placeholder={t.requests.relation} className="field" />
      <textarea dir="auto" name="message" maxLength={1000} rows={3} placeholder={t.requests.message} className="field resize-none" />
      {/* A field people never see or reach, and password managers leave alone: a bot that fills it is told "sent" (lib/request-guard.ts). */}
      <div aria-hidden="true" className="sr-only">
        <input type="text" name="website" tabIndex={-1} autoComplete="off" defaultValue="" />
      </div>
      {state?.status === "error" && <p className="text-sm text-red-600">{t.common.error}</p>}
      {state?.status === "tooMany" && <p className="text-sm text-red-600">{t.requests.tooMany}</p>}
      <button type="submit" disabled={pending} className="btn-primary w-full rounded-full px-6 py-3 font-medium disabled:opacity-50">
        {t.requests.send}
      </button>
    </form>
  );
}
