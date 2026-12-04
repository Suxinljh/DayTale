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
  ACCESS_URL_TTL_SECONDS: string;
  UPLOAD_URL_TTL_SECONDS: string;
  DRAFT_RETENTION_DAYS: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

export type AppEnv = {
  Bindings: Env;
  Variables: {
    requestId: string;
    user: AuthUser;
  };
};
