import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db/client";
import { isPublicDemo } from "@/lib/demo";
import { mailConfig, sendHtml } from "@/lib/mail";
import { siteUrl } from "@/lib/news";
import { sendWaitingReplies } from "@/lib/reply-send";

/**
 * The comments that waited for the hour (lib/reply-send.ts: at most one email an hour to each), sent
 * with the next email; called every quarter of an hour by Vercel's schedule (vercel.json, "crons")
 * with the project's CRON_SECRET, like /api/news: it lives under /api/news because the sign-in check
 * (proxy.ts) lets scheduled jobs reach only that path. Without the secret, nothing happens.
 */
export const maxDuration = 60;

function allowed(request: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = Buffer.from(request.headers.get("authorization") ?? "");
  const wanted = Buffer.from(`Bearer ${secret}`);
  return given.length === wanted.length && timingSafeEqual(given, wanted);
}

export async function GET(request: NextRequest) {
  if (!allowed(request)) return new NextResponse("Not found", { status: 404 });
  if (isPublicDemo() || !mailConfig()) return NextResponse.json({ sent: 0 });
  const result = await sendWaitingReplies(await getDb(), { site: await siteUrl(), send: sendHtml }).catch(() => ({ sent: 0 }));
  return NextResponse.json(result);
}
