/**
 * Fills a place with the demo (demo/content.ts and demo/photos/): `npm run demo` does it in its
 * own local folders (data/demo) and opens the app there. It writes only into an empty place;
 * a place that already has content is left alone. The rows and files are written by
 * lib/demo-seed.ts, the same code the public demo uses for its hourly reset (lib/demo-reset.ts).
 * Online (DATABASE_URL and BLOB_READ_WRITE_TOKEN set) the same script fills a hosted demo.
 */
import { getDb } from "../lib/db/client";
import { members } from "../lib/db/schema";
import { demoFilesKey, seedDemo, storeDemoFiles } from "../lib/demo-seed";
import { demoState } from "../lib/db/schema";

async function main() {
  const db = await getDb();
  const existing = await db.select({ id: members.id }).from(members).limit(1);
  if (existing.length > 0) {
    console.log("demo: this place already has content; nothing changed.");
    return;
  }
  const bytes = await storeDemoFiles();
  const { memories } = await seedDemo(db);
  await db.insert(demoState).values({ id: 1, resetAt: new Date(), filesKey: demoFilesKey() }).onConflictDoNothing();
  console.log(`demo: ${memories} memories are in (${Math.round(bytes / 1024 / 1024)} MB of files).`);
}

main().catch((error: unknown) => {
  console.error("demo: failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
