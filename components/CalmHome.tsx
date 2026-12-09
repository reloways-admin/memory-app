import Link from "next/link";
import { Suspense } from "react";
import type { TimeItem } from "@/lib/time-item";
import { TimelineWaiting } from "./TimelineWaiting";
import { or } from "drizzle-orm";
import { aiEnabled } from "@/lib/ai";
import { isAdmin, type Viewer } from "@/lib/auth";
import { keptWhere, selectionWhere } from "@/lib/calm-access";
import { chatFaces } from "@/lib/chat-faces";
import type { Db } from "@/lib/db/client";
import { lifeSpan, parseDate, type Lang } from "@/lib/dates";
import { isDemo } from "@/lib/demo";
import { viewerFace } from "@/lib/member-face";
import type { Messages } from "@/lib/i18n/messages";
import { getMemory } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { allReplies, EMPTY_THREAD, noteThreads } from "@/lib/note-replies";
import { mediaUrl } from "@/lib/page";
import { noteItems, savedZoom, timeItems } from "@/lib/time";
import { packTimeline, splitTimeline } from "@/lib/time-item";
import { keptTranslations } from "@/lib/translate-run";
import { listNotes, noteTone } from "@/lib/wall";
import { AreaSwitch } from "./AreaSwitch";
import { Avatar } from "./Avatar";
import { CalmLeave } from "./CalmList";
import { EditableNote, NoteEditButton, NoteText } from "./NoteEdit";
import { NoteReplies } from "./NoteReplies";
import { NoteSquare } from "./NoteSquare";
import { TimeCanvas } from "./TimeCanvas";
import { Translatable } from "./Translate";
import { WallComposer } from "./WallComposer";
import { YearAskCard } from "./years/YearAskCard";

type Settings = Parameters<typeof nameFor>[0] & {
  born: string | null;
  died: string | null;
  fullName: string | null;
  about: string | null;
  coverMemoryId: string | null;
  invitePhoto: string | null;
};

const LOCALE = { he: "he-IL", de: "de-DE", en: "en-GB" } as const;

/**
 * The home page in the selection (lib/calm.ts): the portrait, the name and the years, the words
 * about him; then the same timeline as everywhere (components/TimeCanvas.tsx), with only what the
 * selection shows this viewer (lib/calm-access.ts): years at the side, the distances, each memory
 * Up close with its comments and hearts, Live Photos and videos that play, and the notes people
 * wrote to him, each on its day. The newest notes also show near the top. Then all that people wrote
 * to him, with a place to write. The personal area only for whoever may see it.
 */
