"use client";

import { useTransition } from "react";
import { decideRequest } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { isLang, MESSAGES } from "@/lib/i18n/messages";

type Request = {
  id: string;
  name: string;
  relation: string | null;
  message: string | null;
  createdAt: string;
  /** A member's suggestion (app/suggest): who suggested them; approving sends the invitation by email. */
  suggestedBy?: string | null;
  email?: string | null;
  lang?: string | null;
};

const LOCALE: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };

/**
 * Requests to come in, for admins: approve (the person's device comes in by itself) or decline. A
 * member's suggestion says who suggested them, and approving it sends the invitation by email.
 */
export function RequestList({ lang, requests }: { lang: Lang; requests: Request[] }) {
  const t = MESSAGES[lang];
  const [pending, start] = useTransition();
  const when = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "short" });
  return (
    <section>
      <h2 className="flex items-center gap-2 text-lg font-semibold">
        {t.requests.title}
        {requests.length > 0 && <span className="h-2 w-2 rounded-full bg-glow" aria-hidden="true" />}
      </h2>
      {requests.length === 0 ? (
        <p className="mt-2 text-sm text-soft">{t.requests.none}</p>
      ) : (
        <ul className="mt-4 divide-y divide-line rounded-[20px] bg-card ring-1 ring-line">
          {requests.map((request) => (
            <li key={request.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:gap-4">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">
                  {request.name} <span className="text-xs font-normal text-faint">· {when.format(new Date(request.createdAt))}</span>
                </p>
                {request.suggestedBy && <p className="mt-0.5 text-sm font-medium">{t.requests.suggestedBy(request.suggestedBy)}</p>}
                {request.email && (
                  <p className="text-sm text-soft">
                    <bdi dir="ltr">{request.email}</bdi>
                    {request.lang && isLang(request.lang) && <> · {MESSAGES[request.lang].langName}</>}
                  </p>
                )}
                {request.relation && <p className="text-sm text-soft">{request.relation}</p>}
                {request.message && <p className="words mt-1 text-sm">{request.message}</p>}
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => start(() => decideRequest(request.id, true))}
                  className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium"
                >
                  {request.suggestedBy ? t.requests.approveInvite : t.requests.approve}
                </button>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => start(() => decideRequest(request.id, false))}
                  className="rounded-full px-3 py-1.5 text-sm text-soft ring-1 ring-line hover:text-ink"
                >
                  {t.requests.decline}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
