import { and, eq, inArray, isNull, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments } from "@db/schema";
import type { AssetView, UploadIntent } from "@shared/types";
import type { UploadFileInput } from "@shared/schemas/asset";
import { selectInChunks } from "@worker/lib/db-chunks";
import { runBatch } from "@worker/lib/db-batch";
import { ApiError, notFound } from "@worker/lib/errors";
import {
  assetsCursorSchema,
  decodeCursor,
  encodeCursor,
  parseLimit,
} from "@worker/lib/pagination";
import { numberFromEnv } from "@worker/lib/validate";
import {
  getOwnedAsset,
  getOwnedMoment,
  findOwnedAssetIncludingDeleted,
} from "@worker/services/permission.service";
import { assertWithinQuota } from "@worker/services/quota.service";
import {
  enqueueAssetDeletionJobs,
  enqueueDeletionJob,
} from "@worker/storage/deletion-jobs";
import { matchesDeclaredImageType } from "@worker/storage/image-signature";
import { buildAssetObjectKeys, imageMimeTypeForKey } from "@worker/storage/object-keys";
import { createPresignedUrl } from "@worker/storage/presign";
import { buildImageUrl } from "@worker/storage/image-url";
import { headObject, readObjectPrefix } from "@worker/storage/r2-client";
import type { Env } from "@worker/types";

const MAX_TTL_SECONDS = 3600;

/** Only these states may still receive bytes; `ready` is immutable. */
const UPLOADABLE_STATUSES = new Set(["pending", "uploading", "failed"]);

function toAssetView(asset: typeof assets.$inferSelect, size: number): AssetView {
  return {
    id: asset.id,
    momentId: asset.momentId,
    filename: asset.filename,
    mimeType: asset.mimeType,
    size,
    width: asset.width,
    height: asset.height,
    takenAt: asset.takenAt,
    thumbnailUrl: null,
    originalUrl: null,
  };
}

export async function createUploadIntents(
  env: Env,
  db: Database,
  userId: string,
  momentId: string,
  files: UploadFileInput[],
): Promise<UploadIntent[]> {
  const { moment } = await getOwnedMoment(db, userId, momentId);

  const maxFiles = numberFromEnv(env.MAX_UPLOAD_FILES, 30);
  const maxBytes = numberFromEnv(env.MAX_UPLOAD_BYTES, 50 * 1024 * 1024);
  const ttl = Math.min(numberFromEnv(env.UPLOAD_URL_TTL_SECONDS, 900), MAX_TTL_SECONDS);

  if (files.length > maxFiles) {
    throw new ApiError(
      400,
      "VALIDATION_ERROR",
      `You can upload at most ${maxFiles} photos at a time.`,
    );
  }

  for (const file of files) {
    if (file.size > maxBytes) {
      throw new ApiError(
        413,
        "FILE_TOO_LARGE",
        `${file.filename} exceeds the ${Math.round(maxBytes / 1024 / 1024)} MB limit.`,
      );
    }
  }

  await assertWithinQuota(env, db, userId, {
    photos: files.length,
    bytes: files.reduce((total, file) => total + file.size, 0),
  });

  const now = Date.now();
  const statements: unknown[] = [];
  const intents: UploadIntent[] = [];

  for (const file of files) {
    const assetId = crypto.randomUUID();
    const { originalKey, thumbnailKey } = buildAssetObjectKeys({
      albumId: moment.albumId,
      momentId,
      assetId,
      mimeType: file.mimeType,
      thumbnailMimeType: file.thumbnail?.mimeType,
    });

    statements.push(
      db.insert(assets).values({
        id: assetId,
        momentId,
        originalKey,
        thumbnailKey: file.thumbnail ? thumbnailKey : null,
        filename: file.filename,
        mimeType: file.mimeType,
        size: file.size,
        width: file.width ?? null,
        height: file.height ?? null,
        status: "pending",
        thumbnailStatus: file.thumbnail ? "pending" : "unavailable",
        uploadAttempts: 0,
        createdAt: now,
        updatedAt: now,
      }),
    );

    const original = await createPresignedUrl(env, "PUT", originalKey, ttl);
    const thumbnail = file.thumbnail
      ? await createPresignedUrl(env, "PUT", thumbnailKey, ttl)
      : null;

    intents.push({
      clientId: file.clientId,
      assetId,
      originalUploadUrl: original.url,
      thumbnailUploadUrl: thumbnail?.url ?? null,
      expiresAt: original.expiresAt,
    });
  }

  await runBatch(db, statements);
  return intents;
}

