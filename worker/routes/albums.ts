import { Hono } from "hono";

import { createDb } from "@db/client";
import { createAlbumSchema, updateAlbumSchema } from "@shared/schemas/album";
import { createMomentSchema } from "@shared/schemas/moment";
import { parseBody } from "@worker/lib/validate";
import { requireUser } from "@worker/middleware/auth";
import { businessRateLimit } from "@worker/middleware/rate-limit";
import {
  createAlbum,
  deleteAlbum,
  getAlbum,
  listAlbums,
  setFeaturedAlbum,
  updateAlbum,
} from "@worker/services/album.service";
import { createDraftMoment, listTimeline } from "@worker/services/moment.service";
import { clearFeaturedAlbum } from "@worker/services/settings.service";
import type { AppEnv } from "@worker/types";

export const albumRoutes = new Hono<AppEnv>();

albumRoutes.use("*", requireUser, businessRateLimit);

albumRoutes.get("/", async (c) => {
  const db = createDb(c.env.DB);
  const page = await listAlbums(c.env, db, c.get("user").id, {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
  });
  return c.json({
    data: page.items,
    meta: {
      count: page.items.length,
      nextCursor: page.nextCursor,
      ...(page.totals ? { totals: page.totals } : {}),
    },
  });
});

albumRoutes.post("/", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(createAlbumSchema, await c.req.json());
  const albumId = await createAlbum(c.env, db, c.get("user").id, input);
  const album = await getAlbum(c.env, db, c.get("user").id, albumId);
  return c.json({ data: album }, 201);
});

albumRoutes.get("/:albumId", async (c) => {
  const db = createDb(c.env.DB);
  const album = await getAlbum(c.env, db, c.get("user").id, c.req.param("albumId"));
  return c.json({ data: { ...album, isEmpty: album.momentCount === 0 } });
});

albumRoutes.patch("/:albumId", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(updateAlbumSchema, await c.req.json());
  await updateAlbum(db, c.get("user").id, c.req.param("albumId"), input);
  const album = await getAlbum(c.env, db, c.get("user").id, c.req.param("albumId"));
  return c.json({ data: album });
});

albumRoutes.delete("/:albumId", async (c) => {
  const db = createDb(c.env.DB);
  await deleteAlbum(db, c.get("user").id, c.req.param("albumId"));
  return c.json({ data: { id: c.req.param("albumId"), deleted: true } });
});

albumRoutes.post("/:albumId/feature", async (c) => {
  const db = createDb(c.env.DB);
  await setFeaturedAlbum(db, c.get("user").id, c.req.param("albumId"));
  return c.json({ data: { featuredAlbumId: c.req.param("albumId") } });
});

albumRoutes.delete("/:albumId/feature", async (c) => {
  const db = createDb(c.env.DB);
  await clearFeaturedAlbum(db, c.get("user").id, c.req.param("albumId"));
  return c.json({ data: { featuredAlbumId: null } });
});

albumRoutes.get("/:albumId/moments", async (c) => {
  const db = createDb(c.env.DB);
  const page = await listTimeline(c.env, db, c.get("user").id, c.req.param("albumId"), {
    limit: c.req.query("limit"),
    cursor: c.req.query("cursor"),
  });
  return c.json({
    data: page.items,
    meta: { count: page.items.length, nextCursor: page.nextCursor },
  });
});

albumRoutes.post("/:albumId/moments/drafts", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(createMomentSchema, await c.req.json());
  const momentId = await createDraftMoment(
    c.env,
    db,
    c.get("user").id,
    c.req.param("albumId"),
    input,
  );
  return c.json({ data: { momentId, status: "draft" } }, 201);
});
