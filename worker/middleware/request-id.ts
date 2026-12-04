import type { MiddlewareHandler } from "hono";

import type { AppEnv } from "@worker/types";

/** Only a plain token is echoed back; anything else gets a generated id. */
const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;

/** Attaches a request id to every response and log line. */
export const requestId: MiddlewareHandler<AppEnv> = async (c, next) => {
  const incoming = c.req.header("cf-ray");
  const id = incoming && SAFE_ID.test(incoming) ? incoming : crypto.randomUUID();

  c.set("requestId", id);
  c.header("X-Request-Id", id);
  await next();
};
