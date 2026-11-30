import Link from "next/link";
import { allPeopleAndPlaces } from "@/lib/memories";
import { pageContext } from "@/lib/page";
import { aiEnabled } from "@/lib/ai";
import { PhotoUploader } from "@/components/add/PhotoUploader";
import { StoryForm } from "@/components/add/StoryForm";
import { GoogleAlbumImport } from "@/components/add/GoogleAlbumImport";

export const metadata = { title: "+" };

const KINDS = ["photos", "google", "story", "video"] as const;

export default async function AddPage({ searchParams }: PageProps<"/add">) {
  const { db, lang, t } = await pageContext();
  const raw = (await searchParams).kind;
  const kind = KINDS.find((k) => k === raw) ?? "photos";
  const options = await allPeopleAndPlaces(db);
  const people = options.people.map(({ id, name }) => ({ id, name }));

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 md:px-8">
      <h1 className="font-display text-4xl font-medium">{t.add.title}</h1>
      <Link href="/import" className="mt-5 flex items-center justify-between gap-3 rounded-[18px] bg-card px-5 py-4 ring-1 ring-line hover:shadow-[var(--shadow)]">
        <span className="font-medium">{t.import.entry}</span>
        <span className="shrink-0 text-sm font-semibold">{t.import.title} →</span>
      </Link>
      <div role="tablist" className="mt-6 mb-8 inline-flex max-w-full overflow-x-auto rounded-full border border-line bg-card p-1 text-sm">
        {KINDS.map((k) => (
          <Link
            key={k}
            href={k === "photos" ? "/add" : `/add?kind=${k}`}
            role="tab"
            aria-selected={k === kind}
            className={`shrink-0 whitespace-nowrap rounded-full px-4 py-1.5 ${k === kind ? "bg-ink font-medium text-paper" : "text-soft hover:text-ink"}`}
          >
            {k === "photos" ? t.add.photos : k === "google" ? t.add.google : k === "story" ? t.add.story : t.add.video}
          </Link>
        ))}
      </div>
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
