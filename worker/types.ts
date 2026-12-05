export interface Env {
  /** Static assets binding (the built SPA). */
  ASSETS: Fetcher;
  /** D1 binding for business + auth data. */
  DB: D1Database;
  /** R2 binding used by the Worker for HEAD / GET / DELETE. */
  ALBUM_ASSETS: R2Bucket;
  /**
   * Cloudflare Email Service binding for OTP delivery. Optional so local runs
   * without the binding fall back to logging the code instead of crashing.
   */
  EMAIL?: SendEmail;
  /** Sender address on an onboarded Email Sending domain. */
  EMAIL_FROM: string;
  /** Set to "log" in local dev to print the OTP instead of sending real mail. */
  EMAIL_TRANSPORT?: string;
  /** 32-byte secret used by Better Auth to sign sessions. */
  BETTER_AUTH_SECRET: string;
  /** Public base URL of the app (also used as the auth trusted origin). */
  APP_BASE_URL: string;
  /**
   * Public base URL of the admin console (`https://admin.example.com`). A
   * separate host on the same Worker; unset means the console is not served.
   */
  ADMIN_BASE_URL?: string;
  /** Base URL of the image gateway, e.g. `https://img.luckysuxin.top/img`. */
  IMAGE_BASE_URL: string;
  /** Optional dedicated HMAC secret for image URLs; falls back to BETTER_AUTH_SECRET. */
  IMAGE_URL_SECRET?: string;
  /** R2 S3 API credentials — only used server-side to sign URLs. */
  R2_ACCOUNT_ID: string;
  R2_ACCESS_KEY_ID: string;
  R2_SECRET_ACCESS_KEY: string;
  R2_BUCKET_NAME: string;
  /** Upload limits / URL lifetimes, expressed as strings in `wrangler.jsonc`. */
  MAX_UPLOAD_BYTES: string;
  MAX_UPLOAD_FILES: string;
  /** How many times one asset may re-request a PUT before it must be re-picked. */
  MAX_UPLOAD_ATTEMPTS?: string;
  /** Hours after which a never-completed upload is reclaimed by the cron. */
  UPLOAD_ABANDON_HOURS?: string;
  /** Service-wide OTP sends allowed per rolling hour (defaults to 100). */
  OTP_SEND_GLOBAL_PER_HOUR?: string;
  ACCESS_URL_TTL_SECONDS: string;
  UPLOAD_URL_TTL_SECONDS: string;
  DRAFT_RETENTION_DAYS: string;
  /** Days a deleted root stays restorable in the trash (defaults to 7). */
  TRASH_RETENTION_DAYS?: string;
  /** Per-user capacity ceilings; defaults live in `quota.service.ts`. */
  MAX_ALBUMS_PER_USER?: string;
  MAX_MOMENTS_PER_ALBUM?: string;
  MAX_PHOTOS_PER_USER?: string;
  MAX_BYTES_PER_USER?: string;
  /** Optional build stamp shown on the console's system page. */
  BUILD_COMMIT?: string;
  BUILD_BUILT_AT?: string;
  /**
   * Edge rate limiters (`ratelimits` in wrangler.jsonc). Optional so a local
   * runtime without the binding still boots — the middleware then no-ops.
   */
  RATE_LIMIT_READ?: RateLimit;
  RATE_LIMIT_WRITE?: RateLimit;
  RATE_LIMIT_UPLOAD?: RateLimit;
  RATE_LIMIT_ADMIN?: RateLimit;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
  /** Better Auth `role`; only `admin` unlocks the console. */
  role?: string | null;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    requestId: string;
    user: AuthUser;
  };
};
