import type { Lang } from "@/lib/dates";
import { messagesFor } from "@/lib/i18n";
import { APP_VERSION, notesIn, pendingUpdates } from "@/lib/updates";

/**
 * On Manage, only when the original has a newer version: what changed, and how to bring it in.
 * Rendered inside Suspense, so a slow or unreachable GitHub never holds up the page.
 */
export async function UpdateNotice({ lang }: { lang: Lang }) {
  const pending = await pendingUpdates();
  if (!pending) return null;
  const t = messagesFor(lang).family.update;
  const lines = pending.releases.flatMap((release) => notesIn(release, lang)).slice(0, 8);
  return (
    <section aria-labelledby="update-title" className="mt-6 rounded-2xl border border-line bg-card p-5">
      <h2 id="update-title" className="text-base font-medium text-ink">
        {t.title(pending.releases[0].version)}
      </h2>
      <p className="mt-0.5 text-xs text-soft">{t.current(APP_VERSION)}</p>
      {lines.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 ps-5 text-sm text-soft">
          {lines.map((line, index) => (
            <li key={index}>{line}</li>
          ))}
        </ul>
      )}
      {pending.way.kind === "fork" ? (
        <>
          <p className="mt-4 text-sm text-ink">{t.howFork}</p>
          <a
            href={pending.way.url}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary mt-3 inline-block rounded-full px-5 py-2 text-sm font-medium"
          >
            {t.openGithub}
          </a>
        </>
      ) : pending.way.kind === "git" ? (
        <>
          <p className="mt-4 text-sm text-ink">{t.howGit}</p>
          <code dir="ltr" className="mt-2 block overflow-x-auto rounded-xl bg-raised px-3 py-2 text-start text-xs">
            {pending.way.command}
          </code>
        </>
      ) : null}
    </section>
  );
}
