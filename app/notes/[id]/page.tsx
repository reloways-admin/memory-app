import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import { aiEnabled } from "@/lib/ai";
import { isAdmin } from "@/lib/auth";
import { onlyCalm, seesCalm, VIEW_COOKIE } from "@/lib/calm";
import { viewerFace } from "@/lib/member-face";
import { EMPTY_THREAD, noteThreads } from "@/lib/note-replies";
import { pageContext } from "@/lib/page";
import { keptTranslations } from "@/lib/translate-run";
import { getNote, noteTone } from "@/lib/wall";
import { Avatar } from "@/components/Avatar";
import { BackButton } from "@/components/BackButton";
import { ExpandIcon } from "@/components/Icons";
import { NoteInPanel } from "@/components/NoteInPanel";
import { EditableNote, NoteEditButton, NoteText } from "@/components/NoteEdit";
import { NoteReplies } from "@/components/NoteReplies";
import { Translatable } from "@/components/Translate";
import { SITE_TIME_ZONE } from "@/lib/dates";

const LOCALE = { he: "he-IL", de: "de-DE", en: "en-GB" } as const;

/**
 * A note written to them (the wall, lib/wall.ts), on its own: opened from the timeline or from the
 * newest words on the home page, beside the timeline on a computer (`?peek=1`, components/SidePeek.tsx)
 * and as a page of its own on a phone. Its words large, on its paper, with its hearts and replies;
 * "See it on the wall" leads to it among all the others. Who may see it, as on the wall: a personal
 * note is for its writer, and in the personal area for whoever may see that.
 */
export default async function NotePage({ params, searchParams }: PageProps<"/notes/[id]">) {
  const { id } = await params;
  const peek = (await searchParams).peek === "1";
  const { db, viewer, lang, t, calm } = await pageContext({ quiet: true });
  const note = await getNote(db, id);
  if (!note) notFound();
  const closed = onlyCalm(calm.ready, calm.access);
  if (note.personal && note.memberId !== viewer.id && closed) notFound();
  const [threads, face] = await Promise.all([noteThreads(db, [note.id]), viewerFace(db, viewer)]);
  const thread = threads.get(note.id) ?? EMPTY_THREAD;
  const kept = await keptTranslations(
    db,
    [{ kind: "note" as const, id: note.id }, ...thread.replies.map((reply) => ({ kind: "note.comment" as const, id: reply.id }))],
    lang,
    viewer.id,
  );
  const when = new Intl.DateTimeFormat(LOCALE[lang], { timeZone: SITE_TIME_ZONE, day: "numeric", month: "long", year: "numeric" }).format(note.createdAt);
  // The wall: in the selection, at the end of its home page; in the personal area, its own page.
  const inCalm = closed || seesCalm(calm.ready, calm.access, (await cookies()).get(VIEW_COOKIE)?.value);
  const wallHref = inCalm ? `/#note-${note.id}` : `/wall#note-${note.id}`;
  const canEdit = note.memberId === viewer.id || isAdmin(viewer);

  return (
    <div className={peek ? "px-4 pb-16 pt-4" : "mx-auto max-w-2xl px-4 pb-24 pt-6 md:pt-10"}>
      {peek && <NoteInPanel id={note.id} />}
      <div className="mb-3 flex items-center justify-between gap-3">
        <p className="text-[13px] font-semibold text-soft">
          {t.upClose.noteTitle} · {when}
        </p>
        {!peek && <BackButton href="/" label={t.common.back} />}
      </div>
      <article className={`note-${noteTone(note.id)} rounded-[var(--radius)] p-6 md:p-8`}>
        <span aria-hidden="true" className="note-mark">
          ”
        </span>
        {/* Its writer or an admin can put it right (components/NoteEdit.tsx), as on the wall. */}
        <EditableNote id={note.id} text={note.text} lang={lang} canEdit={canEdit}>
          <NoteText>
            <Translatable lang={lang} canTranslate={aiEnabled()} kept={kept} parts={[{ kind: "note", id: note.id, text: note.text, className: "words text-[19px] leading-relaxed md:text-[21px]" }]} />
          </NoteText>
          <footer className="mt-5 flex items-center gap-2.5 text-xs text-soft">
            <Avatar name={note.memberName} src={note.memberFace} size={30} />
            <span className="min-w-0 flex-1">
              <bdi className="block truncate font-medium text-ink/80">{note.memberName ?? "—"}</bdi>
              <span className="block">
                {when}
                {note.editedAt && <> · {t.wall.edited}</>}
              </span>
            </span>
            {note.personal && <span className="shrink-0 rounded-full bg-paper/70 px-2 py-0.5 text-[11px] font-semibold text-soft ring-1 ring-line">{t.calm.personalTag}</span>}
            <span className="shrink-0">
              <NoteEditButton />
            </span>
          </footer>
        </EditableNote>
        <NoteReplies noteId={note.id} lang={lang} viewer={{ id: viewer.id, name: viewer.name, face }} admin={isAdmin(viewer)} canTranslate={aiEnabled()} kept={kept} thread={thread} open />
      </article>
      {/* Beside the timeline the panel's own bar says it ("See it on the wall"); on a page of its own, here. */}
      {!peek && (
        <Link href={wallHref} className="mt-6 inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-soft ring-1 ring-line hover:text-ink">
          <ExpandIcon size={16} />
          {t.upClose.seeOnWall}
        </Link>
      )}
    </div>
  );
}
