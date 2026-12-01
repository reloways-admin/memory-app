import Link from "next/link";
import { allPeopleAndPlaces } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { PhotoUploader } from "@/components/add/PhotoUploader";
import { StoryForm } from "@/components/add/StoryForm";
import { GoogleAlbumImport } from "@/components/add/GoogleAlbumImport";
import { TitleRow } from "@/components/BackButton";
import { AlbumIcon, CameraIcon, ChevronIcon, PlayIcon, QuoteIcon, StackIcon, WallIcon } from "@/components/Icons";

export const metadata = { title: "+" };

const KINDS = ["photos", "google", "story", "video"] as const;

/**
 * Adding, in one clear choice: what would you like to add? Each way says in one line what
 * happens. Choosing one opens it on its own, with a way back to all of them.
 */
export default async function AddPage({ searchParams }: PageProps<"/add">) {
  const { db, lang, t } = await pageContext();
  const raw = (await searchParams).kind;
  const kind = KINDS.find((k) => k === raw);
  const o = t.add.options;

  if (!kind) {
    const choices = [
      { href: "/add?kind=photos", icon: <CameraIcon size={24} />, ...o.photos },
      { href: "/import", icon: <StackIcon size={24} />, ...o.many },
      { href: "/add?kind=google", icon: <AlbumIcon size={24} />, ...o.google },
      { href: "/add?kind=story", icon: <QuoteIcon size={24} />, ...o.story },
      { href: "/add?kind=video", icon: <PlayIcon size={24} />, ...o.video },
      { href: "/wall", icon: <WallIcon size={24} />, ...o.note },
    ];
    return (
      <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
        <h1 className="font-display text-4xl font-medium">{t.add.chooseTitle}</h1>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2">
          {choices.map((choice) => (
            <li key={choice.href}>
              <Link
                href={choice.href}
                className="group flex h-full items-start gap-4 rounded-[22px] bg-card p-5 ring-1 ring-line transition hover:shadow-[var(--shadow)] hover:ring-ink/20"
              >
                <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-raised text-ink transition-colors group-hover:bg-glow-soft">
                  {choice.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-semibold tracking-tight">{choice.title}</span>
                  <span className="mt-1 block text-sm text-soft">{choice.body}</span>
                </span>
                <ChevronIcon size={18} className="mt-1.5 shrink-0 text-faint transition-transform group-hover:translate-x-0.5 rtl:group-hover:-translate-x-0.5" />
              </Link>
            </li>
          ))}
        </ul>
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
        <GoogleAlbumImport lang={lang} people={people} places={options.places} aiOn={aiEnabled()} />
      ) : (
        <StoryForm key={kind} kind={kind} lang={lang} people={people} places={options.places} />
      )}
    </div>
  );
}
