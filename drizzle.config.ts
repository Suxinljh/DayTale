import { defineConfig } from "drizzle-kit";

/**
 * Drizzle only generates SQL migrations here. Applying them to D1 is done with
 * Wrangler (`pnpm db:migrate:local` / `pnpm db:migrate:remote`) so that local and
 * remote environments use the same migration history.
 */
export default defineConfig({
  dialect: "sqlite",
  schema: ["./db/schema.ts", "./db/auth-schema.ts"],
  out: "./db/migrations",
  strict: true,
  verbose: true,
  casing: "snake_case",
});
