import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Every server action can be called by its id, not only from its page, so each one checks who is
 * calling before it does anything: its first awaited line is one of
 * - requireAdmin: admins only;
 * - requireArchive: members who may see more than the selection (lib/calm-access.ts);
 * - requireMember: only the few the family uses on their own pages (a heart, a comment, adding a
 *   memory, their settings, suggesting someone to invite), listed here; each checks what it touches.
 * Only the ways in (sign-in, setup, a request to come in, the weekly email's "stop") check nothing.
 * Server actions live only in files that start with "use server", only as `export async function`.
 */
const FAMILY: Record<string, string[]> = {
  "app/actions.ts": [
    "prepareUploads", "uploadMode", "createPhotoMemories", "dropUploads", "removeFromPhoto", "confirmPhotoFaces", "createStoryOrVideo", "prepareRecording", "createRecording",
    "transcribeMemory", "saveTranscript", "fillMemory", "updateMemory", "setHidden", "deleteMemory",
    "addComment", "deleteComment", "editComment", "toggleHeart", "toggleCommentHeart", "createPerson", "aiSuggestPhotos", "aiDescribeMemory", "addNote", "editNote",
    "toggleNoteHeart", "addNoteComment", "editNoteComment", "deleteNoteComment", "toggleNoteCommentHeart",
    "updateMyName", "saveMyRelation", "skipMyRelation", "setMyPhoto", "removeMyPhoto", "translateRefs", "updateMyEmail", "nameEventQuietly",
    "suggestPerson",
  ],
  "app/calm-actions.ts": ["chooseView", "setOnlyFor", "setWhere"],
  "app/news-actions.ts": ["setMyNews", "setMyReplies", "setMyHearts"],
  "app/voice-actions.ts": ["transcribeVoice"],
  // Whoever is asked which year photos are from answers on their own page (lib/years.ts checks it is their ask).
  "app/year-actions.ts": ["saveYear", "sendYears"],
};
const OPEN: Record<string, string[]> = {
  "app/actions.ts": [
    "setLanguage", "signOut", "enterWithInvite", "setupPlace", "requestAccess", "enterApproved",
    "sendLoginLink", "sendInviteEmailLink", "enterWithEmailLink", "forgetRequest", "nameEvent",
  ],
  "app/news-actions.ts": ["newsOffByToken"],
  // The demo's door: in demo mode only, it makes this device one of the demo's members (lib/demo.ts).
  "app/demo-actions.ts": ["enterDemo"],
};

const ROOT = process.cwd();
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (name === "node_modules" || name.startsWith(".")) return [];
    return statSync(full).isDirectory() ? walk(full) : /\.(ts|tsx|js|jsx|mjs)$/.test(name) ? [full] : [];
  });
}
const sources = ["app", "components", "lib", "proxy.ts"].flatMap((place) => {
  const full = path.join(ROOT, place);
  return statSync(full).isDirectory() ? walk(full) : [full];
});
const DIRECTIVE = /^\s*["']use server["'];?\s*$/m;
/** A file whose first statement (after comments) is "use server": every export is a server action. */
const isServerFile = (source: string) => /^(?:\s*(?:\/\/[^\n]*|\/\*[\s\S]*?\*\/))*\s*["']use server["']/.test(source);
const serverFiles = sources.filter((file) => isServerFile(readFileSync(file, "utf8"))).map((file) => path.relative(ROOT, file));

/** Each exported action and the first line it waits on. */
function actions(file: string): { name: string; first: string }[] {
  const source = readFileSync(path.join(ROOT, file), "utf8");
  return [...source.matchAll(/^export async function (\w+)[\s\S]*?\n\}\n/gm)].map((match) => ({
    name: match[1],
    first: match[0].split("\n").find((line) => /\bawait\b/.test(line))?.trim() ?? "",
  }));
}
const GUARD = /^(?:const \w+ = )?await (requireAdmin|requireArchive|requireMember)\(\);$/;

describe("every server action checks who is calling", () => {
  it("finds the action files, and only those", () => {
    expect(serverFiles.sort()).toEqual(
      ["actions", "activity-actions", "calm-actions", "connect-actions", "date-guess-actions", "demo-actions", "face-actions", "find-actions", "holiday-actions", "import-actions", "link-actions", "moment-actions", "news-actions", "subject-actions", "voice-actions", "year-actions"]
        .map((name) => `app/${name}.ts`)
        .sort(),
    );
  });

  it("no action written inside a page or component", () => {
    const inline = sources.filter((file) => !isServerFile(readFileSync(file, "utf8")) && DIRECTIVE.test(readFileSync(file, "utf8")));
    expect(inline.map((file) => path.relative(ROOT, file))).toEqual([]);
  });

  for (const file of serverFiles) {
    it(file, () => {
      const source = readFileSync(path.join(ROOT, file), "utf8");
      // Only `export async function`: no action slips in as `export const`, `export { }` or a default export.
      const otherExports = source.split("\n").filter((line) => /^export\b/.test(line) && !/^export (async function|type|interface) /.test(line));
      expect(otherExports).toEqual([]);
      const wrong = actions(file).flatMap(({ name, first }) => {
        if (OPEN[file]?.includes(name)) return [];
        const guard = first.match(GUARD)?.[1];
        if (guard === "requireAdmin" || guard === "requireArchive") return [];
        if (guard === "requireMember" && FAMILY[file]?.includes(name)) return [];
        return [`${name}: ${first || "no check"}`];
      });
      expect(wrong).toEqual([]);
      // Every exported action was seen (none hidden from the check by an unusual shape).
      expect(actions(file).length).toBe((source.match(/^export async function /gm) ?? []).length);
    });
  }

  it("lists only actions that exist", () => {
    for (const [file, names] of [...Object.entries(FAMILY), ...Object.entries(OPEN)]) {
      const known = actions(file).map((action) => action.name);
      expect(names.filter((name) => !known.includes(name))).toEqual([]);
    }
  });
});
