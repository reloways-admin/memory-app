import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db/client";
import { sendNews } from "@/lib/news";

/**
 * The weekly email with what's new, called by Vercel's schedule (vercel.json, "crons"). Vercel
 * sends the project's CRON_SECRET with it; without that secret set, or with another one, nothing
 * happens. It goes out at most once a week, and only when an admin turned it on (lib/news.ts).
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
  const result = await sendNews(await getDb());
  return NextResponse.json(result);
}
