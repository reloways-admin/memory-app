import { defineConfig } from "drizzle-kit";

// Only used to generate SQL migrations from lib/db/schema.ts (npm run db:generate).
// Migrations are applied by lib/db/client.ts (local) and scripts/migrate.ts (Neon).
export default defineConfig({
  dialect: "postgresql",
  schema: "./lib/db/schema.ts",
  out: "./drizzle",
});
