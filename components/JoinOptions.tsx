"use client";

import { useActionState } from "react";
import { enterWithInvite, sendInviteEmailLink, type InviteEmailState } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { GoogleLogo } from "./GoogleLogo";

/**
 * The ways in from a personal invitation: with Google or with any email address (both make an
 * account that works on every device), or only on this device. Without Google and email set up,
 * only the last one, as the main button.
 */
export function JoinOptions({
  lang,
  token,
  google,
  email,
  googleTaken,
}: {
  lang: Lang;
  token: string;
  google: boolean;
  email: boolean;
  googleTaken: boolean;
}) {
  const t = MESSAGES[lang];
  const j = t.join;
  const [state, action, pending] = useActionState<InviteEmailState, FormData>(sendInviteEmailLink, undefined);
  const accounts = google || email;

  const device = (
    <form action={enterWithInvite}>
      <input type="hidden" name="token" value={token} />
      <button
        type="submit"
        className={
          accounts
            ? "w-full rounded-full px-6 py-3 font-medium text-soft ring-1 ring-line hover:text-ink hover:ring-ink/30"
            : "btn-primary w-full rounded-full px-8 py-3.5 text-lg font-medium"
        }
      >
        {accounts ? j.deviceOnly : j.enter}
      </button>
    </form>
  );

  if (!accounts) return <div className="mt-7">{device}</div>;

  return (
    <div className="mt-6 space-y-3 text-start">
      <p className="text-center text-sm text-soft">{j.chooseHow}</p>
      {google && (
        <a
          href={`/auth/google?invite=${encodeURIComponent(token)}`}
          className="flex w-full items-center justify-center gap-3 rounded-full bg-card px-6 py-3.5 font-medium shadow-[var(--shadow)] ring-1 ring-line hover:ring-ink/40"
        >
          <GoogleLogo />
          {j.google}
        </a>
      )}
      {googleTaken && <p className="text-center text-sm text-red-600">{j.googleTaken}</p>}
      {email &&
        (state?.status === "sent" ? (
          <p className="rounded-[18px] bg-glow-soft p-4 text-center text-sm">{j.emailSent}</p>
        ) : (
          <form action={action} className="space-y-2">
            <input type="hidden" name="token" value={token} />
            <input
              name="email"
              type="email"
              required
              dir="ltr"
              maxLength={200}
              autoComplete="email"
              placeholder={t.signin.emailPlaceholder}
              aria-label={t.signin.emailPlaceholder}
              className="field"
            />
            <button type="submit" disabled={pending} className="btn-primary w-full rounded-full px-6 py-3 font-medium disabled:opacity-50">
              {j.emailContinue}
            </button>
            {state && (
              <p className="text-center text-sm text-red-600">
                {state.status === "invalid"
                  ? t.signin.invalidEmail
                  : state.status === "taken"
                    ? t.me.emailTaken
                    : state.status === "tooMany"
                      ? j.tooMany
                      : state.status === "expired"
                        ? j.invalid
                        : j.emailOff}
              </p>
            )}
          </form>
        ))}
      <div className="flex items-center gap-3 py-1 text-xs text-faint" aria-hidden="true">
        <span className="h-px flex-1 bg-line" />
        {t.signin.or}
        <span className="h-px flex-1 bg-line" />
      </div>
      {device}
    </div>
  );
}
