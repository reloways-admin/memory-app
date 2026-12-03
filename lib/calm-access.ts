import "server-only";
import { count, eq } from "drizzle-orm";
import { isAdmin, type Viewer } from "@/lib/auth";
import type { Db } from "@/lib/db/client";
import { members, memories, type Settings } from "@/lib/db/schema";
import type { CalmAccess } from "@/lib/calm";

/**
 * Whether the quiet selection is on and has something in it, and what this viewer may see
 * (lib/calm.ts: an admin, someone let see everything, or the family). Two small reads, only while
 * the place has the selection on, or for an admin: an admin may look at it before it is on
 * (`preview`: only they see it, as everyone invited will once it is on).
 */
export async function calmState(
  db: Db,
  settings: Pick<Settings, "calmOn"> | null,
  viewer: Viewer,
): Promise<{ ready: boolean; access: CalmAccess; preview: boolean }> {
  const admin = isAdmin(viewer);
  if (!settings?.calmOn && !admin) return { ready: false, access: "family", preview: false };
  const [chosen, me] = await Promise.all([
    db.select({ n: count() }).from(memories).where(eq(memories.calm, "in")),
    admin ? Promise.resolve([]) : db.select({ fullView: members.fullView }).from(members).where(eq(members.id, viewer.id)).limit(1),
  ]);
  const any = Number(chosen[0]?.n ?? 0) > 0;
  return { ready: any, access: admin ? "admin" : me[0]?.fullView ? "full" : "family", preview: admin && !settings?.calmOn && any };
}
