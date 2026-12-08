import { eq, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { members, noteComments, notes } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";
import { newToken } from "@/lib/ids";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { noteWords } from "@/lib/activity";
import { replyRecipients } from "@/lib/note-replies";
import { replyEmail } from "@/lib/reply-mail";
import { mailLang } from "@/lib/seen-lang";

type Send = (to: string, subject: string, html: string) => Promise<boolean>;

/**
 * After a reply under a note is saved (app/actions.ts addNoteComment): an email to the note's writer,
 * and to the writer of the reply it answers (lib/note-replies.ts replyRecipients), each in their own
 * language, with the words and a button to the note (lib/reply-mail.ts). Only to members who have an
 * email, still come in, and kept the switch on (My settings → Emails, or the link in the email).
 * `answered`: who wrote the reply or answer this answers, if it answers one.
 */
export async function sendReplyEmails(db: Db, input: { replyId: string; answered: string | null; site: string; send: Send }): Promise<{ sent: number }> {
  const reply = (
    await db
      .select({ id: noteComments.id, noteId: noteComments.noteId, by: noteComments.memberId, text: noteComments.text, noteText: notes.text, noteWriter: notes.memberId })
      .from(noteComments)
      .innerJoin(notes, eq(notes.id, noteComments.noteId))
      .where(eq(noteComments.id, input.replyId))
      .limit(1)
  )[0];
  if (!reply?.by) return { sent: 0 };
  const to = replyRecipients({ by: reply.by, noteWriter: reply.noteWriter, answered: input.answered });
  if (to.length === 0) return { sent: 0 };
  const [settings, people] = await Promise.all([
    getSettings(db),
    db
      .select({
        id: members.id,
        name: members.name,
        names: members.names,
        email: members.email,
        lang: members.lang,
        seenLang: members.seenLang,
        token: members.newsToken,
        on: members.replyEmail,
        revokedAt: members.revokedAt,
      })
      .from(members)
      .where(inArray(members.id, [reply.by, ...to.map((one) => one.memberId)])),
  ]);
  const byId = new Map(people.map((person) => [person.id, person]));
  const writer = byId.get(reply.by);
  const fallback: Lang = isLang(settings?.defaultLang) ? settings.defaultLang : "en";
  let sent = 0;
  // One after another: a few emails at most, each through the mail service in turn.
  for (const { memberId, why } of to) {
    const person = byId.get(memberId);
    if (!person?.email || !person.on || person.revokedAt) continue;
    let token = person.token;
    if (!token) {
      token = newToken();
      await db.update(members).set({ newsToken: token }).where(eq(members.id, person.id));
    }
    const lang = mailLang(person, fallback);
    const mail = replyEmail(lang, {
      why,
      who: writer?.names?.[lang] || writer?.name || "",
      place: settings ? nameFor(settings, lang) : "",
      words: reply.text,
      note: noteWords(reply.noteText),
      // Whoever sees only the selection is sent home from the wall, and the note waits there under the same mark.
      url: `${input.site}/wall#note-${reply.noteId}`,
      offUrl: `${input.site}/news/off/${token}?what=replies`,
    });
    if (await input.send(person.email, mail.subject, mail.html).catch(() => false)) sent++;
  }
  return { sent };
}
