import { and, eq, inArray, isNull } from "drizzle-orm";

import type { Database } from "@db/client";
import { albums, assets, moments, storageDeletionJobs } from "@db/schema";
import type { AssetView, UploadIntent } from "@shared/types";
import type { UploadFileInput } from "@shared/schemas/asset";
import { runBatch } from "@worker/lib/db-batch";
import { ApiError, notFound } from "@worker/lib/errors";
import { numberFromEnv } from "@worker/lib/validate";
import { getOwnedAsset, getOwnedMoment } from "@worker/services/permission.service";
import { buildAssetObjectKeys } from "@worker/storage/object-keys";
import { createPresignedUrl } from "@worker/storage/presign";
import { buildImageUrl } from "@worker/storage/image-url";
import { headObject } from "@worker/storage/r2-client";
import type { Env } from "@worker/types";

const MAX_TTL_SECONDS = 3600;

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
  const ttl = Math.min(
    numberFromEnv(env.UPLOAD_URL_TTL_SECONDS, 900),
    MAX_TTL_SECONDS,
  );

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

export async function retryUpload(
  env: Env,
  db: Database,
  userId: string,
  assetId: string,
): Promise<UploadIntent> {
  const { asset } = await getOwnedAsset(db, userId, assetId);
  const ttl = Math.min(
    numberFromEnv(env.UPLOAD_URL_TTL_SECONDS, 900),
    MAX_TTL_SECONDS,
  );

  const original = await createPresignedUrl(env, "PUT", asset.originalKey, ttl);
  const thumbnail = asset.thumbnailKey
    ? await createPresignedUrl(env, "PUT", asset.thumbnailKey, ttl)
    : null;

  await db
    .update(assets)
    .set({ status: "uploading", uploadAttempts: asset.uploadAttempts + 1, updatedAt: Date.now() })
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
 * Uploading the bytes is not enough — the Worker HEADs the object before the
 * asset becomes `ready`, so a forged client callback cannot create photos.
 */
export async function completeAssetUpload(
  env: Env,
  db: Database,
  userId: string,
  assetId: string,
): Promise<AssetView> {
  const { asset, moment, album } = await getOwnedAsset(db, userId, assetId);

  const original = await headObject(env, asset.originalKey);
  if (!original) {
    throw new ApiError(
      422,
      "INVALID_STATE",
      "The upload has not reached storage yet. Try uploading again.",
    );
  }

  const thumbnail = asset.thumbnailKey ? await headObject(env, asset.thumbnailKey) : null;
  const now = Date.now();

  await runBatch(db, [
    db
      .update(assets)
      .set({
        status: "ready",
        size: original.size,
        width: asset.width,
        height: asset.height,
        thumbnailStatus: asset.thumbnailKey
          ? thumbnail
            ? "ready"
            : "failed"
          : "unavailable",
        updatedAt: now,
      })
      .where(eq(assets.id, assetId)),
    db.update(moments).set({ updatedAt: now }).where(eq(moments.id, moment.id)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, album.id)),
  ]);

  return {
    id: asset.id,
    momentId: asset.momentId,
    filename: asset.filename,
    mimeType: asset.mimeType,
    size: original.size,
    width: asset.width,
    height: asset.height,
    takenAt: asset.takenAt,
    thumbnailUrl: null,
    originalUrl: null,
  };
}

export async function listMomentAssets(
  env: Env,
  db: Database,
  userId: string,
  momentId: string,
): Promise<AssetView[]> {
  await getOwnedMoment(db, userId, momentId);

  const rows = await db
    .select()
    .from(assets)
    .where(
      and(
        eq(assets.momentId, momentId),
        eq(assets.status, "ready"),
        isNull(assets.deletedAt),
      ),
    )
    .orderBy(assets.sortOrder, assets.createdAt);

  return Promise.all(
    rows.map(async (asset) => {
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
  const rows = await db
    .select({ id: assets.id, originalKey: assets.originalKey, thumbnailKey: assets.thumbnailKey })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .innerJoin(albums, eq(moments.albumId, albums.id))
    .where(
      and(
        inArray(assets.id, assetIds),
        eq(albums.userId, userId),
        eq(assets.status, "ready"),
        isNull(assets.deletedAt),
        isNull(moments.deletedAt),
        isNull(albums.deletedAt),
      ),
    );

  if (rows.length !== new Set(assetIds).size) {
    throw notFound("One or more photos are not available.");
  }

  const result: Record<string, string> = {};
  for (const row of rows) {
    const key = variant === "thumbnail" ? (row.thumbnailKey ?? row.originalKey) : row.originalKey;
    result[row.id] = await signAsset(env, key);
  }

  return result;
}

export async function deleteAsset(
  db: Database,
  userId: string,
  assetId: string,
): Promise<void> {
  const { asset, moment, album } = await getOwnedAsset(db, userId, assetId);
  const now = Date.now();

  const statements: unknown[] = [
    db
      .update(assets)
      .set({ deletedAt: now, status: "deleting", updatedAt: now })
      .where(eq(assets.id, assetId)),
    db.update(moments).set({ updatedAt: now }).where(eq(moments.id, moment.id)),
    db.update(albums).set({ updatedAt: now }).where(eq(albums.id, album.id)),
  ];

  if (moment.coverAssetId === assetId) {
    statements.push(
      db.update(moments).set({ coverAssetId: null }).where(eq(moments.id, moment.id)),
    );
  }
  if (album.coverAssetId === assetId) {
    statements.push(
      db.update(albums).set({ coverAssetId: null }).where(eq(albums.id, album.id)),
    );
  }

  for (const key of [asset.originalKey, asset.thumbnailKey]) {
    if (!key) continue;
    statements.push(
      db
        .insert(storageDeletionJobs)
        .values({
          id: crypto.randomUUID(),
          objectKey: key,
          assetId,
          status: "pending",
          attemptCount: 0,
          nextAttemptAt: now,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoNothing(),
    );
  }

  await runBatch(db, statements);
}
