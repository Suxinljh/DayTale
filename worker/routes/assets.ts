import { Hono } from "hono";

import { createDb } from "@db/client";
import { accessUrlsSchema } from "@shared/schemas/asset";
import { ApiError } from "@worker/lib/errors";
import { parseBody } from "@worker/lib/validate";
import { requireUser } from "@worker/middleware/auth";
import { businessRateLimit } from "@worker/middleware/rate-limit";
import {
  completeAssetUpload,
  createAccessUrls,
  deleteAsset,
  retryUpload,
  uploadAssetContent,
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

/**
 * Relay path for the same bytes a presigned PUT would carry. Clients only reach
 * for it after the R2 S3 endpoint fails; `?variant=thumbnail` uploads a preview.
 */
assetRoutes.put("/:assetId/content", async (c) => {
  const variant = c.req.query("variant") ?? "original";
  if (variant !== "original" && variant !== "thumbnail") {
    throw new ApiError(400, "VALIDATION_ERROR", "variant 只能是 original 或 thumbnail。");
  }

  const header = c.req.header("content-length");
  const declaredSize = header && /^\d+$/.test(header) ? Number(header) : null;

  const db = createDb(c.env.DB);
  const data = await uploadAssetContent(
    c.env,
    db,
    c.get("user").id,
    c.req.param("assetId"),
    variant,
    { body: c.req.raw.body, declaredSize },
  );
  return c.json({ data });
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
