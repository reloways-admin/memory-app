/**
 * Reading a shared Google Photos album (a link made with "Share" → "Create link"). Google has
 * no public API for these links, so the album page itself is read: it lists each item's id, its
 * image address on lh3.googleusercontent.com, its size and its time in milliseconds. If Google
 * changes the page, `parseAlbumHtml` finds nothing and the app says so; nothing breaks.
 * Only Google's own addresses are ever fetched.
 */
export type AlbumItem = {
  id: string;
  /** The image address without size; add "=w2048-h2048" etc. */
  baseUrl: string;
  width: number;
  height: number;
  /** When the photo was taken, as Google keeps it (milliseconds), or null. */
  takenAt: number | null;
};

export type Album = { title: string | null; items: AlbumItem[] };

const ALBUM_HOSTS = new Set(["photos.app.goo.gl", "photos.google.com", "goo.gl"]);

export function isGoogleAlbumUrl(value: string): boolean {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:") return false;
    if (!ALBUM_HOSTS.has(url.hostname)) return false;
    if (url.hostname === "photos.google.com") return url.pathname.startsWith("/share/");
    if (url.hostname === "goo.gl") return url.pathname.startsWith("/photos/");
    return url.pathname.length > 1;
  } catch {
    return false;
  }
}

/** An image address we may download: Google's photo servers only, https only. */
export function isGoogleImageUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" && /^lh\d\.googleusercontent\.com$/.test(url.hostname);
  } catch {
    return false;
  }
}

/** The image address at a size (Google resizes on its side; the camera's data isn't kept). */
export function sized(baseUrl: string, max: number): string {
  return `${baseUrl}=w${max}-h${max}`;
}

// ["AF1Qip…",["https://lh3.googleusercontent.com/…",4032,3024, … ],1563532800000, …
// The rest of the image array may hold small arrays of its own ([1]): skipped one level deep.
const ITEM = /\["(AF1Qip[\w-]{10,})",\["(https:\/\/lh\d\.googleusercontent\.com\/[^"\\]+)",(\d{2,5}),(\d{2,5})(?:[^[\]]|\[[^[\]]*\])*\](?:,(\d{12,14}))?/g;

export function parseAlbumHtml(html: string): Album {
  const items: AlbumItem[] = [];
  const seen = new Set<string>();
  for (const match of html.matchAll(ITEM)) {
    const [, id, baseUrl, width, height, time] = match;
    if (seen.has(id) || !isGoogleImageUrl(baseUrl)) continue;
    seen.add(id);
    const takenAt = time ? Number(time) : null;
    items.push({
      id,
      baseUrl,
      width: Number(width),
      height: Number(height),
      // A time before 1900 or in the future is not a real one.
      takenAt: takenAt && takenAt > -2208988800000 && takenAt < Date.now() + 86_400_000 ? takenAt : null,
    });
  }
  const title = /<meta property="og:title" content="([^"]*)"/.exec(html)?.[1] ?? null;
  return { title: title ? decodeEntities(title) : null, items };
}

function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Fetches and reads the album page. Follows Google's short link, and only Google's. */
export async function fetchAlbum(link: string): Promise<Album> {
  if (!isGoogleAlbumUrl(link)) throw new Error("not-an-album");
  let url = link.trim();
  for (let hop = 0; hop < 5; hop++) {
    const response = await fetch(url, {
      redirect: "manual",
      headers: { "user-agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130 Safari/537.36", "accept-language": "en" },
      signal: AbortSignal.timeout(20_000),
    });
    const next = response.headers.get("location");
    if (response.status >= 300 && response.status < 400 && next) {
      const target = new URL(next, url).toString();
      if (!isGoogleAlbumUrl(target)) throw new Error("not-an-album");
      url = target;
      continue;
    }
    if (!response.ok) throw new Error(`album-${response.status}`);
    return parseAlbumHtml(await response.text());
  }
  throw new Error("too-many-redirects");
}

/** The day a photo was taken, from Google's time (read in UTC). */
export function dayOf(takenAt: number): { date: string; clock: string } {
  const iso = new Date(takenAt).toISOString();
  return { date: iso.slice(0, 10), clock: iso.slice(0, 19) };
}
