import Link from "next/link";
import { count, eq, ne } from "drizzle-orm";
import { isAdmin, type Viewer } from "@/lib/auth";
import type { Db } from "@/lib/db/client";
import { members, type Settings } from "@/lib/db/schema";
import { LANGS, type Messages } from "@/lib/i18n/messages";
import { dismissOnboarding } from "@/app/actions";

/**
 * The owner's and admins' list on the home page after setup: what makes the place ready for
 * family and friends. Each line opens the page where it's done and ticks itself once it is.
 * Gone when everything is done, or when hidden.
 */
export async function FirstSteps({
  db,
  settings,
  viewer,
  t,
  total,
  coverHref,
  welcome,
  name,
}: {
  db: Db;
  settings: Settings;
  viewer: Viewer;
  t: Messages;
  total: number;
  /** A photo's page, where "Show at the top of the home page" is. */
  coverHref: string | null;
  welcome: boolean;
  /** The person's name in the viewer's language. */
  name: string;
}) {
  if (!isAdmin(viewer) || settings.onboardingDismissed) return null;
  const [others, me] = await Promise.all([
    db.select({ n: count() }).from(members).where(ne(members.id, viewer.id)),
    db.select({ email: members.email }).from(members).where(eq(members.id, viewer.id)).limit(1),
  ]);
  const f = t.firstSteps;
  const steps = [
    { key: "memories", done: total > 0, href: "/import", label: f.memories, hint: f.memoriesHint },
    { key: "cover", done: !!settings.coverMemoryId, href: coverHref ?? "/add", label: f.cover, hint: f.coverHint },
    { key: "names", done: LANGS.every((code) => !!settings.names?.[code]), href: "/family?tab=place", label: f.names, hint: f.namesHint },
    { key: "invite", done: (others[0]?.n ?? 0) > 0, href: "/family", label: f.invite, hint: f.inviteHint },
    { key: "email", done: !!me[0]?.email, href: "/me", label: f.email, hint: f.emailHint },
  ];
  const done = steps.filter((step) => step.done).length;
  if (done === steps.length) return null;
  const next = steps.find((step) => !step.done)?.key;

  return (
    <section className="rise mt-8 overflow-hidden rounded-[24px] bg-card shadow-[var(--shadow)] ring-1 ring-line">
      {welcome && (
        <p className="flex items-center gap-2.5 bg-glow-soft px-6 py-3.5 text-sm font-medium">
          <span className="h-2 w-2 shrink-0 rounded-full bg-glow shadow-[0_0_10px_var(--glow)]" />
          {f.welcome(name)}
        </p>
      )}
      <div className="px-6 pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="text-xl font-semibold tracking-tight">{f.title}</h2>
          <form action={dismissOnboarding}>
            <button type="submit" className="text-sm text-faint hover:text-ink">
              {f.hide}
            </button>
          </form>
        </div>
        <p className="mt-0.5 text-sm font-medium tabular-nums text-soft">{f.progress(done, steps.length)}</p>
        <div className="mt-3 flex gap-1" aria-hidden="true">
          {steps.map((step, i) => (
            <span key={step.key} className={`h-1 flex-1 rounded-full ${i < done ? "bg-glow" : "bg-line"}`} />
          ))}
        </div>
      </div>
      <ol className="mt-3 pb-2">
        {steps.map((step) => (
          <li key={step.key}>
            <Link
              href={step.href}
              className={`flex items-start gap-4 px-6 py-3.5 transition-colors hover:bg-raised/60 ${step.key === next ? "bg-raised/40" : ""}`}
            >
              <span
                className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full ${step.done ? "bg-glow text-glow-ink" : "ring-[1.5px] ring-line"}`}
                aria-hidden="true"
              >
                {step.done && (
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12.5l4.5 4.5L19 7.5" />
                  </svg>
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className={`block font-medium ${step.done ? "text-faint line-through decoration-faint/60" : ""}`}>
                  {step.label}
                  {step.done && <span className="sr-only"> ✓</span>}
                </span>
                {!step.done && <span className="mt-0.5 block text-sm text-soft">{step.hint}</span>}
              </span>
              {!step.done && (
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-1 shrink-0 text-faint rtl:rotate-180">
                  <path d="m9 6 6 6-6 6" />
                </svg>
              )}
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
