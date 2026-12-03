import { Hono } from "hono";

import { createDb } from "@db/client";
import { updateSettingsSchema } from "@shared/schemas/settings";
import { parseBody } from "@worker/lib/validate";
import { requireUser } from "@worker/middleware/auth";
import { getSettings, updateFeaturedAlbum } from "@worker/services/settings.service";
import type { AppEnv } from "@worker/types";

export const settingsRoutes = new Hono<AppEnv>();

settingsRoutes.use("*", requireUser);

settingsRoutes.get("/", async (c) => {
  const db = createDb(c.env.DB);
  const settings = await getSettings(db, c.get("user").id);
  return c.json({ data: settings });
});

settingsRoutes.patch("/", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(updateSettingsSchema, await c.req.json());

  if (input.featuredAlbumId !== undefined) {
    await updateFeaturedAlbum(db, c.get("user").id, input.featuredAlbumId);
  }

  const settings = await getSettings(db, c.get("user").id);
  return c.json({ data: settings });
});

settingsRoutes.get("/storage", async (c) => {
  const db = createDb(c.env.DB);
  const settings = await getSettings(db, c.get("user").id);
  return c.json({ data: settings.storage });
});
