import type { z } from "zod";

import { ApiError } from "@worker/lib/errors";

export function parseBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  const result = schema.safeParse(body);
  if (!result.success) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      "Please check the submitted fields.",
      result.error.issues,
    );
  }
  return result.data;
}

export function parseJsonBody<T extends z.ZodType>(schema: T, body: unknown): z.infer<T> {
  return parseBody(schema, body);
}

export function numberFromEnv(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}
