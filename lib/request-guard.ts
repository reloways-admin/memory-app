import "server-only";
import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { accessRequests } from "@/lib/db/schema";
import { hashToken } from "@/lib/ids";

/**
 * Asking to come in without a link (app/actions.ts requestAccess) is open to anyone, so a bot
 * could fill the waiting list and shut real family out. Three light locks, as on the product
 * site's waitlist (site/api/waitlist.js):
 * - a field people never see (components/RequestForm.tsx): a bot that fills it is told "sent";
 * - a device whose request is still waiting is told "sent" again, with no new row (its cookie stays,
 *   so it still comes in once approved; after a "no" it may ask again);
 * - at most REQUESTS_PER_HOUR an hour from one sender (its address as Vercel gives it), kept in
 *   this server's memory. A firm limit is a Vercel Firewall rule, a separate step.
 */
export const REQUESTS_PER_HOUR = 5;
const HOUR = 60 * 60 * 1000;
/** How many senders are remembered at most, so rotating addresses cannot grow the memory. */
export const MAX_SENDERS = 5000;

type Seen = Map<string, number[]>;
const seen: Seen = new Map();

/** Who sends: Vercel's x-real-ip, else the first x-forwarded-for, else one shared "unknown". */
export function senderOf(headers: { get(name: string): string | null }): string {
  return headers.get("x-real-ip")?.trim() || headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
}

/** Counts this request for its sender; false when the sender has sent enough this hour. */
export function allowRequest(sender: string, now = Date.now(), store: Seen = seen): boolean {
  const times = (store.get(sender) ?? []).filter((at) => now - at < HOUR);
  store.delete(sender);
  if (times.length >= REQUESTS_PER_HOUR) {
    store.set(sender, times);
    return false;
  }
  times.push(now);
  // Set again, so the map's order is "least recently seen first" (the first to go below).
  store.set(sender, times);
  if (store.size > MAX_SENDERS) sweep(now, store);
  return true;
}

/** Forgets senders with nothing in the last hour; if still too many, the least recently seen. */
function sweep(now: number, store: Seen) {
  for (const [key, times] of store) {
    if (!times.some((at) => now - at < HOUR)) store.delete(key);
  }
  for (const key of store.keys()) {
    if (store.size <= MAX_SENDERS) break;
    store.delete(key);
  }
}

/** Whether this device's token (REQUEST_COOKIE) belongs to a request that is still waiting. */
export async function pendingRequest(db: Db, token: string | undefined): Promise<boolean> {
  if (!token) return false;
  const rows = await db
    .select({ id: accessRequests.id })
    .from(accessRequests)
    .where(and(eq(accessRequests.tokenHash, hashToken(token)), eq(accessRequests.status, "pending")))
    .limit(1);
  return rows.length > 0;
}
