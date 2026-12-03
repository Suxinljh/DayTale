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

export const notFound = (message = "Not found.") => new ApiError(404, "NOT_FOUND", message);

export function errorResponse(c: Context<AppEnv>, error: ApiError) {
  return c.json(
    {
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? [],
      },
    },
    error.status,
  );
}
