import type { MiddlewareHandler } from "hono";

import { ApiError } from "@worker/lib/errors";
import type { AppEnv } from "@worker/types";

/**
 * Admin console rate limit (PRD §7.4), one bucket for reads and writes.
 *
 * The heaviest console flow is a paged storage scan (a few dozen requests), and
 * a single operator never comes close to that in a minute. A 429 here means a
 * script, which is exactly what the limiter is for.
 */
export const adminRateLimit: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get("user");
  const limiter = c.env.RATE_LIMIT_ADMIN;
  if (!user || !limiter) return next();

  const { success } = await limiter.limit({ key: user.id });
  if (!success) {
    throw new ApiError(429, "RATE_LIMITED", "操作太频繁，请稍后再试。");
  }

  await next();
};
