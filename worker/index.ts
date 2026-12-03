import { Hono } from "hono";

import { createAuth } from "@worker/auth/auth";
import { runCleanup } from "@worker/jobs/cleanup";
import { ApiError, errorResponse } from "@worker/lib/errors";
import { requestId } from "@worker/middleware/request-id";
import { albumRoutes } from "@worker/routes/albums";
import { assetRoutes } from "@worker/routes/assets";
import { imageHandler } from "@worker/routes/images";
import { momentRoutes } from "@worker/routes/moments";
import { settingsRoutes } from "@worker/routes/settings";
import type { AppEnv, Env } from "@worker/types";

const app = new Hono<AppEnv>();

app.use("*", requestId);

app.get("/api/health", (c) =>
  c.json({ data: { ok: true, time: Date.now(), requestId: c.get("requestId") } }),
);

/** Better Auth owns everything under /api/auth (sign-in, session, callbacks). */
app.all("/api/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

app.route("/api/albums", albumRoutes);
app.route("/api/moments", momentRoutes);
app.route("/api/assets", assetRoutes);
app.route("/api/settings", settingsRoutes);

/** Private image gateway — signed URLs only, never a public bucket. */
app.on(["GET", "HEAD"], "/img/*", imageHandler);

app.notFound((c) =>
  c.json({ error: { code: "NOT_FOUND", message: "Not found." } }, 404),
);

app.onError((err, c) => {
  if (err instanceof ApiError) {
    return errorResponse(c, err);
  }

  console.error(
    JSON.stringify({
      event: "request.failed",
      requestId: c.get("requestId"),
      message: err instanceof Error ? err.message : "Unknown error",
    }),
  );

  return c.json(
    { error: { code: "INTERNAL_ERROR", message: "Something went wrong." } },
    500,
  );
});

export default {
  fetch: app.fetch,
  scheduled: (_controller, env, ctx) => {
    ctx.waitUntil(runCleanup(env));
  },
} satisfies ExportedHandler<Env>;
