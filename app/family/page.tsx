import { asc, count, sql } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { aiCalls, members, memories, sessions } from "@/lib/db/schema";
import { pageContext } from "@/lib/page";
import { activeProvider, aiEnabled, availableProviders } from "@/lib/ai";
import { AiProviderChoice } from "@/components/AiProviderChoice";
import { FamilyAdmin } from "@/components/FamilyAdmin";
import { FounderSwitch } from "@/components/FounderSwitch";
import { RequestList } from "@/components/RequestList";
import { pendingRequests } from "@/lib/wall";

export default async function FamilyPage() {
  await requireAdmin();
  const { db, viewer, settings, lang, t } = await pageContext();
  const [requests, list, devices, cost, storage] = await Promise.all([
    pendingRequests(db),
    db.select().from(members).orderBy(asc(members.createdAt)),
    db.select({ memberId: sessions.memberId, n: count() }).from(sessions).groupBy(sessions.memberId),
    db.select({ usd: sql<number>`coalesce(sum(${aiCalls.costUsd}), 0)`, n: count() }).from(aiCalls),
    db.select({ bytes: sql<number>`coalesce(sum(${memories.bytes}), 0)` }).from(memories),
  ]);
  const provider = await activeProvider(db);
  const deviceCount = new Map(devices.map((row) => [row.memberId, Number(row.n)]));

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 md:px-8">
      <h1 className="font-display text-4xl font-medium">{t.family.title}</h1>
      <div className="mt-8">
        <RequestList lang={lang} requests={requests.map((request) => ({ ...request, createdAt: request.createdAt.toISOString() }))} />
      </div>
      <FamilyAdmin
        lang={lang}
        viewer={{ id: viewer.id, role: viewer.role }}
        members={list.map((member) => ({
          id: member.id,
          name: member.name,
          role: member.role,
          revoked: !!member.revokedAt,
          lastSeen: member.lastSeenAt?.toISOString() ?? null,
          devices: deviceCount.get(member.id) ?? 0,
        }))}
        settings={{
          name: settings.name,
          names: { he: settings.names?.he ?? "", de: settings.names?.de ?? "", en: settings.names?.en ?? "" },
          fullName: settings.fullName ?? "",
          born: settings.born ?? "",
          died: settings.died ?? "",
          about: settings.about ?? "",
          defaultLang: settings.defaultLang,
        }}
      />
      {viewer.role === "owner" && <FounderSwitch lang={lang} name={viewer.name} on={settings.founderPublic} />}
      <section className="mt-12 space-y-2 border-t border-line pt-6 text-sm text-soft">
        <h2 className="font-medium text-ink">{t.family.ai}</h2>
        {aiEnabled() && provider ? (
          <>
            <AiProviderChoice lang={lang} available={availableProviders()} active={provider} />
            <p className="pt-2">{t.family.aiCost(Number(cost[0]?.usd ?? 0).toFixed(2), Number(cost[0]?.n ?? 0))}</p>
          </>
        ) : (
          <p>{t.family.aiOff}</p>
        )}
        <h2 className="pt-4 font-medium text-ink">{t.family.storage}</h2>
        <p>{t.family.storageUsed((Number(storage[0]?.bytes ?? 0) / 1_000_000).toFixed(1))}</p>
      </section>
    </div>
  );
}
