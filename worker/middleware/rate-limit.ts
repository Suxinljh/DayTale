import type { MiddlewareHandler } from "hono";

import { ApiError } from "@worker/lib/errors";
import type { AppEnv } from "@worker/types";

/**
 * Per-user rate limiting for the business API.
 *
 * Counters live in the edge rate limiter (`ratelimits` binding) rather than D1:
 * a D1 counter would add two queries to every request just to protect itself,
 * and the limiter is per-colo, which is enough to stop scripted abuse.
 *
 * Runs after `requireUser`, because the key is the verified user id — keying on
 * IP would let one browser on a shared network starve another account.
 */
export const businessRateLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get("user");
  if (!user) return next();

  const isRead = c.req.method === "GET" || c.req.method === "HEAD";
  const isUploadIntent = c.req.path.endsWith("/upload-intents");

  // Upload intents mint up to 60 presigned URLs and 30 rows per call, so they
  // get their own, much tighter bucket.
  const limiter = isUploadIntent
    ? c.env.RATE_LIMIT_UPLOAD
    : isRead
      ? c.env.RATE_LIMIT_READ
      : c.env.RATE_LIMIT_WRITE;

  if (!limiter) return next();

  const { success } = await limiter.limit({ key: user.id });
  if (!success) {
    throw new ApiError(429, "RATE_LIMITED", "操作太频繁，请稍后再试。");
  }

  await next();
};
