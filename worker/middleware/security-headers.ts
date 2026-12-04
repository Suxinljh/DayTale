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

function fullCsp(imageOrigin: string): string {
  return [
    "default-src 'self'",
    "script-src 'self'",
    // Google Fonts serves a stylesheet; Tailwind ships as a file but React sets
    // inline style attributes, which only `unsafe-inline` in style-src allows.
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    `img-src 'self' data: blob: ${imageOrigin}`,
    "connect-src 'self'",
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
  c.header("content-security-policy-report-only", fullCsp(imageOrigin(c.env)));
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
