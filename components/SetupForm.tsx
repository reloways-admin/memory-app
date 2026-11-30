"use client";

import { startTransition, useActionState, useRef, useState } from "react";
import { setupPlace } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { LANGS, MESSAGES } from "@/lib/i18n/messages";
import { LifeLine } from "./LifeLine";

const STEPS = 4;

/**
 * The first visit, one question at a time: the place's language, who it is for, who sets it
 * up, and (online) the setup code. Every field stays in one form, so nothing typed is lost when
 * going back; each step is checked before the next one opens. The form is sent by hand, not
 * through `action`: React empties a form after an action, and a mistyped setup code must not
 * wipe what was written.
 */
export function SetupForm({ lang: initial, needsSecret }: { lang: Lang; needsSecret: boolean }) {
  const [lang, setLang] = useState<Lang>(initial);
  const [step, setStep] = useState(1);
  const [theirName, setTheirName] = useState("");
  const [born, setBorn] = useState("");
  const [died, setDied] = useState("");
  const [yourName, setYourName] = useState("");
  const [founderPublic, setFounderPublic] = useState(true);
  const [missing, setMissing] = useState(false);
  // A server answer (a wrong code, say) is shown until something is typed again.
  const [edited, setEdited] = useState(false);
  const [state, action, pending] = useActionState(setupPlace, undefined);
  const top = useRef<HTMLDivElement>(null);
  const t = MESSAGES[lang];
  const s = t.setup;
  const eyebrow = died.trim() ? t.signin.inMemory : t.signin.placeFor;

  function go(to: number) {
    if (to > step && step === 2 && !theirName.trim()) return setMissing(true);
    if (to > step && step === 3 && !yourName.trim()) return setMissing(true);
    setMissing(false);
    setStep(to);
    top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setEdited(false);
        startTransition(() => action(data));
      }}
      onInput={() => setEdited(true)}
      dir={t.dir}
      lang={lang}
    >
      <input type="hidden" name="lang" value={lang} />
      <div ref={top} className="scroll-mt-10" />
      {/* Progress: one short bar per step. */}
      <div className="flex items-center gap-1.5" aria-hidden="true">
        {Array.from({ length: STEPS }, (_, i) => (
          <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-500 ${i < step ? "bg-glow" : "bg-line"}`} />
        ))}
      </div>
      <p className="mt-3 text-xs font-medium text-soft">{s.stepOf(step, STEPS)}</p>

      {/* 1 · Language */}
      <section hidden={step !== 1} className="rise">
        <h1 className="mt-8 font-display text-[2.6rem] leading-[1.02]">{s.title}</h1>
        <p className="mt-3 text-soft">{s.intro}</p>
        <h2 className="mt-10 text-lg font-semibold">{s.langQuestion}</h2>
        <div className="mt-4 space-y-2.5" role="radiogroup" aria-label={s.langQuestion}>
          {LANGS.map((code) => {
            const m = MESSAGES[code];
            const on = code === lang;
            return (
              <label
                key={code}
                dir={m.dir}
                lang={code}
                className={`flex cursor-pointer items-center gap-4 rounded-[18px] bg-card px-5 py-4 transition-shadow has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-glow ${on ? "shadow-[var(--shadow)] ring-2 ring-ink" : "ring-1 ring-line hover:ring-ink/30"}`}
              >
                <input type="radio" name="langChoice" value={code} checked={on} onChange={() => setLang(code)} className="sr-only" />
                <span className="flex-1">
                  <span className="block text-lg font-semibold">{m.langName}</span>
                  <span className="mt-0.5 block text-sm text-soft">{m.app.subtitle}</span>
                </span>
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${on ? "bg-ink text-paper" : "ring-1 ring-line"}`}
                  aria-hidden="true"
                >
                  {on && (
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M5 12.5l4.5 4.5L19 7.5" />
                    </svg>
                  )}
                </span>
              </label>
            );
          })}
        </div>
        <p className="mt-4 text-sm text-faint">{s.langHelp}</p>
      </section>

      {/* 2 · The person */}
      <section hidden={step !== 2} className="rise">
        <h2 className="mt-8 text-2xl font-semibold tracking-tight">{s.personQuestion}</h2>
        <div className="mt-6 rounded-[24px] bg-card px-6 py-9 ring-1 ring-line">
          <LifeLine eyebrow={eyebrow} name={theirName.trim()} born={born} died={died} size="md" placeholder={s.nameMain} />
        </div>
        <div className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">{s.nameMain}</span>
            <input
              name="theirName"
              value={theirName}
              onChange={(event) => {
                setTheirName(event.target.value);
                setMissing(false);
              }}
              maxLength={80}
              autoComplete="off"
              dir="auto"
              className="field text-lg font-semibold"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">{t.family.born}</span>
              <input name="born" value={born} onChange={(event) => setBorn(event.target.value)} maxLength={20} inputMode="numeric" placeholder="1961" dir="ltr" className="field tabular-nums" />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium">{t.family.died}</span>
              <input name="died" value={died} onChange={(event) => setDied(event.target.value)} maxLength={20} inputMode="numeric" placeholder="2025" dir="ltr" className="field tabular-nums" />
            </label>
          </div>
          <p className="-mt-2 text-xs text-faint">{s.dateHint}</p>
          <div role="group" aria-labelledby="names-other" className="rounded-[18px] bg-raised/60 p-4">
            <p id="names-other" className="mb-3 text-sm font-medium">
              {s.namesOther}
            </p>
            <div className="space-y-2.5">
              {LANGS.map((code) => (
                <label key={code} hidden={code === lang} className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-sm text-soft">{MESSAGES[code].langName}</span>
                  <input name={`name_${code}`} maxLength={80} autoComplete="off" dir={MESSAGES[code].dir} lang={code} className="field py-2" />
                </label>
              ))}
            </div>
          </div>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">{s.aboutLabel}</span>
            <textarea name="about" rows={3} maxLength={4000} dir="auto" placeholder={s.aboutPlaceholder} className="field resize-none" />
          </label>
        </div>
      </section>

      {/* 3 · You */}
      <section hidden={step !== 3} className="rise">
        <h2 className="mt-8 text-2xl font-semibold tracking-tight">{s.youQuestion}</h2>
        <div className="mt-6 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">{s.yourName}</span>
            <input name="yourName" value={yourName} onChange={(event) => {
                setYourName(event.target.value);
                setMissing(false);
              }} maxLength={80} autoComplete="name" dir="auto" className="field" />
          </label>
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium">{s.yourEmail}</span>
            <input name="email" type="email" maxLength={200} autoComplete="email" dir="ltr" className="field" />
            <span className="mt-1.5 block text-xs text-faint">{s.yourEmailHelp}</span>
          </label>
          <label className="flex cursor-pointer items-start gap-4 rounded-[18px] bg-card p-4 ring-1 ring-line has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-glow">
            <input
              type="checkbox"
              name="founderPublic"
              checked={founderPublic}
              onChange={(event) => setFounderPublic(event.target.checked)}
              className="sr-only"
            />
            <span className={`relative mt-0.5 h-6 w-10 shrink-0 rounded-full transition-colors ${founderPublic ? "bg-ink" : "bg-line"}`} aria-hidden="true">
              <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-paper shadow transition-[inset-inline-start] ${founderPublic ? "start-[18px]" : "start-0.5"}`} />
            </span>
            <span className="flex-1">
              <span className="block text-sm font-medium">{s.founderPublic}</span>
              <span className={`mt-1 block text-sm ${founderPublic ? "text-soft" : "text-faint line-through"}`}>{t.signin.founder(yourName.trim() || s.yourName)}</span>
            </span>
          </label>
        </div>
      </section>

      {/* 4 · Ready */}
      <section hidden={step !== 4} className="rise">
        <h2 className="mt-8 text-2xl font-semibold tracking-tight">{s.finishQuestion}</h2>
        <div className="mt-6 overflow-hidden rounded-[24px] bg-card ring-1 ring-line">
          <div className="px-6 pt-10 pb-8">
            <LifeLine eyebrow={eyebrow} name={theirName.trim()} born={born} died={died} size="md" />
            {founderPublic && yourName.trim() && <p className="mt-5 text-center text-xs text-faint">{t.signin.founder(yourName.trim())}</p>}
          </div>
          <dl className="grid grid-cols-2 border-t border-line text-sm">
            <div className="border-e border-line px-5 py-3.5">
              <dt className="text-xs text-faint">{s.lang}</dt>
              <dd className="mt-0.5 font-medium">{t.langName}</dd>
            </div>
            <div className="px-5 py-3.5">
              <dt className="text-xs text-faint">{t.family.roles.owner}</dt>
              <dd dir="auto" className="mt-0.5 truncate font-medium">
                {yourName.trim()}
              </dd>
            </div>
          </dl>
        </div>
        <p className="mt-4 text-sm text-soft">{s.finishHelp}</p>
        {needsSecret && (
          <label className="mt-6 block">
            <span className="mb-1.5 block text-sm font-medium">{s.secret}</span>
            <input name="secret" type="password" autoComplete="off" className="field" />
            <span className="mt-1.5 block text-xs text-faint">{s.secretHelp}</span>
          </label>
        )}
      </section>

      {/* Back and Next stay at the bottom of the screen on a phone. */}
      <div className="glass safe-bottom sticky bottom-0 -mx-6 mt-8 border-t border-line/60 px-6 pt-3">
        <p aria-live="polite" className="text-sm text-red-600 empty:hidden">
          {missing
            ? s.nameRequired
            : edited
              ? null
              : state?.error === "secret"
              ? s.wrongSecret
              : state?.error === "already"
                ? s.already
                : state?.error === "email"
                  ? t.signin.invalidEmail
                  : state?.error === "missing"
                    ? t.common.error
                    : null}
        </p>
        <div className="flex items-center gap-3 py-3">
        {step > 1 && (
          <button type="button" onClick={() => go(step - 1)} className="rounded-full px-5 py-3 font-medium text-soft hover:text-ink">
            {s.back}
          </button>
        )}
        {step < STEPS ? (
          <button type="button" onClick={() => go(step + 1)} className="btn-primary ms-auto rounded-full px-8 py-3 font-medium">
            {s.next}
          </button>
        ) : (
          <button type="submit" disabled={pending} className="btn-primary ms-auto rounded-full px-8 py-3 font-medium disabled:opacity-50">
            {s.create}
          </button>
        )}
        </div>
      </div>
    </form>
  );
}
