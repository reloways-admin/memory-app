"use client";

import { useState, useTransition } from "react";
import { connectRequest, decideRequest } from "@/app/actions";
import { SITE_TIME_ZONE, type Lang } from "@/lib/dates";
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

const plain = (name: string) => name.trim().toLocaleLowerCase();
/** Family members whose name is the request's, or has the same first word, first. */
function likely(name: string, members: { id: string; name: string }[]) {
  const asked = plain(name);
  const first = asked.split(/\s+/)[0];
  const same = (other: string) => {
    const theirs = plain(other);
    return !!asked && (theirs === asked || theirs.split(/\s+/)[0] === first);
  };
  return { matches: members.filter((member) => same(member.name)), rest: members.filter((member) => !same(member.name)) };
}

/**
 * Requests to come in, for admins: approve (the person's device comes in by itself) or decline. A
 * member's suggestion says who suggested them, and approving it sends the invitation by email.
 * Someone already here who asked from a new device goes into their own account instead
 * («לחשבון קיים», connectRequest), so no second person is made.
 */
export function RequestList({ lang, requests, members = [] }: { lang: Lang; requests: Request[]; members?: { id: string; name: string }[] }) {
  const t = MESSAGES[lang];
  const [pending, start] = useTransition();
  const [connecting, setConnecting] = useState<string | null>(null);
  const [chosen, setChosen] = useState("");
  const when = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: SITE_TIME_ZONE, day: "numeric", month: "short" });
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
          {requests.map((request) => {
            const { matches, rest } = likely(request.name, members);
            const canConnect = !request.suggestedBy && members.length > 0;
            const open = connecting === request.id;
            return (
              <li key={request.id} className="p-4">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:gap-4">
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
                    {canConnect && matches.length > 0 && (
                      <p className="mt-1 flex items-center gap-1.5 text-sm font-medium">
                        <span className="h-2 w-2 shrink-0 rounded-full bg-glow" aria-hidden="true" />
                        {t.requests.sameName}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => start(() => decideRequest(request.id, true))}
                      className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium"
                    >
                      {request.suggestedBy ? t.requests.approveInvite : t.requests.approve}
                    </button>
                    {canConnect && (
                      <button
                        type="button"
                        disabled={pending}
                        aria-expanded={open}
                        onClick={() => {
                          setConnecting(open ? null : request.id);
                          setChosen(matches[0]?.id ?? "");
                        }}
                        className="rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-line hover:ring-ink/40"
                      >
                        {t.requests.existing}
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={pending}
                      onClick={() => start(() => decideRequest(request.id, false))}
                      className="rounded-full px-3 py-1.5 text-sm text-soft ring-1 ring-line hover:text-ink"
                    >
                      {t.requests.decline}
                    </button>
                  </div>
                </div>
                {open && (
                  <div className="mt-3 space-y-3 rounded-[16px] bg-raised p-3">
                    <p className="text-sm text-soft">{t.requests.existingHelp}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={chosen}
                        onChange={(event) => setChosen(event.target.value)}
                        aria-label={t.requests.existing}
                        className="field py-1.5 text-sm"
                        style={{ width: "auto" }}
                      >
                        <option value="" disabled>
                          {t.requests.existing}
                        </option>
                        {[...matches, ...rest].map((member) => (
                          <option key={member.id} value={member.id}>
                            {member.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        disabled={pending || !chosen}
                        onClick={() =>
                          start(async () => {
                            const result = await connectRequest({ id: request.id, memberId: chosen });
                            if (result.ok) setConnecting(null);
                          })
                        }
                        className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-40"
                      >
                        {t.requests.connect}
                      </button>
                      <button type="button" onClick={() => setConnecting(null)} className="px-2 py-1.5 text-sm text-soft hover:text-ink">
                        {t.common.cancel}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
