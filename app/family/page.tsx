import { and, asc, count, eq, gte, isNull, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { faceScans, faces, members, memories, people, sessions } from "@/lib/db/schema";
import type { Db } from "@/lib/db/client";
import { SITE_TIME_ZONE, type Lang } from "@/lib/dates";
import { mediaUrl, pageContext } from "@/lib/page";
import { activeProvider, aiEnabled, availableProviders } from "@/lib/ai";
import { faceUrl } from "@/lib/face";
import { nameFor } from "@/lib/names";
import { membersWithNothing } from "@/lib/members";
import { unclaimedCards } from "@/lib/my-card";
import { roleIn } from "@/lib/roles";
import { keptTranslations } from "@/lib/translate-run";
import { AiProviderChoice } from "@/components/AiProviderChoice";
import { AiCosts } from "@/components/AiCosts";
import { aiCostReport } from "@/lib/ai-costs";
import { FamilyAdmin } from "@/components/FamilyAdmin";
import { FounderSwitch } from "@/components/FounderSwitch";
import { InvitePhoto } from "@/components/InvitePhoto";
import { HelperForm } from "@/components/HelperForm";
import { NewsSettings } from "@/components/NewsSettings";
import { newsPreview, newsReaders } from "@/lib/news";
import { mailConfig } from "@/lib/mail";
import { RequestList } from "@/components/RequestList";
import { pendingRequests } from "@/lib/wall";
import { TitleRow } from "@/components/BackButton";
import { PageTabs } from "@/components/PageTabs";
import { UpdateNotice } from "@/components/UpdateNotice";
import { FacesSettings } from "@/components/faces/FacesSettings";
import { APP_VERSION } from "@/lib/updates";
import { Suspense } from "react";

const TABS = ["people", "requests", "place", "ai"] as const;
type Tab = (typeof TABS)[number];

/** Everyone who can come in, with their photo and who they are (in the reader's language where kept). */
async function memberRows(db: Db, lang: Lang, viewerId: string, mainLang: string) {
  const [list, devices] = await Promise.all([
    db
      .select({
        id: members.id,
        name: members.name,
        role: members.role,
        // For admins: the one address they can also sign in with (Google or an email link).
        email: members.email,
        revokedAt: members.revokedAt,
        lastSeenAt: members.lastSeenAt,
        photo: members.photo,
        picture: members.picture,
        personId: members.personId,
        relation: people.relation,
        // Their card's close-up, when they have no photo of their own (lib/face.ts).
        portrait: people.portrait,
      })
      .from(members)
      .leftJoin(people, eq(people.id, members.personId))
      .orderBy(asc(members.createdAt)),
    db.select({ memberId: sessions.memberId, n: count() }).from(sessions).groupBy(sessions.memberId),
  ]);
  const deviceCount = new Map(devices.map((row) => [row.memberId, Number(row.n)]));
  // Who added nothing at all can be removed altogether; everyone else only blocked.
  const removable = await membersWithNothing(db, list.map((row) => row.id));
  const kept = await keptTranslations(
    db,
    list.filter((row) => row.personId && row.relation?.trim()).map((row) => ({ kind: "person.relation" as const, id: row.personId! })),
    lang,
    viewerId,
  );
  return list.map((member) => ({
    id: member.id,
    name: member.name,
    role: member.role,
    email: member.email,
    revoked: !!member.revokedAt,
    lastSeen: member.lastSeenAt?.toISOString() ?? null,
    devices: deviceCount.get(member.id) ?? 0,
    face: faceUrl(member),
    personId: member.personId,
    relation:
      member.personId && member.relation
        ? (roleIn(member.relation, lang, mainLang) ?? kept[`person.relation:${member.personId}`] ?? member.relation)
        : null,
    removable: removable.has(member.id),
  }));
}

/**
 * Managing the place, in tabs across the whole width: who comes in (with their photo and who they
 * are), requests to join, who this place is for, and the AI and storage. Each tab has its own
 * address (?tab=…), so going back returns to it.
 */
export default async function FamilyPage({ searchParams }: PageProps<"/family">) {
  await requireAdmin();
  const { db, viewer, settings, lang, t } = await pageContext();
  const raw = (await searchParams).tab;
  const tab: Tab = TABS.find((name) => name === raw) ?? "people";
  const requests = await pendingRequests(db);
  const who = nameFor(settings, lang);
  const settingsForm = {
    name: settings.name,
    names: { he: settings.names?.he ?? "", de: settings.names?.de ?? "", en: settings.names?.en ?? "" },
    fullName: settings.fullName ?? "",
    born: settings.born ?? "",
    died: settings.died ?? "",
    about: settings.about ?? "",
    defaultLang: settings.defaultLang,
  };

  let content: React.ReactNode;
  if (tab === "people") {
    content = (
      <FamilyAdmin
        lang={lang}
        viewer={{ id: viewer.id, role: viewer.role }}
        who={who}
        show="members"
        settings={settingsForm}
        members={await memberRows(db, lang, viewer.id, settings.defaultLang)}
        cards={(await unclaimedCards(db))
          .map((card) => ({ id: card.id, name: nameFor(card, lang), names: [card.name, ...Object.values(card.names ?? {})].filter((one): one is string => !!one) }))
          .sort((a, b) => a.name.localeCompare(b.name, lang))}
      />
    );
  } else if (tab === "requests") {
    content = (
      <div className="mt-8">
        <RequestList
          lang={lang}
          requests={requests.map((request) => ({ ...request, createdAt: request.createdAt.toISOString() }))}
          members={await db
            .select({ id: members.id, name: members.name })
            .from(members)
            .where(and(eq(members.role, "member"), isNull(members.revokedAt)))
            .orderBy(asc(members.name))}
        />
      </div>
    );
  } else if (tab === "place") {
    const [news, readers] = await Promise.all([newsPreview(db, lang), newsReaders(db)]);
    content = (
      <>
        <FamilyAdmin lang={lang} viewer={{ id: viewer.id, role: viewer.role }} who={who} show="settings" settings={settingsForm} members={[]} />
        <InvitePhoto lang={lang} who={who} src={mediaUrl(settings.invitePhoto)} fromId={settings.invitePhotoFrom} />
        <HelperForm lang={lang} name={settings.helperName ?? ""} phone={settings.helperPhone ?? ""} />
        <NewsSettings
          lang={lang}
          who={who}
          on={settings.newsOn}
          readers={readers}
          week={news.total}
          more={news.more}
          last={settings.newsSentAt ? new Intl.DateTimeFormat(lang, { timeZone: SITE_TIME_ZONE, day: "numeric", month: "long", year: "numeric" }).format(settings.newsSentAt) : null}
          scheduled={!!process.env.CRON_SECRET}
          mail={!!mailConfig() || !process.env.VERCEL}
        />
        {viewer.role === "owner" && <FounderSwitch lang={lang} name={viewer.name} on={settings.founderPublic} />}
      </>
    );
  } else {
    const [costs, storage, [scannedPhotos], [foundFaces], [namedFaces], optedOut] = await Promise.all([
      aiCostReport(db),
      db.select({ bytes: sql<number>`coalesce(sum(${memories.bytes}), 0)` }).from(memories),
      db.select({ n: count() }).from(faceScans).where(gte(faceScans.faces, 0)),
      db.select({ n: count() }).from(faces),
      db.select({ n: count(faces.personId) }).from(faces),
      db.select({ name: people.name }).from(people).where(eq(people.faceOptOut, true)),
    ]);
    const provider = await activeProvider(db);
    content = (
      <section className="mt-8 space-y-2 text-sm text-soft">
        <h2 className="text-lg font-medium text-ink">{t.family.ai}</h2>
        {aiEnabled() && provider ? (
          <>
            <AiProviderChoice lang={lang} available={availableProviders()} active={provider} />
            <AiCosts lang={lang} report={costs} />
          </>
        ) : (
          <>
            <p>{t.family.aiOff}</p>
            {costs.allTime.calls > 0 && <AiCosts lang={lang} report={costs} />}
          </>
        )}
        <FacesSettings
          lang={lang}
          on={settings.facesOn}
          auto={settings.facesAuto}
          stats={{ photos: Number(scannedPhotos?.n ?? 0), faces: Number(foundFaces?.n ?? 0), named: Number(namedFaces?.n ?? 0) }}
          optedOut={optedOut.map((row) => row.name)}
        />
        <h2 className="pt-6 text-lg font-medium text-ink">{t.family.storage}</h2>
        <p>{t.family.storageUsed((Number(storage[0]?.bytes ?? 0) / 1_000_000).toFixed(1))}</p>
        <h2 className="pt-6 text-lg font-medium text-ink">{t.family.update.version}</h2>
        <p>{t.family.update.current(APP_VERSION)}</p>
      </section>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <TitleRow title={t.family.title} back={{ href: "/", label: t.common.back }} />

      <Suspense fallback={null}>
        <UpdateNotice lang={lang} />
      </Suspense>

      <PageTabs
        label={t.family.title}
        active={tab}
        tabs={TABS.map((name) => ({
          key: name,
          label: t.family.tabs[name],
          href: name === "people" ? "/family" : `/family?tab=${name}`,
          badge: name === "requests" ? requests.length : undefined,
        }))}
      />

      {content}
    </div>
  );
}
