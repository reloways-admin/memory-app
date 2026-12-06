import { isAdmin } from "@/lib/auth";
import { listNotes, noteTone } from "@/lib/wall";
import { pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import type { TextRef } from "@/lib/translate";
import { keptTranslations } from "@/lib/translate-run";
import { WallComposer } from "@/components/WallComposer";
import { NoteActions } from "@/components/NoteActions";
import { EditableNote, NoteEditButton, NoteText } from "@/components/NoteEdit";
import { Translatable } from "@/components/Translate";
import { TitleRow } from "@/components/BackButton";
import { Avatar } from "@/components/Avatar";
import { viewerFace } from "@/lib/member-face";

const LOCALE = { he: "he-IL", de: "de-DE", en: "en-GB" } as const;

/**
 * The wall: words without a photo, newest first. Apart from the timeline. In the personal area: the
 * notes written for everyone and the personal ones, marked (lib/calm.ts).
 */
export default async function WallPage() {
  const { db, viewer, settings, lang, t } = await pageContext();
  const list = await listNotes(db);
  // Each note in the reader's language where a translation is kept, with its original a tap away.
  const refs: TextRef[] = list.map((note) => ({ kind: "note", id: note.id }));
  const kept = await keptTranslations(db, refs, lang, viewer.id);
  const when = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <TitleRow title={t.wall.title} className="font-display text-5xl md:text-6xl" back={{ href: "/", label: t.common.back }} />
          <p className="mt-3 max-w-xl text-soft">{t.wall.intro}</p>
        </div>
      </header>

      <WallComposer lang={lang} me={{ name: viewer.name, face: await viewerFace(db, viewer) }} choice={settings.calmOn} />

      {list.length === 0 ? (
        <p className="mt-10 text-soft">{t.wall.empty}</p>
      ) : (
        <div className="masonry notes mt-10">
          {list.map((note) => (
            <article key={note.id} id={`note-${note.id}`} className={`note-${noteTone(note.id)} scroll-mt-24 rounded-[var(--radius)] p-5`}>
              {/* Its writer or an admin can put it right (components/NoteEdit.tsx); it then says so, and by whom. */}
              <EditableNote id={note.id} text={note.text} lang={lang} canEdit={note.memberId === viewer.id || isAdmin(viewer)}>
                <NoteText>
                  <Translatable
                    lang={lang}
                    canTranslate={aiEnabled()}
                    kept={kept}
                    parts={[{ kind: "note", id: note.id, text: note.text, className: "words text-[17px] leading-relaxed" }]}
                  />
                </NoteText>
                <footer className="mt-4 flex items-center justify-between gap-3 text-xs text-soft">
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Avatar name={note.memberName} src={note.memberFace} size={30} />
                    <span className="min-w-0">
                      <bdi className="block truncate font-medium text-ink/80">{note.memberName ?? "—"}</bdi>
                      <span className="block">
                        {when.format(note.createdAt)}
                        {note.editedAt && <> · {note.editedBy && note.editedBy !== note.memberId && note.editorName ? t.wall.editedBy(note.editorName) : t.wall.edited}</>}
                      </span>
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-3">
                    {note.personal && <span className="rounded-full bg-paper/70 px-2 py-0.5 text-[11px] font-semibold text-soft ring-1 ring-line">{t.calm.personalTag}</span>}
                    <NoteEditButton />
                    <NoteActions id={note.id} lang={lang} canDelete={note.memberId === viewer.id || isAdmin(viewer)} />
                  </span>
                </footer>
              </EditableNote>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