export async function CalmHome({
  db,
  settings,
  lang,
  t,
  viewer,
  canLeave,
  preview = false,
}: {
  db: Db;
  settings: Settings;
  lang: Lang;
  t: Messages;
  viewer: Viewer;
  canLeave: boolean;
  /** An admin looking before it is on: only they see it (lib/calm-access.ts). */
  preview?: boolean;
}) {
  const name = nameFor(settings, lang);
  // The selection's timeline comes in its own part below (CalmTimeline): everything above it shows first.
  const [zoom, faces, cover, notes] = await Promise.all([
    savedZoom(),
    chatFaces(db, settings),
    settings.coverMemoryId ? getMemory(db, settings.coverMemoryId).then((card) => (card?.hiddenAt ? null : card)) : Promise.resolve(null),
    listNotes(db, 300, { viewerId: viewer.id }),
  ]);
  // Under each note: its hearts and replies (lib/note-replies.ts); they are seen where the note is.
  const [threads, face] = await Promise.all([noteThreads(db, notes.map((note) => note.id)), viewerFace(db, viewer)]);
  const kept = await keptTranslations(
    db,
    [
      ...notes.map((note) => ({ kind: "note" as const, id: note.id })),
      ...allReplies(threads).map((reply) => ({ kind: "note.comment" as const, id: reply.id })),
    ],
    lang,
    viewer.id,
  );
  const when = new Intl.DateTimeFormat(LOCALE[lang], { day: "numeric", month: "long", year: "numeric" });
  // Each note on the timeline on its day, opening where it shows below (lib/time.ts: noteItems).
  const written = noteItems(notes, lang, kept, (id) => `#note-${id}`);

  const span = lifeSpan(settings.born, settings.died);
  const coverSrc = cover?.kind === "photo" ? mediaUrl(cover.fullPath) : null;
  const intro = (onPhoto: boolean) => (
    <>
      <h1 className={`font-display leading-[0.95] ${onPhoto ? "text-4xl md:text-5xl" : "text-6xl md:text-8xl"}`}>{name}</h1>
      {settings.fullName && <p className="mt-3 text-lg font-medium opacity-80">{settings.fullName}</p>}
      {span && (
        <p className="mt-4 text-sm font-medium tabular-nums opacity-75" dir="ltr">
          {span}
        </p>
      )}
    </>
  );
  const coverImage = coverSrc && cover && (
    <>
      {/* 2px wider and taller on every side, inside the frame: a photo's own edge (a thin dark row
          left by cropping or editing) stays outside it, never a line along the frame. On a computer
          the frame grows with the window, from 560 to 680px tall, leaving room under it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={coverSrc}
        alt={cover.text.slice(0, 120)}
        className="-m-[2px] h-[calc(62dvh_+_4px)] min-h-[calc(20rem_+_4px)] w-[calc(100%_+_4px)] max-w-none object-cover object-top md:h-[calc(clamp(560px,_100dvh_-_16rem,_680px)_+_4px)]"
      />
      <span className="scrim absolute inset-0" />
    </>
  );

  return (
    <div className="mx-auto max-w-6xl pb-16 md:px-8">
      {/* Before it is on, only an admin sees this: said plainly, with the way back to choosing. */}
      {preview && (
        <div role="status" className="mx-4 mt-4 flex flex-wrap items-center gap-3 rounded-[18px] bg-glow-soft px-4 py-3 ring-1 ring-glow/30 md:mx-0">
          <p className="min-w-0 flex-1 basis-64 text-sm font-medium">{t.calm.previewNote}</p>
          <Link href="/calm" className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm font-medium text-paper">
            {t.calm.previewBack}
          </Link>
        </div>
      )}
      {/* Whoever may see both areas switches here: the selection, or the personal area. */}
      {canLeave ? (
        <div className="pb-4 md:pb-5">
          <AreaSwitch now="calm" labels={{ label: t.calm.areaLabel, calm: t.calm.areaCalm, all: t.calm.areaAll }} />
        </div>
      ) : (
        <div className="md:h-6" />
      )}
      {coverImage && cover ? (
        <section className="relative overflow-hidden md:rounded-[28px]">
          {/* The portrait opens its page only for whoever may open it: one who sees only the selection, only when it is in it. */}
          {canLeave || cover.calm === "in" ? (
            <Link href={`/m/${cover.id}`} className="block">
              {coverImage}
            </Link>
          ) : (
            <div>{coverImage}</div>
          )}
          <div className="rise pointer-events-none absolute inset-x-0 bottom-0 p-6 text-white md:p-10">{intro(true)}</div>
        </section>
      ) : (
        <section className="rise px-4 pb-6 pt-12 md:px-0 md:pt-20">{intro(false)}</section>
      )}
      <div className="px-4 md:px-0">
        {settings.about && (
          <p dir="auto" className="words mt-8 max-w-2xl text-lg leading-relaxed text-ink/80 md:text-xl">
            {settings.about}
          </p>
        )}
        {/* Asked which year photos of printed photos are from (lib/years.ts): the question waits here. */}
        <YearAskCard db={db} viewerId={viewer.id} lang={lang} />
        {/* The timeline is long: the place to write to him is one tap away. */}
        <a href="#calm-written" className="mt-6 inline-flex rounded-full bg-card px-4 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/30">
          {t.calm.writeTo(name)}
        </a>
        {/* What was written to him lately, near the top: the newest notes, each opening where it shows below. */}
        {notes.length > 0 && (
          <section className="mt-10">
            <h2 className="mb-4 text-xl font-semibold tracking-tight">{t.home.recent}</h2>
            <div className="-mx-4 flex snap-x scroll-px-4 gap-2 overflow-x-auto px-4 pb-1 md:mx-0 md:scroll-px-0 md:px-0">
              {written.slice(0, 8).map((item) => (
                <NoteSquare key={item.id} href={item.href!} text={item.text} tone={item.tone ?? 0} by={item.author?.name ?? null} />
              ))}
            </div>
          </section>
        )}
      </div>

      <Suspense fallback={<TimelineWaiting title={t.nav.timeline} note={t.time.loading} />}>
        <CalmTimeline db={db} lang={lang} name={name} settings={settings} viewer={viewer} zoom={zoom} faces={faces} written={written} />
      </Suspense>

      <div className="px-4 md:px-0">
        {/* What people wrote to him (the wall), and a place for anyone to write: a memory written for him. */}
        <section id="calm-written" className="mt-20 scroll-mt-20" aria-labelledby="calm-written-title">
          <h2 id="calm-written-title" className="font-display text-3xl tracking-tight md:text-4xl">
            {t.calm.written(name)}
          </h2>
          <p className="mt-2 max-w-xl text-soft">{t.calm.writtenHelp(name)}</p>
          <div className="mt-6">
            <WallComposer lang={lang} me={{ name: viewer.name, face }} choice />
          </div>
          {notes.length > 0 && (
            <div className="masonry notes mt-8">
              {notes.map((note) => (
                <article key={note.id} id={`note-${note.id}`} className={`note-${noteTone(note.id)} scroll-mt-24 rounded-[var(--radius)] p-5`}>
                  <span aria-hidden="true" className="note-mark">”</span>
                  {/* Its writer or an admin can put it right (components/NoteEdit.tsx); it then says "edited" (who did it is kept, not shown). */}
                  <EditableNote id={note.id} text={note.text} lang={lang} canEdit={note.memberId === viewer.id || isAdmin(viewer)}>
                    <NoteText>
                      <Translatable lang={lang} canTranslate={aiEnabled()} kept={kept} parts={[{ kind: "note", id: note.id, text: note.text, className: "words text-[17px] leading-relaxed" }]} />
                    </NoteText>
                    <footer className="mt-4 flex items-center gap-2.5 text-xs text-soft">
                      <Avatar name={note.memberName} src={note.memberFace} size={28} />
                      <span className="min-w-0 flex-1">
                        <bdi className="block truncate font-medium text-ink/80">{note.memberName ?? "—"}</bdi>
                        <span className="block">
                          {when.format(note.createdAt)}
                          {note.editedAt && <> · {t.wall.edited}</>}
                        </span>
                      </span>
                      {/* The writer's own personal note: here only for them; everyone else who may see it, in the personal area. */}
                      {note.personal && <span className="shrink-0 rounded-full bg-paper/70 px-2 py-0.5 text-[11px] font-semibold text-soft ring-1 ring-line">{t.calm.personalTag}</span>}
                      <span className="shrink-0">
                        <NoteEditButton />
                      </span>
                    </footer>
                  </EditableNote>
                  <NoteReplies
                    noteId={note.id}
                    lang={lang}
                    viewer={{ id: viewer.id, name: viewer.name, face }}
                    admin={isAdmin(viewer)}
                    canTranslate={aiEnabled()}
                    kept={kept}
                    thread={threads.get(note.id) ?? EMPTY_THREAD}
                  />
                </article>
              ))}
            </div>
          )}
        </section>

        {/* All the memories, quietly at the end, only for whoever may see them (lib/calm.ts). */}
        {canLeave && <CalmLeave label={t.calm.all} hint={t.calm.allHint} />}
      </div>
    </div>
  );
}

