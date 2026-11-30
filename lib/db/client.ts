import { mkdirSync, readdirSync } from "node:fs";
import path from "node:path";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import * as schema from "./schema";

/** One type for both drivers: PGlite on your own computer, Neon (serverless Postgres) online. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export const MIGRATIONS_FOLDER = path.join(process.cwd(), "drizzle");

const cache = globalThis as unknown as { __memoryDb?: Promise<Db>; __memoryMigrations?: number };

/** How many migrations there are on disk (to notice a new one while the local app runs). */
function migrationCount(): number {
  try {
    return readdirSync(MIGRATIONS_FOLDER).filter((file) => file.endsWith(".sql")).length;
  } catch {
    return 0;
  }
}

/**
 * The app's database, opened once per server process (and kept across hot reloads).
 * DATABASE_URL set: Neon. Its migrations run at build time (scripts/migrate.ts).
 * Not set: a local Postgres in data/pglite, migrated on first use. Not allowed on Vercel.
 */
export function getDb(): Promise<Db> {
  // Locally, a migration added while the app runs is applied on the next request: the open
  // database would otherwise miss the new columns until a restart.
  if (!process.env.DATABASE_URL && process.env.NODE_ENV === "development" && cache.__memoryDb) {
    const count = migrationCount();
    if (cache.__memoryMigrations !== undefined && count !== cache.__memoryMigrations) {
      cache.__memoryMigrations = count;
      const open = cache.__memoryDb;
      cache.__memoryDb = open.then(async (db) => {
        const { migrate } = await import("drizzle-orm/pglite/migrator");
        await migrate(db as never, { migrationsFolder: MIGRATIONS_FOLDER });
        return db;
      });
    }
  }
  cache.__memoryMigrations ??= migrationCount();
  cache.__memoryDb ??= connect().catch((error: unknown) => {
    cache.__memoryDb = undefined;
    throw error;
  });
  return cache.__memoryDb;
}

async function connect(): Promise<Db> {
  // A page built in advance must not read the data: the running app may hold data/pglite.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    throw new Error("The database is not opened while building. A page that reads it must render on each request.");
  }
  const url = process.env.DATABASE_URL;
  if (url) return connectNeon(url);
  if (process.env.VERCEL) {
    throw new Error("DATABASE_URL is not set. On Vercel the app needs a hosted Postgres (see README).");
  }
  const dataDir = process.env.PGLITE_DIR ?? path.join(process.cwd(), "data", "pglite");
  return openLocalDb(dataDir);
}

export async function connectNeon(url: string): Promise<Db> {
  const { neon } = await import("@neondatabase/serverless");
  const { drizzle } = await import("drizzle-orm/neon-http");
  return drizzle({ client: neon(url), schema }) as unknown as Db;
}

/** A local Postgres (PGlite), migrated to the latest schema. `undefined` = in memory (tests). */
export async function openLocalDb(dataDir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  const { migrate } = await import("drizzle-orm/pglite/migrator");
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const db = drizzle({ client: new PGlite(dataDir), schema });
  await migrate(db, { migrationsFolder: MIGRATIONS_FOLDER });
  return db as unknown as Db;
}
