import { notFound, redirect } from "next/navigation";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { translations } from "@/lib/db/schema";
import { keptTranslations } from "@/lib/translate-run";
import { dateValue } from "@/lib/dates";
import { allPeopleAndPlaces, getMemory } from "@/lib/memories";
import { mediaUrl, pageContext } from "@/lib/page";
import { MemoryEditor } from "@/components/MemoryEditor";
import { TitleRow } from "@/components/BackButton";
import { nameFor } from "@/lib/names";

export default async function EditMemoryPage({ params }: PageProps<"/m/[id]/edit">) {
  const { id } = await params;
  const { db, viewer, settings, lang, t } = await pageContext({ quiet: true });
  const card = await getMemory(db, id);
  if (!card) notFound();
  if (card.authorId !== viewer.id && !isAdmin(viewer)) redirect(`/m/${id}`);
  const options = await allPeopleAndPlaces(db);
  const thumb = mediaUrl(card.thumbPath);
  // Words written in another language open in the reader's (components/MemoryEditor.tsx), the original a tap away.
  const [kept, source] = await Promise.all([
    keptTranslations(db, [{ kind: "memory.title", id }, { kind: "memory.text", id }], lang, viewer.id),
    db
      .select({ lang: translations.sourceLang })
      .from(translations)
      .where(and(eq(translations.sourceId, id), inArray(translations.kind, ["memory.title", "memory.text"]), isNotNull(translations.sourceLang)))
      .limit(1),
  ]);
  const from = source[0]?.lang ?? null;
  const titleTr = card.title ? kept[`memory.title:${id}`] : undefined;
  const textTr = card.text ? kept[`memory.text:${id}`] : undefined;
  const translated =
    from && from !== lang && ((titleTr && titleTr !== card.title) || (textTr && textTr !== card.text)) ? { title: titleTr ?? null, text: textTr ?? null, from } : null;
  return (
    <div className="mx-auto max-w-2xl px-4 py-8 md:px-8">
      <div className="mb-6">
        <TitleRow title={t.edit.title} className="font-display text-3xl" back={{ href: `/m/${id}`, label: t.common.back }} />
      </div>
      {thumb && (
        <div className="print mb-8 w-40">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={thumb} alt="" className="w-full" />
        </div>
      )}
      <MemoryEditor
        memory={{
          id: card.id,
          kind: card.kind,
          title: card.title,
          text: card.text,
          date: { precision: card.precision, value: dateValue(card), approx: card.approx },
          personIds: card.people.map((person) => person.id),
          placeId: card.placeId,
          spot: card.spot,
          videoUrl: card.videoUrl,
          videoPath: card.videoPath,
          tags: card.tags,
          ownVoice: card.ownVoice,
        }}
        name={nameFor(settings, lang)}
        people={options.people}
        places={options.places}
        lang={lang}
        translated={translated}
      />
    </div>
  );
}
