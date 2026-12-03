import { TitleRow } from "@/components/BackButton";
import { GuessDates } from "@/components/GuessDates";
import { isAdmin } from "@/lib/auth";
import { calmWhyIn } from "@/lib/calm";
import { HelpDating, type DatingItem } from "@/components/HelpDating";
import { allPeopleAndPlaces, undatedMemories } from "@/lib/memories";
import { maybeTranslated, mediaUrl, pageContext } from "@/lib/page";

export const metadata = { title: "?" };

/**
 * "Help date them": the memories without a date, one at a time (components/HelpDating.tsx), those
 * the AI suggested a year for first; for admins, asking the AI for those suggestions (GuessDates).
 */
export default async function HelpDatingPage() {
  const { db, viewer, lang, t, settings } = await pageContext();
  const [cards, options] = await Promise.all([undatedMemories(db).then((list) => maybeTranslated(db, list, lang, true)), allPeopleAndPlaces(db)]);
  const items: DatingItem[] = cards.map((card) => ({
    id: card.id,
    picture: mediaUrl(card.fullPath ?? card.thumbPath),
    words: [card.title, card.text].filter(Boolean).join(" · "),
    needPlace: !card.placeId,
    guess: card.dateGuess ? { year: card.dateGuess, why: calmWhyIn(card.dateGuessWhy, lang) } : null,
    audio: card.kind === "audio" && card.audioPath ? { src: mediaUrl(card.audioPath)!, peaks: card.peaks, duration: card.duration, own: card.ownVoice } : null,
  }));
  // The ones the AI has a year for come first: a yes or a no is the quickest answer.
  items.sort((a, b) => Number(!!b.guess) - Number(!!a.guess));
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.know.helpTitle} back={{ href: "/undated", label: t.common.back }} />
      <p className="mt-3 max-w-2xl text-soft">{t.know.helpIntro}</p>
      {isAdmin(viewer) && <GuessDates lang={lang} />}
      <HelpDating lang={lang} items={items} places={options.places} born={settings.born ?? null} />
    </div>
  );
}