/**
 * `getOwnedAsset` hides retired rows behind a 404, which is the wrong answer for
 * a retry: "photo does not exist" neither explains what happened nor tells the
 * user what to do. A rejected or deleted asset becomes an actionable 409.
 */
async function resolveOwnedAssetForRetry(db: Database, userId: string, assetId: string) {
  try {
    return await getOwnedAsset(db, userId, assetId);
  } catch (error) {
    if (!(error instanceof ApiError) || error.status !== 404) throw error;

    const retired = await findOwnedAssetIncludingDeleted(db, userId, assetId);
    // Deleted album or moment: the photo really is gone, keep the 404.
    if (!retired || retired.moment.deletedAt || retired.album.deletedAt) throw error;

    if (retired.asset.deletedAt) {
      // `lastError` is only written when the Worker rejected the bytes; a plain
      // delete leaves it null, so the two cases stay distinguishable.
      throw new ApiError(
        409,
        "CONFLICT",
        retired.asset.lastError
          ? "这张照片已被拒绝，请重新选择文件。"
          : "这张照片已被删除，不能再上传。",
      );
    }

    throw error;
  }
}

export async function retryUpload(
  env: Env,
  db: Database,
  userId: string,
  assetId: string,
): Promise<UploadIntent> {
  const { asset } = await resolveOwnedAssetForRetry(db, userId, assetId);

  // A ready asset is already on a published timeline. Re-signing a PUT for it
  // would silently replace the photo users see, so the state must be rejected.
  if (!UPLOADABLE_STATUSES.has(asset.status)) {
    throw new ApiError(409, "CONFLICT", "照片已上传完成，不能重新上传。");
  }

  const maxAttempts = numberFromEnv(env.MAX_UPLOAD_ATTEMPTS, 5);
  if (asset.uploadAttempts >= maxAttempts) {
    throw new ApiError(429, "RATE_LIMITED", "重试次数过多，请重新选择这张照片。");
  }

  const ttl = Math.min(numberFromEnv(env.UPLOAD_URL_TTL_SECONDS, 900), MAX_TTL_SECONDS);

  const original = await createPresignedUrl(env, "PUT", asset.originalKey, ttl);
  const thumbnail = asset.thumbnailKey
    ? await createPresignedUrl(env, "PUT", asset.thumbnailKey, ttl)
    : null;

  await db
    .update(assets)
    .set({
      status: "uploading",
      uploadAttempts: asset.uploadAttempts + 1,
      updatedAt: Date.now(),
    })
    .where(eq(assets.id, assetId));

  return {
    clientId: asset.id,
    assetId: asset.id,
    originalUploadUrl: original.url,
    thumbnailUploadUrl: thumbnail?.url ?? null,
    expiresAt: original.expiresAt,
  };
}

/**
 * Rejects a byte stream that lies about its size or type: the objects are
 * queued for deletion and the row is retired immediately, so a rejected upload
 * neither shows up again nor keeps counting against the user's quota.
 */
async function rejectUpload(
  db: Database,
  asset: { id: string; originalKey: string; thumbnailKey: string | null },
  reason: string,
): Promise<void> {
  const now = Date.now();
  await runBatch(db, [
    db
      .update(assets)
      .set({
        status: "deleting",
        deletedAt: now,
        lastError: reason,
        updatedAt: now,
      })
      .where(eq(assets.id, asset.id)),
    ...enqueueAssetDeletionJobs(db, asset, now),
  ]);
}

/**
 * Uploading the bytes is not enough — the Worker HEADs the object and reads its
 * magic number before the asset becomes `ready`, so a forged client callback
 * cannot create photos and an oversized or mistyped body never goes live.
 */
