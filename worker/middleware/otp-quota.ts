import type { MiddlewareHandler } from "hono";
import { z } from "zod";

import { createDb } from "@db/client";
import { emailTransportReady } from "@worker/lib/email";
import { ApiError } from "@worker/lib/errors";
import { checkSendQuota } from "@worker/lib/otp-quota";
import type { AppEnv } from "@worker/types";

const emailSchema = z.string().trim().email().max(254);

/**
 * Per-mailbox send quotas must run BEFORE Better Auth handles the request.
 *
 * The email-otp plugin dispatches `sendVerificationOTP` through
 * `runInBackgroundOrAwait`, so on Workers it resolves after the response is
 * already `{ success: true }` — a throw in that callback is swallowed and the
 * user would see "sent" while nothing was delivered.
 *
 * This middleware is read-only on purpose: the counters are incremented by
 * `recordSend` after a mail is delivered. Counting here would let an attacker
 * exhaust another person's quota with requests Better Auth then rejects.
 *
 * The body is read from a clone so the auth handler still receives the original.
 */
export const otpSendQuota: MiddlewareHandler<AppEnv> = async (c, next) => {
  // Failing here is visible to the user; failing inside the delivery callback
  // would be swallowed and reported as "sent".
  if (!emailTransportReady(c.env)) {
    console.error(
      JSON.stringify({
        event: "auth.otp.transport_missing",
        requestId: c.get("requestId"),
      }),
    );
    return c.json(
      { message: "邮件服务暂时不可用，请稍后再试。", code: "INTERNAL_ERROR" },
      500,
    );
  }

  let email: unknown;
  try {
    ({ email } = (await c.req.raw.clone().json()) as { email?: unknown });
  } catch {
    email = undefined;
  }

  // Only well-formed addresses are checked; junk strings must not create rows.
  const parsed = emailSchema.safeParse(email);
  if (parsed.success) {
    try {
      await checkSendQuota(c.env, createDb(c.env.DB), parsed.data);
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
