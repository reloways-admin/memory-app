/**
 * Applies the SQL migrations in drizzle/ to the hosted database (Neon).
 * Runs before `next build` (npm run build), so a deploy never serves an old schema.
 * Without DATABASE_URL it does nothing: the local database migrates itself on first use.
 */
import { MIGRATIONS_FOLDER } from "../lib/db/client";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    if (process.env.VERCEL) {
      console.error(
        "migrate: DATABASE_URL is not set. In the Vercel project's Storage tab add a Neon database and a private Blob store, then Redeploy (see README).",
      );
      process.exit(1);
    }
    console.log("migrate: no DATABASE_URL, skipped (the local database migrates on first use).");
    return;
  }
  const { neon } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-http");
  const { migrate } = await import("drizzle-orm/neon-http/migrator");
  await migrate(drizzle({ client: neon(url) }), { migrationsFolder: MIGRATIONS_FOLDER });
  console.log("migrate: the hosted database is up to date.");
}

main().catch((error: unknown) => {
  // Never print the connection string: only the error's message.
  console.error("migrate: failed:", error instanceof Error ? error.message : "unknown error");
  process.exit(1);
});
