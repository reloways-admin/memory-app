import type { Lang } from "@/lib/dates";

/**
 * The first of this site's languages the browser asks for (its Accept-Language header, in the
 * order and weight it gives): a phone set to Hebrew gets Hebrew. Old Hebrew is "iw". Null when it
 * asks for none of them.
 */
export function browserLang(header: string | null | undefined): Lang | null {
  if (!header) return null;
  const asked = header
    .split(",")
    .map((part, index) => {
      const [tag, ...params] = part.trim().toLowerCase().split(";");
      const q = Number(params.find((param) => param.trim().startsWith("q="))?.trim().slice(2) ?? 1);
      return { base: tag.split("-")[0], q: Number.isFinite(q) ? q : 0, index };
    })
    .filter((entry) => entry.base && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index);
  for (const { base } of asked) {
    if (base === "he" || base === "iw") return "he";
    if (base === "de") return "de";
    if (base === "en") return "en";
  }
  return null;
}
