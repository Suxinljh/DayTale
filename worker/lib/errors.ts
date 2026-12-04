import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";

import type { AppEnv } from "@worker/types";

/**
 * Every handled failure is an ApiError so the error middleware can return the
 * documented `{ error: { code, message, details } }` envelope.
 */
export class ApiError extends Error {
  constructor(
    public readonly status: ContentfulStatusCode,
    public readonly code: string,
    message: string,
    public readonly details?: unknown,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const notFound = (message = "内容不存在。") =>
  new ApiError(404, "NOT_FOUND", message);

/** Local runs may echo schema issues; production must not describe the schema. */
function isLocalDeployment(env: AppEnv["Bindings"]): boolean {
  try {
    const host = new URL(env.APP_BASE_URL).hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0";
  } catch {
    return false;
  }
}

export function errorResponse(c: Context<AppEnv>, error: ApiError) {
  const details =
    error.details !== undefined && isLocalDeployment(c.env) ? error.details : [];

  return c.json(
    {
      error: {
        code: error.code,
        message: error.message,
        details,
      },
    },
    error.status,
  );
}
