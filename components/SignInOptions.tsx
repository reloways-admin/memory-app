"use client";

import { useActionState } from "react";
import { sendLoginLink, type LinkState } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { GoogleLogo } from "./GoogleLogo";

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
          <GoogleLogo />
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
