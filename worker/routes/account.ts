import { Hono } from "hono";

import { createDb } from "@db/client";
import { requestAccountDeletionSchema } from "@shared/schemas/account";
import { parseBody } from "@worker/lib/validate";
import { requireUser } from "@worker/middleware/auth";
import { businessRateLimit } from "@worker/middleware/rate-limit";
import { requestAccountDeletion } from "@worker/services/account-deletion.service";
import type { AppEnv } from "@worker/types";

export const accountRoutes = new Hono<AppEnv>();

accountRoutes.use("*", requireUser, businessRateLimit);

/**
 * Deletion is accepted immediately (no cool-off period) and finished by the
 * cron; the response only confirms that the request was recorded.
 */
accountRoutes.post("/delete", async (c) => {
  const input = parseBody(requestAccountDeletionSchema, await c.req.json());
  const db = createDb(c.env.DB);
  const user = c.get("user");
  const state = await requestAccountDeletion(c.env, db, c.req.raw.headers, user, input);
  return c.json({ data: state });
});
