import { Hono } from "hono";

import { createDb } from "@db/client";
import {
  changePasswordSchema,
  setPasswordSchema,
  updateSettingsSchema,
} from "@shared/schemas/settings";
import { parseBody } from "@worker/lib/validate";
import { requireUser } from "@worker/middleware/auth";
import { businessRateLimit } from "@worker/middleware/rate-limit";
import {
  changePassword,
  hasPassword,
  setPassword,
} from "@worker/services/password.service";
import {
  getSettings,
  updateFeaturedAlbum,
  updatePhotoLayout,
} from "@worker/services/settings.service";
import type { AppEnv } from "@worker/types";

export const settingsRoutes = new Hono<AppEnv>();

settingsRoutes.use("*", requireUser, businessRateLimit);

settingsRoutes.get("/", async (c) => {
  const db = createDb(c.env.DB);
  const settings = await getSettings(c.env, db, c.get("user").id);
  return c.json({ data: settings });
});

settingsRoutes.patch("/", async (c) => {
  const db = createDb(c.env.DB);
  const input = parseBody(updateSettingsSchema, await c.req.json());

  if (input.featuredAlbumId !== undefined) {
    await updateFeaturedAlbum(db, c.get("user").id, input.featuredAlbumId);
  }

  if (input.photoLayout !== undefined) {
    await updatePhotoLayout(db, c.get("user").id, input.photoLayout);
  }

  const settings = await getSettings(c.env, db, c.get("user").id);
  return c.json({ data: settings });
});

settingsRoutes.get("/storage", async (c) => {
  const db = createDb(c.env.DB);
  const settings = await getSettings(c.env, db, c.get("user").id);
  return c.json({ data: settings.storage });
});

/** Which password form the settings page should show (Sign PRD §5.5). */
settingsRoutes.get("/security", async (c) => {
  const db = createDb(c.env.DB);
  const passwordSet = await hasPassword(db, c.get("user").id);
  return c.json({ data: { passwordSet } });
});

settingsRoutes.post("/password", async (c) => {
  const input = parseBody(setPasswordSchema, await c.req.json());
  await setPassword(c.env, c.req.raw.headers, input.newPassword);
  return c.json({ data: { passwordSet: true } });
});

settingsRoutes.post("/password/change", async (c) => {
  const input = parseBody(changePasswordSchema, await c.req.json());
  await changePassword(c.env, c.req.raw.headers, input);
  return c.json({ data: { passwordSet: true } });
});
