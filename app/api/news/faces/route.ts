import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db/client";
import { scanFaces } from "@/lib/face-job";
import { sweepFaces } from "@/lib/face-sweep";

/**
 * Looking for faces on the photos nobody has looked at yet (lib/face-job.ts), then, when something
 * changed, the pass over all faces (lib/face-sweep.ts); called every ten minutes by Vercel's schedule (vercel.json, "crons") with the project's CRON_SECRET, like
 * /api/news: it lives under /api/news because the sign-in check (proxy.ts) lets scheduled jobs
 * reach only that path. Without the secret, or with faces off for the place, nothing happens.
 */
export const maxDuration = 300;

/** Looking stops after this long, leaving time to save the last photo and for the pass over all faces. */
const BUDGET_MS = 240_000;
/** The pass over all faces takes a few seconds; it waits for the next run when less is left than this. */
const SWEEP_LATEST_MS = 270_000;

function allowed(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function GET(request: NextRequest) {
  if (!allowed(request)) return new NextResponse("Not found", { status: 404 });
  const db = await getDb();
  const start = Date.now();
  const result = await scanFaces(db, BUDGET_MS, async (file) => (await import("@/lib/face-server")).facesIn(file));
  const sweep = !result.off && Date.now() - start < SWEEP_LATEST_MS ? await sweepFaces(db) : null;
  return NextResponse.json({ ...result, sweep });
}
