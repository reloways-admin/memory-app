import { cache } from "react";
import { sql, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import type { Lang } from "@/lib/dates";
import { members, people, places } from "@/lib/db/schema";

/**
 * People and places have a name as the family wrote it (`name`) and, in `names`, as each language
 * writes it: Lübeck, ליבק; Lena, לנה (filled in by the AI, lib/translate-run.ts namesLater, and
 * fixable by hand). A page tells this module the reader's language once (lib/page.ts pageContext),
 * and the queries in lib/memories then read names in that language. Outside a page (server
 * actions, tests) names stay as written.
 */
const current = cache((): { lang: Lang | null } => ({ lang: null }));

export function setNamesLang(lang: Lang): void {
  current().lang = lang;
}

/** SQL: the name in this page's language, else as written. */
export function localName(table: typeof people | typeof places): SQL<string> {
  const lang = current().lang;
  return lang ? sql<string>`coalesce(nullif(${table.names} ->> ${lang}, ''), ${table.name})` : sql<string>`${table.name}`;
}

/**
 * SQL: a member's name (whoever wrote a note, a memory, a comment) in this page's language (or
 * `lang`), else as written; of `members`, or of another name for it in the query (an alias).
 */
export function localMemberName(lang: Lang | null = current().lang, of: { name: PgColumn; names: PgColumn } = members): SQL<string> {
  return lang ? sql<string>`coalesce(nullif(${of.names} ->> ${lang}, ''), ${of.name})` : sql<string>`${of.name}`;
}
