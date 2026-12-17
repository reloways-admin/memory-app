import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db/client";
import { alertAdmins } from "@/lib/alerts";
import { isPublicDemo } from "@/lib/demo";
import { sendHeartSummaries } from "@/lib/heart-send";
import { mailConfig, sendHtml } from "@/lib/mail";
import { sendNews, siteUrl } from "@/lib/news";

/**
 * The place's scheduled emails, called once a day by Vercel's schedule (vercel.json, "crons").
 * Vercel sends the project's CRON_SECRET with it; without that secret set, or with another one,
 * nothing happens.
 * - Every day: the admins' email with what came in, when an hour held it back and nothing new
 *   came after to send it (lib/alerts.ts).
 * - Every day: to whoever added or wrote something, the hearts others left on it since the day
 *   before, in one email (lib/heart-send.ts).
 * - On Sundays: the weekly email with what's new, at most once a week, and only when an admin
 *   turned it on (lib/news.ts).
 */
export const maxDuration = 300;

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
  const alerts = await alertAdmins(db, { site: await siteUrl() }).catch(() => ({ sent: 0 }));
  const hearts =
    isPublicDemo() || !mailConfig() ? { sent: 0 } : await sendHeartSummaries(db, { site: await siteUrl(), send: sendHtml }).catch(() => ({ sent: 0 }));
  const news = new Date().getUTCDay() === 0 ? await sendNews(db) : { ok: true, sent: 0, reason: "not_sunday" };
  return NextResponse.json({ news, alerts, hearts });
}
