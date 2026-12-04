import type { MiddlewareHandler } from "hono";

import { createDb } from "@db/client";
import { ApiError } from "@worker/lib/errors";
import { enforceSendQuota } from "@worker/lib/otp-quota";
import type { AppEnv } from "@worker/types";

/**
 * Per-mailbox send quotas must run BEFORE Better Auth handles the request.
 *
 * The email-otp plugin dispatches `sendVerificationOTP` through
 * `runInBackgroundOrAwait`, so on Workers it resolves after the response is
 * already `{ success: true }` — a throw in that callback is swallowed and the
 * user would see "sent" while nothing was delivered.
 *
 * The body is read from a clone so the auth handler still receives the original.
 */
export const otpSendQuota: MiddlewareHandler<AppEnv> = async (c, next) => {
  let email: unknown;
  try {
    ({ email } = (await c.req.raw.clone().json()) as { email?: unknown });
  } catch {
    email = undefined;
  }

  if (typeof email === "string" && email.length > 0) {
    try {
      await enforceSendQuota(createDb(c.env.DB), email);
    } catch (error) {
      if (error instanceof ApiError) {
        // Better Auth's client reads `{ message, code }`, not our API envelope.
        return c.json({ message: error.message, code: error.code }, 429);
      }
      throw error;
    }
  }

  await next();
};
