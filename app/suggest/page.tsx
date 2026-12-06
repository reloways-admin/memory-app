import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { accessRequests } from "@/lib/db/schema";
import { nameFor } from "@/lib/names";
import { pageContext } from "@/lib/page";
import { TitleRow } from "@/components/BackButton";
import { SuggestForm } from "@/components/SuggestForm";

export const metadata = { title: "+" };

/**
 * Suggesting someone to invite, for every member, those who see only the selection too (quiet): the
 * form (components/SuggestForm.tsx), and their own suggestions with where each stands. Admins invite
 * people themselves, on Manage.
 */
export default async function SuggestPage() {
  const { db, viewer, settings, lang, t } = await pageContext({ quiet: true });
  const s = t.suggest;
  const who = nameFor(settings, lang);
  if (isAdmin(viewer)) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8 md:px-8">
        <TitleRow title={s.title} back={{ href: "/me", label: t.common.back }} />
        <p className="mt-4 text-soft">{s.adminNote}</p>
        <Link href="/family?tab=people" className="btn-primary mt-4 inline-block rounded-full px-5 py-2.5 text-sm font-medium">
          {s.adminLink}
        </Link>
      </div>
    );
  }
  const mine = await db
    .select({ id: accessRequests.id, name: accessRequests.name, status: accessRequests.status })
    .from(accessRequests)
    .where(eq(accessRequests.suggestedBy, viewer.id))
    .orderBy(desc(accessRequests.createdAt))
    .limit(30);
  return (
    <div className="mx-auto max-w-xl px-4 py-8 md:px-8">
      <TitleRow title={s.title} back={{ href: "/me", label: t.common.back }} />
      <p className="mt-3 max-w-prose text-soft">{s.intro(who)}</p>
      <SuggestForm lang={lang} who={who} />
      {mine.length > 0 && (
        <section className="mt-10">
          <h2 className="text-lg font-semibold">{s.mine}</h2>
          <ul className="mt-3 divide-y divide-line rounded-[20px] bg-card px-5 ring-1 ring-line">
            {mine.map((one) => (
              <li key={one.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                <bdi className="font-medium">{one.name}</bdi>
                <span className={one.status === "approved" ? "text-ink" : "text-soft"}>{s.status[one.status]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
