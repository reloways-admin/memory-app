import Link from "next/link";
import { isAdmin } from "@/lib/auth";
import { onlyCalm } from "@/lib/calm";
import { isPublicDemo } from "@/lib/demo";
import { allPeopleAndPlaces } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { PhotoUploader } from "@/components/add/PhotoUploader";
import { StoryForm } from "@/components/add/StoryForm";
import { RecordingForm } from "@/components/add/RecordingForm";
import { VoiceArt } from "@/components/add/VoiceArt";
import { GoogleAlbumImport } from "@/components/add/GoogleAlbumImport";
import { TitleRow } from "@/components/BackButton";
import { WhatsAppIcon } from "@/components/Icons";
import { nameFor } from "@/lib/names";

export const metadata = { title: "+" };

const KINDS = ["photos", "google", "story", "video", "audio"] as const;

/**
 * Adding, in one clear choice: what would you like to add? The ways come in two groups (photos;
 * words and links), each a card with its own warm drawing that starts it with one tap, saying in
 * one line what it is and, in a label, where it goes: straight onto the timeline, to be looked over
 * first (only by whoever brings them), or onto the wall. The plain steps are on the page each way
 * opens. One reassuring line at the top; at the bottom, when an admin set one on Manage, a button
 * to ask a named person for help on WhatsApp.
 */
