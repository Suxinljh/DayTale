import type { MiddlewareHandler } from "hono";

import type { AppEnv } from "@worker/types";

/**
 * Response hardening for the SPA and the JSON API.
 *
 * Two layers on purpose: the enforced CSP only carries directives that cannot
 * break asset loading, while the full policy ships as `Report-Only` until it has
 * been observed against real traffic. Flipping it to enforced is then a one-line
 * change, not a blind deployment.
 */
const ENFORCED_CSP =
  "frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'";

/**
 * Cover art for empty albums ships from our own CDN, not from the app origin, so
 * the image policy has to name it explicitly.
 */
const COVER_CDN_ORIGIN = "https://cdn.luckysuxin.top";

function fullCsp(env: AppEnv["Bindings"]): string {
  const imageHost = imageOrigin(env);
  /**
   * Uploads go browser -> R2 S3 with a presigned PUT, and the storage fallback
   * in `r2-client` reads objects over the same endpoint, so that origin has to
   * be reachable from `connect-src` or the first enforced deploy breaks uploads.
   */
  const r2Origin = env.R2_ACCOUNT_ID
    ? `https://${env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`
    : null;

  return [
    "default-src 'self'",
    "script-src 'self'",
    // Google Fonts serves a stylesheet; Tailwind ships as a file but React sets
    // inline style attributes, which only `unsafe-inline` in style-src allows.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' data: blob: ${imageHost} ${COVER_CDN_ORIGIN}`,
    // The image cache manager reads bytes through `fetch`, which needs the
    // image host in connect-src as well. Report-Only for now: the policy only
    // becomes enforced once real traffic has been observed against it.
    [`connect-src 'self'`, imageHost, r2Origin].filter(Boolean).join(" "),
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

export const securityHeaders: MiddlewareHandler<AppEnv> = async (c, next) => {
  await next();

  // The image gateway sets its own restrictive policy and must not inherit these.
  if (c.req.path.startsWith("/img/")) return;

  c.header("content-security-policy", ENFORCED_CSP);
  c.header("content-security-policy-report-only", fullCsp(c.env));
  c.header("x-frame-options", "DENY");
  c.header("x-content-type-options", "nosniff");
  c.header("referrer-policy", "strict-origin-when-cross-origin");
  c.header("permissions-policy", "camera=(), microphone=(), geolocation=()");

  if (new URL(c.req.url).protocol === "https:") {
    c.header("strict-transport-security", "max-age=31536000; includeSubDomains");
  }
};

function imageOrigin(env: AppEnv["Bindings"]): string {
  try {
    return new URL(env.IMAGE_BASE_URL).origin;
  } catch {
    return "'self'";
  }
}
