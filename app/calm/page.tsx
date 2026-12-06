import { notFound } from "next/navigation";
import { asc, eq, isNull } from "drizzle-orm";
import { isAdmin } from "@/lib/auth";
import { members, memories } from "@/lib/db/schema";
import { localMemberName } from "@/lib/local-names";
import { faceUrl } from "@/lib/face";
import { cardPortrait } from "@/lib/member-face";
import { formatDate } from "@/lib/dates";
import { loadCards, type MemoryCard } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { maybeTranslated, mediaUrl, pageContext } from "@/lib/page";
import { TitleRow } from "@/components/BackButton";
import { calmWhyIn } from "@/lib/calm";
import { CalmCurate, type CurateTile } from "@/components/CalmCurate";

export const metadata = { title: "☆" };
// The AI's suggestions run one year per call from here (app/calm-actions.ts).
export const maxDuration = 300;

/**
 * The quiet selection, for admins (lib/calm.ts): whether everyone sees it first, the AI's
 * suggestions to take or leave, year by year, and what is in it now.
 */
export default async function CalmPage() {
  const { db, viewer, settings, lang, t } = await pageContext();
  if (!isAdmin(viewer)) notFound();
  const [suggested, chosen, people] = await Promise.all([
    loadCards(db, eq(memories.calm, "suggested")).then((cards) => maybeTranslated(db, cards, lang, true)),
    loadCards(db, eq(memories.calm, "in")).then((cards) => maybeTranslated(db, cards, lang, true)),
    // Everyone who can come in, for "who sees everything".
    db
      .select({ id: members.id, name: localMemberName(), role: members.role, fullView: members.fullView, photo: members.photo, picture: members.picture, portrait: cardPortrait })
      .from(members)
      .where(isNull(members.revokedAt))
      .orderBy(asc(members.createdAt)),
  ]);
  const name = nameFor(settings, lang);
  const tile = (card: MemoryCard): CurateTile => ({
    id: card.id,
    year: card.year,
    kind: card.kind,
    thumb: card.kind === "photo" || card.videoPath ? mediaUrl(card.thumbPath) : null,
    words:
      card.title?.trim() ||
      card.text.trim() ||
      card.transcript?.trim() ||
      (card.kind === "audio" ? (card.ownVoice ? t.voice.tag(name) : card.speaker ? t.voiceReview.fromWho(card.speaker) : t.voiceReview.untitled) : ""),
    date: formatDate(card, lang),
    clip: card.kind === "photo" ? mediaUrl(card.clipPath) : null,
    // The AI's why, or who shared it for everyone (waiting for an admin: lib/calm.ts).
    why: calmWhyIn(card.calmWhy, lang) ?? (card.calm === "suggested" && card.authorName ? t.calm.sharedBy(card.authorName) : null),
  });
  return (
    <div className="mx-auto max-w-5xl px-4 py-8 md:px-8">
      <TitleRow title={t.calm.title} back={{ href: "/", label: t.common.back }} />
      <p className="mt-3 max-w-2xl text-soft">{t.calm.intro}</p>
      <CalmCurate
        lang={lang}
        on={settings.calmOn}
        suggested={suggested.map(tile)}
        chosen={chosen.map(tile)}
        people={people.map((person) => ({ id: person.id, name: person.name, admin: person.role !== "member", fullView: person.fullView, face: faceUrl(person) }))}
      />
    </div>
  );
}
