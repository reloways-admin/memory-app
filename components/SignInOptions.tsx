"use client";

import { useActionState } from "react";
import { sendLoginLink, type LinkState } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/** The ways in for a member: Google (when set up) and a sign-in link by email. */
export function SignInOptions({ lang, google, email, googleFailed }: { lang: Lang; google: boolean; email: boolean; googleFailed: boolean }) {
  const t = MESSAGES[lang];
  const [state, action, pending] = useActionState<LinkState, FormData>(sendLoginLink, undefined);
  if (!google && !email) return null;
  return (
    <div className="space-y-3">
      {google && (
        <a
          href="/auth/google"
          className="flex w-full items-center justify-center gap-3 rounded-full bg-card px-6 py-3 font-medium ring-1 ring-line hover:ring-ink/40"
        >
          <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
            <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.3 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
            <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
            <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.3 0-9.7-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
            <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
          </svg>
          {t.signin.google}
        </a>
      )}
      {googleFailed && <p className="text-center text-sm text-red-600">{t.signin.googleFailed}</p>}
      {email &&
        (state?.status === "sent" ? (
          <p className="rounded-[20px] bg-card p-5 text-center text-sm ring-1 ring-line">{t.signin.linkSent}</p>
        ) : (
          <form action={action} className="flex flex-col gap-2">
            <input name="email" type="email" required dir="ltr" maxLength={200} placeholder={t.signin.emailPlaceholder} className="field" />
            <button type="submit" disabled={pending} className="btn-primary rounded-full px-5 py-3 font-medium disabled:opacity-50">
              {t.signin.sendLink}
            </button>
          </form>
        ))}
      {state?.status === "invalid" && <p className="text-sm text-red-600">{t.signin.invalidEmail}</p>}
    </div>
  );
}
