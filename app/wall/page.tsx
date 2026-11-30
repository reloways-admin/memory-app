import { isAdmin } from "@/lib/auth";
import { listNotes, noteTone } from "@/lib/wall";
import { pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { cachedTranslations, type TextRef } from "@/lib/translate";
import { WallComposer } from "@/components/WallComposer";
import { NoteActions } from "@/components/NoteActions";
import { PageTranslate, Translatable } from "@/components/Translate";

const LOCALE = { he: "he-IL", de: "de-DE", en: "en-GB" } as const;

/** The wall: words without a photo, newest first. Apart from the timeline. */
export default async function WallPage({ searchParams }: PageProps<"/wall">) {
  const { db, viewer, lang, t } = await pageContext();
  const translated = (await searchParams).tr === "1";
  const list = await listNotes(db);
  const refs: TextRef[] = list.map((note) => ({ kind: "note", id: note.id }));
  const map = translated ? await cachedTranslations(db, refs, lang) : new Map<string, string>();
  const when = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 md:px-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-5xl md:text-6xl">{t.wall.title}</h1>
          <p className="mt-3 max-w-xl text-soft">{t.wall.intro}</p>
        </div>
        {aiEnabled() && list.length > 0 && <PageTranslate lang={lang} refs={refs} active={translated} />}
      </header>

      <WallComposer lang={lang} />

      {list.length === 0 ? (
        <p className="mt-10 text-soft">{t.wall.empty}</p>
      ) : (
        <div className="masonry mt-10">
          {list.map((note) => (
            <article key={note.id} className={`note-${noteTone(note.id)} rounded-[var(--radius)] p-5`}>
              <Translatable
                lang={lang}
                canTranslate={aiEnabled() && !translated}
                parts={[{ kind: "note", id: note.id, text: map.get(`note:${note.id}`) ?? note.text, className: "words text-[17px] leading-relaxed" }]}
              />
              <footer className="mt-4 flex items-center justify-between gap-3 text-xs text-soft">
                <span>
                  <bdi className="font-medium text-ink/80">{note.memberName ?? "—"}</bdi> · {when.format(note.createdAt)}
                </span>
                <NoteActions id={note.id} lang={lang} canDelete={note.memberId === viewer.id || isAdmin(viewer)} />
              </footer>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
