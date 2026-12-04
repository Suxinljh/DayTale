import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";

import type { Database } from "@db/client";
import {
  albums,
  assets,
  moments,
  storageDeletionJobs,
  userPreferences,
} from "@db/schema";
import type { AlbumSummary } from "@shared/types";
import { runBatch } from "@worker/lib/db-batch";

import { numberFromEnv } from "@worker/lib/validate";
import {
  assertAlbumCoverValid,
  getOwnedAlbum,
} from "@worker/services/permission.service";
import { buildImageUrl } from "@worker/storage/image-url";
import type { Env } from "@worker/types";

type CoverAsset = { id: string; thumbnailKey: string | null; originalKey: string };

async function signedCoverUrl(
  env: Env,
  asset: CoverAsset | undefined,
): Promise<string | null> {
  if (!asset) return null;
  const key = asset.thumbnailKey ?? asset.originalKey;
  const ttl = numberFromEnv(env.ACCESS_URL_TTL_SECONDS, 300);
  return buildImageUrl(env, key, ttl);
}

async function loadCoverMap(
  env: Env,
  db: Database,
  coverAssetIds: (string | null)[],
): Promise<Map<string, string>> {
  const ids = [...new Set(coverAssetIds.filter((id): id is string => Boolean(id)))];
  if (ids.length === 0) return new Map();

  const rows = await db
    .select({
      id: assets.id,
      thumbnailKey: assets.thumbnailKey,
      originalKey: assets.originalKey,
    })
    .from(assets)
    .where(and(inArray(assets.id, ids), isNull(assets.deletedAt)));

  const map = new Map<string, string>();
  for (const row of rows) {
    const url = await signedCoverUrl(env, row);
    if (url) map.set(row.id, url);
  }

  return map;
}

/**
 * Up to three signed photos per album for the stacked cover: the first photo of
 * the album's earliest moments, walking forward until three are found.
 */
const COVER_STACK_SIZE = 3;

async function loadAlbumCoverStacks(
  env: Env,
  db: Database,
  albumIds: string[],
): Promise<Map<string, string[]>> {
  const stacks = new Map<string, string[]>();
  if (albumIds.length === 0) return stacks;

  const momentRows = await db
    .select({ id: moments.id, albumId: moments.albumId })
    .from(moments)
    .where(
      and(
        inArray(moments.albumId, albumIds),
        eq(moments.status, "active"),
        isNull(moments.deletedAt),
      ),
    )
    .orderBy(moments.albumId, moments.eventDate, moments.sortOrder, moments.createdAt);

  const momentsByAlbum = new Map<string, string[]>();
  for (const row of momentRows) {
    const list = momentsByAlbum.get(row.albumId) ?? [];
    list.push(row.id);
    momentsByAlbum.set(row.albumId, list);
  }

  const momentIds = momentRows.map((row) => row.id);
  if (momentIds.length === 0) return stacks;

  const assetRows = await db
    .select({
      id: assets.id,
      momentId: assets.momentId,
      thumbnailKey: assets.thumbnailKey,
      originalKey: assets.originalKey,
    })
    .from(assets)
    .where(
      and(
        inArray(assets.momentId, momentIds),
        eq(assets.status, "ready"),
        isNull(assets.deletedAt),
      ),
    )
    .orderBy(assets.momentId, assets.sortOrder, assets.createdAt);

  // Only the leading photo of each moment feeds an album cover.
  const firstAssetOf = new Map<string, CoverAsset>();
  for (const row of assetRows) {
    if (!firstAssetOf.has(row.momentId)) firstAssetOf.set(row.momentId, row);
  }

  await Promise.all(
    [...momentsByAlbum.entries()].map(async ([albumId, ids]) => {
      const photos: string[] = [];
      for (const momentId of ids) {
        if (photos.length === COVER_STACK_SIZE) break;
        const asset = firstAssetOf.get(momentId);
        const url = asset ? await signedCoverUrl(env, asset) : null;
        if (url) photos.push(url);
      }
      stacks.set(albumId, photos);
    }),
  );

  return stacks;
}

