import Link from "next/link";
import { allPeopleAndPlaces } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { PhotoUploader } from "@/components/add/PhotoUploader";
import { StoryForm } from "@/components/add/StoryForm";
import { GoogleAlbumImport } from "@/components/add/GoogleAlbumImport";
import { TitleRow } from "@/components/BackButton";
import { AlbumIcon, CameraIcon, PlayIcon, QuoteIcon, StackIcon, WallIcon, WhatsAppIcon } from "@/components/Icons";
import { AddIllustration } from "@/components/add/AddIllustration";
import { nameFor } from "@/lib/names";

export const metadata = { title: "+" };

const KINDS = ["photos", "google", "story", "video"] as const;

/**
 * Adding, in one clear choice: what would you like to add? Each way says in one line what
 * happens, and opens into three plain steps (for parents and grandparents doing it for the first
 * time). A small drawing and one reassuring line at the top; at the bottom, when an admin set one
 * on Manage, a button to ask a named person for help on WhatsApp.
 */
export default async function AddPage({ searchParams }: PageProps<"/add">) {
  const { db, settings, lang, t } = await pageContext();
  const raw = (await searchParams).kind;
  const kind = KINDS.find((k) => k === raw);
  const o = t.add.options;

  if (!kind) {
    const choices = [
      { key: "photos", href: "/add?kind=photos", icon: <CameraIcon size={24} />, ...o.photos },
      { key: "many", href: "/import", icon: <StackIcon size={24} />, ...o.many },
      { key: "google", href: "/add?kind=google", icon: <AlbumIcon size={24} />, ...o.google },
      { key: "story", href: "/add?kind=story", icon: <QuoteIcon size={24} />, ...o.story },
      { key: "video", href: "/add?kind=video", icon: <PlayIcon size={24} />, ...o.video },
      { key: "note", href: "/wall", icon: <WallIcon size={24} />, ...o.note },
    ] as const;
    const helper = settings.helperPhone
      ? `https://wa.me/${settings.helperPhone}?text=${encodeURIComponent(t.add.helpMessage(nameFor(settings, lang)))}`
      : null;
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
        <AddIllustration className="h-auto w-56 md:w-64" />
        <h1 className="font-display mt-4 text-4xl font-medium">{t.add.chooseTitle}</h1>
        <p className="mt-2 max-w-xl text-base text-soft md:text-lg">{t.add.reassure}</p>
        {/* Each way opens into three plain steps and a button, for whoever does this for the first time. */}
        {/* All the same size; an open one takes the whole row, so its neighbour keeps its size. */}
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {choices.map((choice) => (
            <li key={choice.key} className="flex sm:has-[details[open]]:col-span-2">
              <details className="group w-full rounded-[22px] bg-card ring-1 ring-line transition open:ring-ink/25 hover:shadow-[var(--shadow)]">
                <summary className="flex min-h-[11.875rem] cursor-pointer sm:min-h-[9.5rem] list-none items-start gap-4 p-5 [&::-webkit-details-marker]:hidden">
                  <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-raised text-ink transition-colors group-open:bg-glow-soft">
                    {choice.icon}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-semibold tracking-tight">{choice.title}</span>
                    <span className="mt-1 block text-[15px] text-soft">{choice.body}</span>
                  </span>
                  <span className="mt-1 flex shrink-0 items-center gap-1 text-sm font-medium text-soft">
                    {t.add.how}
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="transition-transform group-open:rotate-180">
                      <path d="M6 9l6 6 6-6" />
                    </svg>
                  </span>
                </summary>
                <div className="px-5 pb-5">
                  <ol className="space-y-2.5 border-t border-line pt-4 text-[16px] leading-relaxed">
                    {t.add.steps[choice.key].map((step, index) => (
                      <li key={index} className="flex gap-3">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-raised text-sm font-semibold tabular-nums">{index + 1}</span>
                        <span className="pt-0.5">{step}</span>
                      </li>
                    ))}
                  </ol>
                  <Link href={choice.href} className="btn-primary mt-5 flex h-12 items-center justify-center rounded-full text-base font-medium">
                    {t.add.start}
                  </Link>
                </div>
              </details>
            </li>
          ))}
        </ul>
        {helper && settings.helperName && (
          <a
            href={helper}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-8 flex items-center gap-4 rounded-[22px] bg-[#e8f6ec] p-5 text-[#14532d] ring-1 ring-[#bfe3c9] transition hover:shadow-[var(--shadow)] dark:bg-[#10261a] dark:text-[#bdebcb] dark:ring-[#1f4a2f]"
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
  const chosen = kind === "photos" ? o.photos : kind === "google" ? o.google : kind === "story" ? o.story : o.video;

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
      <TitleRow title={chosen.title} back={{ href: "/add", label: t.add.allOptions }} />
      <p className="mt-2 mb-8 max-w-2xl text-soft">{chosen.body}</p>
      {kind === "photos" ? (
        <PhotoUploader lang={lang} people={people} places={options.places} aiOn={aiEnabled()} />
      ) : kind === "google" ? (
        <GoogleAlbumImport lang={lang} people={people} places={options.places} />
      ) : (
        <StoryForm key={kind} kind={kind} lang={lang} people={people} places={options.places} />
      )}
    </div>
  );
}
