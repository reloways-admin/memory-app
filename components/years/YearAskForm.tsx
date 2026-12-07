"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { askYears } from "@/app/year-actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

type Person = { id: string; name: string; lang: Lang; me: boolean };
type Asked = { memberId: string; name: string; lang: Lang; count: number; message: string; email: "sent" | "none" | "failed" };

/**
 * Admins ask people in the family which year the photos of printed photos are from (lib/years.ts):
 * which photos, and whom. Each gets an email in their language (app/year-actions.ts askYears); then
 * whether it went, and a message for each to send from this phone as well (WhatsApp, SMS) or to copy.
 */
export function YearAskForm({ lang, counts, people }: { lang: Lang; counts: { all: number; open: number }; people: Person[] }) {
  const t = MESSAGES[lang];
  const y = t.years;
  const [scope, setScope] = useState<"all" | "open">("all");
  const [who, setWho] = useState<string[]>([]);
  const [asked, setAsked] = useState<Asked[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const link = () => `${window.location.origin}/years`;
  const copy = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
    } catch {
      setCopied(null);
    }
  };
  const share = async (person: Asked) => {
    const text = `${person.message}\n${link()}`;
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try {
        await navigator.share({ text: person.message, url: link() });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await copy(`message-${person.memberId}`, text);
  };

  if (asked) {
    return (
      <section className="mt-8">
        <h2 className="font-display text-3xl font-medium">{y.readyTitle}</h2>
        <p className="mt-2 max-w-prose text-soft">{y.readyIntro}</p>
        <ul className="mt-5 flex flex-col gap-3">
          {asked.map((person) => (
            <li key={person.memberId} className="rounded-[18px] bg-card p-4 ring-1 ring-line">
              <p className="font-medium">{person.name}</p>
              <p className="text-sm text-soft">
                {MESSAGES[person.lang].langName} · {y.photos(person.count)}
              </p>
              <p className={`mt-1 text-sm font-medium ${person.email === "sent" ? "text-ink" : "text-soft"}`}>
                {person.email === "sent" ? `✓ ${y.emailSent}` : person.email === "failed" ? y.emailFailed : y.emailNone}
              </p>
              <p dir="auto" className="mt-2 rounded-[12px] bg-raised px-3 py-2 text-sm text-soft">
                {person.message}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => share(person)} className="btn-primary rounded-full px-4 py-2 text-sm font-medium">
                  {copied === `message-${person.memberId}` ? y.copied : y.share}
                </button>
                <button type="button" onClick={() => copy(`link-${person.memberId}`, link())} className="rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/40">
                  {copied === `link-${person.memberId}` ? y.copied : y.copy}
                </button>
              </div>
            </li>
          ))}
        </ul>
        <Link href="/years/answers" className="mt-6 inline-flex rounded-full bg-card px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/30">
          {y.toAnswers}
        </Link>
      </section>
    );
  }

  const choice = (value: "all" | "open", label: string, n: number) => (
    <label className={`flex cursor-pointer items-center gap-3 rounded-[14px] px-4 py-3 ring-1 ${scope === value ? "bg-glow-soft ring-glow/40" : "bg-card ring-line"} ${n === 0 ? "opacity-50" : ""}`}>
      <input type="radio" name="scope" value={value} checked={scope === value} disabled={n === 0} onChange={() => setScope(value)} className="size-5 accent-[var(--glow)]" />
      <span className="font-medium">{label}</span>
    </label>
  );

  return (
    <form
      className="mt-8 flex flex-col gap-6"
      onSubmit={(event) => {
        event.preventDefault();
        if (who.length === 0) return;
        setFailed(false);
        start(async () => {
          const result = await askYears({ scope, memberIds: who }).catch(() => ({ ok: false as const }));
          if (result.ok) setAsked(result.asked);
          else setFailed(true);
        });
      }}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-semibold text-soft">{y.askWhich}</legend>
        {choice("all", y.askAll(counts.all), counts.all)}
        {choice("open", y.askOpen(counts.open), counts.open)}
      </fieldset>
      <fieldset className="flex flex-col gap-1">
        <legend className="mb-2 text-sm font-semibold text-soft">{y.askWho}</legend>
        {people.map((person) => (
          <label key={person.id} className="flex cursor-pointer items-center gap-3 rounded-[12px] px-2 py-2.5 hover:bg-raised">
            <input
              type="checkbox"
              checked={who.includes(person.id)}
              onChange={(event) => setWho((all) => (event.target.checked ? [...all, person.id] : all.filter((id) => id !== person.id)))}
              className="size-5 accent-[var(--ink)]"
            />
            <span className="min-w-0 flex-1">
              <span className="font-medium">{person.name}</span>
              {person.me && <span className="text-soft"> ({y.you})</span>}
              <span className="block text-sm text-soft">{MESSAGES[person.lang].langName}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {failed && (
        <p role="alert" className="text-sm font-medium text-red-700">
          {y.error}
        </p>
      )}
      <div>
        <button type="submit" disabled={pending || who.length === 0 || (scope === "all" ? counts.all : counts.open) === 0} className="btn-primary w-full rounded-full px-5 py-3.5 text-base font-medium disabled:opacity-40 sm:w-auto">
          {y.askButton(Math.max(1, who.length))}
        </button>
        <p className="mt-2 text-sm text-faint">{y.askNothing}</p>
      </div>
    </form>
  );
}
