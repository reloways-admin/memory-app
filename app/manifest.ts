import type { MetadataRoute } from "next";
import { connection } from "next/server";
import { getDb } from "@/lib/db/client";
import { getSettings } from "@/lib/memories";
import { DEFAULT_LANG, messagesFor } from "@/lib/i18n";
import { isLang } from "@/lib/i18n/messages";
import { nameFor } from "@/lib/names";

/** What a phone needs to keep the app on its home screen and open it like an app. */
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  // Read on each request, so the phone shows the name the family gave this place.
  await connection();
  let name = "";
  let lang: string = DEFAULT_LANG;
  try {
    const settings = await getSettings(await getDb());
    lang = settings?.defaultLang ?? DEFAULT_LANG;
    name = nameFor(settings, isLang(lang) ? lang : DEFAULT_LANG);
  } catch {
    // Before setup, or while building: a neutral name.
  }
  const t = messagesFor(isLang(lang) ? lang : DEFAULT_LANG);
  return {
    name: name || t.app.defaultName,
    short_name: name || t.app.defaultName,
    description: t.app.subtitle,
    lang,
    dir: t.dir,
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#14110d",
    theme_color: "#14110d",
    icons: [
      { src: "/icons/192", sizes: "192x192", type: "image/png" },
      { src: "/icons/512", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
