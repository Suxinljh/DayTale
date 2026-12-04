import { Hono } from "hono";

import { createDb } from "@db/client";
import { accessUrlsSchema } from "@shared/schemas/asset";
import { parseBody } from "@worker/lib/validate";
import { requireUser } from "@worker/middleware/auth";
import { businessRateLimit } from "@worker/middleware/rate-limit";
import {
  completeAssetUpload,
  createAccessUrls,
  deleteAsset,
  retryUpload,
} from "@worker/services/photo.service";
import type { AppEnv } from "@worker/types";

export const assetRoutes = new Hono<AppEnv>();

assetRoutes.use("*", requireUser, businessRateLimit);

assetRoutes.post("/access-urls", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(accessUrlsSchema, await c.req.json());
  const data = await createAccessUrls(
    c.env,
    db,
    c.get("user").id,
    input.assetIds,
    input.variant,
  );
  return c.json({ data });
});

assetRoutes.post("/:assetId/complete", async (c) => {
  const db = createDb(c.env.DB);
  const asset = await completeAssetUpload(
    c.env,
    db,
    c.get("user").id,
    c.req.param("assetId"),
  );
  return c.json({ data: asset });
});

assetRoutes.post("/:assetId/retry-upload", async (c) => {
  const db = createDb(c.env.DB);
  const intent = await retryUpload(c.env, db, c.get("user").id, c.req.param("assetId"));
  return c.json({ data: intent });
});

assetRoutes.delete("/:assetId", async (c) => {
  const db = createDb(c.env.DB);
  await deleteAsset(db, c.get("user").id, c.req.param("assetId"));
  return c.json({ data: { id: c.req.param("assetId"), deleted: true } });
});
