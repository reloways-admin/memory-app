/**
 * Videos stay where they already are (YouTube, Vimeo, Google Drive) and play here through the
 * provider's own player. Only links the app knows are accepted, so a page never embeds an
 * unknown site.
 */
export type VideoLink = {
  provider: "youtube" | "vimeo" | "drive";
  id: string;
  /** The player address for an iframe. */
  embedUrl: string;
  /** A still picture, where the provider gives one without a key. */
  thumbUrl: string | null;
};

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

export function parseVideoUrl(input: string | null | undefined): VideoLink | null {
  const raw = (input ?? "").trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.startsWith("http") ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  const host = url.hostname.replace(/^www\./, "").replace(/^m\./, "");

  let youtubeId: string | null = null;
  if (host === "youtu.be") youtubeId = url.pathname.slice(1).split("/")[0];
  if (host === "youtube.com" || host === "youtube-nocookie.com" || host === "music.youtube.com") {
    if (url.pathname === "/watch") youtubeId = url.searchParams.get("v");
    const parts = url.pathname.split("/").filter(Boolean);
    if (["shorts", "embed", "live", "v"].includes(parts[0] ?? "")) youtubeId = parts[1] ?? null;
  }
  if (youtubeId !== null) {
    if (!YOUTUBE_ID.test(youtubeId)) return null;
    return {
      provider: "youtube",
      id: youtubeId,
      embedUrl: `https://www.youtube-nocookie.com/embed/${youtubeId}?rel=0`,
      thumbUrl: `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
    };
  }

  if (host === "vimeo.com" || host === "player.vimeo.com") {
    const parts = url.pathname.split("/").filter(Boolean);
    const id = parts.find((part) => /^\d{5,12}$/.test(part));
    if (!id) return null;
    // An unlisted video's link carries its hash after the id: vimeo.com/123456/abcdef.
    const after = parts[parts.indexOf(id) + 1];
    const hash = url.searchParams.get("h") ?? (after && /^[a-f0-9]{6,20}$/.test(after) ? after : null);
    return {
      provider: "vimeo",
      id,
      embedUrl: `https://player.vimeo.com/video/${id}${hash ? `?h=${hash}` : ""}`,
      thumbUrl: null,
    };
  }

  if (host === "drive.google.com") {
    const fromPath = /\/file\/d\/([A-Za-z0-9_-]{10,})/.exec(url.pathname)?.[1];
    const id = fromPath ?? url.searchParams.get("id");
    if (!id || !/^[A-Za-z0-9_-]{10,}$/.test(id)) return null;
    return { provider: "drive", id, embedUrl: `https://drive.google.com/file/d/${id}/preview`, thumbUrl: null };
  }
  return null;
}