export default async function AddPage({ searchParams }: PageProps<"/add">) {
  // Open to everyone, also to someone who sees only the selection (lib/calm.ts): for them the ways
  // that go straight in (a few photos, a story, a video link, a recording), for everyone or
  // personal; not the ones that wait in "To review" or go to the wall, pages they can't open.
  const { db, viewer, settings, lang, t, calm } = await pageContext({ quiet: true });
  const closed = onlyCalm(calm.ready, calm.access);
  const CLOSED_WAYS = new Set(["many", "google", "chat", "note"]);
  // While the place has the selection on, each way asks: for everyone or personal (lib/calm.ts).
  const share = settings.calmOn ? { admin: isAdmin(viewer) } : null;
  const query = await searchParams;
  const raw = query.kind;
  // The public demo takes no uploads (lib/demo.ts): only a story, and a note on the wall.
  const demoOnly = isPublicDemo();
  const kind = KINDS.find((k) => k === raw && !(closed && k === "google") && (!demoOnly || k === "story"));
  // A recording: recorded here or a file; "voice" when it was chosen before (their voice page).
  const how = query.how === "file" ? "file" : "record";
  const voice = query.voice === "own" ? "own" : query.voice === "told" ? "told" : null;
  const o = t.add.options;

  if (!kind) {
    const groups = [
      {
        key: "photos",
        title: t.add.groups.photos,
        choices: [
          { key: "photos", href: "/add?kind=photos", picture: "/illustrations/add-photos.webp", goes: "direct", ...o.photos },
          { key: "many", href: "/import", picture: "/illustrations/add-many.webp", goes: "review", ...o.many },
          { key: "google", href: "/add?kind=google", picture: "/illustrations/add-album.webp", goes: "review", ...o.google },
        ],
      },
      {
        key: "words",
        title: t.add.groups.words,
        choices: [
          { key: "story", href: "/add?kind=story", picture: "/illustrations/add-story.webp", goes: "direct", ...o.story },
          { key: "video", href: "/add?kind=video", picture: "/illustrations/add-video.webp", goes: "direct", ...o.video },
          { key: "note", href: "/wall", picture: "/illustrations/add-note.webp", goes: "wall", ...o.note },
        ],
      },
      {
        key: "voice",
        title: t.add.groups.voice,
        choices: [
          { key: "record", href: "/add?kind=audio&how=record", picture: null, goes: "direct", ...o.record },
          { key: "audio", href: "/add?kind=audio&how=file", picture: null, goes: "direct", ...o.audio },
          { key: "chat", href: "/import/chat", picture: null, goes: "review", ...o.chat },
        ],
      },
    ] as const;
    const helper = settings.helperPhone
      ? `https://wa.me/${settings.helperPhone}?text=${encodeURIComponent(t.add.helpMessage(nameFor(settings, lang)))}`
      : null;
    return (
      <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
        <h1 className="font-display text-4xl font-medium md:text-5xl">{t.add.chooseTitle}</h1>
        <p className="mt-2 max-w-xl text-base text-soft md:text-lg">{t.add.reassure}</p>
        {demoOnly && <p className="mt-4 max-w-xl rounded-2xl bg-glow-soft px-4 py-3 text-sm font-medium">{t.demo.noUploads}</p>}
        {groups
          .map((group) => ({ ...group, choices: group.choices.filter((choice) => (!closed || !CLOSED_WAYS.has(choice.key)) && (!demoOnly || choice.key === "story" || choice.key === "note")) }))
          .filter((group) => group.choices.length > 0)
          .map((group) => (
          <section key={group.key} aria-labelledby={`add-${group.key}`} className="mt-10">
            <h2 id={`add-${group.key}`} className="mb-4 text-sm font-semibold text-soft">
              {group.title}
            </h2>
            {/* Rows (the drawing beside the words) until there is room for all three side by side: never a gap. */}
            <ul className="grid gap-4 lg:grid-cols-3">
              {group.choices.map((choice) => (
                <li key={choice.key} className="flex">
                  {/* One tap starts it: the drawing, what it is, and where it goes. */}
                  <Link
                    href={choice.href}
                    className="group flex w-full overflow-hidden rounded-[24px] bg-card ring-1 ring-line transition hover:-translate-y-0.5 hover:shadow-[var(--shadow-lift)] hover:ring-ink/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink lg:flex-col"
                  >
                    <span className="relative w-32 shrink-0 overflow-hidden bg-raised sm:w-52 lg:w-full">
                      {choice.picture ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={choice.picture}
                          alt=""
                          width={720}
                          height={480}
                          loading="lazy"
                          className="h-full w-full object-cover object-[70%_50%] transition-transform duration-500 group-hover:scale-[1.03] lg:aspect-[3/2] lg:h-auto"
                        />
                      ) : (
                        <VoiceArt kind={choice.key === "record" ? "record" : choice.key === "chat" ? "chat" : "audio"} />
                      )}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col gap-2 p-4 sm:p-5">
                      <span className="flex items-start justify-between gap-3">
                        <span className="text-lg font-semibold leading-snug tracking-tight">{choice.title}</span>
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          aria-hidden="true"
                          className="mt-1 shrink-0 text-soft transition-transform group-hover:translate-x-0.5 group-hover:text-ink rtl:-scale-x-100 rtl:group-hover:-translate-x-0.5"
                        >
                          <path d="M9 5l7 7-7 7" />
                        </svg>
                      </span>
                      <span className="text-[15px] leading-snug text-soft">{choice.body}</span>
                      <span
                        className={`mt-auto w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          choice.goes === "review" ? "bg-glow-soft text-[#8a4b00] ring-1 ring-glow/40 dark:text-glow" : "bg-raised text-soft"
                        }`}
                      >
                        {t.add.goes[choice.goes]}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        {helper && settings.helperName && (
          <a
            href={helper}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-9 flex items-center gap-4 rounded-[22px] bg-[#e8f6ec] p-5 text-[#14532d] ring-1 ring-[#bfe3c9] transition hover:shadow-[var(--shadow)] dark:bg-[#10261a] dark:text-[#bdebcb] dark:ring-[#1f4a2f]"
          >
            <WhatsAppIcon size={28} className="shrink-0" />
            <span className="text-lg font-semibold">{t.add.help(settings.helperName)}</span>
          </a>
        )}
      </div>
    );
  }

  const options = await allPeopleAndPlaces(db);
  const people = options.people.map(({ id, name }) => ({ id, name }));
  const chosen = kind === "photos" ? o.photos : kind === "google" ? o.google : kind === "story" ? o.story : kind === "audio" ? (how === "record" ? o.record : o.audio) : o.video;
  const steps = kind === "audio" ? t.add.steps[how === "record" ? "record" : "audio"] : t.add.steps[kind];

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
      <TitleRow title={chosen.title} back={{ href: "/add", label: t.add.allOptions }} />
      <p className="mt-2 max-w-2xl text-soft">{chosen.body}</p>
      {/* The plain steps, for whoever does this for the first time. */}
      <ol aria-label={t.add.howTitle} className="mt-5 mb-8 grid gap-3 rounded-[20px] bg-raised/60 p-4 sm:grid-cols-3 sm:p-5">
        {steps.map((step, index) => (
          <li key={index} className="flex gap-3 text-[15px] leading-snug">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-card text-sm font-semibold tabular-nums ring-1 ring-line">{index + 1}</span>
            <span className="pt-0.5">{step}</span>
          </li>
        ))}
      </ol>
      {kind === "photos" ? (
        <PhotoUploader lang={lang} people={people} places={options.places} aiOn={aiEnabled()} share={share} faces={settings.facesOn && !closed && !isPublicDemo()} />
      ) : kind === "google" ? (
        <GoogleAlbumImport lang={lang} people={people} places={options.places} />
      ) : kind === "audio" ? (
        <RecordingForm key={`${how}-${voice}`} how={how} voice={voice} lang={lang} name={nameFor(settings, lang)} people={people} places={options.places} share={share} />
      ) : (
        <StoryForm key={kind} kind={kind === "video" ? "video" : "story"} lang={lang} people={people} places={options.places} share={share} />
      )}
    </div>
  );
}
