import type { Metadata, Viewport } from "next";
import { Google_Sans } from "next/font/google";
import { currentMember } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { viewerFace } from "@/lib/member-face";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { Shell } from "@/components/Shell";
import { isDemo, isPublicDemo, roleOf } from "@/lib/demo";
import { nameFor } from "@/lib/names";
import { isAdmin } from "@/lib/auth";
import { pendingRequestCount } from "@/lib/wall";
import { count, eq } from "drizzle-orm";
import { inbox, voiceInbox, momentInbox, linkInbox, eventInbox, members } from "@/lib/db/schema";
import "./globals.css";
import { cookies } from "next/headers";
import { THEME_COOKIE, themeOf } from "@/lib/theme";
import { seesCalm, VIEW_COOKIE } from "@/lib/calm";
import { calmState } from "@/lib/calm-access";
import { ScrollArrows } from "@/components/ScrollArrows";
import { unseenActivity } from "@/lib/activity";

// One family for everything: Google Sans (Hebrew and Latin), from Google Fonts, served by the app.
const googleSans = Google_Sans({
  variable: "--font-google-sans",
  subsets: ["hebrew", "latin", "latin-ext"],
  style: "normal",
  adjustFontFallback: false,
  fallback: ["system-ui", "sans-serif"],
});

async function placeInfo() {
  try {
    const db = await getDb();
    const [settings, viewer] = await Promise.all([getSettings(db), currentMember()]);
    const pending = viewer && isAdmin(viewer) ? await pendingRequestCount(db) : 0;
    // Photos and voice messages this member brought in that still wait for them (shown on every page until done).
    const waiting = viewer
      ? (await Promise.all([
          db.select({ n: count() }).from(inbox).where(eq(inbox.ownerId, viewer.id)),
          db.select({ n: count() }).from(voiceInbox).where(eq(voiceInbox.ownerId, viewer.id)),
          db.select({ n: count() }).from(momentInbox).where(eq(momentInbox.ownerId, viewer.id)),
          db.select({ n: count() }).from(linkInbox).where(eq(linkInbox.ownerId, viewer.id)),
          db.select({ n: count() }).from(eventInbox).where(eq(eventInbox.ownerId, viewer.id)),
        ])).reduce((sum, rows) => sum + Number(rows[0]?.n ?? 0), 0)
      : 0;
    // The quiet selection (lib/calm.ts): on with something in it, and what this viewer may see.
    const calm = viewer ? await calmState(db, settings, viewer) : { ready: false, access: "family" as const, preview: false };
    // Their picture in the header: their own, Google's, else their card's close-up (lib/member-face.ts).
    const face = viewer ? await viewerFace(db, viewer) : null;
    // For admins: what others did since they last opened "Updates" (lib/activity.ts), a number on the bell.
    const news =
      viewer && isAdmin(viewer)
        ? await unseenActivity(db, viewer, (await db.select({ at: members.updatesSeenAt }).from(members).where(eq(members.id, viewer.id)).limit(1))[0]?.at ?? null)
        : 0;
    return { settings, viewer, pending, waiting, calm, face, news };
  } catch {
    return { settings: null, viewer: null, pending: 0, waiting: 0, calm: { ready: false, access: "family" as const, preview: false }, face: null, news: 0 };
  }
}

export async function generateMetadata(): Promise<Metadata> {
  const { settings, viewer } = await placeInfo();
  const lang = await viewerLang(viewer?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  const name = nameFor(settings, lang) || t.app.defaultName;
  return {
    title: { default: name, template: `%s · ${name}` },
    description: t.app.subtitle,
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, title: name, statusBarStyle: "default" },
  };
}

/** The phone's bar above the page in the page's colour: light unless dark was chosen (lib/theme.ts). */
export async function generateViewport(): Promise<Viewport> {
  const theme = themeOf((await cookies()).get(THEME_COOKIE)?.value);
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: theme === "dark" ? "#0b0b0c" : "#f7f7f5",
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { settings, viewer, pending, waiting, calm: calmInfo, face, news } = await placeInfo();
  const lang = await viewerLang(viewer?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  // In the quiet selection the frame is quiet too: no menu of sections, no lists to work through (lib/calm.ts).
  const calm = !!viewer && seesCalm(calmInfo.ready, calmInfo.access, (await cookies()).get(VIEW_COOKIE)?.value);
  // Light unless this device chose dark (components/ThemeSwitch.tsx).
  const theme = themeOf((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang={lang} dir={t.dir} data-theme={theme} className={googleSans.variable}>
      <body className="bg-paper text-ink antialiased">
        {viewer && settings ? (
          <Shell t={t} lang={lang} theme={theme} calm={calm} calmReady={calmInfo.ready} canLeave={calmInfo.access !== "family"} name={nameFor(settings, lang)} viewer={viewer} face={face} pendingRequests={pending} waiting={waiting} news={news} demo={isDemo()} demoRole={isPublicDemo() ? roleOf(viewer.id) : null}>
            {children}
            <ScrollArrows labels={{ top: t.common.toTop, end: t.common.toEnd }} />
          </Shell>
        ) : (
          <main className="mx-auto min-h-dvh max-w-xl px-6 py-16">{children}</main>
        )}
      </body>
    </html>
  );
}
