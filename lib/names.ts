import type { Lang } from "@/lib/dates";

type Named = { name: string; names: Partial<Record<Lang, string>> | null };

/** The name of the person remembered, as the viewer's language writes it. */
export function nameFor(settings: Named | null | undefined, lang: Lang): string {
  if (!settings) return "";
  return settings.names?.[lang]?.trim() || settings.name;
}
