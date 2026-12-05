import { Hono } from "hono";

import { createDb } from "@db/client";
import { uploadIntentsSchema } from "@shared/schemas/asset";
import { updateMomentSchema } from "@shared/schemas/moment";
import { parseBody } from "@worker/lib/validate";
import { requireUser } from "@worker/middleware/auth";
import { businessRateLimit } from "@worker/middleware/rate-limit";
import {
  deleteMoment,
  getMoment,
  publishMoment,
  updateMoment,
} from "@worker/services/moment.service";
import { createUploadIntents, listMomentAssets } from "@worker/services/photo.service";
import type { AppEnv } from "@worker/types";

export const momentRoutes = new Hono<AppEnv>();

momentRoutes.use("*", requireUser, businessRateLimit);

momentRoutes.get("/:momentId", async (c) => {
  const db = createDb(c.env.DB);
  const moment = await getMoment(c.env, db, c.get("user").id, c.req.param("momentId"));
  return c.json({ data: moment });
});

momentRoutes.patch("/:momentId", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(updateMomentSchema, await c.req.json());
  await updateMoment(db, c.get("user").id, c.req.param("momentId"), input);
  const moment = await getMoment(c.env, db, c.get("user").id, c.req.param("momentId"));
  return c.json({ data: moment });
});

momentRoutes.delete("/:momentId", async (c) => {
  const db = createDb(c.env.DB);
  await deleteMoment(db, c.get("user").id, c.req.param("momentId"));
  return c.json({ data: { id: c.req.param("momentId"), deleted: true } });
});

momentRoutes.post("/:momentId/publish", async (c) => {
  const db = createDb(c.env.DB);
  await publishMoment(db, c.get("user").id, c.req.param("momentId"));
  const moment = await getMoment(c.env, db, c.get("user").id, c.req.param("momentId"));
  return c.json({ data: moment });
});

momentRoutes.get("/:momentId/assets", async (c) => {
  const db = createDb(c.env.DB);
  const page = await listMomentAssets(
    c.env,
    db,
    c.get("user").id,
    c.req.param("momentId"),
    { limit: c.req.query("limit"), cursor: c.req.query("cursor") },
  );
  return c.json({
    data: page.items,
    meta: { count: page.items.length, nextCursor: page.nextCursor },
  });
});

momentRoutes.post("/:momentId/assets/upload-intents", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(uploadIntentsSchema, await c.req.json());
  const data = await createUploadIntents(
    c.env,
    db,
    c.get("user").id,
    c.req.param("momentId"),
    input.files,
  );
  return c.json({ data, meta: { count: data.length } }, 201);
});
