import { NextResponse, type NextRequest } from "next/server";

/**
 * The first check of every request: without a session cookie, only the doors are open
 * (a personal link, an email link, Google's return, the first setup, the page that explains how
 * to get in, the privacy page, the app icons, the one photo chosen for emails: /p/, the weekly
 * email's own "stop getting it" link: /news/off/, and the weekly schedule, which brings Vercel's
 * CRON_SECRET: /api/news).
 * A cookie is only a first sign: every page, action and photo checks the session itself.
 */
const OPEN = ["/signin", "/setup", "/join/", "/login/", "/auth/", "/privacy", "/manifest.webmanifest", "/icon", "/apple-icon", "/icons/", "/p/", "/news/off/", "/api/news"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (OPEN.some((path) => pathname.startsWith(path))) {
    return NextResponse.next();
  }
  // Demo mode: everyone may look around (lib/demo.ts); the public demo first asks who you are, at its door.
  if (process.env.DEMO_MODE === "1" && process.env.DEMO_PUBLIC !== "1") return NextResponse.next();
  if (process.env.DEMO_MODE === "1" && (pathname === "/demo" || pathname.startsWith("/api/demo/"))) return NextResponse.next();
  if (request.cookies.has("memory_session")) return NextResponse.next();
  if (pathname.startsWith("/api/") || pathname.startsWith("/media/")) {
    return new NextResponse("Not found", { status: 404 });
  }
  // Server actions post to the page they're on; let them through to answer for themselves.
  if (request.method !== "GET" && request.method !== "HEAD") return NextResponse.next();
  return NextResponse.redirect(new URL(process.env.DEMO_MODE === "1" ? "/demo" : "/signin", request.url));
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
