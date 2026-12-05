import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { admin, emailOTP } from "better-auth/plugins";
import { drizzle } from "drizzle-orm/d1";

/**
 * Config used only by the Better Auth CLI (`pnpm auth:generate`).
 * It never connects to a real database — only the schema shape is inspected.
 *
 * Keep the schema-relevant options in sync with `worker/auth/auth.ts`:
 * the CLI cannot resolve the `@worker` / `@db` path aliases, so the real
 * config is not importable here.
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
  plugins: [
    admin({
      defaultRole: "user",
      adminRoles: ["admin"],
    }),
    emailOTP({
      otpLength: 6,
      expiresIn: 60 * 10,
      allowedAttempts: 5,
      storeOTP: "hashed",
      resendStrategy: "rotate",
      sendVerificationOTP: async () => {},
    }),
  ],
  rateLimit: {
    enabled: true,
    // Database storage is what adds the `rateLimit` table to the schema.
    storage: "database",
  },
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
});

export default auth;
