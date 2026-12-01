"use client";

import { useState, useTransition } from "react";
import { setHelper } from "@/app/actions";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";

/**
 * Manage, about the place: who the family can write to on WhatsApp when they need help adding
 * something (the button at the bottom of the "+" page). An empty number takes the button away.
 */
export function HelperForm({ lang, name: initialName, phone: initialPhone }: { lang: Lang; name: string; phone: string }) {
  const t = MESSAGES[lang];
  const [name, setName] = useState(initialName);
  const [phone, setPhone] = useState(initialPhone ? `+${initialPhone}` : "");
  const [state, setState] = useState<"idle" | "saved" | "phone" | "name">("idle");
  const [pending, start] = useTransition();
  return (
    <section className="mt-10 rounded-[24px] bg-card p-5 ring-1 ring-line md:p-6">
      <h2 className="text-lg font-semibold tracking-tight">{t.family.helperTitle}</h2>
      <p className="mt-1 max-w-xl text-sm text-soft">{t.family.helperHelp}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          start(async () => {
            const result = await setHelper({ name, phone });
            setState(result.ok ? "saved" : (result.error ?? "phone"));
          });
        }}
        className="mt-5 grid gap-3 sm:grid-cols-2"
      >
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">{t.family.helperName}</span>
          <input dir="auto" value={name} onChange={(e) => (setName(e.target.value), setState("idle"))} maxLength={60} className="field" autoComplete="off" />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium">{t.family.helperPhone}</span>
          <input
            dir="ltr"
            inputMode="tel"
            value={phone}
            onChange={(e) => (setPhone(e.target.value), setState("idle"))}
            placeholder="+49 151 2345678"
            maxLength={24}
            className="field text-start"
            autoComplete="off"
          />
        </label>
        <div className="flex flex-wrap items-center gap-3 sm:col-span-2">
          <button type="submit" disabled={pending} className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-50">
            {pending ? t.common.saving : t.common.save}
          </button>
          {state === "saved" && <span className="text-sm text-soft">{t.common.saved}</span>}
          {state === "phone" && <span className="text-sm text-red-600">{t.family.helperBadPhone}</span>}
          {state === "name" && <span className="text-sm text-red-600">{t.family.helperNeedName}</span>}
        </div>
      </form>
    </section>
  );
}