export async function completeAssetUpload(
  env: Env,
  db: Database,
  userId: string,
  assetId: string,
): Promise<AssetView> {
  const { asset, moment, album } = await getOwnedAsset(db, userId, assetId);

  if (!UPLOADABLE_STATUSES.has(asset.status)) {
    if (asset.status === "ready") return toAssetView(asset, asset.size);
    throw new ApiError(409, "CONFLICT", "这张照片正在删除，无法完成上传。");
  }

  const maxBytes = numberFromEnv(env.MAX_UPLOAD_BYTES, 50 * 1024 * 1024);
  const original = await headObject(env, asset.originalKey);
  if (!original) {
    throw new ApiError(422, "INVALID_STATE", "文件还没传到存储，请重新上传。");
  }

  // The presigned PUT does not cover Content-Length, so the declared size is
  // only a hint — the stored object size decides.
  if (original.size > maxBytes) {
    await rejectUpload(db, asset, `too_large:${original.size}`);
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      `照片超过 ${Math.round(maxBytes / 1024 / 1024)} MB 上限。`,
    );
  }

  // Allow a small re-encode margin, but not "declare 1 KB, store 40 MB".
  const declaredCeiling = Math.max(asset.size * 1.25, asset.size + 4096);
  if (original.size > declaredCeiling) {
    await rejectUpload(db, asset, `size_mismatch:${asset.size}/${original.size}`);
    throw new ApiError(422, "INVALID_STATE", "文件大小与声明不符，请重新上传。");
  }

  const originalPrefix = await readObjectPrefix(env, asset.originalKey);
  if (!originalPrefix || !matchesDeclaredImageType(originalPrefix, asset.mimeType)) {
    await rejectUpload(db, asset, `mime_mismatch:${asset.mimeType}`);
    throw new ApiError(422, "INVALID_STATE", "文件内容与图片类型不符，请重新上传。");
  }

  const now = Date.now();
  const statements: unknown[] = [
    db.update(moments).set({ updatedAt: now }).where(eq(moments.id, moment.id)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, album.id)),
  ];

  let thumbnailStatus: "ready" | "failed" | "unavailable" = "unavailable";
  if (asset.thumbnailKey) {
    thumbnailStatus = "failed";
    const thumbnail = await headObject(env, asset.thumbnailKey);
    if (thumbnail) {
      const prefix = await readObjectPrefix(env, asset.thumbnailKey);
      // The key extension is what the server promised to store (WebP from the
      // browser, JPEG from iOS); the bytes must match that, not a fixed type.
      const expectedType = imageMimeTypeForKey(asset.thumbnailKey) ?? "image/webp";
      if (prefix && matchesDeclaredImageType(prefix, expectedType)) {
        thumbnailStatus = "ready";
      }
    }

    if (thumbnailStatus === "failed") {
      statements.push(enqueueDeletionJob(db, asset.thumbnailKey, asset.id, now));
    }
  }

  statements.push(
    db
      .update(assets)
      .set({
        status: "ready",
        size: original.size,
        lastError: null,
        thumbnailStatus,
        updatedAt: now,
      })
      .where(eq(assets.id, assetId)),
  );

  await runBatch(db, statements);

  return toAssetView(asset, original.size);
}

/** Ceiling for a thumbnail relayed through the Worker; far above any encoder output. */
const MAX_THUMBNAIL_BYTES = 8 * 1024 * 1024;

export type AssetContentVariant = "original" | "thumbnail";

export interface AssetContentInput {
  /** The request body, streamed into R2 without buffering it in the isolate. */
  body: ReadableStream<Uint8Array> | null;
  declaredSize: number | null;
}

/**
 * Byte path that does not touch the R2 S3 endpoint.
 *
 * A presigned PUT goes straight to `*.r2.cloudflarestorage.com`, which mainland
 * China networks routinely kill at the TLS handshake — the intent succeeds (it
 * rides the API hostname) and every photo then fails, forever. Relaying the body
 * through the binding keeps the whole backup on the API hostname, and it is a
 * fallback rather than a replacement so the direct path stays free of Worker
 * CPU-time and duration limits.
 */