async function countMoments(
  db: Database,
  albumIds: string[],
): Promise<Map<string, number>> {
  if (albumIds.length === 0) return new Map();

  const rows = await db
    .select({ albumId: moments.albumId, count: sql<number>`count(*)` })
    .from(moments)
    .where(
      and(
        inArray(moments.albumId, albumIds),
        isNull(moments.deletedAt),
        eq(moments.status, "active"),
      ),
    )
    .groupBy(moments.albumId);

  return new Map(rows.map((row) => [row.albumId, Number(row.count)]));
}

async function countPhotos(
  db: Database,
  albumIds: string[],
): Promise<Map<string, number>> {
  if (albumIds.length === 0) return new Map();

  const rows = await db
    .select({ albumId: moments.albumId, count: sql<number>`count(*)` })
    .from(assets)
    .innerJoin(moments, eq(assets.momentId, moments.id))
    .where(
      and(
        inArray(moments.albumId, albumIds),
        isNull(moments.deletedAt),
        eq(moments.status, "active"),
        isNull(assets.deletedAt),
        eq(assets.status, "ready"),
      ),
    )
    .groupBy(moments.albumId);

  return new Map(rows.map((row) => [row.albumId, Number(row.count)]));
}

export async function listAlbums(
  env: Env,
  db: Database,
  userId: string,
): Promise<AlbumSummary[]> {
  const rows = await db
    .select()
    .from(albums)
    .where(and(eq(albums.userId, userId), isNull(albums.deletedAt)))
    .orderBy(desc(albums.updatedAt));

  if (rows.length === 0) return [];

  const albumIds = rows.map((row) => row.id);
  const [momentCounts, photoCounts, covers, coverStacks, preferences] = await Promise.all([
    countMoments(db, albumIds),
    countPhotos(db, albumIds),
    loadCoverMap(
      env,
      db,
      rows.map((row) => row.coverAssetId),
    ),
    loadAlbumCoverStacks(env, db, albumIds),
    db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).get(),
  ]);

  const featuredId =
    preferences?.featuredAlbumId && albumIds.includes(preferences.featuredAlbumId)
      ? preferences.featuredAlbumId
      : rows[0]!.id;

  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description,
    coverAssetId: row.coverAssetId,
    coverUrl: row.coverAssetId ? (covers.get(row.coverAssetId) ?? null) : null,
    coverImages: coverStacks.get(row.id) ?? [],
    momentCount: momentCounts.get(row.id) ?? 0,
    photoCount: photoCounts.get(row.id) ?? 0,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    featured: row.id === featuredId,
  }));
}

export async function getAlbum(
  env: Env,
  db: Database,
  userId: string,
  albumId: string,
): Promise<AlbumSummary> {
  const album = await getOwnedAlbum(db, userId, albumId);

  const [momentCounts, photoCounts, covers, coverStacks, preferences] = await Promise.all([
    countMoments(db, [albumId]),
    countPhotos(db, [albumId]),
    loadCoverMap(env, db, [album.coverAssetId]),
    loadAlbumCoverStacks(env, db, [albumId]),
    db.select().from(userPreferences).where(eq(userPreferences.userId, userId)).get(),
  ]);

  const featuredId = preferences?.featuredAlbumId;
  const fallback = await db
    .select({ id: albums.id })
    .from(albums)
    .where(and(eq(albums.userId, userId), isNull(albums.deletedAt)))
    .orderBy(desc(albums.updatedAt))
    .get();
  return {
    id: album.id,
    title: album.title,
    description: album.description,
    coverAssetId: album.coverAssetId,
    coverUrl: album.coverAssetId ? (covers.get(album.coverAssetId) ?? null) : null,
    coverImages: coverStacks.get(albumId) ?? [],
    momentCount: momentCounts.get(albumId) ?? 0,
    photoCount: photoCounts.get(albumId) ?? 0,
    createdAt: album.createdAt,
    updatedAt: album.updatedAt,
    featured: (featuredId ?? fallback?.id) === albumId,
  };
}

