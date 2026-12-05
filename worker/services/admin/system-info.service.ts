import type { AdminSystemInfo } from "@shared/types";
import { numberFromEnv } from "@worker/lib/validate";
import type { Env } from "@worker/types";

/**
 * Read-only runtime configuration (PRD §5.7).
 *
 * Deliberately whitelisted field by field: `Env` also carries the auth secret,
 * image HMAC secret and R2 credentials, and an "everything on env" view would
 * leak them the first time someone adds a variable. Secrets never appear here.
 *
 * The rate limits are not readable from `env` (the binding has no getter), so
 * they mirror `wrangler.jsonc`; a mismatch would only mislabel the UI.
 */
export function getSystemInfo(env: Env): AdminSystemInfo {
  return {
    upload: {
      maxBytes: numberFromEnv(env.MAX_UPLOAD_BYTES, 0),
      maxFiles: numberFromEnv(env.MAX_UPLOAD_FILES, 0),
    },
    urls: {
      accessTtlSeconds: numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300),
      uploadTtlSeconds: numberFromEnv(env.UPLOAD_URL_TTL_SECONDS, 900),
    },
    drafts: {
      retentionDays: numberFromEnv(env.DRAFT_RETENTION_DAYS, 7),
    },
    queue: { cronSchedule: "*/10 * * * *" },
    rateLimits: { read: 180, write: 60, upload: 10, admin: 60 },
    build: {
      commit: env.BUILD_COMMIT ?? null,
      builtAt: env.BUILD_BUILT_AT ?? null,
    },
  };
}
