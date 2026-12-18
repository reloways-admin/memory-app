import "server-only";
import { and, isNotNull } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { inbox, memories } from "@/lib/db/schema";
import { visibleWhere } from "@/lib/calm-access";
import type { Reach } from "@/lib/calm";
import { isDuplicate, isMeaningful } from "@/lib/import/phash";

const HASH = /^[0-9a-f]{16}$/;
/** How many marks one question may carry (a few per photo, sent a batch at a time). */
export const MAX_MARKS = 5000;

/**
 * Which of these fingerprints (lib/import/phash.ts) are already here, near enough to count as
 * the same photo: a photo this viewer may see, or one waiting in anyone's "To review" (so two
 * members bringing the same album do not bring it twice). The fingerprints themselves never go to
 * the browser: it sends the marks of the photos it is about to bring, and hears back which of
 * those are copies (components/import/bring-photos.ts).
 */
export async function knownMarks(db: Db, reach: Reach, marks: readonly string[]): Promise<string[]> {
  const asked = [...new Set(marks)].filter((mark) => HASH.test(mark) && isMeaningful(mark));
  if (asked.length === 0) return [];
  const [kept, waiting] = await Promise.all([
    // Only photos they may see: a photo hidden from the family is not even said to be here.
    db.select({ phash: memories.phash }).from(memories).where(and(isNotNull(memories.phash), visibleWhere(reach))),
    db.select({ phash: inbox.phash }).from(inbox).where(isNotNull(inbox.phash)),
  ]);
  const known = [...kept, ...waiting].map((row) => row.phash!).filter((hash) => HASH.test(hash));
  return asked.filter((mark) => isDuplicate(mark, known));
}
