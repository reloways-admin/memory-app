"use server";

import { refresh } from "next/cache";
import { eq } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { members } from "@/lib/db/schema";

/** An admin opened "Updates" (app/activity): what came before now is no longer new, and the bell clears. */
export async function markActivitySeen(): Promise<{ ok: boolean }> {
  const viewer = await requireAdmin();
  const db = await getDb();
  await db.update(members).set({ updatesSeenAt: new Date() }).where(eq(members.id, viewer.id));
  refresh();
  return { ok: true };
}
