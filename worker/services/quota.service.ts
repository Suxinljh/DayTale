import { and, eq, isNull, ne, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments } from "@db/schema";
import { ApiError } from "@worker/lib/errors";
import { numberFromEnv } from "@worker/lib/validate";
import type { Env } from "@worker/types";

/**
 * Per-user capacity ceilings.
 *
 * Registration is open (OTP auto-registers), uploads are unthrottled at the
 * route level and a presigned PUT can carry a body far larger than declared —
 * so capacity has to be enforced on the server before an intent is issued.
 * These are the numbers the quota check uses; every one is env-overridable so
 * the limit can be tuned without a code change.
 */
const DEFAULTS = {
  albums: 50,
  momentsPerAlbum: 500,
  photos: 5000,
  bytes: 5 * 1024 * 1024 * 1024,
} as const;

function quotaFromEnv(env: Env) {
  return {
    albums: numberFromEnv(env.MAX_ALBUMS_PER_USER, DEFAULTS.albums),
    momentsPerAlbum: numberFromEnv(env.MAX_MOMENTS_PER_ALBUM, DEFAULTS.momentsPerAlbum),
    photos: numberFromEnv(env.MAX_PHOTOS_PER_USER, DEFAULTS.photos),
    bytes: numberFromEnv(env.MAX_BYTES_PER_USER, DEFAULTS.bytes),
  };
}

/** The per-account byte ceiling, for surfaces that show used / limit. */
export function accountStorageLimit(env: Env): number {
  return quotaFromEnv(env).bytes;
}

function quotaExceeded(message: string): ApiError {
  return new ApiError(409, "CONFLICT", message);
}

export async function assertCanCreateAlbum(
  env: Env,
  db: Database,
  userId: string,
): Promise<void> {
  const limit = quotaFromEnv(env).albums;
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(albums)
    .where(and(eq(albums.userId, userId), isNull(albums.deletedAt)));

  if (Number(row?.count ?? 0) >= limit) {
    throw quotaExceeded(`最多只能创建 ${limit} 个相册。`);
  }
}

export async function assertCanCreateMoment(
  env: Env,
  db: Database,
  albumId: string,
): Promise<void> {
  const limit = quotaFromEnv(env).momentsPerAlbum;
  const [row] = await db
    .select({ count: sql<number>`count(*)` })
    .from(moments)
    .where(and(eq(moments.albumId, albumId), isNull(moments.deletedAt)));

  if (Number(row?.count ?? 0) >= limit) {
    throw quotaExceeded(`每个相册最多 ${limit} 个瞬间。`);
  }
}

/**
 * Counts every asset that is not yet deleted, including `pending` ones that were
 * never completed: their declared size is what could still land in R2, so
 * ignoring them would let "request intent, upload, never complete" bypass the cap.
 */
export async function assertWithinQuota(
  env: Env,
  db: Database,
  userId: string,
  delta: { photos: number; bytes: number },
): Promise<void> {
  const quota = quotaFromEnv(env);

  const [row] = await db
    .select({
      photos: sql<number>`count(*)`,
      bytes: sql<number>`coalesce(sum(${assets.size}), 0)`,
    })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        eq(albums.userId, userId),
        isNull(assets.deletedAt),
        isNull(moments.deletedAt),
        isNull(albums.deletedAt),
        ne(assets.status, "deleted"),
      ),
    );

  const photoCount = Number(row?.photos ?? 0);
  const bytesUsed = Number(row?.bytes ?? 0);

  if (photoCount + delta.photos > quota.photos) {
    throw quotaExceeded(`照片数量已达上限（${quota.photos} 张）。`);
  }

  if (bytesUsed + delta.bytes > quota.bytes) {
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      `存储空间已达上限（${Math.round(quota.bytes / 1024 / 1024)} MB）。`,
    );
  }
}