/** The selection's timeline, read on its own so the page above it is already shown while it comes. */
async function CalmTimeline({
  db,
  lang,
  name,
  settings,
  viewer,
  zoom,
  faces,
  written,
}: {
  db: Db;
  lang: Lang;
  name: string;
  settings: Settings;
  viewer: Viewer;
  zoom: Awaited<ReturnType<typeof savedZoom>>;
  faces: Awaited<ReturnType<typeof chatFaces>>;
  written: TimeItem[];
}) {
  // The selection, and what was kept for this viewer only (hidden from everyone else).
  const { items, titles } = await timeItems(db, lang, { where: or(selectionWhere(viewer), keptWhere(viewer))!, withHidden: true }, viewer);
  // The earliest years come with the page; the rest right after it (lib/time-item.ts splitTimeline).
  const { first, rest } = splitTimeline([...items, ...written]);
  return (
    <TimeCanvas
      lang={lang}
      name={name}
      born={parseDate(settings.born).year}
      died={parseDate(settings.died).year}
      items={packTimeline(first)}
      later={rest.length ? Promise.resolve(packTimeline(rest)) : undefined}
      titles={titles}
      initialLevel={zoom}
      viewer={{ id: viewer.id, name: viewer.name }}
      demo={isDemo()}
      simulate={false}
      faces={faces}
      menu={false}
    />
  );
}
