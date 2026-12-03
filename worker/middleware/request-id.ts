import type { MiddlewareHandler } from "hono";

import type { AppEnv } from "@worker/types";

/** Attaches a request id to every response and log line. */
export const requestId: MiddlewareHandler<AppEnv> = async (c, next) => {
  const id = c.req.header("cf-ray") ?? crypto.randomUUID();
  c.set("requestId", id);
  c.header("X-Request-Id", id);
  await next();
};
