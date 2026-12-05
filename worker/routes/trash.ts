import { Hono } from "hono";

import { createDb } from "@db/client";
import { trashRootParamsSchema } from "@shared/schemas/trash";
import { parseBody } from "@worker/lib/validate";
import { requireUser } from "@worker/middleware/auth";
import { businessRateLimit } from "@worker/middleware/rate-limit";
import {
  emptyTrash,
  listTrash,
  purgeTrashRoot,
  restoreTrashRoot,
} from "@worker/services/trash.service";
import type { AppEnv } from "@worker/types";

export const trashRoutes = new Hono<AppEnv>();

trashRoutes.use("*", requireUser, businessRateLimit);

trashRoutes.get("/", async (c) => {
  const db = createDb(c.env.DB);
  const page = await listTrash(c.env, db, c.get("user").id, {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
  });
  return c.json({
    data: page.items,
    meta: { count: page.items.length, nextCursor: page.nextCursor },
  });
});

trashRoutes.post("/empty", async (c) => {
  const db = createDb(c.env.DB);
  const result = await emptyTrash(db, c.get("user").id);
  return c.json({ data: result });
});

trashRoutes.post("/:type/:id/restore", async (c) => {
  const params = parseBody(trashRootParamsSchema, c.req.param());
  const db = createDb(c.env.DB);
  await restoreTrashRoot(c.env, db, c.get("user").id, params.type, params.id);
  return c.json({ data: { id: params.id, restored: true } });
});

trashRoutes.delete("/:type/:id", async (c) => {
  const params = parseBody(trashRootParamsSchema, c.req.param());
  const db = createDb(c.env.DB);
  await purgeTrashRoot(db, c.get("user").id, params.type, params.id);
  return c.json({ data: { id: params.id, purged: true } });
});
