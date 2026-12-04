import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { createAuth } from "@worker/auth/auth";
import { runCleanup } from "@worker/jobs/cleanup";
import { ApiError, errorResponse } from "@worker/lib/errors";
import { requestId } from "@worker/middleware/request-id";
import { securityHeaders } from "@worker/middleware/security-headers";
import { otpSendQuota } from "@worker/middleware/otp-quota";
import { albumRoutes } from "@worker/routes/albums";
import { assetRoutes } from "@worker/routes/assets";
import { imageHandler } from "@worker/routes/images";
import { momentRoutes } from "@worker/routes/moments";
import { settingsRoutes } from "@worker/routes/settings";
import type { AppEnv, Env } from "@worker/types";

const app = new Hono<AppEnv>();

app.use("*", requestId);
app.use("*", securityHeaders);

/**
 * JSON bodies are small by construction (30 file descriptors ≈ a few KB), so
 * anything larger is rejected at the edge instead of being buffered whole.
 */
app.use(
  "/api/*",
  bodyLimit({
    maxSize: 64 * 1024,
    onError: (c) =>
      c.json(
        {
          error: {
            code: "VALIDATION_ERROR",
            message: "请求内容过大。",
            details: [],
          },
        },
        413,
      ),
  }),
);

/**
 * The image host only ever serves `/img/*`. Anything else (including a bare object key)
 * gets a 404 instead of the SPA shell, so the bucket can never look publicly readable.
 */
app.use("*", async (c, next) => {
  const imageHost = new URL(c.env.IMAGE_BASE_URL).host;
  const appHost = new URL(c.env.APP_BASE_URL).host;
  const host = c.req.header("host") ?? new URL(c.req.url).host;

  if (host === imageHost && imageHost !== appHost && !c.req.path.startsWith("/img/")) {
    return c.json({ error: { code: "NOT_FOUND", message: "内容不存在。" } }, 404);
  }

  await next();
});

app.get("/api/health", (c) =>
  c.json({ data: { ok: true, time: Date.now(), requestId: c.get("requestId") } }),
);

/** Better Auth owns everything under /api/auth (sign-in, session, callbacks). */
app.post("/api/auth/email-otp/send-verification-otp", otpSendQuota);
app.post("/api/auth/email-otp/request-password-reset", otpSendQuota);
app.all("/api/auth/*", (c) => createAuth(c.env).handler(c.req.raw));

app.route("/api/albums", albumRoutes);
app.route("/api/moments", momentRoutes);
app.route("/api/assets", assetRoutes);
app.route("/api/settings", settingsRoutes);

/** Private image gateway — signed URLs only, never a public bucket. */
app.on(["GET", "HEAD"], "/img/*", imageHandler);

/** Everything else is the SPA: let the assets binding apply its SPA fallback. */
app.get("*", (c) => c.env.ASSETS.fetch(c.req.raw));

app.notFound((c) =>
  c.json({ error: { code: "NOT_FOUND", message: "内容不存在。" } }, 404),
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

  return c.json({ error: { code: "INTERNAL_ERROR", message: "出了点问题。" } }, 500);
});

export default {
  fetch: app.fetch,
  scheduled: (_controller, env, ctx) => {
    ctx.waitUntil(runCleanup(env));
  },
} satisfies ExportedHandler<Env>;