export async function uploadAssetContent(
  env: Env,
  db: Database,
  userId: string,
  assetId: string,
  variant: AssetContentVariant,
  input: AssetContentInput,
): Promise<{ assetId: string; variant: AssetContentVariant; size: number }> {
  const { asset } = await getOwnedAsset(db, userId, assetId);

  if (!UPLOADABLE_STATUSES.has(asset.status)) {
    throw new ApiError(409, "CONFLICT", "照片已上传完成，不能重新上传。");
  }

  const key = variant === "thumbnail" ? asset.thumbnailKey : asset.originalKey;
  if (!key) throw new ApiError(409, "CONFLICT", "这张照片没有缩略图。");

  if (!input.body) throw new ApiError(400, "VALIDATION_ERROR", "请求缺少文件内容。");

  // Without a declared length an oversized body would be stored before anyone
  // could object — `complete` would reject it, but only after paying for it.
  if (input.declaredSize === null) {
    throw new ApiError(400, "VALIDATION_ERROR", "上传必须带 Content-Length。");
  }

  const maxBytes =
    variant === "thumbnail"
      ? MAX_THUMBNAIL_BYTES
      : numberFromEnv(env.MAX_UPLOAD_BYTES, 50 * 1024 * 1024);

  if (input.declaredSize <= 0) {
    throw new ApiError(400, "VALIDATION_ERROR", "文件内容为空。");
  }
  if (input.declaredSize > maxBytes) {
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      `${variant === "thumbnail" ? "缩略图" : "照片"}超过 ${Math.round(maxBytes / 1024 / 1024)} MB 上限。`,
    );
  }

  // The key extension is what the server promised to store, so it decides the
  // stored content type — never the client's header.
  const contentType = imageMimeTypeForKey(key) ?? asset.mimeType;

  let stored: R2Object;
  try {
    stored = await env.ALBUM_ASSETS.put(key, input.body, {
      httpMetadata: { contentType },
    });
  } catch (error) {
    // Structured, and without the body or the key's owner: this log runs on
    // every failed fallback and must not become a data leak.
    console.error(
      JSON.stringify({
        event: "storage.relay_failed",
        assetId,
        variant,
        message: error instanceof Error ? error.message : String(error),
      }),
    );
    throw new ApiError(503, "STORAGE_UNAVAILABLE", "存储暂时不可用，请稍后重试。");
  }

  // A streamed body carries no size on the way in, so check what landed. The
  // original retires the asset (it is the photo the moment cannot do without);
  // a bad thumbnail is dropped on its own.
  if (stored.size > maxBytes) {
    if (variant === "thumbnail") {
      await env.ALBUM_ASSETS.delete(key);
      throw new ApiError(413, "FILE_TOO_LARGE", "缩略图超过上限，请重新上传。");
    }
    await rejectUpload(db, asset, `too_large:${stored.size}`);
    throw new ApiError(413, "FILE_TOO_LARGE", "照片超过上限。");
  }

  return { assetId, variant, size: stored.size };
}

export interface AssetPage {
  items: AssetView[];
  nextCursor: string | null;
}

export async function listMomentAssets(
  env: Env,
  db: Database,
  userId: string,
  momentId: string,
  options: { limit?: string | null; cursor?: string | null } = {},
): Promise<AssetPage> {
  await getOwnedMoment(db, userId, momentId);

  const limit = parseLimit(options.limit, 60);
  const cursor = decodeCursor(options.cursor, assetsCursorSchema);

  const pageFilter = cursor
    ? sql`(${assets.sortOrder}, ${assets.createdAt}, ${assets.id}) > (${cursor.s}, ${cursor.c}, ${cursor.i})`
    : undefined;

  const rows = await db
    .select()
    .from(assets)
    .where(
      and(
        eq(assets.momentId, momentId),
        eq(assets.status, "ready"),
        isNull(assets.deletedAt),
        pageFilter,
      ),
    )
    .orderBy(assets.sortOrder, assets.createdAt, assets.id)
    .limit(limit + 1);

  const pageRows = rows.slice(0, limit);
  const lastRow = pageRows[pageRows.length - 1];
  const nextCursor =
    rows.length > limit && lastRow
      ? encodeCursor({ s: lastRow.sortOrder, c: lastRow.createdAt, i: lastRow.id })
      : null;

  const items = await Promise.all(
    pageRows.map(async (asset) => {
      const thumbnailKey = asset.thumbnailKey ?? asset.originalKey;
      const [thumbnailUrl, originalUrl] = await Promise.all([
        signAsset(env, thumbnailKey),
        signAsset(env, asset.originalKey),
      ]);

      return {
        id: asset.id,
        momentId: asset.momentId,
        filename: asset.filename,
        mimeType: asset.mimeType,
        size: asset.size,
        width: asset.width,
        height: asset.height,
        takenAt: asset.takenAt,
        thumbnailUrl,
        originalUrl,
      } satisfies AssetView;
    }),
  );

  return { items, nextCursor };
}

