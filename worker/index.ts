import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";

import { createAuth } from "@worker/auth/auth";
import { runCleanup } from "@worker/jobs/cleanup";
import { ApiError, errorResponse } from "@worker/lib/errors";
import { requestId } from "@worker/middleware/request-id";
import { securityHeaders } from "@worker/middleware/security-headers";
import { otpSendQuota } from "@worker/middleware/otp-quota";
import { accountRoutes } from "@worker/routes/account";
import { adminRoutes } from "@worker/routes/admin";
import { albumRoutes } from "@worker/routes/albums";
import { assetRoutes } from "@worker/routes/assets";
import { imageHandler } from "@worker/routes/images";
import { momentRoutes } from "@worker/routes/moments";
import { releaseRoutes } from "@worker/routes/releases";
import { settingsRoutes } from "@worker/routes/settings";
import { trashRoutes } from "@worker/routes/trash";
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

function hosts(env: AppEnv["Bindings"]) {
  const appHost = new URL(env.APP_BASE_URL).host;
  const imageHost = new URL(env.IMAGE_BASE_URL).host;
  const adminHost = env.ADMIN_BASE_URL ? new URL(env.ADMIN_BASE_URL).host : null;
  return { appHost, imageHost, adminHost };
}

/**
 * Local dev points `ADMIN_BASE_URL` at the same origin as the app (one Vite
 * server, entry is `/admin.html`), so host-based switching must not kick in
 * there — otherwise every localhost page would render the console shell.
 *
 * "path" means the console is reachable on the shared origin, "host" means this
 * request arrived on the dedicated console hostname, "off" means the console is
 * not served here at all.
 */
function adminMode(env: AppEnv["Bindings"], host: string): "host" | "path" | "off" {
  const { appHost, adminHost } = hosts(env);
  if (!adminHost) return "off";
  if (adminHost === appHost) return "path";
  return host === adminHost ? "host" : "off";
}

/**
 * Host separation (Admin Console PRD §6.2) — one Worker, three hostnames, and
 * each one only answers for its own paths:
 * - `img.*` serves `/img/*` only, never the SPA shell;
 * - `admin.*` serves `/api/admin/*`, `/api/auth/*` and the console SPA;
 * - the app host 404s `/api/admin/*` outright, so the console cannot be reached
 *   through the product domain even with a valid admin session.
 */
app.use("*", async (c, next) => {
  const { appHost, imageHost } = hosts(c.env);
  const host = c.req.header("host") ?? new URL(c.req.url).host;
  const path = c.req.path;
  const mode = adminMode(c.env, host);

  if (host === imageHost && imageHost !== appHost && !path.startsWith("/img/")) {
    return c.json({ error: { code: "NOT_FOUND", message: "内容不存在。" } }, 404);
  }

  if (mode === "host") {
    const allowed =
      path.startsWith("/api/admin/") ||
      path === "/api/admin" ||
      path.startsWith("/api/auth/") ||
      path === "/api/health" ||
      !path.startsWith("/api/");
    if (!allowed) {
      return c.json({ error: { code: "NOT_FOUND", message: "内容不存在。" } }, 404);
    }
  }

  if (mode === "off" && path.startsWith("/api/admin")) {
    return c.json({ error: { code: "NOT_FOUND", message: "内容不存在。" } }, 404);
  }

  /**
   * Better Auth mounts the admin plugin's own `/admin/*` endpoints on every
   * host. They are role-checked, but the console is the only legitimate caller,
   * so the product host does not expose them at all.
   */
  if (mode !== "host" && path.startsWith("/api/auth/admin/")) {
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

app.route("/api/account", accountRoutes);
app.route("/api/admin", adminRoutes);
app.route("/api/albums", albumRoutes);
app.route("/api/moments", momentRoutes);
app.route("/api/assets", assetRoutes);
app.route("/api/settings", settingsRoutes);
app.route("/api/trash", trashRoutes);

/** Public side-load channel: version manifest + APK stream, no session. */
app.route("/app", releaseRoutes);

/** Private image gateway — signed URLs only, never a public bucket. */
app.on(["GET", "HEAD"], "/img/*", imageHandler);

/**
 * Everything else is static. The console host gets `admin.html` for every
 * navigable path (its own SPA entry point); the app host keeps the default SPA
 * fallback from the assets binding. In local dev both hosts are the same origin,
 * so the console lives under the `/admin` prefix instead.
 *
 * Build output (`/assets/*`, favicons, fonts) must still be served as-is on the
 * console host — rewriting those to `admin.html` would answer a JS request with
 * HTML and leave the console blank. File requests are recognised by the
 * `/assets/` prefix or a trailing extension; everything without one is a route.
 */
const STATIC_FILE =
  /\/assets\/|\.(?:js|mjs|css|map|png|jpg|jpeg|svg|ico|webp|avif|woff2?|ttf|otf|txt|json|html)$/i;
const ADMIN_PREFIX = /^\/admin(?:\.html)?(?=\/|$)/;

app.get("*", (c) => {
  const host = c.req.header("host") ?? new URL(c.req.url).host;
  const mode = adminMode(c.env, host);
  const isConsoleRoute =
    mode === "host" || (mode === "path" && ADMIN_PREFIX.test(c.req.path));

  if (isConsoleRoute && !STATIC_FILE.test(c.req.path)) {
    const url = new URL(c.req.url);
    url.pathname = "/admin.html";
    return c.env.ASSETS.fetch(new Request(url.toString(), c.req.raw));
  }

  return c.env.ASSETS.fetch(c.req.raw);
});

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
