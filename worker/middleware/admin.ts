import type { MiddlewareHandler } from "hono";

import { ApiError, notFound } from "@worker/lib/errors";
import type { AppEnv } from "@worker/types";

/**
 * Admin console gate (Admin Console PRD §7.2). Runs after `requireUser`.
 *
 * A signed-in non-admin gets 404, not 403: the console routes live on their own
 * host and the whole product avoids confirming that a resource exists to
 * someone who may not see it. Cloudflare Access already filters the host, so
 * this only has to hold when that outer layer is misconfigured.
 */
export const requireAdmin: MiddlewareHandler<AppEnv> = async (c, next) => {
  const user = c.get("user");
  if (!user) {
    throw new ApiError(401, "UNAUTHENTICATED", "请先登录。");
  }

  if (user.role !== "admin") {
    throw notFound();
  }

  await next();
};