async function signAsset(env: Env, key: string): Promise<string> {
  const ttl = numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300);
  return buildImageUrl(env, key, ttl);
}

export async function createAccessUrls(
  env: Env,
  db: Database,
  userId: string,
  assetIds: string[],
  variant: "thumbnail" | "original",
): Promise<Record<string, string>> {
  // The schema allows 200 ids, which is twice D1's per-query bind ceiling.
  const uniqueIds = [...new Set(assetIds)];

  const rows = await selectInChunks(uniqueIds, (ids) =>
    db
      .select({
        id: assets.id,
        originalKey: assets.originalKey,
        thumbnailKey: assets.thumbnailKey,
      })
      .from(assets)
      .innerJoin(moments, eq(assets.momentId, moments.id))
      .innerJoin(albums, eq(moments.albumId, albums.id))
      .where(
        and(
          inArray(assets.id, ids),
          eq(albums.userId, userId),
          eq(assets.status, "ready"),
          isNull(assets.deletedAt),
          isNull(moments.deletedAt),
          isNull(albums.deletedAt),
        ),
      ),
  );

  if (rows.length !== uniqueIds.length) {
    throw notFound("有照片无法访问。");
  }

  const result: Record<string, string> = {};
  for (const row of rows) {
    const key =
      variant === "thumbnail" ? (row.thumbnailKey ?? row.originalKey) : row.originalKey;
    result[row.id] = await signAsset(env, key);
  }

  return result;
}

/**
 * Statements that move a single photo into the trash (its own deletion root).
 * Status is preserved so restore brings it back exactly as it was; no R2 jobs
 * are enqueued until the trash is purged.
 */
export function buildAssetTrashStatements(
  db: Database,
  asset: { id: string },
  moment: { id: string; coverAssetId: string | null },
  album: { id: string; coverAssetId: string | null },
  now: number,
): unknown[] {
  const statements: unknown[] = [
    db
      .update(assets)
      .set({ deletedAt: now, trashRootId: asset.id, updatedAt: now })
      .where(eq(assets.id, asset.id)),
    db.update(moments).set({ updatedAt: now }).where(eq(moments.id, moment.id)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, album.id)),
  ];

  if (moment.coverAssetId === asset.id) {
    statements.push(
      db.update(moments).set({ coverAssetId: null }).where(eq(moments.id, moment.id)),
    );
  }
  if (album.coverAssetId === asset.id) {
    statements.push(
      db.update(albums).set({ coverAssetId: null }).where(eq(albums.id, album.id)),
    );
  }

  return statements;
}

/**
 * Permanent deletion of one photo: the row is retired and both object keys
 * become cron deletion jobs. Used by the admin console (which bypasses the
 * trash), manual trash purge and the expiry cron.
 */
export function buildAssetPurgeStatements(
  db: Database,
  asset: { id: string; originalKey: string; thumbnailKey: string | null },
  moment: { id: string; coverAssetId: string | null },
  album: { id: string; coverAssetId: string | null },
  now: number,
): unknown[] {
  const statements: unknown[] = [
    db
      .update(assets)
      .set({
        deletedAt: sql`coalesce(${assets.deletedAt}, ${now})`,
        trashRootId: null,
        status: "deleting",
        updatedAt: now,
      })
      .where(eq(assets.id, asset.id)),
    db.update(moments).set({ updatedAt: now }).where(eq(moments.id, moment.id)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, album.id)),
  ];

  if (moment.coverAssetId === asset.id) {
    statements.push(
      db.update(moments).set({ coverAssetId: null }).where(eq(moments.id, moment.id)),
    );
  }
  if (album.coverAssetId === asset.id) {
    statements.push(
      db.update(albums).set({ coverAssetId: null }).where(eq(albums.id, album.id)),
    );
  }

  statements.push(...enqueueAssetDeletionJobs(db, asset, now));
  return statements;
}

export async function deleteAsset(
  db: Database,
  userId: string,
  assetId: string,
): Promise<void> {
  const { asset, moment, album } = await getOwnedAsset(db, userId, assetId);

  await runBatch(db, buildAssetTrashStatements(db, asset, moment, album, Date.now()));
}
