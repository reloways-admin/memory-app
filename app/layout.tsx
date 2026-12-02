import type { Metadata, Viewport } from "next";
import { Google_Sans } from "next/font/google";
import { currentMember } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { messagesFor, viewerLang } from "@/lib/i18n";
import { getSettings } from "@/lib/memories";
import { Shell } from "@/components/Shell";
import { isDemo } from "@/lib/demo";
import { nameFor } from "@/lib/names";
import { isAdmin } from "@/lib/auth";
import { pendingRequestCount } from "@/lib/wall";
import { count, eq } from "drizzle-orm";
import { inbox, voiceInbox, momentInbox, linkInbox, eventInbox } from "@/lib/db/schema";
import "./globals.css";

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
    return { settings, viewer, pending, waiting };
  } catch {
    return { settings: null, viewer: null, pending: 0, waiting: 0 };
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

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f7f5" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0c" },
  ],
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const { settings, viewer, pending, waiting } = await placeInfo();
  const lang = await viewerLang(viewer?.lang, settings?.defaultLang);
  const t = messagesFor(lang);
  return (
    <html lang={lang} dir={t.dir} className={googleSans.variable}>
      <body className="bg-paper text-ink antialiased">
        {viewer && settings ? (
          <Shell t={t} lang={lang} name={nameFor(settings, lang)} viewer={viewer} pendingRequests={pending} waiting={waiting} demo={isDemo()}>
            {children}
          </Shell>
        ) : (
          <main className="mx-auto min-h-dvh max-w-xl px-6 py-16">{children}</main>
        )}
      </body>
    </html>
  );
}