export async function createAlbum(
  db: Database,
  userId: string,
  input: { title: string; description?: string },
): Promise<string> {
  const now = Date.now();
  const albumId = crypto.randomUUID();

  await runBatch(db, [
    db.insert(albums).values({
      id: albumId,
      userId,
      title: input.title,
      description: input.description ?? null,
      createdAt: now,
      updatedAt: now,
    }),
    db
      .insert(userPreferences)
      .values({ userId, featuredAlbumId: null, createdAt: now, updatedAt: now })
      .onConflictDoNothing(),
  ]);

  return albumId;
}

export async function updateAlbum(
  db: Database,
  userId: string,
  albumId: string,
  patch: { title?: string; description?: string | null; coverAssetId?: string | null },
): Promise<void> {
  await getOwnedAlbum(db, userId, albumId);

  if (patch.coverAssetId) {
    await assertAlbumCoverValid(db, albumId, patch.coverAssetId);
  }

  await db
    .update(albums)
    .set({
      ...(patch.title !== undefined ? { title: patch.title } : {}),
      ...(patch.description !== undefined ? { description: patch.description } : {}),
      ...(patch.coverAssetId !== undefined ? { coverAssetId: patch.coverAssetId } : {}),
      updatedAt: Date.now(),
    })
    .where(and(eq(albums.id, albumId), eq(albums.userId, userId)));
}

export async function setFeaturedAlbum(
  db: Database,
  userId: string,
  albumId: string,
): Promise<void> {
  await getOwnedAlbum(db, userId, albumId);
  const now = Date.now();

  await db
    .insert(userPreferences)
    .values({ userId, featuredAlbumId: albumId, createdAt: now, updatedAt: now })
    .onConflictDoUpdate({
      target: userPreferences.userId,
      set: { featuredAlbumId: albumId, updatedAt: now },
    });
}

/**
 * Logical delete first, R2 cleanup later. D1 and R2 share no transaction, so
 * every object key becomes a `storage_deletion_jobs` row for the cron worker.
 */
export async function deleteAlbum(
  db: Database,
  userId: string,
  albumId: string,
): Promise<void> {
  await getOwnedAlbum(db, userId, albumId);
  const now = Date.now();

  const albumMoments = await db
    .select({ id: moments.id })
    .from(moments)
    .where(eq(moments.albumId, albumId));

  const momentIds = albumMoments.map((row) => row.id);
  const albumAssets = momentIds.length
    ? await db
        .select({
          id: assets.id,
          originalKey: assets.originalKey,
          thumbnailKey: assets.thumbnailKey,
        })
        .from(assets)
        .where(inArray(assets.momentId, momentIds))
    : [];

  const statements: unknown[] = [
    db
      .update(albums)
      .set({ deletedAt: now, updatedAt: now })
      .where(and(eq(albums.id, albumId), eq(albums.userId, userId))),
    db
      .update(userPreferences)
      .set({ featuredAlbumId: null, updatedAt: now })
      .where(
        and(
          eq(userPreferences.userId, userId),
          eq(userPreferences.featuredAlbumId, albumId),
        ),
      ),
  ];

  if (momentIds.length > 0) {
    statements.push(
      db
        .update(moments)
        .set({ deletedAt: now, status: "deleting", updatedAt: now })
        .where(inArray(moments.id, momentIds)),
    );
  }

  if (albumAssets.length > 0) {
    statements.push(
      db
        .update(assets)
        .set({ deletedAt: now, status: "deleting", updatedAt: now })
        .where(
          inArray(
            assets.id,
            albumAssets.map((asset) => asset.id),
          ),
        ),
    );

    for (const asset of albumAssets) {
      for (const key of [asset.originalKey, asset.thumbnailKey]) {
        if (!key) continue;
        statements.push(
          db
            .insert(storageDeletionJobs)
            .values({
              id: crypto.randomUUID(),
              objectKey: key,
              assetId: asset.id,
              status: "pending",
              attemptCount: 0,
              nextAttemptAt: now,
              createdAt: now,
              updatedAt: now,
            })
            .onConflictDoNothing(),
        );
      }
    }
  }

  await runBatch(db, statements);
  console.log(
    JSON.stringify({
      event: "album.deleted",
      albumId,
      userId,
      assets: albumAssets.length,
    }),
  );
}
