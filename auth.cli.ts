import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { drizzle } from "drizzle-orm/d1";

/**
 * Config used only by the Better Auth CLI (`pnpm auth:generate`).
 * It never connects to a real database — only the schema shape is inspected.
 */
export const auth = betterAuth({
  appName: "DayTale",
  secret: "cli-only-placeholder-secret",
  database: drizzleAdapter(drizzle({} as D1Database), {
    provider: "sqlite",
    usePlural: false,
  }),
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    minPasswordLength: 8,
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
});

export default auth;
